import tempfile
import unittest

from collector.boost import Boost, BoostError, Cake
from collector.controls import dispatch, Denied
import test_controls


class FakeTC:
    def __init__(self):
        self.rules = {}
        self.broken = False
        self.mode = 'diffserv4'

    def __call__(self, *args):
        dev = args[args.index('dev') + 1]
        if args[:2] == ('qdisc', 'show'):
            return f'qdisc cake 8001: root bandwidth 50Mbit {self.mode} triple-isolate'
        if args[1] == 'show':
            return self.rules.get(dev, '')
        if args[1] == 'del':
            del self.rules[dev]
            return ''
        if self.broken and dev == 'ifb4br-lan':
            raise BoostError('ingress unavailable')
        match = 'dst_mac' if dev == 'br-lan' else 'src_mac'
        target = args[args.index(match) + 1]
        assert args[-3:] == ('skbedit', 'priority', '8001:3')
        self.rules[dev] = (f'filter protocol all pref 44501 flower chain 0 handle 0x4f5242\n'
                           f'  {match} {target.lower()}\n  action order 1: skbedit priority 8001:3 pipe')
        return ''


class TestBoost(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        self.f = test_controls.TestControls()
        self.f.setUp()
        self.f.device.update(limit_rx=1250,limit_tx=625)
        self.tc = FakeTC()
        self.cake = Cake('br-lan','ifb4br-lan',self.tc)
        self.service = Boost(self.folder.name,self.cake)

    def request(self, action, **extra):
        req = dict(action=action, mac=self.f.device['mac'], ip=self.f.device['ip'], peer=self.f.admin['ip'])
        req.update(extra)
        return dispatch(self.f.rpc,req,self.service,sleep=lambda _:None)

    def test_roundtrip(self):
        self.assertEqual(self.request('boost')['mode'],'both')
        self.assertEqual(len(self.tc.rules),2)
        self.assertEqual(self.f.device['limit_tx'],0)
        self.service = Boost(self.folder.name,self.cake)
        self.assertEqual(self.request('boost-status')['active'],self.f.device['mac'])
        with self.assertRaises(BoostError):
            self.request('boost')
        with self.assertRaises(Denied):
            self.request('limit')
        with self.assertRaises(BoostError):
            self.request('unboost',mac=self.f.admin['mac'])
        self.assertIsNone(self.request('unboost')['active'])
        self.assertEqual((self.f.device['limit_rx'],self.f.device['limit_tx']),(1250,625))
        self.assertFalse(self.tc.rules)
        self.assertTrue(all(args['mac']==self.f.device['mac'] for _,_,args in self.f.writes))

    def test_no_queues(self):
        self.service = Boost(self.folder.name)
        self.assertEqual(self.request('boost')['mode'],'uncapped')
        self.f.device.update(limit_rx=45,limit_tx=10)
        with self.assertRaisesRegex(BoostError,'newer speed'):
            self.request('unboost')
        self.assertEqual(self.f.device['limit_rx'],45)
        self.f.device.update(limit_rx=0,limit_tx=0)
        with self.assertRaisesRegex(BoostError,'Already uncapped'):
            self.request('boost')
        self.assertEqual(len(self.f.writes),1)

    def test_no_cap(self):
        self.f.device.update(limit_rx=0,limit_tx=0)
        self.assertEqual(self.request('boost')['mode'],'priority')
        self.request('unboost')
        self.assertFalse(self.f.writes)

    def test_reject_and_rollback(self):
        for args in [dict(ip='192.0.2.80'),dict(mac=self.f.admin['mac']),dict(mac='unknown')]:
            with self.assertRaises((BoostError,Denied)):
                self.request('boost',**args)
        self.f.blocks.append(self.f.device['mac'])
        with self.assertRaises(BoostError):
            self.request('boost')
        self.f.blocks.pop()
        self.tc.mode='besteffort'
        with self.assertRaises(BoostError):
            self.request('boost')
        self.tc.mode='diffserv4'
        self.tc.broken=True
        with self.assertRaises(BoostError):
            self.request('boost')
        self.assertFalse(self.tc.rules)
        self.assertIsNone(self.service.current())
        self.assertFalse(self.f.writes)
        self.tc.rules['br-lan']='foreign filter'
        with self.assertRaises(BoostError):
            self.request('boost')
        self.assertEqual(self.tc.rules,{'br-lan':'foreign filter'})

    def test_failed_readback(self):
        self.f.ignore=True
        with self.assertRaises(Denied):
            self.request('boost')
        self.assertFalse(self.tc.rules)
        self.assertIsNone(self.service.current())

    def test_router_restart(self):
        self.service.boot='previous'
        self.request('boost')
        self.service.boot='next'
        self.tc.rules={'br-lan':'another policy'}
        self.assertTrue(self.request('boost-status')['pending'])
        self.request('unboost')
        self.assertEqual(self.tc.rules,{'br-lan':'another policy'})
        self.assertEqual(self.f.device['limit_rx'],1250)

    def test_offline_recovery(self):
        self.request('boost')
        self.f.device['online']=False
        with self.assertRaises(BoostError):
            self.request('unboost')
        self.assertTrue(self.request('boost-status')['pending'])
        self.f.device['online']=True
        self.request('unboost')
        self.assertEqual(self.f.device['limit_tx'],625)

    def test_status_lists_caps_without_writes_or_private_client_details(self):
        self.service = Boost(self.folder.name)
        state = self.request('boost-status')
        self.assertEqual(state['caps'], {self.f.admin['mac']: False, self.f.device['mac']: True})
        self.f.device['limit_rx'] = None
        self.assertNotIn(self.f.device['mac'], self.request('boost-status')['caps'])
        self.f.admin['online'] = False
        self.assertEqual(self.request('boost-status')['caps'], {})
        self.assertFalse(self.f.writes)

    def test_status_fits_luci_and_handles_missing_client_read(self):
        import json
        service = Boost(self.folder.name)
        clients = [dict(mac=f'02:00:00:00:00:{n:02X}', online=True, limit_rx=0, limit_tx=0)
                   for n in range(240)]
        def status(call):
            return dispatch(call, {'action': 'boost-status'}, service)
        result = status(lambda *args: {'clients': clients})
        self.assertLess(len(json.dumps({'state': result}).encode()) + 1, 4096)
        self.assertNotIn('caps', status(lambda *args: {}))
        self.assertFalse(status(lambda *args: {})['configured'])

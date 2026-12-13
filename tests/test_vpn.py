import json
import time
import unittest
from collector.vpn import Vpn, VpnError


class Failover(unittest.TestCase):
    def setUp(self):
        self.rule=dict(tunnel_id=10,enabled=False,killswitch=False,via=dict(
            type='wireguard',via='wgclient1',group_id=1,peer_id=2),to={'type':'default'})
        self.rule['from']={'type':'default'}
        self.updates=[]
        self.stamp=0
        self.service=Vpn(self.call,True,lambda *_:self.stamp)

    def call(self,service,method,args):
        if method=='get_list':
            return {'clients':[dict(mac='02:00:00:00:00:0'+str(n),ip='192.0.2.'+str(n),online=True) for n in (1,2)]}
        if method=='get_config_list':
            return dict(peers=[dict(peer_id=i,public_key='hidden',private_key='secret',name=str(i),
                                    persistent_keepalive=25) for i in (1,2)])
        if method=='get_tunnel':
            return dict(tunnels=[self.rule],default_tunnels=[dict(via=dict(via='novpn'),enabled=True)],global_enabled=False)
        self.assertEqual((service,method),('vpn-client','set_tunnel'))
        self.updates.append(args)
        if 'from' in args and not getattr(self,'ignore_scope',False):
            self.rule['from']=args['from']
        if 'enabled' in args:self.rule['enabled']=args['enabled']
        if 'via' in args:self.rule['via'].update(args['via'])

    def request(self):
        return dict(action='vpn-apply',revision=self.service.read()['revision'],primary=2,backup=1,
                    enabled=True,confirm=True,delay=30,previousDelay=60,previousBackup=None)

    def test_disclosure_and_guards(self):
        data=json.dumps(self.service.read())
        for field in ('secret','hidden','private_key','public_key'):
            self.assertNotIn(field,data)
        for edit in [dict(confirm=False),dict(backup=2),dict(primary=9),dict(delay=0),
                     dict(enabled=False),dict(revision='old'),dict(previousBackup=1)]:
            with self.assertRaises(VpnError):self.service.handle(dict(self.request(),**edit))
        self.service.writable=False
        with self.assertRaises(VpnError):self.service.handle(self.request())
        self.assertEqual(self.updates,[])

    def test_recovery_and_once_only(self):
        self.service.handle(self.request())
        self.service.tick(0)
        self.stamp=int(time.time())
        self.service.tick(30)
        self.stamp=None
        self.service.tick(60)
        self.assertEqual(self.service.event,'Monitoring paused')
        self.stamp=int(time.time())-300
        for t in [90,105]:self.service.tick(t)
        self.assertEqual(self.updates,[{'tunnel_id':10,'enabled':True}])
        for t in [120,150,180]:self.service.tick(t)
        self.assertEqual(self.updates[1:], [dict(tunnel_id=10,via=dict(type='wireguard',group_id=1,peer_id=1))])
        self.assertIsNone(self.service.plan)

    def test_drift(self):
        self.service.handle(self.request())
        self.service.tick(0)
        self.rule['killswitch']=True
        self.service.tick(45)
        self.assertIsNone(self.service.plan)
        self.assertEqual(len(self.updates),1)

    def device_request(self,n,include=True):
        s=self.service.read()
        return dict(action='vpn-device',revision=s['revision'],include=include,
                    mac='02:00:00:00:00:0'+str(n),ip='192.0.2.'+str(n),
                    previousBackup=s['backup'],previousDelay=s['delay'],confirm=True)

    def test_device_scope_before_enable_and_removal(self):
        first=self.device_request(1)
        state=self.service.handle(first)
        self.assertTrue(state['enabled'])
        self.assertEqual(self.updates,[{'tunnel_id':10,'from':{'type':'mac','mac_list':[first['mac']]}},
                                       {'tunnel_id':10,'enabled':True}])
        second=self.device_request(2)
        self.assertEqual(self.service.handle(second)['members'],[first['mac'],second['mac']])
        self.assertEqual(self.service.handle(self.device_request(1,False))['members'],[second['mac']])
        state=self.service.handle(self.device_request(2,False))
        self.assertFalse(state['enabled'])
        self.assertEqual(state['members'],[second['mac']])
        self.assertEqual(self.updates[-1],{'tunnel_id':10,'enabled':False})

    def test_device_rejections(self):
        for edit in [dict(ip='192.0.2.2'),dict(mac='bad'),dict(confirm=False),dict(revision='old')]:
            with self.assertRaises(VpnError):self.service.handle(dict(self.device_request(1),**edit))
        self.rule['enabled']=True
        with self.assertRaises(VpnError):self.service.handle(self.device_request(1))
        self.assertFalse(self.updates)
        self.rule['enabled']=False
        self.ignore_scope=True
        with self.assertRaises(VpnError):self.service.handle(self.device_request(1))
        self.assertEqual(len(self.updates),1)
        self.assertFalse(self.rule['enabled'])

    def test_device_scope_survives_failover(self):
        self.service.handle(self.device_request(1))
        self.service.handle(self.request())
        before=self.service.handle(self.device_request(2))
        self.assertEqual(before['backup'],1)
        self.service.tick(0)
        self.service.tick(30)
        after=self.service.read()
        self.assertEqual(after['selected'],1)
        self.assertEqual(before['members'],after['members'])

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
        if method=='get_config_list':
            return dict(peers=[dict(peer_id=i,public_key='hidden',private_key='secret',name=str(i),
                                    persistent_keepalive=25) for i in (1,2)])
        if method=='get_tunnel':
            return dict(tunnels=[self.rule],default_tunnels=[dict(via=dict(via='novpn'),enabled=True)],global_enabled=False)
        self.assertEqual((service,method),('vpn-client','set_tunnel'))
        self.updates.append(args)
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

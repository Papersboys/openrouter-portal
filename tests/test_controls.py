import unittest
from collector.controls import handle,Denied

class TestControls(unittest.TestCase):
    def setUp(self):
        self.admin=dict(mac='02:00:00:00:00:01',ip='192.0.2.5',online=True,limit_rx=0,limit_tx=0)
        self.device=dict(mac='02:00:00:00:00:02',ip='192.0.2.6',online=True,limit_rx=0,limit_tx=0)
        self.mode='black'
        self.blocks=['02:00:00:00:00:03']
        self.accel=False
        self.writes=[]
        self.ignore=False
    def rpc(self,service,method,data):
        if (service,method)==('clients','get_list'):return dict(clients=[self.device,self.admin])
        if (service,method)==('black_white_list','get_config'):return dict(mode=self.mode,black_mac=self.blocks)
        if (service,method)==('system','get_status'):return dict(system=dict(netnat_enabled=self.accel))
        self.writes.append((service,method,data))
        if self.ignore:return {}
        if method=='set_single_mac':
            (self.blocks.append if data['operate']=='add' else self.blocks.remove)(data['mac'])
        elif method in ('set_speed_limit_rule','remove_speed_limit_rule'):
            self.device.update(limit_rx=data.get('download',0),limit_tx=data.get('upload',0))
        else:raise AssertionError(method)
        return {}
    def run_action(self,action,**args):
        req=dict(mac=self.device['mac'],ip=self.device['ip'],peer=self.admin['ip'],action='inspect')
        req['expected']=handle(self.rpc,req)
        req.update(action=action,**args)
        return handle(self.rpc,req,sleep=lambda _:None)
    def test_restore(self):
        self.assertEqual(self.run_action('limit',down=1250,up=625)['up'],625)
        self.assertTrue(self.run_action('pause')['blocked'])
        self.device['online']=False
        self.assertFalse(self.run_action('resume')['blocked'])
        self.assertEqual(self.blocks,['02:00:00:00:00:03'])
        self.assertEqual(self.device['limit_rx'],1250)
        self.assertEqual(self.run_action('clear')['down'],0)
        self.assertEqual([x[1] for x in self.writes],['set_speed_limit_rule','set_single_mac','set_single_mac','remove_speed_limit_rule'])
    def test_fail_closed(self):
        for v in [-1,0,False,'10',10**20,3.4]:
            with self.assertRaises(Denied):self.run_action('limit',down=v,up=0)
        for args in [dict(expected={}),dict(ip='192.0.2.10'),dict(peer=self.device['ip']),dict(peer='192.0.2.18')]:
            with self.assertRaises(Denied):self.run_action('pause',**args)
        self.accel=True
        with self.assertRaises(Denied):self.run_action('limit',down=100,up=0)
        self.device['name']='deco-X60'
        with self.assertRaises(Denied):self.run_action('pause')
        self.mode='white'
        with self.assertRaises(Denied):self.run_action('resume')
        self.assertEqual(self.writes,[])
    def test_unverified(self):
        self.ignore=True
        with self.assertRaisesRegex(Denied,'not confirmed'):self.run_action('pause')
        self.assertEqual(len(self.writes),1)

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


class ManagedControls(unittest.TestCase):
    def test_loopback_only_and_method_scope(self):
        import io
        import json
        from unittest.mock import patch
        from collector.controls import local_call, rpc
        with patch('collector.controls.http.client.HTTPConnection') as connection:
            http = connection.return_value
            def response():
                reply = io.BytesIO(b'{"result":{"clients":[]}}')
                reply.status = 200
                return reply
            http.getresponse.side_effect = response
            self.assertEqual(local_call('clients', 'get_list', {}), {'clients': []})
            connection.assert_called_once_with('127.0.0.1', timeout=8)
            method, path, body, headers = http.request.call_args.args
            self.assertEqual((method, path, headers['glinet']), ('POST', '/rpc', '1'))
            self.assertEqual(json.loads(body)['params'], ['', 'clients', 'get_list', {}])
            for service, name in [('vpn-client', 'set_tunnel'), ('vpn-client', 'add_tunnel'), ('system', 'reboot')]:
                with self.assertRaises(Denied):
                    local_call(service, name, {})
            self.assertEqual(http.request.call_count, 1)
            local_call('vpn-client', 'get_all_config_list', {})
            self.assertEqual(json.loads(http.request.call_args.args[2])['params'],
                             ['', 'vpn-client', 'get_all_config_list', {}])
            local_call('vpn-client', 'set_tunnel', {'enabled': False}, vpn_writes=True)
            self.assertEqual(json.loads(http.request.call_args.args[2])['params'][1:3],
                             ['vpn-client', 'set_tunnel'])
            with self.assertRaises(Denied):
                local_call('system', 'reboot', {}, vpn_writes=True)
            rpc('challenge', {'username': 'root'})
            self.assertNotIn('glinet', http.request.call_args.args[3])

    def test_restart_preserves_live_socket_and_regular_files(self):
        import socket
        from tempfile import TemporaryDirectory
        from pathlib import Path
        from collector.controls import remove_stale_socket
        with TemporaryDirectory() as folder:
            path = str(Path(folder) / 'ctl')
            remove_stale_socket(path)
            with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as server:
                server.bind(path)
                server.listen()
                with self.assertRaises(SystemExit):
                    remove_stale_socket(path)
                self.assertTrue(Path(path).is_socket())
            remove_stale_socket(path)
            self.assertFalse(Path(path).exists())
            Path(path).write_text('keep')
            with self.assertRaises(SystemExit):
                remove_stale_socket(path)
            self.assertEqual(Path(path).read_text(), 'keep')

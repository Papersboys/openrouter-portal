import json
import time
import unittest
from unittest.mock import patch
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
        if 'via' in args and not getattr(self,'ignore_profile',False):self.rule['via'].update(args['via'])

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

    def test_first_device_can_choose_a_saved_profile_before_enable(self):
        first = dict(self.device_request(1), profile=1)
        state = self.service.handle(first)
        self.assertEqual(self.updates, [
            {'tunnel_id':10, 'from':{'type':'mac','mac_list':[first['mac']]},
             'via':{'type':'wireguard','group_id':1,'peer_id':1}},
            {'tunnel_id':10, 'enabled':True}])
        self.assertEqual(state['selected'], 1)
        for attempt in [self.device_request(2), self.device_request(1, False)]:
            with self.assertRaises(VpnError):
                self.service.handle(dict(attempt, profile=2))
        self.assertEqual(len(self.updates), 2)
        self.assertEqual(self.service.handle(dict(self.device_request(2), profile=1))['selected'], 1)

    def test_reject_unknown_or_unconfirmed_device_profile(self):
        for profile in (False, '1', 999, None):
            with self.assertRaises(VpnError):
                self.service.handle(dict(self.device_request(1), profile=profile))
        self.assertEqual(self.updates, [])
        self.ignore_profile=True
        with self.assertRaisesRegex(VpnError, 'unconfirmed'):
            self.service.handle(dict(self.device_request(1), profile=1))
        self.assertEqual(len(self.updates), 1)
        self.assertFalse(self.rule['enabled'])

    @patch('collector.vpn.time.sleep')
    def test_unassigned_interface_only_valid_for_stopped_wireguard(self,sleep):
        self.rule['via']['via']=''
        state=self.service.read()
        self.assertEqual(len(state['profiles']), 2)
        self.assertEqual(state['health'], 'Disabled')
        self.rule['enabled']=True
        with self.assertRaises(VpnError):
            self.service.read()
        self.rule['enabled']=False
        self.rule['via']['type']='openvpn'
        with self.assertRaises(VpnError):
            self.service.read()
        self.assertEqual(self.updates, [])


class PolicyCreation(unittest.TestCase):
    def setUp(self):
        self.source = Failover()
        self.source.setUp()
        self.first = self.source.rule
        self.first.update(name='Primary', **{'from':{'type':'mac','mac_list':['02:00:00:00:00:01']}})
        self.first['via']['via']=''
        self.rules=[self.first]
        self.writes=[]
        self.ignore=False
        self.service=Vpn(self.call,True,lambda *_:0)

    def call(self,service,method,args):
        if method=='get_tunnel':
            return dict(self.source.call(service,method,args),tunnels=self.rules)
        if method=='get_all_config_list':
            return {'configs':{'wireguard':[dict(group_id=1,peers=[dict(peer_id=1)])]}}
        if method=='add_tunnel':
            self.writes.append(args)
            if not self.ignore:
                added=dict(args,tunnel_id=20,via=dict(args['via'],via=''))
                self.rules.append(added)
            return {}
        if method=='set_tunnel':
            self.writes.append(args)
            rule=next(r for r in self.rules if r['tunnel_id']==args['tunnel_id'])
            rule.update(args)
            rule['via']['via']='wgclient2' if rule['enabled'] else ''
            return {}
        return self.source.call(service,method,args)

    def request(self):
        return dict(action='vpn-create',confirm=True,enabled=False,tunnel=10,profile=1,name='Phone-West',
                    mac='02:00:00:00:00:01',ip='192.0.2.1',previousDelay=60,previousBackup=None,
                    revision=self.service.read()['revision'])

    @patch('collector.vpn.time.sleep')
    def test_delayed_interface_after_enable_retries_reads_only(self,sleep):
        # One phone, two saved profiles. The enabled flag can precede interface assignment.
        self.service.handle(self.request())
        request=dict(self.request(),action='vpn-device',include=True,tunnel=20)
        self.writes.clear()
        pending=['old','',None,'wgclient2']

        def call(service,method,args):
            result=self.call(service,method,args)
            if method=='get_tunnel' and self.writes and pending:
                value=pending.pop(0)
                rule=self.rules[1]
                current=dict(rule,enabled=value!='old',via=dict(rule['via'],via='' if value=='old' else value))
                result=dict(result,tunnels=[self.first,current])
            return result

        self.service.call=call
        state=self.service.handle(request)
        self.assertEqual(self.writes,[{'tunnel_id':20,'enabled':True}])
        self.assertEqual(sleep.call_count,3)
        self.assertTrue(state['enabled'])
        self.assertEqual(state['members'],[request['mac']])
        self.assertEqual(state['selected'],1)
        self.assertEqual(state['health'],'No handshake')
        self.assertFalse(self.first['enabled'])

    @patch('collector.vpn.time.sleep')
    def test_unassigned_interface_times_out_without_replaying_write(self,sleep):
        req=dict(self.request(),action='vpn-device',include=True,profile=2)

        def call(service,method,args):
            result=self.call(service,method,args)
            if method=='set_tunnel':
                self.first['via']['via']=''
            return result

        self.service.call=call
        with self.assertRaisesRegex(VpnError,'interface'):
            self.service.handle(req)
        self.assertEqual(self.writes,[{'tunnel_id':10,'enabled':True}])
        self.assertTrue(0<sleep.call_count<=6)
        self.first['via']['via']='wgclient1'
        self.assertTrue(self.service.handle({'action':'vpn-status'})['enabled'])
        self.assertEqual(len(self.writes),1)

    @patch('collector.vpn.time.sleep')
    def test_wrong_interface_is_not_a_startup_state(self,sleep):
        self.first['enabled']=True
        self.first['via']['via']='wan'
        with self.assertRaisesRegex(VpnError,'Unsupported policy'):
            self.service.handle({'action':'vpn-status'})
        sleep.assert_not_called()
        self.assertFalse(self.writes)

    def test_create_preserves_old_and_enable_only_new(self):
        old=json.dumps(self.first,sort_keys=True)
        state=self.service.handle(self.request())
        self.assertEqual((state['tunnel'],state['selected'],state['enabled']),(20,1,False))
        self.assertEqual(state['members'],self.first['from']['mac_list'])
        self.assertEqual(len(self.writes),1)
        self.assertIs(self.writes[0]['enabled'],False)
        self.assertIs(self.writes[0]['killswitch'],True)
        self.assertFalse(self.first['killswitch'])
        with self.assertRaises(VpnError):
            self.service.handle(self.request())
        self.assertEqual(len(self.writes),1)
        request=dict(self.request(),action='vpn-device',include=True,tunnel=20)
        self.assertTrue(self.service.handle(request)['enabled'])
        self.assertEqual(self.writes[1],{'tunnel_id':20,'enabled':True})
        self.assertEqual(old,json.dumps(self.first,sort_keys=True))
        with self.assertRaisesRegex(VpnError,'Another active policy'):
            self.service.handle(dict(self.request(),action='vpn-device',profile=2,include=True))
        self.assertEqual(len(self.writes),2)

    def test_create_and_enable_only_the_verified_new_policy(self):
        old=json.dumps(self.first,sort_keys=True)
        req=dict(self.request(),enabled=True)
        state=self.service.handle(req)
        self.assertEqual((state['tunnel'],state['enabled'],state['kill']),(20,True,True))
        self.assertEqual(state['members'],[req['mac']])
        self.assertEqual(json.dumps(self.first,sort_keys=True),old)
        self.assertEqual(len(self.writes),2)
        self.assertIs(self.writes[0]['enabled'],False)
        self.assertEqual(self.writes[1],{'tunnel_id':20,'enabled':True})
        with self.assertRaises(VpnError):
            self.service.handle(req)
        self.assertEqual(len(self.writes),2)

    def test_create_and_enable_first_policy(self):
        self.rules=[]
        state=self.service.read()
        self.assertTrue(state['empty'])
        self.assertEqual(state['policies'],[])
        req=dict(self.request(),enabled=True,tunnel=None)
        with self.assertRaises(VpnError):
            self.service.handle(dict(req,action='vpn-device',include=True))
        self.assertEqual(self.writes,[])
        self.assertTrue(self.service.handle(req)['enabled'])
        self.assertEqual(self.writes[1],{'tunnel_id':20,'enabled':True})

    def test_overlap_blocks_creation_before_writing(self):
        self.first['enabled']=True
        self.first['via']['via']='wgclient1'
        with self.assertRaisesRegex(VpnError,'Another active policy'):
            self.service.handle(dict(self.request(),enabled=True))
        self.assertEqual(self.writes,[])

    def test_new_rule_drift_never_enables_or_duplicates(self):
        def call(service,method,args):
            result=self.call(service,method,args)
            if method=='add_tunnel':
                self.rules[1]['killswitch']=False
            return result
        self.service.call=call
        with self.assertRaisesRegex(VpnError,'Creation unconfirmed'):
            self.service.handle(dict(self.request(),enabled=True))
        self.assertEqual(len(self.writes),1)
        self.assertFalse(self.rules[1]['enabled'])

    def test_device_disappears_after_creation(self):
        def call(service,method,args):
            if method=='get_list' and self.writes:
                return dict(clients=[])
            return self.call(service,method,args)
        self.service.call=call
        with self.assertRaisesRegex(VpnError,'Activation unconfirmed'):
            self.service.handle(dict(self.request(),enabled=True))
        self.assertEqual(len(self.writes),1)
        self.assertFalse(self.rules[1]['enabled'])

    def test_fail_closed_and_no_retry(self):
        for edit in [dict(enabled=1),dict(enabled=None),dict(profile=3),dict(confirm=False),dict(name='Primary'),
                     dict(ip='192.0.2.2'),dict(name='<script>'),dict(revision='old')]:
            with self.assertRaises(VpnError):
                self.service.handle(dict(self.request(),**edit))
        self.assertEqual(self.writes,[])
        self.ignore=True
        with self.assertRaisesRegex(VpnError,'unconfirmed'):
            self.service.handle(self.request())
        self.assertEqual(len(self.writes),1)

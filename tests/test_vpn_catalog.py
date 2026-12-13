import json
import unittest

from collector.vpn import Vpn, VpnError


class Catalog(unittest.TestCase):
    def setUp(self):
        self.configs={
            'wireguard':[
                {'group_id':0},
                {'group_id':1,'group_name':'Home','peers':[
                    dict(peer_id=3,name='West',private_key='secret',endpoint='hidden')]},
                {'group_id':2,'group_name':'Work','peers':[dict(peer_id=3,name='West')]}],
            'openvpn':[{'group_id':1,'group_name':'Home','clients':[
                dict(client_id=3,name='East',password='secret',config='hidden')]}]}
        self.rules=[
            {'via':dict(type='openvpn',group_id=1,client_id=3),'from':{'type':'default'},
             'enabled':True,'tunnel_id':1,'name':'Default'},
            {'via':dict(type='wireguard',group_id=1,peer_id=3),
             'from':dict(type='mac',mac_list=['private-mac']),'enabled':False,'tunnel_id':2,'name':'Phone'}]

        def call(service,method,args):
            self.assertEqual((service,args),('vpn-client',{}))
            self.assertIn(method,['get_all_config_list','get_tunnel'])
            return {'configs':self.configs} if method=='get_all_config_list' else {'tunnels':self.rules}

        self.vpn=Vpn(call)

    def page(self,**kwargs):
        result=self.vpn.handle(dict(action='vpn-catalog',**kwargs))
        body=json.dumps(dict(state=result))
        self.assertLess(len(body),24576)
        for value in ['private-mac','hidden','secret','private_key','endpoint','password','mac_list']:
            self.assertNotIn(value,body)
        return result

    def test_bindings_are_scoped_to_protocol_and_group(self):
        a,b,c=self.page()['items']
        self.assertEqual(a['policies'],[dict(name='Phone',tunnel=2,count=1,enabled=False,allDevices=False)])
        self.assertEqual(b['policies'],[])
        self.assertEqual(c['policies'],[dict(name='Default',tunnel=1,enabled=True,allDevices=True)])
        self.assertEqual((c['protocol'],c['name']),('openvpn','East'))

    def test_no_rules_and_empty_groups(self):
        self.rules=[]
        self.assertTrue(all(not p['policies'] for p in self.page()['items']))
        self.configs={'wireguard':[{'group_id':0,'peers':[]}]}
        self.assertEqual(self.page()['total'],0)

    def test_pages_are_bounded_and_cannot_mix_revisions(self):
        peers=[dict(peer_id=i,name='南'*96) for i in range(101)]
        self.configs={'wireguard':[dict(group_id=1,peers=peers)]}
        page=self.page()
        items=page['items']
        self.assertTrue(0<len(items)<page['total'])
        while len(items)<page['total']:
            page=self.page(offset=len(items),revision=page['revision'])
            self.assertTrue(page['items'])
            items.extend(page['items'])
        self.assertEqual([row['id'] for row in items],list(range(101)))
        peers[0]['name']='Changed'
        for offset in [1,True,-1,1.0,'2',102]:
            with self.assertRaises(VpnError):
                self.page(offset=offset,revision=page['revision'])

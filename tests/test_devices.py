import unittest
from collector.deco import normalize,collect

class ClientTests(unittest.TestCase):
    def test_rooms(self):
        a=dict(mac='aa-bb',name='UGhvbmU=',online=True,down_speed=0,up_speed=8)
        b=dict(mac='bb-cc',online=False,down_speed=18)
        c=dict(mac='cc-dd',online=True)
        d=dict(mac='dd-ee',online=True)
        groups={'A':[dict(a,mac='AA:BB'),b,c],'B':[b,c]}
        rows=normalize({'A':'Office','B':'Hall'},[a,b,c,d],groups,0)['clients']
        self.assertEqual([r['node'] for r in rows],['Office',None,None,None])
        self.assertEqual(rows[0]['name'],'Phone')
        self.assertEqual(rows[0]['down'],0)
        self.assertIsNone(rows[1]['down'])
        self.assertTrue(rows[2]['conflict'])
        self.assertIsNone(rows[3]['up'])

    def test_capture(self):
        class Mock:
            def request(self,path,method,params):
                assert params['operation']=='read'
                if method=='device_list':
                    return {'device_list':[dict(mac='A',custom_nickname='Um9vbQ==',nickname='')]}
                if method=='client_list':
                    return {'client_list':[dict(mac='11',online=True)]}
                raise ValueError('optional endpoint unavailable')
        snapshot=collect(Mock())
        self.assertEqual(snapshot['clients'][0]['node'],'Room')
        self.assertIsNone(snapshot['system']['radios'])
        self.assertNotIn('rebootEnabled',snapshot)

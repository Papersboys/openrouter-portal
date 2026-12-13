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
        from types import SimpleNamespace
        class Mock:
            def get_device_list(self):
                return [SimpleNamespace(mac='A',custom_nickname='Room',nickname='')]
            def request(self,path,method,params):
                assert (path,method,params['operation'])==('admin/client','client_list','read')
                return {'client_list':[dict(mac='11',online=True)]}
        self.assertEqual(collect(Mock())['clients'][0]['node'],'Room')

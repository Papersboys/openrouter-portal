import json
import unittest
from collector.deco import collect, Refused, reboot_one

MAIN='02:00:00:00:00:01'
SAT='02:00:00:00:00:02'


class Controller:
    def __init__(self):
        self.units=[
            dict(mac=MAIN,nickname='Base',device_id='base-id',role='master',device_ip='192.0.2.1',group_status='connected'),
            dict(mac=SAT,nickname='Office',device_id='office-id',parent_device_id='base-id',
                 role='slave',device_ip='192.0.2.2',group_status='connected',
                 connection_type=['band5'],signal_level={'band5':'3'},software_ver='1.0')]
        self.clients=[dict(mac='02:00:00:00:00:03',ip='192.0.2.3',online=True)]
        self.writes=[]

    def request(self,area,form,data):
        if data['operation']!='read':
            self.writes.append((area,form,data))
            return {}
        if form=='device_list':
            return dict(device_list=self.units)
        if form=='client_list':
            return dict(client_list=[] if data['params']['device_mac']==MAIN else self.clients)
        if form=='performance':
            return dict(cpu_usage=0.12,mem_usage=0.35)
        if form=='mode':
            return dict(sysmode='AP')
        if form=='wlan':
            fields=dict(enable=True,ssid='T3JiaXQ=',password='NEVER_EXPORT',key='NEVER_EXPORT')
            return dict(band5_1=dict(host=fields,guest=fields),iot=dict(host=fields),mlo=dict(host=fields))
        raise RuntimeError('unsupported')


class Management(unittest.TestCase):
    def setUp(self):
        self.api=Controller()
        self.feed=collect(self.api,'192.0.2.1')
        self.req=dict(action='deco-reboot',mac=SAT,ip='192.0.2.2',peer='192.0.2.5',count=1,captured=self.feed['captured'])

    def test_telemetry(self):
        data=self.feed['system']
        self.assertEqual(data['mode'],'AP')
        self.assertEqual(data['load'],dict(cpu_usage=12,mem_usage=35))
        self.assertEqual(len(data['radios']),4)
        self.assertEqual(data['radios'][0]['ssid'],'Orbit')
        self.assertTrue(data['radios'][1]['guest'])
        self.assertEqual(self.feed['details']['Office']['parent'],'Base')
        self.assertEqual(self.feed['details']['Office']['signal'],{'band5':'3'})
        for secret in ('password','NEVER_EXPORT','office-id','base-id'):
            self.assertNotIn(secret,json.dumps(self.feed))
        self.assertFalse(self.api.writes)

    def test_review(self):
        with self.assertRaises(Refused):
            reboot_one(self.api,self.feed,self.req)
        self.feed['rebootEnabled']=True
        for change in [dict(mac=MAIN,ip='192.0.2.1'),dict(count=0),dict(mac='*'),dict(peer='192.0.2.3'),
                       dict(action='reboot-all'),dict(ip='192.0.2.4'),dict(captured=1)]:
            with self.assertRaises(Refused):
                reboot_one(self.api,self.feed,{**self.req,**change})
        with self.assertRaises(Refused):
            reboot_one(self.api,self.feed,self.req,lambda:self.req['captured']+181)
        self.api.clients[0]['mac']='02:00:00:00:00:10'
        with self.assertRaises(Refused):
            reboot_one(self.api,self.feed,self.req)
        self.assertFalse(self.api.writes)

    def test_single_target(self):
        self.feed['rebootEnabled']=True
        self.api.units[0]['parent_device_id']='office-id'
        with self.assertRaises(Refused):
            reboot_one(self.api,self.feed,self.req)
        self.api.units[0].pop('parent_device_id')
        result=reboot_one(self.api,self.feed,self.req)
        self.assertTrue(result['accepted'])
        self.assertEqual(self.api.writes,[('admin/device','system',
            dict(operation='reboot',params={'mac_list':[{'mac':SAT}]}))])

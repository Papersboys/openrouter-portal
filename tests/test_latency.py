import unittest
from unittest.mock import patch
from subprocess import CompletedProcess, TimeoutExpired
from collector.deco import client_latency, lan_network, measure_client


class ClientLatency(unittest.TestCase):
    @patch('collector.deco.measure_client',return_value={'lanMs':4.2})
    def test_only_unique_online_clients_in_selected_network(self,probe):
        clients=[dict(online=True,ip=ip) for ip in [
            '192.168.1.7','192.168.1.3','192.168.1.3','192.168.1.255','192.168.1.0',
            '192.168.2.2','127.0.0.1','1.1.1.1','','invalid']]
        clients.append(dict(online=False,ip='192.168.1.9'))
        data={'clients':clients}
        client_latency(data,lan_network('192.168.1.0/24'))
        probe.assert_called_once()
        self.assertEqual(str(probe.call_args.args[0]),'192.168.1.7')
        self.assertEqual([c['lanMs'] for c in clients if 'lanMs' in c],[4.2])
        for net in ('0.0.0.0/0','127.0.0.0/8','192.168.0.0/15','::/0'):
            with self.assertRaises(ValueError):
                lan_network(net)

    @patch('collector.deco.subprocess.run')
    def test_readings(self,run):
        ip='192.168.1.2'
        run.return_value=CompletedProcess([],0,stdout=b'time=4.32 ms')
        self.assertEqual(measure_client(ip),{'lanMs':4.32})
        run.return_value=CompletedProcess([],1,stdout=b'100% packet loss')
        self.assertEqual(measure_client(ip),{'pingTimeout':True})
        run.side_effect=TimeoutExpired('ping',2)
        self.assertEqual(measure_client(ip),{'pingTimeout':True})
        run.side_effect=FileNotFoundError()
        self.assertEqual(measure_client(ip),{})

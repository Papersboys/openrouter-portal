import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from collector import deco_service as ds
from test_deco import Controller, MAIN


class Session(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name)/'mesh.json'
        self.service = ds.Service('192.168.2.1', 'fixture.pem', ds.lan_network('192.168.2.0/24'), self.path)
        self.api = Controller()
        self.api.units[0]['device_ip'] = '192.168.2.1'
        self.api.units[1]['device_ip'] = '192.168.2.2'

    def wait(self):
        self.assertTrue(self.service.lock.acquire(timeout=3))
        self.service.lock.release()
        return self.service.handle({'action': 'deco-status'})

    def connect(self):
        req = {'action': 'deco-connect', 'password': 'example-only'}
        with patch.object(ds, 'login', return_value=self.api):
            self.service.handle(req)
            self.assertEqual(self.wait()['phase'], 'online')
        self.assertNotIn('password', req)

    def test_connection_refresh_disconnect(self):
        self.connect()
        self.assertEqual(self.path.stat().st_mode & 0o777, 0o600)
        self.assertNotIn('example-only', self.path.read_text())
        self.assertNotIn('example-only', json.dumps(self.service.status()))
        self.assertFalse(json.loads(self.path.read_text())['rebootEnabled'])
        self.service.handle({'action': 'deco-refresh'})
        self.wait()
        self.service.due = 0
        self.service.tick()
        self.wait()
        self.assertTrue(self.service.due > 0)
        self.service.handle({'action': 'deco-disconnect'})
        self.assertFalse(self.path.exists())
        self.assertIsNone(self.service.client)
        with self.assertRaises(ds.Refused):
            self.service.handle({'action':'deco-refresh'})
        self.assertFalse(self.api.writes)

    def test_ping_uses_snapshot_only(self):
        self.connect()
        with patch.object(ds, 'measure_client', return_value={'lanMs': 3}) as measure:
            self.assertEqual(self.service.handle({'action':'deco-ping','mac':MAIN,'ip':'1.1.1.1'}), {'lanMs':3})
            self.assertEqual(str(measure.call_args.args[0]), self.service.host)
            self.service.snapshot['details']['Base']['ip'] = '1.1.1.1'
            with self.assertRaises(ds.Refused):
                self.service.handle({'action':'deco-ping','mac':MAIN})
            measure.assert_called_once()

    def test_busy_and_denied(self):
        self.connect()
        with self.service.lock:
            with self.assertRaises(ds.Refused):
                self.service.handle({'action':'deco-refresh'})
        for action in ('deco-reboot','deco-unknown','deco-connect','deco-probes'):
            with self.assertRaises(ds.Refused):
                self.service.handle({'action': action})
        self.assertFalse(self.api.writes)

    def test_failed_login_never_retries(self):
        with patch.object(ds, 'login', side_effect=ValueError('private-token')) as login:
            self.service.handle({'action':'deco-connect','password':'example-only'})
            state = self.wait()
            self.assertEqual(state['phase'],'failed')
            self.assertNotIn('private-token',json.dumps(state))
            self.service.due = 0
            self.service.tick()
            login.assert_called_once()
        self.assertFalse(self.path.exists())

    def test_slow_read_keeps_last_snapshot_and_reuses_session(self):
        self.connect()
        prior = self.path.read_bytes()
        with patch.object(ds, 'login') as login:
            with patch.object(ds, 'collect', side_effect=TimeoutError):
                self.service.handle({'action':'deco-refresh'})
                self.assertEqual(self.wait()['phase'], 'delayed')
            self.assertEqual(self.path.read_bytes(), prior)
            self.service.due = 0
            self.service.tick()
            self.assertEqual(self.wait()['phase'], 'online')
            login.assert_not_called()

    def test_explicit_probe_toggle(self):
        self.connect()
        with patch('collector.deco.measure_client') as ping:
            self.service.handle({'action':'deco-probes', 'enabled':True})
            self.assertTrue(self.wait()['probes'])
            self.assertTrue(json.loads(self.path.read_text())['lanProbe'])
            self.service.handle({'action':'deco-probes', 'enabled':False})
            self.assertFalse(self.wait()['probes'])
            self.assertNotIn('lanProbe',json.loads(self.path.read_text()))
            ping.assert_not_called()

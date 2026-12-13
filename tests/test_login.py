import base64
import hashlib
import json
import re
import unittest

from luci.standalone import snapshot_page

try:
    from cryptography.exceptions import InvalidTag
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
except ImportError:
    AESGCM = None


@unittest.skipIf(AESGCM is None, 'Install cryptography for private exports')
class SnapshotLogin(unittest.TestCase):
    def test_sealed_snapshot(self):
        key = 'generated-test-key'
        data = [{'name': 'private-device-123'}, [], 'sample-time']
        page = snapshot_page('', data, key)
        self.assertIn('data-mode="snapshot"', page)
        self.assertIn("form-action 'none'", page)
        self.assertNotIn(key, page)
        self.assertNotIn('private-device-123', page)
        self.assertNotIn('id="guest"', page)
        self.assertNotEqual(page, snapshot_page('', data, key))
        payload = json.loads(re.search(r'const payload=(\{.*?\});', page)[1])
        salt, iv, ciphertext = (base64.b64decode(payload[k]) for k in ('salt', 'iv', 'data'))

        def decrypt(password):
            derived = hashlib.pbkdf2_hmac('sha256', password.encode(), salt, 600000, 32)
            return json.loads(AESGCM(derived).decrypt(iv, ciphertext, None))

        self.assertEqual(decrypt(key), data)
        with self.assertRaises(InvalidTag):
            decrypt('wrong-key')
        with self.assertRaises(ValueError):
            snapshot_page('', data, '  ')

"""Build standalone Orbit entry points without embedding credentials."""
import base64
import hashlib
import json
import os
import re
from pathlib import Path

SHELL = Path(__file__).with_name('shell.html').read_text()


def router_login():
    # No snapshot, sample data or dashboard code on the public router page.
    page = re.sub(r'<main hidden>.*?</main>', '', SHELL, flags=re.S)
    return (page.replace('data-mode="demo"', 'data-mode="router"')
            .replace("form-action 'none'", "form-action 'self'")
            .replace('/* panel */', '').replace('/* boot */', ''))


def snapshot_page(panel, data, key, *, demo_link=False):
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    key = key.strip()
    if not key:
        raise ValueError('A snapshot key is required')
    salt, iv = os.urandom(16), os.urandom(12)
    derived = hashlib.pbkdf2_hmac('sha256', key.encode(), salt, 600000, 32)
    ciphertext = AESGCM(derived).encrypt(iv, json.dumps(data).encode(), None)
    payload = {k:base64.b64encode(v).decode('ascii') for k,v in
               [('salt',salt),('iv',iv),('data',ciphertext)]}
    boot = """const [state,frames,stamp]=snapshot;
    const show=orbitPanel(document.getElementById('host'),null,'WAN snapshot · '+stamp);
    for(const [time,devices,reading] of frames)
        show({...state,devices,latency:{...reading,source:'mac'}},time);"""
    return (SHELL.replace('data-mode="demo"', 'data-mode="snapshot"')
            .replace('/* panel */', panel).replace('/* boot */', boot)
            .replace('<!-- guest -->','<a id="guest" href="./index.html#demo"></a>' if demo_link else '')
            .replace('const payload=null;', 'const payload='+json.dumps(payload)+';'))

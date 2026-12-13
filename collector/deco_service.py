"""Orbit's local Deco session. Only LuCI talks to the private Unix socket."""
import argparse
import ipaddress
import json
import os
from pathlib import Path
import socketserver
import ssl
import stat
import threading
import time
from urllib.parse import urlsplit
import urllib.request

if __package__:
    from .deco import Refused, collect, lan_network, measure_client, reboot_one, write_snapshot
else:
    from deco import Refused, collect, lan_network, measure_client, reboot_one, write_snapshot


def login(host, certificate, password):
    from tplink_deco_api import DecoClient

    # Only trust the configured controller. Ignore proxy settings and refuse redirects.
    class Direct(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, *args, **kwargs):
            return None

    context = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
    context.check_hostname = False
    context.verify_flags |= ssl.VERIFY_X509_PARTIAL_CHAIN
    context.load_verify_locations(cafile=certificate)
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), Direct,
                                         urllib.request.HTTPSHandler(context=context))
    client = DecoClient(host, 'admin', password, timeout=8)
    # The SDK uses urlopen(context=...), which constructs a separate opener.
    # Keep transport fixed to the configured IP, certificate and port.
    transport = client._transport

    def post(url, data):
        dest = urlsplit(url)
        if dest.scheme != 'https' or dest.netloc != host:
            raise Refused('Unexpected controller address.')
        headers = {'Content-Type': 'application/json'}
        if transport._cookie:
            headers['Cookie'] = transport._cookie
        req = urllib.request.Request(url, data=data, headers=headers)
        # A busy satellite can take over ten seconds to enumerate all clients.
        timeout = 25 if dest.query == 'form=client_list' else 10
        with opener.open(req, timeout=timeout) as response:
            transport._capture_cookie(response)
            return json.loads(response.read(2**20))
    transport._post = post
    try:
        client.login()
    finally:
        client._password = ''
    return client


class Service:
    def __init__(self, host, cert, network, path, allow_reboot=False):
        self.host, self.cert, self.network, self.path = host, cert, network, path
        self.allow_reboot = allow_reboot
        self.client = self.snapshot = None
        self.lock = threading.Lock()
        self.due = self.cooldown = 0
        self.probes = False
        self.phase = 'disconnected'

    def status(self):
        return dict(phase=self.phase, connected=self.client is not None,
                    probes=self.probes, reboot=self.allow_reboot,
                    captured=(self.snapshot or {}).get('captured'),
                    retry=max(0, int(self.cooldown-time.monotonic())))

    def sweep(self, password=None):
        try:
            if password is not None:
                self.client = login(self.host, self.cert, password)
                del password
            snap = collect(self.client, self.host, self.network if self.probes else None)
            mains = [n for n in snap['details'].values() if n['main']]
            if len(mains) != 1 or mains[0]['ip'] != self.host:
                raise Refused('Check the main Deco address.')
            snap.update(rebootEnabled=self.allow_reboot, managed=True)
            write_snapshot(self.path, snap)
            self.snapshot = snap
            self.phase = 'online'
        except TimeoutError:
            # A read timeout need not invalidate the already authenticated session.
            self.phase = 'delayed' if self.client else 'failed'
        except Exception:
            # Never log SDK exceptions, which can include the controller token.
            self.client = self.snapshot = None
            self.phase = 'failed'
        finally:
            self.due = time.monotonic()+60
            self.lock.release()

    def schedule(self, password=None):
        self.phase = 'connecting' if password is not None else 'refreshing'
        threading.Thread(target=self.sweep, args=(password,), daemon=True).start()
        return self.status()

    def tick(self):
        if self.client and time.monotonic() >= self.due and self.lock.acquire(False):
            self.schedule()

    def handle(self, req):
        action = req.get('action')
        if action == 'deco-status':
            return self.status()
        if not self.lock.acquire(False):
            raise Refused('Deco is busy. Wait for the current refresh.')
        queued = False
        try:
            if action == 'deco-connect':
                secret = req.pop('password', None)
                if self.client or not isinstance(secret, str) or not 1 <= len(secret) <= 256:
                    raise Refused('Check the Deco connection and password.')
                result = self.schedule(secret)
                queued = True
                return result
            if action == 'deco-disconnect':
                self.path.unlink(missing_ok=True)
                self.client = self.snapshot = None
                self.phase = 'disconnected'
                self.probes = False
                return self.status()
            if not self.client:
                raise Refused('Connect the main Deco first.')
            if action in ('deco-refresh', 'deco-probes'):
                if action == 'deco-probes':
                    if not isinstance(req.get('enabled'), bool):
                        raise Refused('Invalid probe setting.')
                    self.probes = req['enabled']
                result = self.schedule()
                queued = True
                return result
            if not self.snapshot:
                raise Refused('Wait for a fresh Deco reading.')
            if action == 'deco-ping':
                nodes = [v for v in self.snapshot['details'].values() if v['mac'] == req.get('mac')]
                if len(nodes) != 1 or not 0 <= time.time()-self.snapshot['captured'] <= 180:
                    raise Refused('Wait for a fresh Deco reading.')
                addr = ipaddress.IPv4Address(nodes[0]['ip'])
                if addr not in self.network or addr in (self.network.network_address, self.network.broadcast_address):
                    raise Refused('Node outside the configured LAN.')
                return measure_client(addr)
            if action == 'deco-reboot' and self.allow_reboot:
                if time.monotonic() < self.cooldown:
                    raise Refused('Wait for the previous satellite to reconnect before trying again.')
                self.cooldown = time.monotonic()+180
                try:
                    return reboot_one(self.client, self.snapshot, req)
                except Refused:
                    self.cooldown = 0
                    raise
                finally:
                    self.due = time.monotonic()+10
            raise Refused('Deco action unavailable.')
        finally:
            if not queued:
                self.lock.release()


def serve(service):
    directory = Path('/tmp/orbit-deco')
    directory.mkdir(mode=0o700, exist_ok=True)
    meta = directory.lstat()
    if not stat.S_ISDIR(meta.st_mode) or meta.st_uid != 0 or meta.st_mode & 0o077:
        raise SystemExit('Private root-owned socket directory required')
    address = directory/'service.sock'
    import fcntl
    with (directory/'service.lock').open('a') as guard:
        fcntl.flock(guard, fcntl.LOCK_EX | fcntl.LOCK_NB)
        if address.is_socket():
            import socket
            with socket.socket(socket.AF_UNIX) as check:
                if check.connect_ex(str(address)) == 0:
                    raise SystemExit('Deco service is already running')
            address.unlink()

        class Handler(socketserver.StreamRequestHandler):
            def handle(self):
                self.connection.settimeout(4)
                try:
                    state = service.handle(json.loads(self.rfile.readline(4096)))
                    reply = {'state': state}
                except Refused as exc:
                    reply = {'error': str(exc)}
                except Exception:
                    reply = {'error': 'Request unconfirmed. Check the Deco portal before retrying.'}
                self.wfile.write((json.dumps(reply)+'\n').encode())

        with socketserver.UnixStreamServer(str(address), Handler) as server:
            server.timeout = 1
            while True:
                server.handle_request()
                service.tick()


if __name__ == '__main__':
    os.umask(0o077)
    parser = argparse.ArgumentParser()
    parser.add_argument('host', type=ipaddress.IPv4Address)
    parser.add_argument('certificate')
    parser.add_argument('lan', type=lan_network)
    parser.add_argument('--enable-reboot', action='store_true')
    args = parser.parse_args()
    if args.host not in args.lan or args.host in (args.lan.network_address, args.lan.broadcast_address):
        parser.error('Controller must be on the private LAN')
    serve(Service(str(args.host), args.certificate, args.lan, Path('/tmp/orbit-clients.json'), args.enable_reboot))

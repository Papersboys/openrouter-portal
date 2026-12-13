"""Deco telemetry collector with an optional, separately enabled satellite reboot socket."""
import argparse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
import subprocess
import sys
import base64
import getpass
import ipaddress
import json
import os
import re
import socketserver
import stat
import ssl
import tempfile
import time
from pathlib import Path


def mac(value):
    return str(value or '').replace('-', ':').upper()


def normalize(nodes, clients, groups, captured):
    # Some Decos include every offline client in every room's response.
    owners = {}
    for key, group in groups.items():
        for row in group:
            if row.get('online') is True and row.get('mac'):
                owners.setdefault(mac(row['mac']), set()).add(key)
    def speed(value):
        return value if type(value) in (int,float) and 0 <= value < 1e10 else None
    def entry(row):
        online = row.get('online') is True
        matches = owners.get(mac(row.get('mac')), set()) if online else set()
        node = nodes[next(iter(matches))] if len(matches)==1 else None
        name = decode_text(row.get('name'))
        return dict(name=name.strip() or 'Unnamed device', mac=mac(row.get('mac')),
                    ip=row.get('ip') or '', online=online, node=node,
                    conflict=len(matches)>1, band=row.get('connection_type') if online else None,
                    down=speed(row.get('down_speed')) if online else None,
                    up=speed(row.get('up_speed')) if online else None)
    return dict(captured=captured, nodes=list(nodes.values()), clients=[entry(row) for row in clients])


def decode_text(value):
    try:
        return base64.b64decode(value or '', validate=True).decode().strip()
    except (ValueError, TypeError):
        return ''


def read(client, area, form, node=None):
    payload={'operation':'read'}
    if node is not None:
        payload['params']={'device_mac':node}
    return client.request('admin/'+area,form,payload)


def inventory(client):
    devices=read(client,'device','device_list')['device_list']
    names={mac(d['mac']):decode_text(d.get('custom_nickname')) or d.get('nickname') or mac(d['mac'])
           for d in devices}
    if len(names)!=len(devices) or '' in names:
        raise ValueError('Ambiguous Deco identifiers')
    if len(set(names.values()))!=len(names):
        names={key:name+' '+key for key,name in names.items()}
    # Only resolve parent references within this controller. Never export vendor IDs.
    ids={d['device_id']:names[mac(d['mac'])] for d in devices if d.get('device_id')}
    details={}
    for d in devices:
        key=mac(d['mac'])
        name=names[key]
        bands=d.get('connection_type') or []
        if isinstance(bands,str):
            bands=[bands]
        signal=d.get('signal_level') or {}
        parent=ids.get(d.get('parent_device_id'))
        details[name]=dict(model=d.get('device_model'),role=d.get('role'),main=d.get('role')=='master',
            mac=key,ip=d.get('device_ip'),hardware=d.get('hardware_ver'),firmware=d.get('software_ver'),
            status=d.get('group_status'),internet=d.get('inet_status'),
            parent=parent if parent!=name else None,bands=[b for b in bands if isinstance(b,str)],
            signal={b:str(signal[b]) for b in ('band2_4','band5','band6') if b in signal})
    return names,details


def radios(raw):
    rows=[]
    for band in ('band2_4','band5_1','band5_2','band6','iot','mlo'):
        obj=raw.get(band)
        if not isinstance(obj,dict):
            continue
        for network in ('host','guest'):
            settings=obj.get(network)
            if not isinstance(settings,dict) or not settings:
                continue
            # The raw response can include Wi-Fi keys. Allowlist display fields only.
            enabled=settings.get('enable')
            rows.append(dict(band=band,guest=network=='guest',ssid=decode_text(settings.get('ssid')),
                enabled=enabled if isinstance(enabled,bool) else None,
                channel=settings.get('channel'),width=settings.get('channel_width')))
    return rows


def system_info(client):
    def load():
        row=read(client,'network','performance')
        return {k:round(row[k]*100,1) for k in ('cpu_usage','mem_usage')
                if type(row.get(k)) in (float,int) and 0<=row[k]<=1}
    def clock():
        t=read(client,'device','timesetting','default')
        return {k:t.get(k) for k in ('date','time','timezone','tz_region')}
    def internet():
        v=read(client,'network','internet')
        return dict(link=v.get('link_status'),ipv4=v.get('ipv4',{}).get('inet_status'),
                    ipv6=v.get('ipv6',{}).get('inet_status'))
    result={}
    for key,fetch in [
        ('mode',lambda:read(client,'device','mode').get('sysmode')),
        ('load',load),('radios',lambda:radios(read(client,'wireless','wlan'))),
        ('internet',internet),('clock',clock),
        ('logs',lambda:[v.name for v in client.get_log_types() if v.name])]:
        try:
            result[key]=fetch()
        except Exception:
            # Unsupported endpoints vary across firmware. Never log raw SDK responses.
            result[key]=None
    return result


def lan_network(value):
    net=ipaddress.IPv4Network(value)
    if not any(net.subnet_of(ipaddress.IPv4Network(block)) for block in
               ('10.0.0.0/8','172.16.0.0/12','192.168.0.0/16')):
        raise ValueError('Expected a private LAN subnet')
    return net


def measure_client(ip):
    wait='1000' if sys.platform=='darwin' else '1'
    try:
        probe=subprocess.run(['ping','-n','-c','1','-W',wait,str(ip)],timeout=2,
                             capture_output=True, env=dict(os.environ,LC_ALL='C'))
    except subprocess.TimeoutExpired:
        return {'pingTimeout':True}
    except OSError:
        return {}
    match=re.search(rb'time=([0-9]+(?:[.][0-9]+)?) *ms',probe.stdout)
    if match and probe.returncode==0:
        return {'lanMs':float(match[1])}
    return {'pingTimeout':True} if b'100% packet loss' in probe.stdout else {}


def client_latency(snapshot,network):
    # Only online Deco records with a unique unicast address in the selected LAN.
    online=[c for c in snapshot['clients'] if c['online'] and isinstance(c.get('ip'),str)]
    counts=Counter(c['ip'] for c in online)
    targets=[]
    for c in online:
        try:
            addr=ipaddress.IPv4Address(c['ip'])
        except ValueError:
            continue
        if (counts[c['ip']]==1 and addr in network and
                addr not in (network.network_address,network.broadcast_address)):
            targets.append((c,addr))
    if targets:
        with ThreadPoolExecutor(max_workers=4) as pool:
            for (client,_),reading in zip(targets,pool.map(measure_client,(addr for _,addr in targets))):
                client.update(reading)
    snapshot['lanProbe']=True


def collect(client,host=None,network=None):
    nodes,details=inventory(client)
    def clients(node):
        return read(client,'client','client_list',node)['client_list']
    groups={node:clients(node) for node in nodes}
    result=normalize(nodes,clients('default'),groups,int(time.time()))
    if network is not None:
        client_latency(result,network)
    result.update(details=details,system=system_info(client),controller=host)
    return result


def write_snapshot(path, data):
    with tempfile.NamedTemporaryFile('w',dir=path.parent,delete=False) as fp:
        json.dump(data,fp,allow_nan=False)
    os.replace(fp.name,path)


class Refused(Exception):
    pass


def reboot_one(client, snapshot, req, now=time.time):
    """Only a fresh review of one identified satellite permits a single request."""
    key=req.get('mac')
    if (not snapshot.get('rebootEnabled') or req.get('action')!='deco-reboot'
            or not isinstance(key,str) or not re.fullmatch(r'(?:[A-F0-9]{2}:){5}[A-F0-9]{2}',key)):
        raise Refused('Satellite reboot is unavailable.')
    if req.get('captured')!=snapshot['captured'] or not 0<=now()-snapshot['captured']<=180:
        raise Refused('Snapshot changed or expired. Review the satellite again.')
    names,details=inventory(client)
    room=names.get(key)
    node=details.get(room,{})
    if (node.get('role')!='slave' or node.get('status')!='connected' or not node.get('ip')
            or node['ip']==snapshot.get('controller') or node.get('ip')!=req.get('ip')
            or len([d for d in details.values() if d['main']])!=1
            or node!=snapshot['details'].get(room)
            or any(d['parent']==room for d in details.values())):
        raise Refused('Only an unchanged, connected satellite without known child nodes can restart.')
    current=read(client,'client','client_list',key)['client_list']
    attached=[c for c in current if c.get('online') is True]
    expected={c['mac'] for c in snapshot['clients'] if c['online'] and c['node']==room}
    try:
        peer=ipaddress.IPv4Address(req.get('peer'))
    except (ValueError,TypeError):
        raise Refused('Use a direct LAN IPv4 connection to review the satellite.') from None
    if (not peer.is_private or peer.is_loopback or req['peer']==node['ip']
            or any(not c.get('ip') or c['ip']==req['peer'] for c in attached)
            or {mac(c.get('mac')) for c in attached}!=expected
            or len(expected)!=req.get('count') or now()-snapshot['captured']>180):
        raise Refused('Clients changed or this device uses the satellite. Review from another connection.')
    client.request('admin/device','system',{'operation':'reboot','params':{'mac_list':[{'mac':key}]}})
    return {'accepted':True}


def serve_reboots(client, path, host, network=None):
    """Serialize requests with collection. Never retry a potentially accepted request."""
    folder=Path('/tmp/orbit-deco')
    folder.mkdir(mode=0o700,exist_ok=True)
    info=folder.lstat()
    if not stat.S_ISDIR(info.st_mode) or info.st_uid!=0 or info.st_mode&0o077:
        raise SystemExit('Expected a private directory owned by root')
    address=folder/'service.sock'

    class Handler(socketserver.StreamRequestHandler):
        def handle(self):
            self.connection.settimeout(5)
            previous=self.server.next_allowed
            try:
                req=json.loads(self.rfile.readline(2048))
                if time.monotonic()<self.server.next_allowed:
                    raise Refused('Wait for the previous satellite to reconnect before trying again.')
                self.server.next_allowed=time.monotonic()+180
                response={'state':reboot_one(client,self.server.snap,req)}
            except Refused as exc:
                self.server.next_allowed=previous
                response={'error':str(exc)}
            except Exception:
                response={'error':'Request unconfirmed. Check the Deco portal before retrying.'}
            self.wfile.write((json.dumps(response)+'\n').encode())

    with socketserver.UnixStreamServer(str(address),Handler) as server:
        server.next_allowed=0
        try:
            while True:
                server.snap=collect(client,host,network)
                server.snap['rebootEnabled']=True
                write_snapshot(path,server.snap)
                deadline=time.monotonic()+60
                while time.monotonic()<deadline:
                    server.timeout=max(0,deadline-time.monotonic())
                    server.handle_request()
        finally:
            address.unlink(missing_ok=True)
            if hasattr(server,'snap'):
                server.snap['rebootEnabled']=False
                write_snapshot(path,server.snap)


if __name__=='__main__':
    from tplink_deco_api import DecoClient
    parser=argparse.ArgumentParser()
    parser.add_argument('host',type=ipaddress.IPv4Address)
    parser.add_argument('--certificate',required=True,help='Verified local Deco leaf certificate (PEM)')
    parser.add_argument('--output',type=Path,default=Path('/tmp/orbit-clients.json'))
    parser.add_argument('--repeat',action='store_true')
    parser.add_argument('--enable-reboot',action='store_true',help='Accept reviewed single satellite reboots in repeat mode')
    parser.add_argument('--ping-lan',type=lan_network,metavar='CIDR',
                        help='Measure local RTT to online Deco clients in this private subnet')
    args=parser.parse_args()
    if args.enable_reboot and not args.repeat:
        parser.error('--enable-reboot requires --repeat')
    if not args.host.is_private or args.host.is_loopback or args.host.is_link_local:
        parser.error('Use the private LAN address of the main Deco')
    os.environ['no_proxy']=str(args.host)
    # The SDK defaults to unverified TLS. Trust only the supplied controller certificate.
    ctx=ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
    ctx.check_hostname=False
    ctx.verify_flags |= ssl.VERIFY_X509_PARTIAL_CHAIN
    ctx.load_verify_locations(cafile=args.certificate)
    deco=DecoClient(str(args.host),'admin',getpass.getpass('Deco owner password: '))
    deco._transport._ssl_ctx=ctx
    with deco:
        if args.enable_reboot:
            serve_reboots(deco,args.output,str(args.host),args.ping_lan)
        while not args.enable_reboot:
            snap=collect(deco,str(args.host),args.ping_lan)
            write_snapshot(args.output,snap)
            print('Captured',len(snap['clients']),'client records',flush=True)
            if not args.repeat:break
            time.sleep(60)

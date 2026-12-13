"""Read-only Deco snapshot collector. Only the normalized device list is exported."""
import argparse
import getpass
import ipaddress
import json
import os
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
        import base64
        online = row.get('online') is True
        matches = owners.get(mac(row.get('mac')), set()) if online else set()
        node = nodes[next(iter(matches))] if len(matches)==1 else None
        try:
            name = base64.b64decode(row.get('name') or '', validate=True).decode()
        except (ValueError, TypeError):
            name = ''
        return dict(name=name.strip() or 'Unnamed device', mac=mac(row.get('mac')),
                    ip=row.get('ip') or '', online=online, node=node,
                    conflict=len(matches)>1, band=row.get('connection_type') if online else None,
                    down=speed(row.get('down_speed')) if online else None,
                    up=speed(row.get('up_speed')) if online else None)
    return dict(captured=captured, nodes=list(nodes.values()), clients=[entry(row) for row in clients])


def collect(client):
    devices=list(client.get_device_list())
    nodes={d.mac:d.custom_nickname or d.nickname or d.mac for d in devices}
    if len(set(nodes.values()))!=len(nodes):
        nodes={mac:name+' '+mac[-5:] for mac,name in nodes.items()}
    def read(node):
        return client.request('admin/client','client_list',
            {'operation':'read','params':{'device_mac':node}})['client_list']
    groups={node:read(node) for node in nodes}
    clients=read('default')
    result=normalize(nodes,clients,groups,int(time.time()))
    result['details']={nodes[d.mac]:dict(model=getattr(d,'device_model',''),main=getattr(d,'role','')=='master') for d in devices}
    return result


def write_snapshot(path, data):
    with tempfile.NamedTemporaryFile('w',dir=path.parent,delete=False) as fp:
        json.dump(data,fp,allow_nan=False)
    os.replace(fp.name,path)


if __name__=='__main__':
    from tplink_deco_api import DecoClient
    parser=argparse.ArgumentParser()
    parser.add_argument('host',type=ipaddress.IPv4Address)
    parser.add_argument('--certificate',required=True,help='Verified local Deco leaf certificate (PEM)')
    parser.add_argument('--output',type=Path,default=Path('/tmp/orbit-clients.json'))
    parser.add_argument('--repeat',action='store_true')
    args=parser.parse_args()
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
        while True:
            snap=collect(deco)
            write_snapshot(args.output,snap)
            print('Captured',len(snap['clients']),'client records',flush=True)
            if not args.repeat:break
            time.sleep(60)

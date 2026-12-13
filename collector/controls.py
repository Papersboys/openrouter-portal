"""Optional on-router Orbit control service. Foreground, local socket, no saved password."""
import argparse
import getpass
import hashlib
import http.client
import ipaddress
import json
import os
import re
import socketserver
import stat
import time

if __package__:
    from .vpn import Vpn, VpnError
    from .boost import Boost, BoostError, Cake
else:
    from vpn import Vpn, VpnError
    from boost import Boost, BoostError, Cake

SOCKET = '/tmp/orbit-control/service.sock'
HOST = '127.0.0.1'


class Denied(Exception):
    pass


def rpc(method, params):
    conn = http.client.HTTPConnection(HOST, timeout=8)
    try:
        body = json.dumps(dict(jsonrpc='2.0', id=1, method=method, params=params))
        conn.request('POST', '/rpc', body, {'Content-Type':'application/json'})
        r = conn.getresponse()
        if r.status != 200:
            raise Denied('Router API unavailable.')
        msg = json.load(r)
        if 'error' in msg or 'result' not in msg:
            raise Denied('Router rejected the request. Refresh before trying again.')
        return msg['result']
    finally:
        conn.close()


def login(password):
    from passlib.hash import md5_crypt
    c = rpc('challenge', {'username':'root'})
    if str(c['alg'])!='1' or c['hash-method']!='sha256':
        raise Denied('Unsupported GL.iNet authentication method.')
    digest = md5_crypt.using(salt=c['salt']).hash(password)
    proof = hashlib.sha256(('root:'+digest+':'+c['nonce']).encode()).hexdigest()
    return rpc('login', {'username':'root','hash':proof})['sid']


def policy(call, mac, peer):
    clients = call('clients','get_list',{})['clients']
    matches = [x for x in clients if x['mac'].upper()==mac]
    if len(matches)!=1:
        raise Denied('No unique match in the Flint client list.')
    client = matches[0]
    access = call('black_white_list','get_config',{})
    if access.get('mode')!='black':
        raise Denied('Requires blocklist mode. Orbit will not change the global policy.')
    blocked = mac in [v.upper() for v in access.get('black_mac',[])]
    if not blocked and client.get('blocked'):
        raise Denied('Another policy blocks this device. Check GL.iNet access controls.')
    addr = client.get('ip','')
    infra = any(re.match(r'^(deco|eero|gl-mt6000)([-_ .]|$)',str(client.get(k,'')),re.I) for k in ('name','alias'))
    admin = [x for x in clients if x.get('ip')==peer and x.get('online')]
    safe = (len(admin)==1 and admin[0]['mac'].upper()!=mac and client.get('online') is True
            and bool(addr) and addr!=peer and not infra and not client.get('remote')
            and sum(x.get('ip')==addr and x.get('online') is True for x in clients)==1)
    return dict(blocked=blocked,down=client['limit_rx'],up=client['limit_tx'],ip=addr,
                safe=bool(safe), accelerated=call('system','get_status',{})['system'].get('netnat_enabled') is not False)


def handle(call, req, sleep=time.sleep):
    mac = req.get('mac','').upper()
    if not re.fullmatch(r'(?:[0-9A-F]{2}:){5}[0-9A-F]{2}',mac):
        raise Denied('Invalid device identifier.')
    peer = str(ipaddress.ip_address(req['peer']))
    action = req['action']
    old = policy(call,mac,peer)
    if action=='inspect':
        return old
    if req.get('expected')!=old:
        raise Denied('Device state changed. Reopen controls to review the new state.')
    if action in ('pause','limit') and (not old['safe'] or req.get('ip')!=old['ip']):
        raise Denied('Cannot verify a separate, online client with the same IP. Check the router list.')
    if action in ('pause','resume'):
        desired = action=='pause'
        if old['blocked']==desired:
            return old
        call('black_white_list','set_single_mac',dict(mode='black',operate='add' if desired else 'del',mac=mac))
        def verified(v):
            return v['blocked']==desired
    elif action in ('limit','clear'):
        d,u = (req.get('down'),req.get('up')) if action=='limit' else (0,0)
        if any(type(x)!=int or not 0<=x<=1073741824 for x in (d,u)) or (action=='limit' and not (d or u)):
            raise Denied('Invalid rate. Use Clear limits to remove both caps.')
        if action=='limit':
            if old['accelerated']:
                raise Denied('Speed limits require network acceleration to be off.')
            call('qos','set_speed_limit_rule',dict(mac=mac,download=d,upload=u))
        else:
            call('qos','remove_speed_limit_rule',dict(mac=mac))
        def verified(v):
            return (v['down'],v['up'])==(d,u)
    else:
        raise Denied('Unknown action.')
    for delay in (0.4,1,2):
        sleep(delay)
        actual = policy(call,mac,peer)
        if verified(actual):
            return actual
    raise Denied('Change not confirmed. Check GL.iNet Clients before retrying.')


def dispatch(call, req, boost, sleep=time.sleep):
    action=req.get('action')
    if action=='boost-status':
        return boost.describe()
    if action not in ('boost','unboost'):
        active=boost.current()
        if (action in ('limit','clear') and active
                and active['mac']==req.get('mac','').upper()):
            raise Denied('Undo boost before editing speed limits.')
        return handle(call,req,sleep)

    def read():
        return handle(call,dict(req,action='inspect'),sleep)

    def caps(state,down,up):
        return handle(call,dict(req,action='limit' if down or up else 'clear',
                      ip=state['ip'],expected=state,down=down,up=up),sleep)

    return boost.apply(req,read,caps)


class Handler(socketserver.StreamRequestHandler):
    def handle(self):
        self.connection.settimeout(8)
        try:
            req=json.loads(self.rfile.readline(4096))
            def call(service,method,args):
                return rpc('call',[self.server.sid,service,method,args])
            if req.get('action') in ('vpn-status','vpn-apply','vpn-device'):
                try:
                    result=dict(state=self.server.vpn.handle(req))
                except VpnError as exc:
                    result={'error':str(exc)}
                except Exception:
                    result={'error':'Check the VPN service and GL.iNet dashboard before retrying.'}
            else:
                result=dict(state=dispatch(call,req,self.server.boost))
        except (Denied,BoostError) as exc:
            result=dict(error=str(exc))
        except Exception:
            result=dict(error='Readback unavailable. Check GL.iNet Clients and the Orbit service.')
        self.wfile.write(json.dumps(result).encode()+b'\n')


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--boost-queues',nargs=2,metavar=('LAN','INGRESS_IFB'),
                        help='Enable priority on existing LAN CAKE diffserv4 queues')
    parser.add_argument('--vpn-writes',action='store_true',help='Allow reviewed WireGuard profile changes and failover')
    args=parser.parse_args()
    os.umask(0o077)
    folder=os.path.dirname(SOCKET)
    journal='/etc/orbit'
    for directory in (folder,journal):
        os.makedirs(directory,mode=0o700,exist_ok=True)
        info=os.lstat(directory)
        if not stat.S_ISDIR(info.st_mode) or info.st_uid!=0 or info.st_mode&0o077:
            raise SystemExit('Expected a private directory owned by root')
    with socketserver.UnixStreamServer(SOCKET,Handler) as server:
        try:
            server.boost=Boost(journal,Cake(*args.boost_queues) if args.boost_queues else None)
            server.sid=login(getpass.getpass('Flint admin password: '))
            print('Orbit controls ready. Stop with Ctrl+C. Restart after router session expiry.')
            try:
                server.vpn=Vpn(lambda service,method,args:rpc('call',[server.sid,service,method,args]),args.vpn_writes)
                server.timeout=1
                next_check=0
                while True:
                    server.handle_request()
                    now=time.monotonic()
                    if now>=next_check:
                        server.vpn.tick(now)
                        next_check=now+15
            except KeyboardInterrupt:
                pass
        finally:
            os.unlink(SOCKET)
            if hasattr(server,'sid'):
                rpc('logout',{'sid':server.sid})

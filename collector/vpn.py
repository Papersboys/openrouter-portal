"""Single GL.iNet WireGuard policy. Never return keys or endpoints to LuCI."""
import hashlib
import json
import re
import subprocess
import time


class VpnError(Exception):
    pass


def handshake(interface, public_key):
    def show(*args):
        return subprocess.run(['wg','show',*args],check=True,timeout=3,
                              capture_output=True,text=True).stdout.splitlines()
    try:
        if interface not in ' '.join(show('interfaces')).split():
            return 0
        for line in show(interface,'latest-handshakes'):
            key,stamp=line.split()
            if key==public_key:
                return int(stamp)
    except (ValueError,OSError,subprocess.SubprocessError):
        pass
    return None


def client_id(value):
    if not isinstance(value,str) or not re.fullmatch(r'(?:[0-9a-fA-F]{2}:){5}[0-9a-fA-F]{2}',value):
        raise VpnError('Invalid device identifier.')
    if int(value[:2],16)&1 or value=='00:00:00:00:00:00':
        raise VpnError('Invalid device identifier.')
    return value.upper()


class Vpn:
    def __init__(self,call,writable=False,probe=handshake):
        self.call=call
        self.writable=writable
        self.probe=probe
        self.plan=None
        self.event='Manual only'
        self.since=None

    def read(self):
        raw=self.call('vpn-client','get_tunnel',{})
        rules=raw['tunnels']
        defaults=raw['default_tunnels']
        if len(rules)!=1 or len(defaults)!=1:
            raise VpnError('Requires one WireGuard rule and one default route.')
        rule=rules[0]
        via=rule['via']
        if (via.get('type')!='wireguard' or via.get('via')!='wgclient1'
                or defaults[0]['via'].get('via')!='novpn'
                or rule['from']['type'] not in ('default','mac') or rule['to']['type']!='default'
                or raw.get('global_enabled') is not False):
            raise VpnError('Unsupported policy. Review the GL.iNet VPN Dashboard.')
        members=None
        if rule['from']['type']=='mac':
            members=sorted(client_id(v) for v in rule['from']['mac_list'])
            if not members or len(set(members))!=len(members) or len(members)>64:
                raise VpnError('Check the device list in the GL.iNet VPN Dashboard.')
        group=via['group_id']
        peers=self.call('wg-client','get_config_list',{'group_id':group})['peers']
        index={p['peer_id']:p for p in peers}
        peer=via['peer_id']
        if peer not in index or len(index)!=len(peers) or len(index)>12:
            raise VpnError('Check saved WireGuard profiles.')
        digest=hashlib.sha256(json.dumps([raw,peers],sort_keys=True).encode()).hexdigest()
        if self.plan and digest!=self.plan['revision']:
            self.stop('Configuration changed. Review again.')
        enabled=rule['enabled']
        stamp=self.probe('wgclient1',index[peer]['public_key']) if enabled else None
        age=int(time.time())-stamp if stamp else None
        health=('Disabled' if not enabled else 'Unknown' if stamp is None or age is not None and age<0
                else 'No handshake' if not stamp else 'Recent handshake' if age<=180 else 'Stale handshake')
        profiles=[dict(id=k,name=str(v.get('name') or '')[:48],
                       monitor=0<int(v.get('persistent_keepalive') or 0)<=60) for k,v in index.items()]
        return dict(members=members,revision=digest,tunnel=rule['tunnel_id'],group=group,profiles=profiles,
                    selected=peer,enabled=enabled,kill=rule['killswitch'],direct=defaults[0]['enabled'],
                    health=health,age=age,writable=self.writable,backup=(self.plan or {}).get('backup'),
                    delay=(self.plan or {}).get('delay',60),event=self.event)

    def stop(self,event):
        self.plan=None
        self.since=None
        self.event=event

    def change(self,state,profile,enabled):
        # Only fields used by the vendor's set_tunnel form. Never change routing scope or kill switch.
        patch={'tunnel_id':state['tunnel']}
        if profile!=state['selected']:
            patch['via']=dict(type='wireguard',group_id=state['group'],peer_id=profile)
        if enabled!=state['enabled']:
            patch['enabled']=enabled
        if len(patch)==1:
            return state
        self.call('vpn-client','set_tunnel',patch)
        after=self.read()
        if (after['selected']!=profile or after['enabled']!=enabled or any(
                after[k]!=state[k] for k in ('tunnel','group','profiles','kill','direct','members'))):
            raise VpnError('Change unconfirmed. Check the GL.iNet VPN Dashboard.')
        return after

    def device(self,state,req):
        mac=client_id(req.get('mac'))
        add=req.get('include')
        members=state['members']
        if not state['direct'] or (state['enabled'] and members is None):
            raise VpnError('Review the active network-wide policy in GL.iNet first.')
        active=set(members or []) if state['enabled'] else set()
        if type(add)!=bool or (mac in active)==add or (add and len(active)>=64):
            raise VpnError('Check the device list in the GL.iNet VPN Dashboard.')
        if add:
            clients=self.call('clients','get_list',{})['clients']
            matches=[c for c in clients if str(c.get('mac')).upper()==mac]
            if (len(matches)!=1 or matches[0].get('online') is not True or matches[0].get('remote')
                    or not req.get('ip') or matches[0].get('ip')!=req['ip']):
                raise VpnError('Verify this online device and its address in GL.iNet.')
            active.add(mac)
        else:
            active.remove(mac)
        # Never send an empty list. Some firmware treats an empty selector as all clients.
        plan=self.plan
        self.stop('Manual only')
        if not active:
            return self.change(state,state['selected'],False)
        target=sorted(active)
        if members!=target:
            self.call('vpn-client','set_tunnel',{'tunnel_id':state['tunnel'],
                      'from':{'type':'mac','mac_list':target}})
            check=self.read()
            if (check['members']!=target or any(check[k]!=state[k] for k in
                    ('tunnel','group','profiles','enabled','selected','kill','direct'))):
                raise VpnError('Change unconfirmed. Check the GL.iNet VPN Dashboard.')
            state=check
        # Set and verify the restricted source BEFORE enabling a dormant rule.
        after=self.change(state,state['selected'],True)
        if plan:
            self.plan=dict(plan,revision=after['revision'])
            self.event='Monitoring primary'
        return self.read()

    def handle(self,req):
        state=self.read()
        if req['action']=='vpn-status':
            return state
        if (req.get('action') not in ('vpn-apply','vpn-device') or not self.writable or req.get('confirm') is not True
                or req.get('revision')!=state['revision']):
            raise VpnError('VPN changes unavailable or outdated. Refresh first.')
        if req.get('previousBackup')!=state['backup'] or req.get('previousDelay')!=state['delay']:
            raise VpnError('VPN changes unavailable or outdated. Refresh first.')
        if req['action']=='vpn-device':
            return self.device(state,req)
        primary,backup,enabled,delay=(req.get(k) for k in ('primary','backup','enabled','delay'))
        valid={p['id']:p['monitor'] for p in state['profiles']}
        if (type(primary)!=int or primary not in valid or type(enabled)!=bool or delay not in (30,60,120)
                or backup is not None and (type(backup)!=int or backup==primary or not enabled
                    or not valid.get(backup) or not valid[primary])):
            raise VpnError('Choose distinct profiles with keepalive enabled.')
        self.stop('Manual only')
        current=self.change(state,primary,enabled)
        if backup is not None:
            self.plan=dict(revision=current['revision'],backup=backup,delay=delay)
            self.event='Monitoring primary'
        return self.read()

    def tick(self,now):
        if not self.plan:
            return
        try:
            state=self.read()
            if not self.plan:
                return
            if state['health'] not in ('No handshake','Stale handshake'):
                self.since=None
                self.event='Monitoring paused' if state['health']=='Unknown' else 'Monitoring primary'
                return
            if self.since is None:
                self.since=now
            self.event='Waiting for recovery'
            if now-self.since>=self.plan['delay']:
                target=self.plan['backup']
                self.stop('Switch unconfirmed')
                self.change(state,target,True)
                self.event='Backup selected. Check handshake.'
        except Exception:
            # A failed read is never evidence of a failed tunnel. Never retry an uncertain write.
            self.since=None
            if self.plan:
                self.event='Monitoring paused'

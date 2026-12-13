"""GL.iNet WireGuard policies. Never return keys or endpoints to LuCI."""
import hashlib
import json
import re
import subprocess
import time


class VpnError(Exception):
    pass


class PendingInterface(VpnError):
    """The router has enabled a WireGuard rule but has not named its interface."""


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

    def catalog(self,req):
        # Inventory is independent of the narrower set of editable tunnel layouts.
        # The config RPC includes secrets. Project only explicit display fields.
        configs=self.call('vpn-client','get_all_config_list',{})['configs']
        raw=self.call('vpn-client','get_tunnel',{})
        bindings={}
        for rule in raw.get('tunnels') or []:
            via=rule.get('via') or {}
            source=rule.get('from') or {}
            kind=via.get('type')
            key=(kind,via.get('group_id'),via.get('peer_id' if kind=='wireguard' else 'client_id'))
            if None in key or type(rule.get('tunnel_id'))!=int:
                continue
            policy=dict(tunnel=rule['tunnel_id'],name=str(rule.get('name') or '')[:64],
                        enabled=rule.get('enabled') is True,allDevices=source.get('type')=='default')
            if source.get('type')=='mac' and isinstance(source.get('mac_list'),list):
                policy['count']=len(source['mac_list'])
            bindings.setdefault(key,[]).append(policy)

        rows=[]
        for kind,field,id_field in [('wireguard','peers','peer_id'),('openvpn','clients','client_id')]:
            for group in configs.get(kind) or []:
                for profile in group.get(field) or []:
                    gid,pid=group['group_id'],profile[id_field]
                    if type(gid)!=int or type(pid)!=int:
                        raise VpnError('Check saved VPN profiles.')
                    rows.append(dict(protocol=kind,group=gid,groupName=str(group.get('group_name') or '')[:64],
                                     id=pid,name=str(profile.get('name') or '')[:96],
                                     policies=bindings.get((kind,gid,pid),[])))

        # Stay below the 24 KiB LuCI socket limit even for escaped Unicode.
        revision=hashlib.sha256(json.dumps(rows,sort_keys=True).encode()).hexdigest()
        offset=req.get('offset',0)
        if (type(offset)!=int or not 0<=offset<=len(rows)
                or offset and req.get('revision')!=revision):
            raise VpnError('VPN changes unavailable or outdated. Refresh first.')
        page=[]
        remaining=23000
        for row in rows[offset:]:
            remaining-=len(json.dumps(row))+2
            if remaining<0:
                if not page:
                    raise VpnError('Check saved VPN profiles.')
                break
            page.append(row)
        return dict(items=page,total=len(rows),revision=revision)

    def read(self,tunnel=None,previous_revision=None):
        # The control socket is serialized. Bound the wait and never replay a write.
        for delay in (0,0.2,0.4,0.6,0.8,1.0):
            if delay:
                time.sleep(delay)
            try:
                state=self._read(tunnel)
            except PendingInterface as exc:
                pending=exc
                continue
            if state['revision']!=previous_revision:
                return state
            pending=VpnError('Change unconfirmed. Check the GL.iNet VPN Dashboard.')
        raise pending

    def _read(self,tunnel):
        raw=self.call('vpn-client','get_tunnel',{})
        rules=raw['tunnels']
        defaults=raw['default_tunnels']
        unsupported='Unsupported policy. Review the GL.iNet VPN Dashboard.'
        if (not isinstance(rules,list) or len(rules)>5 or len(defaults)!=1 or raw.get('global_enabled') is not False
                or defaults[0]['via'].get('via')!='novpn'):
            raise VpnError(unsupported)
        if not rules:
            # Bootstrap only a truly empty policy list with an unambiguous WG group.
            configs=self.call('vpn-client','get_all_config_list',{})['configs']
            groups=[g['group_id'] for g in configs.get('wireguard') or [] if g.get('peers')]
            if tunnel is not None or len(groups)!=1 or type(groups[0])!=int:
                raise VpnError('Check saved WireGuard profiles.')
            group=groups[0]
        else:
            group=rules[0]['via'].get('group_id')
        policies=[]
        ids=set()
        waiting=False
        for rule in rules:
            via=rule['via']
            iface=via.get('via')
            # Flint releases the name on stop and may assign it after enable.
            unassigned=iface=='' or (rule.get('enabled') is True and iface is None)
            waiting=waiting or (rule.get('enabled') is True and unassigned)
            key=rule['tunnel_id']
            if (type(key)!=int or key in ids or type(rule['enabled'])!=bool
                    or via.get('type')!='wireguard' or via.get('group_id')!=group
                    or not (unassigned or isinstance(iface,str) and re.fullmatch(r'wgclient[1-5]',iface))
                    or rule['from']['type'] not in ('default','mac') or rule['to']['type']!='default'):
                raise VpnError(unsupported)
            ids.add(key)
            members=None
            if rule['from']['type']=='mac':
                members=sorted(client_id(v) for v in rule['from']['mac_list'])
                if not members or len(set(members))!=len(members) or len(members)>64:
                    raise VpnError('Check the device list in the GL.iNet VPN Dashboard.')
            policies.append(dict(tunnel=key,name=str(rule.get('name') or '')[:64],
                                 enabled=rule['enabled'],members=members,selected=via['peer_id'],
                                 kill=rule['killswitch']))
        if waiting:
            raise PendingInterface('Waiting for a WireGuard interface. Refresh status before making another change.')
        peers=self.call('wg-client','get_config_list',{'group_id':group})['peers']
        index={p['peer_id']:p for p in peers}
        if not peers or any(p['selected'] not in index for p in policies) or len(index)!=len(peers) or len(index)>12:
            raise VpnError('Check saved WireGuard profiles.')
        digest=hashlib.sha256(json.dumps([raw,peers],sort_keys=True).encode()).hexdigest()
        if self.plan and digest!=self.plan['revision']:
            self.stop('Configuration changed. Review again.')
        profiles=[dict(id=k,name=str(v.get('name') or '')[:48],
                       monitor=0<int(v.get('persistent_keepalive') or 0)<=60) for k,v in index.items()]
        if not rules:
            return dict(empty=True,policies=[],tunnel=None,group=group,profiles=profiles,
                        revision=digest,direct=defaults[0]['enabled'],writable=self.writable,
                        delay=60,backup=None)
        if tunnel is None:
            tunnel=next((p['tunnel'] for p in policies if p['enabled']),policies[0]['tunnel'])
        if type(tunnel)!=int or tunnel not in ids:
            raise VpnError('VPN changes unavailable or outdated. Refresh first.')
        rule=next(r for r in rules if r['tunnel_id']==tunnel)
        members=next(p['members'] for p in policies if p['tunnel']==tunnel)
        via=rule['via']
        peer=via['peer_id']
        enabled=rule['enabled']
        stamp=self.probe(via['via'],index[peer]['public_key']) if enabled else None
        age=int(time.time())-stamp if stamp else None
        health=('Disabled' if not enabled else 'Unknown' if stamp is None or age is not None and age<0
                else 'No handshake' if not stamp else 'Recent handshake' if age<=180 else 'Stale handshake')
        plan=self.plan or {}
        other=bool(plan and plan['tunnel']!=tunnel)
        return dict(policies=policies,members=members,revision=digest,tunnel=rule['tunnel_id'],group=group,profiles=profiles,
                    selected=peer,enabled=enabled,kill=rule['killswitch'],direct=defaults[0]['enabled'],
                    health=health,age=age,writable=self.writable and not other,deviceProfile=True,
                    backup=None if other else plan.get('backup'),delay=60 if other else plan.get('delay',60),
                    event='Manual only' if other else self.event,monitorElsewhere=other)

    def verify_client(self,mac,ip):
        clients=self.call('clients','get_list',{})['clients']
        matches=[c for c in clients if str(c.get('mac')).upper()==mac]
        if (len(matches)!=1 or matches[0].get('online') is not True or matches[0].get('remote')
                or not ip or matches[0].get('ip')!=ip):
            raise VpnError('Verify this online device and its address in GL.iNet.')

    def create(self,state,req):
        mac=client_id(req.get('mac'))
        name=req.get('name')
        profile=req.get('profile')
        policies=state['policies']
        if (not state['direct'] or self.plan or len(policies)>=5 or type(req.get('enabled'))!=bool
                or type(profile)!=int or profile not in {p['id'] for p in state['profiles']}):
            raise VpnError('Cannot create this policy. Check the profile, route and policy limit.')
        if (not isinstance(name,str) or not re.fullmatch(r'[A-Za-z0-9_一-鿿][A-Za-z0-9_ .一-鿿-]{0,47}',name)
                or len(name.encode())>64 or name!=name.strip()):
            raise VpnError('Use a short policy name with letters, numbers, spaces, dots, underscores or hyphens.')
        if any(p['name'].casefold()==name.casefold() or
               (p['selected']==profile and p['members']==[mac]) for p in policies):
            raise VpnError('A policy with this name or device and profile already exists.')
        if req['enabled']:
            # A new rule has no ID yet. Check every existing enabled policy.
            self.check_overlap(dict(state,tunnel=None),[mac])
        self.verify_client(mac,req.get('ip'))
        # Create once, disabled and scoped from the outset. Never retry an
        # ambiguous add or edit another rule on an unconfirmed response.
        payload={'name':name,'enabled':False,'killswitch':True,
                 'from':{'type':'mac','mac_list':[mac]},'to':{'type':'default'},
                 'via':{'type':'wireguard','group_id':state['group'],'peer_id':profile}}
        try:
            self.call('vpn-client','add_tunnel',payload)
            after=self.read(state['tunnel'])
            old_ids={p['tunnel'] for p in policies}
            added=[p for p in after['policies'] if p['tunnel'] not in old_ids]
            kept=[p for p in after['policies'] if p['tunnel'] in old_ids]
            if (kept==policies and len(added)==1 and after['direct']==state['direct']
                    and after['profiles']==state['profiles'] and added[0]['name']==name
                    and added[0]['members']==[mac] and added[0]['selected']==profile
                    and added[0]['enabled'] is False and added[0]['kill'] is True):
                created=self.read(added[0]['tunnel'])
                if created['revision']!=after['revision'] or created['group']!=state['group']:
                    raise VpnError('VPN changes unavailable or outdated. Refresh first.')
            else:
                raise VpnError('Unexpected policy readback.')
        except Exception as exc:
            raise VpnError('Creation unconfirmed. Refresh the policy list before retrying.') from exc
        if not req['enabled']:
            return created
        # Recheck identity and overlap before enabling only the verified new rule.
        try:
            return self.device(created,dict(req,include=True))
        except Exception as exc:
            raise VpnError('Policy saved. Activation unconfirmed. Refresh VPN status before retrying.') from exc

    @staticmethod
    def check_overlap(state,members):
        for p in state['policies']:
            if p['enabled'] and p['tunnel']!=state['tunnel'] and (
                    members is None or p['members'] is None or set(members).intersection(p['members'])):
                raise VpnError('Another active policy already covers this device. Check VPN policies first.')


    def stop(self,event):
        self.plan=None
        self.since=None
        self.event=event

    def change(self,state,profile,enabled):
        # Only fields used by the vendor's set_tunnel form. Never change routing scope or kill switch.
        if enabled:
            self.check_overlap(state,state['members'])
        patch={'tunnel_id':state['tunnel']}
        if profile!=state['selected']:
            patch['via']=dict(type='wireguard',group_id=state['group'],peer_id=profile)
        if enabled!=state['enabled']:
            patch['enabled']=enabled
        if len(patch)==1:
            return state
        self.call('vpn-client','set_tunnel',patch)
        after=self.read(state['tunnel'],previous_revision=state['revision'])
        if (after['selected']!=profile or after['enabled']!=enabled or any(
                after[k]!=state[k] for k in ('tunnel','group','profiles','kill','direct','members'))):
            raise VpnError('Change unconfirmed. Check the GL.iNet VPN Dashboard.')
        return after

    def device(self,state,req):
        mac=client_id(req.get('mac'))
        add=req.get('include')
        members=state['members']
        profile=req.get('profile',state['selected'])
        # One shared tunnel. Only the first device may choose a different
        # saved peer, and only while that tunnel is disabled.
        if (type(profile) is not int or profile not in {p['id'] for p in state['profiles']}
                or profile!=state['selected'] and (state['enabled'] or add is not True)):
            raise VpnError('Check saved WireGuard profiles.')
        if members and profile!=state['selected']:
            raise VpnError('Select the saved policy or create a new one for a different profile.')
        if not state['direct'] or (state['enabled'] and members is None):
            raise VpnError('Review the active network-wide policy in GL.iNet first.')
        active=set(members or []) if state['enabled'] else set()
        if type(add)!=bool or (mac in active)==add or (add and len(active)>=64):
            raise VpnError('Check the device list in the GL.iNet VPN Dashboard.')
        if add:
            self.verify_client(mac,req.get('ip'))
            if not state['enabled'] and members and members!=[mac]:
                raise VpnError('This policy has a different saved device list. Create a new policy instead.')
            self.check_overlap(state,active|{mac})
            active.add(mac)
        else:
            active.remove(mac)
        # Never send an empty list. Some firmware treats an empty selector as all clients.
        plan=self.plan
        self.stop('Manual only')
        if not active:
            return self.change(state,state['selected'],False)
        target=sorted(active)
        patch={'tunnel_id':state['tunnel']}
        if members!=target:
            patch['from']={'type':'mac','mac_list':target}
        if profile!=state['selected']:
            patch['via']=dict(type='wireguard',group_id=state['group'],peer_id=profile)
        if len(patch)>1:
            self.call('vpn-client','set_tunnel',patch)
            check=self.read(state['tunnel'],previous_revision=state['revision'])
            if (check['members']!=target or check['selected']!=profile or any(check[k]!=state[k] for k in
                    ('tunnel','group','profiles','enabled','kill','direct'))):
                raise VpnError('Change unconfirmed. Check the GL.iNet VPN Dashboard.')
            state=check
        # Set and verify the restricted source BEFORE enabling a dormant rule.
        after=self.change(state,state['selected'],True)
        if plan:
            self.plan=dict(plan,revision=after['revision'])
            self.event='Monitoring primary'
        return self.read(state['tunnel'])

    def handle(self,req):
        if req['action']=='vpn-catalog':
            return self.catalog(req)
        state=self.read(req.get('tunnel'))
        if req['action']=='vpn-status':
            return state
        if (req.get('action') not in ('vpn-apply','vpn-device','vpn-create') or not state['writable']
                or len(state['policies'])>1 and req.get('tunnel') is None or req.get('confirm') is not True
                or req.get('revision')!=state['revision']):
            raise VpnError('VPN changes unavailable or outdated. Refresh first.')
        if req.get('previousBackup')!=state['backup'] or req.get('previousDelay')!=state['delay']:
            raise VpnError('VPN changes unavailable or outdated. Refresh first.')
        if req['action']=='vpn-create':
            return self.create(state,req)
        if state.get('empty'):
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
            self.plan=dict(tunnel=current['tunnel'],revision=current['revision'],backup=backup,delay=delay)
            self.event='Monitoring primary'
        return self.read(state['tunnel'])

    def tick(self,now):
        if not self.plan:
            return
        try:
            state=self.read(self.plan['tunnel'])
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

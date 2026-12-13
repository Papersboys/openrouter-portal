"""One reversible device boost. The service serializes all policy changes."""
import json
import os
from pathlib import Path
import re
import subprocess


class BoostError(Exception):
    pass


def run_tc(*args):
    try:
        return subprocess.run(['tc', *args], text=True, capture_output=True,
                              check=True, timeout=3).stdout
    except (OSError, subprocess.SubprocessError) as exc:
        raise BoostError('Traffic control unavailable. Check tc, CAKE and the LAN queues.') from exc


class Cake:
    """Match the client MAC on both sides of an existing LAN SQM setup."""
    pref = '44501'
    handle = '0x4f5242'

    def __init__(self, lan, ingress, run=run_tc):
        if lan == ingress or not all(re.fullmatch(r'[a-zA-Z0-9][a-zA-Z0-9_.-]{0,14}', x)
                                     for x in (lan, ingress)):
            raise BoostError('Specify separate LAN and LAN ingress device names.')
        self.interfaces = [(lan, 'dst_mac'), (ingress, 'src_mac')]
        self.run = run

    def queues(self):
        result = []
        for dev, match in self.interfaces:
            text = self.run('qdisc', 'show', 'dev', dev)
            root = re.search(r'^qdisc cake ([a-fA-F0-9]+:) root (.*)$', text, re.M)
            if not root or 'diffserv4' not in root[2].split() or 'fwmark' in root[2].split():
                raise BoostError('Boost requires LAN and ingress CAKE queues in diffserv4 mode.')
            result.append([dev, match, root[1]])
        return result

    def status(self, queue, mac):
        dev, match, parent = queue
        text = self.run('filter', 'show', 'dev', dev, 'parent', parent, 'pref', self.pref)
        if not text.strip():
            return False
        tokens = text.lower().split()
        if (tokens.count('handle') != 1 or self.handle not in tokens or 'flower' not in tokens
                or not re.search(r'\b'+match+'\\s+'+re.escape(mac.lower())+r'(?:\s|$)', text.lower())
                or not re.search(r'\bskbedit\s+priority\s+'+parent+r'3\b', text)):
            raise BoostError('A traffic filter conflicts with Orbit. Existing filters were left in place.')
        return True

    def change(self, queue, mac, enable):
        dev, match, parent = queue
        if self.status(queue, mac) == enable:
            return
        args = ['filter', 'add' if enable else 'del', 'dev', dev, 'parent', parent,
                'protocol', 'all', 'pref', self.pref, 'handle', self.handle, 'flower']
        if enable:
            args.extend(['skip_hw', match, mac, 'action', 'skbedit', 'priority', parent+'3'])
        self.run(*args)
        if self.status(queue, mac) != enable:
            raise BoostError('Could not verify the priority filter. Check the LAN queues.')


class Boost:
    def __init__(self, folder, cake=None):
        self.path = Path(folder) / 'boost.json'
        self.cake = cake
        boot = Path('/proc/sys/kernel/random/boot_id')
        self.boot = boot.read_text().strip() if boot.exists() else None

    def current(self):
        if not self.path.exists():
            return None
        return json.loads(self.path.read_text())

    def save(self, entry):
        temp = self.path.with_suffix('.new')
        temp.write_text(json.dumps(entry))
        os.replace(temp, self.path)

    def describe(self):
        active = self.current()
        if not active:
            return {'active': None, 'configured': bool(self.cake)}
        mode = 'priority' if active['queues'] else 'uncapped'
        if active['queues'] and active['limits']:
            mode = 'both'
        pending = active['pending'] or active.get('boot') != self.boot
        if active['queues'] and not pending:
            try:
                pending = (not self.cake or self.cake.queues() != active['queues'] or
                           not all(self.cake.status(q, active['mac']) for q in active['queues']))
            except BoostError:
                pending = True
        return {'active': active['mac'], 'mode': mode, 'pending': pending,
                'configured': bool(self.cake)}

    def restore(self, entry, read, set_caps):
        # Only revert our own changes. Never overwrite a later manual rate change.
        # Kernel filters are volatile. Never delete a new boot's rules.
        if entry['queues'] and entry.get('boot') == self.boot:
            if not self.cake or self.cake.queues() != entry['queues']:
                raise BoostError('Original queues unavailable. Restore the LAN queue configuration first.')
            for q in reversed(entry['queues']):
                self.cake.change(q, entry['mac'], False)
        if entry['limits']:
            state = read()
            limits = [state['down'], state['up']]
            if limits == [0, 0]:
                if state['accelerated'] or not state['safe'] or state['ip'] != entry['ip']:
                    raise BoostError('Reconnect the same device and verify acceleration is off to restore its cap.')
                set_caps(state, *entry['limits'])
            elif limits != entry['limits']:
                self.path.unlink()
                raise BoostError('Boost ended. A newer speed limit was kept.')
        self.path.unlink()

    def apply(self, req, read, set_caps):
        mac = req['mac'].upper()
        entry = self.current()
        if req['action'] == 'unboost':
            if not entry or entry['mac'] != mac:
                raise BoostError('No matching boost. Refresh Devices.')
            entry['pending'] = True
            self.save(entry)
            self.restore(entry, read, set_caps)
            return self.describe()
        if entry:
            raise BoostError('Another boost is already active. Undo it first.')
        state = read()
        if not state['safe'] or not state['ip'] or state['ip'] != req.get('ip') or state['blocked']:
            raise BoostError('Choose a verified online client with internet access and a matching IP.')
        if state['accelerated']:
            raise BoostError('Boost requires network acceleration to be off. No settings changed.')
        limits = [state['down'], state['up']]
        if any(type(v) != int or not 0 <= v <= 1073741824 for v in limits):
            raise BoostError('Current limits cannot be safely restored.')
        queues = self.cake.queues() if self.cake else []
        if not queues and not any(limits):
            raise BoostError('Already uncapped. Enable LAN CAKE priority in the Orbit service to boost this device.')
        if any(self.cake.status(q, mac) for q in queues):
            raise BoostError('Priority filters already exist. Check the LAN queues.')
        entry = dict(mac=mac, ip=state['ip'], limits=limits if any(limits) else None,
                     queues=queues, pending=True, boot=self.boot)
        self.save(entry)
        try:
            for q in queues:
                self.cake.change(q, mac, True)
            if entry['limits']:
                set_caps(state, 0, 0)
            entry['pending'] = False
            self.save(entry)
        except Exception:
            try:
                self.restore(entry, read, set_caps)
            except Exception as exc:
                raise BoostError('Boost incomplete. Use Undo boost to retry cleanup and verify the router.') from exc
            raise
        return self.describe()

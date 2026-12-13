"""Build an architecture-independent opkg archive and synchronize the offline preview."""
import gzip, io, json, tarfile, hashlib
from pathlib import Path
from standalone import router_login

base=Path(__file__).resolve().parent
clients=(base/'controls.js').read_text()+(base/'devices.js').read_text()
panel=(base/'language.js').read_text()+(base/'performance.js').read_text()+(base/'map.js').read_text()+(base/'deco.js').read_text()+clients+(base/'overview.js').read_text()+(base/'vpn.js').read_text()+(base/'panel.js').read_text()
view=(base/'view.js').read_text().replace('const reads =',panel+'\nconst reads =',1)
preview=base.parent/'preview/index.html'
shell=(base/'shell.html').read_text()
preview.write_text(shell.replace('/* panel */',panel).replace('/* boot */',(base/'demo.js').read_text()))

preview.with_name('lab.html').write_text((base/'lab.html').read_text().replace('/* client table */',clients))

name='luci-app-orbit'
# LuCI's resource query string follows its own release. Give Orbit updates
# a distinct script URL even when the firmware version stays unchanged.
view_path='status/orbit_'+hashlib.sha256(view.encode()).hexdigest()[:12]
menu={'admin/status/orbit':dict(title='Orbit',order=9,action=dict(type='view',path=view_path),depends=dict(acl=[name]))}
acl={name:dict(description='Read Orbit network status',read=dict(
    ubus={'system':['board','info'],'network.interface':['dump'],'luci-rpc':['getNetworkDevices','getDHCPLeases'],'uci':['get'],'file':['read']},file={'/tmp/orbit-clients.json':['read']},
    uci=['sqm']))}
files={'www/orbit/index.html':router_login().encode(),
       'usr/lib/lua/luci/controller/orbit.lua':(base/'controller.lua').read_bytes(),
       'etc/init.d/orbit-control':(base/'orbit-control.init').read_bytes(),
       'etc/init.d/orbit-deco':(base/'orbit-deco.init').read_bytes(),
       'usr/share/orbit/deco_service.py':(base.parent/'collector/deco_service.py').read_bytes(),
       'usr/share/orbit/vpn.py':(base.parent/'collector/vpn.py').read_bytes(),
       'usr/share/orbit/boost.py':(base.parent/'collector/boost.py').read_bytes(),
       'usr/share/orbit/controls.py':(base.parent/'collector/controls.py').read_bytes(),
       'usr/share/orbit/deco.py':(base.parent/'collector/deco.py').read_bytes(),
       'www/luci-static/resources/view/'+view_path+'.js':view.encode(),
       'usr/share/luci/menu.d/'+name+'.json':json.dumps(menu).encode(),
       'usr/share/rpcd/acl.d/'+name+'.json':json.dumps(acl).encode()}

def archive(entries):
    buf=io.BytesIO()
    with tarfile.open(fileobj=buf,mode='w',format=tarfile.GNU_FORMAT) as tar:
        # opkg extracts entries in order and requires explicit parent directories.
        directories = {parent for path in entries for parent in Path(path).parents if parent != Path('.')}
        for parent in sorted(directories):
            directory = tarfile.TarInfo('./' + parent.as_posix())
            directory.type = tarfile.DIRTYPE
            directory.mode = 0o755
            tar.addfile(directory)
        for path,data in entries.items():
            entry=tarfile.TarInfo('./'+path)
            if path.startswith('etc/init.d/'):
                entry.mode = 0o755
            entry.size=len(data)
            tar.addfile(entry,io.BytesIO(data))
    return gzip.compress(buf.getvalue(),mtime=0)

control=f"""Package: {name}
Version: 0.19.0-13
Architecture: all
Depends: luci-base, rpcd-mod-luci
Maintainer: Papersboys
Section: luci
Installed-Size: {sum(map(len,files.values()))}
Description: Orbit devices, traffic and opt-in client controls for LuCI
"""
ipk=archive({'debian-binary':b'2.0\n','control.tar.gz':archive({'control':control.encode()}),'data.tar.gz':archive(files)})
dest=base.parent/'work'/f'{name}_0.19.0-13_all.ipk'
dest.parent.mkdir(exist_ok=True)
dest.write_bytes(ipk)
print(dest.name,len(ipk),hashlib.sha256(ipk).hexdigest())

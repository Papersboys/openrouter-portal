import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
const read=file=>readFileSync(file,'utf8');
const pkg=readFileSync('work/luci-app-orbit_0.3.0-1_all.ipk');
const extract=(input,name)=>execFileSync('tar',['-xzOf','-','./'+name],{input});
const files=extract(pkg,'data.tar.gz');
const acl=JSON.parse(extract(files,'usr/share/rpcd/acl.d/luci-app-orbit.json'))['luci-app-orbit'];
assert.deepEqual(Object.keys(acl),['description','read']);
assert.deepEqual(acl.read.uci,['sqm']);
const script=extract(files,'www/luci-static/resources/view/status/orbit.js').toString();
const panel=read('luci/devices.js')+read('luci/overview.js')+read('luci/panel.js');
assert(script.includes(panel));
assert(!script.includes('showOpenWrt'));
const demo=read('preview/index.html').split('<script>')[1].split('</script>')[0];
assert(demo.includes(panel));
new Function(demo);
const rate=new Function(panel+';return rate')();
assert.equal(rate(625100,100,5),1);
for(const args of [[0,42,5],[123,undefined,1],[10,0,0],[10,0,21]])assert.equal(rate(...args),null);
const calls=[];
let refresh,received;
const view=new Function('view','rpc','poll','document','L',script.replace(panel,'function orbitPanel(){return data=>accept(data)}').replace('accept(data)','view.accept(data)'))(
 {extend:x=>x,accept:x=>received=x},
 {declare:({object,method})=>(...args)=>{
   assert(acl.read.ubus[object].includes(method));
   calls.push([object,method,...args]);
   return object==='uci'?Promise.reject(Error('missing package')):Promise.resolve({ok:true});
 }},
 {add:(fn,n)=>{refresh=fn;assert.equal(n,5)}},
 {createElement:()=>({})},{resolveDefault:(p,d)=>p.catch(()=>d)});
view.render();
await refresh();
assert.equal(calls.length,7);
assert.deepEqual(calls.at(-2),['uci','get','sqm']);
assert.equal(received.sqm,null);
assert(received.net.ok);
console.log('Package, demo, counter handling and mocked LuCI polling passed');
const {uplinks,meshCandidates,rememberTransitions}=new Function(panel+';return {uplinks,meshCandidates,rememberTransitions}')();
const data={interface:[{interface:'lan'},{interface:'wwan',up:false},{interface:'wan',up:true},{interface:'secondwan',up:true}]};
assert.deepEqual(uplinks(data).map(x=>x.interface),['wan','secondwan','wwan']);
assert.equal(meshCandidates({dhcp_leases:[{hostname:'deco-X60'},{hostname:'Eero Home'},{hostname:'decoration'},{}]}).length,2);
const log=[];
const changed={interface:[{interface:'wan',up:false}]};
rememberTransitions(null,data,log,'a');
rememberTransitions(data,null,log,'b');
rememberTransitions(data,data,log,'c');
assert.equal(log.length,0);
rememberTransitions(data,changed,log,'d');
assert.deepEqual(log,[{time:'d',name:'wan',up:false}]);
for(let i=0;i<40;i++)rememberTransitions(i%2?changed:data,i%2?data:changed,log,i);
assert.equal(log.length,30);
assert.equal(log[0].time,39);
console.log('Mesh filtering, uplink priority, gaps and bounded event history passed');
assert.deepEqual(calls.at(-1),['file','read','/tmp/orbit-clients.json']);
assert.deepEqual(acl.read.file,{'/tmp/orbit-clients.json':['read']});
assert.equal(received.deco,null);
assert.equal(extract(files,'usr/share/orbit/deco.py').toString(),read('collector/deco.py'));

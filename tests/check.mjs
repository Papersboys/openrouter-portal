import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
const read=file=>readFileSync(file,'utf8');
const pkg=readFileSync('work/luci-app-orbit_0.19.0-17_all.ipk');
const extract=(input,name)=>execFileSync('tar',['-xzOf','-','./'+name],{input});
const files=extract(pkg,'data.tar.gz');
// opkg does not create missing parents when unpacking regular files.
const members=execFileSync('tar',['-tzf','-'],{input:files,encoding:'utf8'}).trim().split('\n');
const dirs=new Set(['./']);
for(const member of members){
    const path=member.replace(/\/$/,'');
    assert(dirs.has(path.slice(0,path.lastIndexOf('/')+1)), 'Archive lacks a parent for '+member);
    if(member.endsWith('/'))dirs.add(member);
}
const acl=JSON.parse(extract(files,'usr/share/rpcd/acl.d/luci-app-orbit.json'))['luci-app-orbit'];
assert.deepEqual(Object.keys(acl),['description','read']);
assert.deepEqual(acl.read.uci,['sqm']);
const viewPath=JSON.parse(extract(files,'usr/share/luci/menu.d/luci-app-orbit.json'))['admin/status/orbit'].action.path;
assert.match(viewPath,/^status\/orbit_[0-9a-f]{12}$/);
const script=extract(files,'www/luci-static/resources/view/'+viewPath+'.js').toString();
assert.equal(viewPath,'status/orbit_'+createHash('sha256').update(script).digest('hex').slice(0,12));
const panel=read('luci/language.js')+read('luci/performance.js')+read('luci/map.js')+read('luci/deco.js')+read('luci/controls.js')+read('luci/devices.js')+read('luci/overview.js')+read('luci/vpn.js')+read('luci/panel.js');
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
 {createElement:()=>({append(style){this.layout=style.textContent}})},{resolveDefault:(p,d)=>p.catch(()=>d)});
const fullPage=view.render();
assert.equal(fullPage.id,'orbit-page');
assert(fullPage.layout.includes('body > header, body > footer'));
assert(fullPage.layout.includes('max-width:none'));
assert(panel.includes("url('status/overview')")&&panel.includes("url('logout')"));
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
assert.equal(extract(files,'usr/share/orbit/boost.py').toString(),read('collector/boost.py'));
assert.equal(extract(files,'usr/share/orbit/controls.py').toString(),read('collector/controls.py'));
assert.equal(extract(files,'usr/lib/lua/luci/controller/orbit.lua').toString(),read('luci/controller.lua'));
const {meshLoad,simulatedRoute,inspectChart}=new Function(panel+';return {meshLoad,simulatedRoute,inspectChart}')();
const feed={nodes:['A','B','C'],clients:[{node:'A',online:true},{node:'B',online:false},{node:null,online:true},{node:'A',online:true}]};
assert.deepEqual(meshLoad(feed).map(n=>[n.clients.length,n.share]),[[2,2/3],[0,0],[0,0]]);
assert.equal(meshLoad({nodes:['B'],clients:[]})[0].share,0);
const paths=uplinks({interface:['wwan','wan','secondwan'].map(x=>({interface:x,up:true}))});
const simulation=new Set();
for(const next of ['wan','secondwan','wwan',null]){
    assert.equal(simulatedRoute(paths,simulation),next);
    if(next)simulation.add(next);
}
simulation.clear();
assert.equal(simulatedRoute(paths,simulation),'wan');
assert(paths.every(x=>x.up));
const tip={style:{}};
const parentElement={querySelector:()=>tip,style:{setProperty(){}},classList:{add(){},remove(){}}};
const svg={parentElement,getBoundingClientRect:()=>({left:10,width:100})};
inspectChart(svg,[[null,null],[2,3],[4,5]],v=>v??'—',[0,5000,10000]);
svg.onpointermove({clientX:60});
assert.match(tip.textContent,/5s before latest.*↓ 2  ↑ 3/);
svg.onkeydown({key:'ArrowRight',preventDefault(){}});
assert.match(tip.textContent,/Latest.*↓ 4  ↑ 5/);
svg.onpointerdown({clientX:5});
assert.match(tip.textContent,/10s before latest.*↓ —  ↑ —/);
console.log('Client load, failover simulation, chart pointer, touch and keyboard passed');

const lab=read('preview/lab.html');
assert(lab.includes(read('luci/controls.js')+read('luci/devices.js')));
new Function(lab.split('<script>')[1].split('</script>')[0]);
assert.equal(read('preview/index.html'),read('luci/shell.html')
    .replace('/* panel */',panel).replace('/* boot */',read('luci/demo.js')));
assert.match(read('luci/shell.html'),/default-src 'none'/);

// Exercise the real dialog handlers across separate device table mounts.
const policies=new Map();
async function openExample(){
    const fields=new Map();
    const querySelector=selector=>{
        if(!fields.has(selector))fields.set(selector,{});
        return fields.get(selector);
    };
    const modal={querySelector,querySelectorAll:()=>[],showModal(){}};
    const button={dataset:{control:0},classList:{toggle(){}},setAttribute(){}};
    const root={append(){},querySelectorAll:()=>[button]};
    const controls=new Function('document',panel+';return controlDialog')({
        createElement:tag=>tag==='dialog'?modal:{}
    });
    const bind=controls(root,'snapshot',()=>assert.fail('Offline action sent a request'),
        String,policies,node=>node==='office'?'Studio':node);
    bind([{name:'Phone',mac:'sample',online:true,node:'office'}]);
    await button.onclick();
    assert.match(modal.innerHTML,/sample · Studio/);
    return {modal,button,click:id=>querySelector('#'+id).onclick()};
}
const first=await openExample();
first.click('pause');
assert.match(first.modal.innerHTML,/New · Paused/);
first.click('back');
assert.equal(policies.get('sample').blocked,false);
first.click('pause');
await first.click('confirm');
const second=await openExample();
assert.match(second.modal.innerHTML,/Resume internet/);
assert.equal(second.button.title,'Paused');
second.click('pause');
await second.click('confirm');
assert.equal(policies.get('sample').blocked,false);
console.log('Offline builds, room labels, cancel, pause, navigation and resume passed');

const {decoPortal,decoReview}=new Function(panel+';return {decoPortal,decoReview}')();
for (const host of ['example.org','192.168.1.2@evil.test','127.0.0.1','192.168.9.999','172.32.1.1','010.0.0.1',null])
    assert.equal(decoPortal(host),null);
assert.equal(decoPortal('172.16.0.2'),'https://172.16.0.2/webpages/index.html#networkMap');
const unit={role:'slave',mac:'02:00:00:00:00:02',ip:'192.0.2.2',status:'connected'};
const telemetry={details:{base:{main:true},office:unit},captured:100};
assert.match(decoReview(telemetry,'base',false),/main Deco/);
assert.equal(decoReview(telemetry,'office',false),'');
assert.match(decoReview(telemetry,'office',true,120),/disabled/);
telemetry.rebootEnabled=true;
assert.match(decoReview(telemetry,'office',true,300),/fresh/);
assert.equal(decoReview(telemetry,'office',true,130),'');
telemetry.details.other={parent:'office'};
assert.match(decoReview(telemetry,'office',true,130),/links through/);
console.log('Deco portal addresses, satellite review, child nodes and stale snapshots passed');
const {decoReport,clientCount}=new Function(panel+';return {decoReport,clientCount}')();
const report=decoReport({nodes:['secret-room'],clients:[{online:true,node:'secret-room',name:'secret-client'}],
    details:{'secret-room':{...unit,model:'X60'}},system:{radios:[{band:'band5',channel:44,ssid:'secret-net',password:'secret-password'}]}});
assert.equal(report.units[0].clients,1);
assert.equal(report.radios[0].channel,44);
assert.doesNotMatch(JSON.stringify(report),/secret|192\.0\.2|02:00:00/);
assert.equal(clientCount(1),'1 client');
console.log('Diagnostic export field filtering passed');

const {wanSample,performanceStats,metricPlot}=new Function(panel+
    ';return {wanSample,performanceStats,metricPlot}')();
const links={interface:[
    {interface:'wan',up:true,l3_device:'eth1'},
    {interface:'secondwan',up:true,l3_device:'eth2'},
    {interface:'wwan',up:true,l3_device:'eth1'},
    {interface:'tethering',up:false,l3_device:'eth3'}
]};
const counters=new Map([['wan',[Object.assign([2,1],{time:100})]],
    ['secondwan',[Object.assign([0.5,0.2],{time:100})]]]);
assert.deepEqual(wanSample(links,counters,100,{ms:0,source:'router'}),
    {time:100,down:2.5,up:1.2,ms:0,source:'router',timeout:false});
assert.equal(wanSample(links,counters,200).down,null);
assert.equal(wanSample({},counters,100).up,null);
const samples=[10,15,null,20,23].map((ms,i)=>({ms,time:1000*i,timeout:ms===null}));
assert.deepEqual(performanceStats(samples),{average:17,jitter:4,replies:4,missed:1});
assert.equal(performanceStats([{time:0,ms:2},{time:40000,ms:4}]).jitter,null);
assert.equal(performanceStats([{ms:null}]).average,null);
assert.equal(metricPlot(samples,'ms').split('stroke-linejoin').length-1,2);
assert.doesNotMatch(metricPlot([{ms:0,time:0}],'ms'),/NaN|Infinity/);
assert.equal(received.latency.source,'local');
assert(Number.isFinite(received.latency.ms));

let toggles,runPoll,measured,requests=0;
const visibility={createElement:()=>({append(){}}),hidden:false};
const liveView=new Function('view','rpc','poll','document','L','fetch',
    script.replace(panel,'function orbitPanel(host,url,label,send,probe){view.link(probe);return view.accept}'))(
    {extend:x=>x,link:p=>toggles=p,accept:v=>measured=v},
    {declare:()=>()=>Promise.resolve({ok:true})},
    {add:fn=>runPoll=fn},visibility,
    {resolveDefault:p=>p,url:()=>'/test',env:{token:'fixture'}},
    async (url,options)=>{
        requests++;
        assert.equal(options.method,'POST');
        assert.deepEqual(JSON.parse(options.body.get('payload')),{action:'latency'});
        return {ok:true,json:async()=>({state:{ms:12.4}})};
    });
liveView.render();
await runPoll();
assert.equal(requests,0);
toggles.internet=true;
await runPoll();
assert.equal(measured.latency.ms,12.4);
assert.equal(measured.latency.source,'router');
visibility.hidden=true;
await runPoll();
assert.equal(measured.latency.ms,undefined);
visibility.hidden=false;
toggles.internet=false;
await runPoll();
assert.equal(requests,1);
assert.equal(measured.latency.source,'local');
console.log('WAN totals, data gaps, latency, jitter and opt-in ping lifecycle passed');

const translate=new Function(panel+';return orbitTranslate')();
assert.equal(translate('Sign out'),'退出登录');
assert.equal(translate('Open LuCI'),'打开 LuCI');
assert.equal(translate('Network map'),'网络地图');
assert.equal(translate('View 12 clients →'),'查看 12 台客户端 →');
assert.equal(translate('Simulation · Priority enabled'),'模拟 · 已优先分配带宽');
assert.equal(translate('2 online · 3 offline'),'2 台在线 · 3 台离线');
assert.equal(translate('Boost Phone 2'),'加速 Phone 2');
assert.equal(translate('Router API unavailable.'),'路由器接口不可用。');
assert.equal(translate('客厅 Wi-Fi'),'客厅 Wi-Fi');

const {clientMbps,internetStatus}=new Function(panel+';return {clientMbps,internetStatus}')();
assert.equal(clientMbps(125),'1.00');
assert.equal(clientMbps(null),'—');
assert.equal(clientMbps(0),'0');
assert.equal(clientMbps(1),'&lt;0.01');
assert.equal(internetStatus({source:'local',ms:1})[0],'Local response only');
assert.equal(internetStatus({source:'router',timeout:true})[0],'No ping reply');
assert.deepEqual([49,50,100,null].map(ms=>internetStatus({source:'router',ms})[1]),['low','mid','high','neutral']);
assert.equal(translate('LAN latency'),'局域网延迟');

const totals=meshLoad({nodes:['A','B','C'],clients:[
    {node:'A',online:true,down:125,up:1},
    {node:'A',online:true,down:250,up:null},
    {node:'A',online:false,down:500,up:500},
    {node:null,online:true,down:500,up:500},
    {node:'B',online:true,down:0,up:0}
]});
assert.deepEqual(totals.map(n=>n.rates),[
    {down:'3.00',up:'0.008*'},{down:'0',up:'0'},{down:'—',up:'—'}
]);
assert.equal(translate('Client traffic · ↓ Download ↑ Upload · Mbps · * Partial data'),
    '客户端流量 · ↓ 下载 ↑ 上传 · Mbps · * 部分数据');
console.log('Per-node speed totals, incomplete data, idle and unassigned clients passed');

const scenario=new Function(panel+';return meshScenario')();
const network={nodes:['main','office','desk','hall','offline'],clients:[
    {node:'office',name:'PC',online:true,band:'wired',down:125,up:0},
    {node:'desk',name:'Phone',online:true,band:'band5+band6',down:250,up:125},
    {node:'hall',name:'TV',online:true,band:'band5',down:125,up:0},
    {node:'hall',name:'Watch',online:false,band:'band2_4'}
]};
const topology={main:{main:true,status:'connected'},office:{parent:'main',status:'connected'},
    desk:{parent:'office',status:'connected'},hall:{status:'connected'},offline:{status:'offline'}};
const baseline=meshLoad(network),original=JSON.stringify(baseline);
const outage=scenario(baseline,topology,'office','hall',2);
assert.deepEqual(outage.options.map(n=>n.id),['main','hall']);
assert.deepEqual(outage.moving.map(c=>c.name),['Phone']);
assert.deepEqual(outage.stranded.map(c=>c.name),['PC']);
assert.deepEqual(outage.rows.map(r=>r.count),[0,0,0,2,0]);
assert.deepEqual(outage.rows[3].rates,{down:'6.00',up:'2.00'});
assert.equal(scenario(baseline,topology,'main','hall').stranded.length,3);
assert.equal(scenario(baseline,topology,'office','desk').moving.length,0);
assert.deepEqual(scenario(baseline,topology).rows.map(r=>r.rates),baseline.map(n=>n.rates));
assert.equal(JSON.stringify(baseline),original);
console.log('Deco outage, dependent nodes, wired clients, demand scaling and reset passed');

const defaults=new Function(panel+';return deviceDefaults')();
assert.deepEqual(defaults(),{scope:'online',order:'total'});
assert.deepEqual(defaults({scope:'bad',order:'unknown'}),defaults());
assert.deepEqual(defaults({scope:'active',order:'lanMs'}),{scope:'active',order:'lanMs'});
assert.equal(translate('Reset list defaults'),'恢复列表默认设置');
assert.equal(translate('Settings'),'设置');
console.log('Device defaults, invalid stored preferences and Settings translations passed');

assert.equal(extract(files,'usr/share/orbit/vpn.py').toString(),read('collector/vpn.py'));
assert.equal(translate('Online devices'),'在线设备');
assert.equal(translate('VPN failover'),'VPN 故障切换');
assert.equal(translate('VPN kill switch'),'VPN 断线保护');
assert.equal(translate('Backup profile'),'备用配置');

const {primaryDeco,decoOrder,decoBadge}=new Function(panel+';return {primaryDeco,decoOrder,decoBadge}')();
const rooms=[{id:'Family Room',i:0},{id:'Hall',i:1},{id:'Study',i:2}];
const models={'Family Room':{model:'X60',hardware:'4.0',firmware:'1.7.1 Build 123'},
    Hall:{model:'BE11000',hardware:'V2.0'},Study:{model:'BE11000',main:true}};
assert.equal(primaryDeco(rooms,models),rooms[2]);
assert.equal(primaryDeco(rooms,{}),undefined);
assert.deepEqual(decoOrder(rooms,models).map(n=>n.i),[2,1,0]);
assert.deepEqual(rooms.map(n=>n.i),[0,1,2]);
assert.match(decoBadge(models.Study,String),/mainBadge/);
assert.doesNotMatch(decoBadge(models['Family Room'],String),/mainBadge/);
assert.match(decoBadge(models.Hall,String),/BE11000 · v2.0/);
assert.match(decoBadge(models['Family Room'],String),/X60 · v4.0.*title="1.7.1 Build 123".*>1.7.1</);
assert.doesNotMatch(decoBadge(undefined,String),/mainBadge|fwTag|undefined/);
assert.equal(translate('Main Deco'),'主 Deco');
console.log('Controller role, model grouping, hardware revisions and firmware badges passed');

const login=extract(files,'www/orbit/index.html').toString();
assert.match(login,/data-mode="router"/);
assert.match(login,/form-action 'self'/);
assert.match(login,/<form id="access" method="post" hidden>/);
assert(!login.includes('function orbitPanel')&&!login.includes('function sampleDevices'));
const startLogin=new Function('document','window','location','navigator','localStorage',
    login.split('<script>')[1].split('</script>')[0]);
function routerForm(protocol,framed=false){
    const fields={}, handlers={}, stored={};
    const win={addEventListener:(event,handler)=>handlers[event]=handler};
    win.top=framed?{}:win;
    win.self=win;
    startLogin({
        body:{dataset:{mode:'router'}},documentElement:{},
        getElementById:id=>fields[id]??={hidden:true,disabled:true,type:'password',setAttribute(k,v){this[k]=v}}
    },win,{protocol},{language:'en'},{getItem:k=>stored[k],setItem:(k,v)=>stored[k]=v});
    return {fields,handlers,stored};
}
for(const fallback of [routerForm('http:'),routerForm('https:',true)]){
    assert(fallback.fields.access.hidden && fallback.fields.secret.disabled);
    assert(!fallback.fields.access.action);
}
const {fields:entry,handlers:events18,stored:preferences}=routerForm('https:');
assert.equal(entry.access.action,'/cgi-bin/luci/admin/status/orbit');
assert(!entry.access.hidden && !entry.account.disabled && !entry.secret.disabled);
assert.equal(entry.account.name,'luci_username');
assert.equal(entry.secret.name,'luci_password');
entry.secret.value='sample-credential';
entry.reveal.onclick();
assert.equal(entry.secret.type,'text');
entry.locale.onclick();
assert.equal(entry.action.textContent,'登录');
await entry.access.onsubmit({preventDefault:()=>assert.fail('Expected native form post')});
assert.equal(entry.secret.type,'password');
assert.equal(entry.secret.value,'sample-credential');
events18.pagehide();
assert.equal(entry.secret.value,'');
assert.deepEqual(preferences,{'orbit.language':'zh-CN'});
console.log('Bilingual sign-in, HTTPS restrictions, native LuCI post and password clearing passed');

assert.equal(extract(files,'usr/share/orbit/deco_service.py').toString(),read('collector/deco_service.py'));
assert.equal(extract(files,'etc/init.d/orbit-deco').toString(),read('luci/orbit-deco.init'));
assert.equal(extract(files,'etc/init.d/orbit-control').toString(),read('luci/orbit-control.init'));
assert.match(read('luci/orbit-control.init'),/if \[ -f \/etc\/orbit\/vpn-writes \]; then\s+procd_append_param command --vpn-writes\s+fi/);
assert(read('luci/orbit-control.init').includes('controls.py --local-rpc'));
const startDeco=new Function('location','window',panel+';return decoControls');
const controllerCalls=[];
const buttons=new Map();
const bar={querySelector(selector){
    if(!buttons.has(selector))buttons.set(selector,{});
    return buttons.get(selector);
}};
async function verifyBar(protocol,live){
    const make=startDeco({protocol},{});
    const controls=make({live,root:{querySelector:id=>id==='#decoControls'?bar:null},esc:x=>x,
        send:async req=>{controllerCalls.push(req);return {phase:'online',connected:true}}});
    controls.check();
    await Promise.resolve();
    return controls;
}
await verifyBar('http:',true);
assert.match(bar.innerHTML,/Use HTTPS/);
await verifyBar('https:',false);
assert.match(bar.innerHTML,/Offline preview/);
assert.equal(controllerCalls.length,0);
const controls19=await verifyBar('https:',true);
assert.match(bar.innerHTML,/Refresh now/);
await buttons.get('#refreshMesh').onclick();
await buttons.get('#probeClients').onclick();
const pingBtn={dataset:{}},output19={};
controls19.node(pingBtn,output19,{mac:'test-node'});
await pingBtn.onclick();
assert.deepEqual(controllerCalls,[{action:'deco-status'},{action:'deco-refresh'},
    {action:'deco-probes',enabled:true},{action:'deco-ping',mac:'test-node'}]);
console.log('Deco controls, router service contents and HTTPS gating passed');

// Opening the per-device VPN dialog must never turn on a tunnel.
const vpnModal={open:false,showModal(){this.open=true},querySelector(){return {}}};
const buildVpn=new Function('document',panel+';return vpnView')({createElement:()=>vpnModal});
const clientVpn={mac:'02:00:00:00:00:02',name:'Sample',ip:'192.0.2.2',online:true};
for(const writable of [false,true]){
    const operations=[];
    const screen=buildVpn({live:true,esc:String,send:async req=>{
        operations.push(req.action);
        return {writable,enabled:false,direct:true,kill:false,members:null,selected:1,
                health:'Disabled',profiles:[{id:1,name:'Example'}]};
    }});
    await screen.device({append(){}},clientVpn,null,()=>{});
    assert.deepEqual(operations,['vpn-status']);
    assert.equal(vpnModal.innerHTML.includes('id=applyDeviceVpn'),writable);
    assert(vpnModal.innerHTML.includes(writable?'Enable VPN for this device':'Read only.'));
}
console.log('Device VPN dialog checks status without changing the tunnel and respects write opt-in');

// LuCI omits null fields. A transient status error should recover without
// reloading the page, changing a policy, or replaying a write.
{
    let clock=0;
    const fakeDoc={hidden:false,createElement:()=>({setAttribute(){}})};
    const makeBoost=new Function('document','Date',panel+';return boostControls')(fakeDoc,{now:()=>clock});
    const banner={append(el){this.button=el}};
    const buttons=[];
    const root={querySelector:()=>banner,querySelectorAll:()=>buttons};
    const actions=[];
    let fail=true,capped=false;
    const model=makeBoost(root,'live',async req=>{
        actions.push(req.action);
        if(fail)throw Error('Transient failure');
        if(req.action==='boost')return {configured:false,active:clientVpn.mac,mode:'uncapped'};
        if(req.action==='unboost')return {configured:false};
        return {configured:false,caps:{[clientVpn.mac]:capped}};
    },new Map());
    const row={classList:{toggle(){}},querySelector:s=>s==='.id'?{append(){}}:null};
    const button={dataset:{boost:'0'},parentElement:{querySelector:()=>({})},closest:()=>row,setAttribute(){}};
    buttons.push(button);
    const update=()=>model.bind([clientVpn],[clientVpn],false,()=>{});
    const settle=()=>new Promise(resolve=>setImmediate(resolve));
    update();
    await settle();
    assert.equal(translate(banner.textContent),'暂时无法读取加速状态，正在自动重试。');
    assert.equal(translate(banner.button.textContent),'重试');
    assert(button.disabled);
    clock=10000;
    fakeDoc.hidden=true;
    update();
    assert.deepEqual(actions,['boost-status']);
    fakeDoc.hidden=false;
    fail=false;
    update();update();
    await settle();
    assert.deepEqual(actions,['boost-status','boost-status']);
    assert.equal(translate(banner.textContent),'当前仅支持解除限速，未启用设备带宽优先分配。');
    assert.equal(translate(button.innerHTML),'不限速');
    assert(button.disabled);
    capped=true;
    await banner.button.onclick();
    assert(!button.disabled);
    assert(button.innerHTML.endsWith('Lift cap'));
    await button.onclick();
    assert.equal(model.active,clientVpn.mac);
    await banner.button.onclick();
    assert.equal(model.active,null);
    assert.deepEqual(actions.slice(-2),['boost','unboost']);
    model.policyChanged(clientVpn.mac,{up:0,down:0});
    assert(button.disabled);
    console.log('Boost status retries, Chinese copy, cap controls and LuCI Undo passed');
}

{
    const apply={},chosen={value:'1'},sent=[];
    const dialog={open:true,showModal(){},querySelector(selector){
        return selector==='#applyDeviceVpn'?apply:selector==='#deviceProfile input:checked'?chosen:{};
    }};
    const make=new Function('document',panel+';return vpnView')({createElement:()=>dialog});
    const sample={selected:2,enabled:false,profiles:[{id:1,name:'West',monitor:true},{id:2,name:'East',monitor:true}],
        writable:true,deviceProfile:true,direct:true,health:'Disabled',revision:'sample',delay:60};
    const screen=make({live:true,esc:String,send:async req=>{
        sent.push(req);
        return req.action==='vpn-status'?sample:{...sample,selected:req.profile,enabled:true,members:[req.mac]};
    }});
    await screen.device({append(){}},clientVpn,null,()=>{});
    assert(dialog.innerHTML.includes('West')&&dialog.innerHTML.includes('East'));
    assert(dialog.innerHTML.includes('value="2" checked'));
    assert.deepEqual(sent,[{action:'vpn-status'}]);
    await apply.onclick();
    assert.equal(sent[1].profile,1);
    assert.equal(sent[1].action,'vpn-device');
    assert(dialog.innerHTML.includes('West'));
    sample.enabled=true;
    sample.members=['02:00:00:00:00:01'];
    await screen.device({append(){}},clientVpn,null,()=>{});
    assert(!dialog.innerHTML.includes('type=radio'));
    assert(dialog.innerHTML.includes('share one profile'));
    assert.equal(translate('VPN profile'),'VPN 线路');
    console.log('VPN cards, first-device profile choice and shared-tunnel lock passed');
}

// Only the last button of a reviewed device policy can submit the creation.
{
    const fields=new Map(),calls=[];
    const dialog={open:true,showModal(){},querySelector(selector){
        if(!fields.has(selector))fields.set(selector,{});
        return fields.get(selector);
    }};
    const get=key=>dialog.querySelector(key);
    const make=new Function('document',panel+';return vpnView')({createElement:()=>dialog});
    const sample={tunnel:10,selected:2,enabled:false,profiles:[{id:1,name:'West',monitor:true},{id:2,name:'East',monitor:true}],
        writable:true,deviceProfile:true,direct:true,health:'Disabled',revision:'sample',delay:60,
        members:[clientVpn.mac],policies:[{tunnel:10,selected:2,name:'Original',members:[clientVpn.mac],enabled:false}]};
    const screen=make({live:true,esc:String,send:async req=>{
        calls.push(req);
        return req.action==='vpn-status'?sample:{...sample,tunnel:20,selected:req.profile,kill:true};
    }});
    await screen.device({append(){}},clientVpn,null,()=>{});
    assert(dialog.innerHTML.includes('Saved but disabled'));
    assert(dialog.innerHTML.includes('Enable this policy'));
    get('#newPolicy').onclick();
    assert(dialog.innerHTML.includes('value="1" checked'));
    get('#newProfile input:checked').value='1';
    get('#reviewPolicy').onclick();
    assert.equal(calls.length,1);
    assert(dialog.innerHTML.includes('Save disabled policy'));
    assert(dialog.innerHTML.includes('VPN kill switch</span><b>Enabled'));
    await get('#createPolicy').onclick();
    assert.equal(calls.length,2);
    assert.equal(calls[1].action,'vpn-create');
    assert.equal(calls[1].profile,1);
    assert.equal(calls[1].enabled,false);
    assert.equal(calls[1].mac,clientVpn.mac);
    assert(dialog.innerHTML.includes('Policy saved and verified.'));
    console.log('Save-disabled VPN policy review, saved selection and submission passed');
}

{
    const {savedVpns,filterVpns,sampleVpns}=new Function(panel+';return {savedVpns,filterVpns,sampleVpns}')();
    const demo=sampleVpns({profiles:[{id:1,name:'Home'},{id:2,name:'Away'}],selected:2,tunnel:1,members:null,enabled:false});
    assert.equal(demo[0].policies.length,0);
    assert.equal(demo[1].policies[0].allDevices,true);
    const rows=await savedVpns(async req=>{
        assert.equal(req.action,'vpn-catalog');
        if(!req.offset)return {revision:'a',total:2,items:[{protocol:'wireguard',name:'Home',groupName:'Europe',policies:{}}]};
        assert.deepEqual(req,{action:'vpn-catalog',revision:'a',offset:1});
        return {revision:'a',total:2,items:[{protocol:'openvpn',name:'Away',policies:[{name:'Phone'}]}]};
    });
    assert.deepEqual(filterVpns(rows,'',' euro '),[rows[0]]);
    assert.deepEqual(filterVpns(rows,'openvpn','phone'),[rows[1]]);
    assert.deepEqual(filterVpns(rows,'wireguard','away'),[]);
    assert.deepEqual(await savedVpns(async()=>({items:{},total:0})),[]);
    await assert.rejects(savedVpns(async()=>({items:{},total:3})));
    console.log('Saved VPN pagination, empty LuCI arrays, offline preview, protocol and search filters passed');
}

{
    const {orbitPosition,refreshOrbitView}=new Function(panel+';return {orbitPosition,refreshOrbitView}')();
    const listeners={},stored=new Map();
    const win={scrollY:740,location:{pathname:'/orbit'},performance:{getEntriesByType:()=>[{type:'reload'}]},
        sessionStorage:{getItem:k=>stored.get(k),removeItem:k=>stored.delete(k),setItem:(k,v)=>stored.set(k,v)},
        addEventListener:(type,f)=>listeners[type]=f,requestAnimationFrame:f=>f(),
        scrollTo:({top})=>{win.scrollY=top}};
    const view={tab:11,tunnel:23,protocol:'wireguard'};
    const start=orbitPosition(win);
    assert.equal(start.saved,null);
    start.remember(()=>view);
    listeners.pagehide();
    const after=orbitPosition(win);
    assert.deepEqual(after.saved,{...view,y:740});
    assert.equal(orbitPosition(win).saved,null);
    let loaded;
    win.scrollY=0;
    after.restore(new Promise(resolve=>loaded=resolve),()=>true);
    assert.equal(win.scrollY,0);
    loaded();
    await Promise.resolve();
    assert.equal(win.scrollY,740);
    win.scrollY=84;
    after.restore(Promise.resolve(),()=>true);
    listeners.wheel();
    await Promise.resolve();
    assert.equal(win.scrollY,84);
    const scroller={scrollTop:41,scrollLeft:122,isConnected:true},replacement={};
    refreshOrbitView(win,{querySelector:()=>scroller.isConnected?scroller:replacement},()=>{
        scroller.isConnected=false;
        win.scrollY=0;
    });
    assert.equal(win.scrollY,84);
    assert.deepEqual(replacement,{scrollTop:41,scrollLeft:122});
    listeners.pagehide();
    win.performance.getEntriesByType=()=>[{type:'navigate'}];
    assert.equal(orbitPosition(win).saved,null);
    win.sessionStorage.getItem=()=>{throw Error('Disabled')};
    assert.equal(orbitPosition(win).saved,null);
    console.log('Refresh preserves page and nested offsets, waits for VPN, respects user scrolling and ignores fresh visits');
}

// A slow enable must not prompt or cause a second write. Refresh reads the same rule.
{
    const fields=new Map(),sent=[];
    const dialog={open:true,showModal(){},querySelector(s){
        if(!fields.has(s))fields.set(s,{});
        return fields.get(s);
    }};
    const make=new Function('document',panel+';return vpnView')({createElement:()=>dialog});
    const sample={tunnel:23,selected:1,writable:true,direct:true,enabled:false,health:'Disabled',
        members:[clientVpn.mac],revision:'sample',delay:60,profiles:[{id:1,name:'East'}]};
    const message='Waiting for a WireGuard interface. Refresh status before making another change.';
    const screen=make({live:true,esc:String,send:async req=>{
        sent.push(req);
        if(req.action==='vpn-device')throw Error(message);
        return sent.length===1?sample:{...sample,enabled:true,health:'Recent handshake'};
    }});
    await screen.device({append(){}},clientVpn,null,()=>{});
    await fields.get('#applyDeviceVpn').onclick();
    assert(dialog.innerHTML.includes(message)&&!dialog.innerHTML.includes('applyDeviceVpn'));
    assert.equal(translate('Refresh VPN status'),'刷新 VPN 状态');
    assert(translate(message).includes('接口尚未就绪'));
    await fields.get('#readDeviceVpn').onclick();
    assert.deepEqual(sent.map(r=>r.action),['vpn-status','vpn-device','vpn-status']);
    assert.deepEqual(sent[2],{action:'vpn-status',tunnel:23});
    assert(dialog.innerHTML.includes('Recent handshake')&&screen.included(clientVpn.mac));
    console.log('Pending WireGuard activation can be refreshed without resending a device change');
}

for(const empty of [false,true]){
    const calls=[],fields=new Map();
    const dialog={open:true,showModal(){},querySelector(key){
        if(!fields.has(key))fields.set(key,{});
        return fields.get(key);
    }};
    const get=key=>dialog.querySelector(key);
    const sample={empty,writable:true,direct:true,delay:60,revision:'r1',profiles:[{id:1,name:'West'}],
        ...(empty?{policies:{}}:{selected:1,tunnel:10,enabled:false,members:['02:00:00:00:00:01'],
            policies:[{tunnel:10,selected:1,enabled:false,members:['02:00:00:00:00:01']}]})};
    const screen=new Function('document',panel+';return vpnView')({createElement:()=>dialog})({
        live:true,esc:String,send:async req=>{
            calls.push(req);
            return req.action==='vpn-status'?sample:{tunnel:20,enabled:true,health:'No handshake',members:[clientVpn.mac]};
        }
    });
    await screen.device({append(){}},clientVpn,null,()=>{});
    assert(dialog.innerHTML.includes('New VPN policy'));
    get('#newProfile input:checked').value='1';
    get('#reviewPolicy').onclick();
    assert(dialog.innerHTML.includes('Create and enable'));
    assert.equal(translate('Create and enable'),'新建并启用');
    assert.equal(calls.length,1);
    await get('#activatePolicy').onclick();
    assert.deepEqual(calls.map(r=>r.action),['vpn-status','vpn-create']);
    assert.equal(calls[1].enabled,true);
    assert.equal(calls[1].mac,clientVpn.mac);
    assert.equal(calls[1].profile,1);
    assert(dialog.innerHTML.includes('Policy created and enabled.'));
}
console.log('A missing device policy opens setup and supports reviewed creation with activation');

{
    const fields=new Map(),calls=[];
    const dialog={open:true,showModal(){},querySelector(key){
        if(!fields.has(key))fields.set(key,{});
        return fields.get(key);
    }};
    const mac='02:00:00:00:AA:BB';
    const profiles=[{id:1,name:'East'},{id:2,name:'West'}];
    const active={tunnel:7,enabled:true,name:'Work',members:[mac],selected:1};
    const saved={tunnel:8,enabled:false,name:'West',members:[mac],selected:2};
    const policies=[active,saved];
    let revision='first';
    const make=new Function('document',panel+';return vpnView')({createElement:()=>dialog});
    const ui=make({live:true,esc:String,send:async req=>{
        calls.push(req.action);
        if(!revision)throw Error('Unavailable');
        return {revision,profiles,policies,direct:true,writable:true,...(req.tunnel===8?saved:active)};
    }});
    let renders=0;
    const refresh=()=>ui.refresh(null,()=>renders++);
    await refresh();
    assert.deepEqual(ui.activeLabels(mac.toLowerCase()),['#7 · Work → East']);
    assert.deepEqual(ui.activeLabels(clientVpn.mac),[]);
    await refresh();
    assert.equal(renders,1);
    await ui.device({append(){}},{...clientVpn,mac},null,()=>{});
    await fields.get('.policySelect').onchange({target:{value:'8'}});
    assert(dialog.innerHTML.includes('Active VPN policy</span><b translate=no>#7 · Work → East'));
    assert(dialog.innerHTML.includes('Saved but disabled'));
    assert.equal(translate('Active VPN policy'),'已启用的 VPN 策略');
    active.enabled=false;
    saved.enabled=true;
    revision='second';
    await refresh();
    assert.deepEqual(ui.activeLabels(mac),['#8 · West']);
    assert.equal(renders,2);
    delete saved.members;
    revision='all';
    await refresh();
    assert.deepEqual(ui.activeLabels(clientVpn.mac),['#8 · West']);
    revision=null;
    await refresh();
    assert.deepEqual(ui.activeLabels(mac),[]);
    assert(calls.every(action=>action==='vpn-status'));
    console.log('Active VPN labels follow matching policies, profile changes and status errors independently of the picker');
}

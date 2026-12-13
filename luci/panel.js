// Used by both the offline demo and the authenticated LuCI view.
function rate(now, before, seconds) {
    if (!Number.isFinite(now) || !Number.isFinite(before) || now < before ||
        seconds <= 0 || seconds > 20) return null;
    return (now - before) * 8 / seconds / 1e6;
}

function deviceDefaults(value){
    const valid=(list,key)=>list.includes(key)?key:list[0];
    return {
        scope:valid(['online','active','all','offline'],value?.scope),
        order:valid(['total','down','up','lanMs','name','node','band'],value?.order)
    };
}

function orbitSettings({get,choose,probe,url,snapshotLabel,esc,limit}){
    const key='orbit.deviceDefaults';
    let prefs=deviceDefaults();
    try{prefs=deviceDefaults(JSON.parse(localStorage.getItem(key)))}catch{}
    const mode=url?'Live router':snapshotLabel?'Private snapshot':'Sample data';
    function draw(body,data){
        if(!get('.settingsPage')){
            body.innerHTML=`<div class=settingsPage>
                <div class=row><h2>Settings</h2><b class=modeTag>${mode}</b></div>
                <p>${url?'Router readings refresh every five seconds. Device actions can change your network.':'Offline preview. Device controls and failover are simulated.'}</p>
                <div class=settingsGrid>
                <section><h3>Device list defaults</h3>
                <p>Applies when you open Devices. Selecting a room shows its online devices.</p>
                <label>Show<select id=prefScope><option value=online>Online</option><option value=active>Moving data</option><option value=all>All devices</option><option value=offline>Offline</option></select></label>
                <label>Sort by<select id=prefOrder><option value=total>Most traffic</option><option value=down>Download</option><option value=up>Upload</option><option value=lanMs>LAN latency</option><option value=name>Device name</option><option value=node>Mesh node</option><option value=band>Connection</option></select></label>
                <div class=row><small id=prefNote role=status>Changes save in this browser</small><button id=prefReset>Reset list defaults</button></div></section>
                <section><h3>Latency measurements</h3>
                <div class=row><b>Internet</b><span class=good id=wanSource></span></div>
                <p>${url?'Ping sends one request every five seconds while visible. Reloading stops it. Local response includes LuCI processing time.':snapshotLabel?'Recorded once per sample. Open the live router dashboard to start a new ping.':'The demo uses sample readings and sends no pings.'}</p>
                ${url?'<button id=prefPing></button>':''}
                <div class=row><b>LAN latency</b><span id=localSource></span></div>
                <p>This is the round trip to each device on your home network. A device can ignore ping and still be online.</p>
                <button data-page=0>View traffic →</button></section>
                <section><h3>VPN failover</h3><p>Review WireGuard profiles, tunnel status and fallback behavior.</p><button data-page=11>VPN failover →</button></section>
                <section><h3>Bandwidth and access</h3><div id=queueStatus></div>
                <p>Smart Queue Management (SQM) limits traffic on a network interface. For one device, open Devices and choose Manage to set limits or pause internet access.</p>
                <p>${url?'Boost can remove limits immediately. Priority requires LAN CAKE queues and the Orbit service.':'The bandwidth calculator only previews limits.'}</p>
                <div class=row><button data-page=2>Review SQM →</button><button data-page=7>Devices →</button></div></section>
                <section><h3>Deco and Wi-Fi</h3><div class=row><b>Deco</b><span id=meshSource></span></div>
                <p>Use the Deco app to change wireless settings. Orbit never saves Wi-Fi passwords.</p>
                <button data-page=9>Manage Deco →</button>
                <h3>Simulation</h3><p>Test an outage or change traffic demand without changing network settings.</p>
                <button data-page=8>Network map →</button></section>
                </div></div>`;
            const scope=get('#prefScope'),order=get('#prefOrder');
            function sync(){scope.value=prefs.scope;order.value=prefs.order}
            function save(next){
                prefs=deviceDefaults(next);
                sync();
                try{
                    localStorage.setItem(key,JSON.stringify(prefs));
                    get('#prefNote').textContent='Saved in this browser.';
                }catch{get('#prefNote').textContent='Session only · Storage unavailable.'}
            }
            sync();
            scope.onchange=order.onchange=()=>save({scope:scope.value,order:order.value});
            get('#prefReset').onclick=()=>save();
            body.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>choose(Number(b.dataset.page)));
            if(url)get('#prefPing').onclick=()=>{probe.internet=!probe.internet;pingLabel()};
        }
        function pingLabel(){
            get('#wanSource').textContent=url?(probe.internet?'Router → 1.1.1.1':'Local response only'):snapshotLabel?'Mac → 1.1.1.1':'Sample ping';
            if(url)get('#prefPing').textContent=probe.internet?'Stop ping':'Ping 1.1.1.1';
        }
        pingLabel();
        const feed=data.deco;
        get('#localSource').textContent=!feed?.lanProbe?'LAN latency unavailable':!url&&!snapshotLabel?'Simulated LAN ping':feed.lanSource==='mac'?'LAN ping · Mac → device':'LAN ping · Collector → device';
        get('#meshSource').textContent=feed?(url&&Date.now()/1000-feed.captured>180?'Last known · ':'')+feed.nodes.length+' Decos':'Deco feed unavailable';
        const queues=Object.values(data.sqm?.values||{}).filter(q=>q['.type']==='queue');
        get('#queueStatus').innerHTML=queues.map(q=>'<div class=row><b translate=no>'+esc(q.interface)+'</b><span>'+(q.enabled==='1'?'Enabled':'Disabled')+'</span></div><div class=row><span class=good>↓ '+limit(q.download)+'</span><span class=up>↑ '+limit(q.upload)+'</span></div>').join('')||
            (data.sqm?.values?'No interface limits reported.':'SQM queues unavailable. Check LuCI access and installed packages.');
    }
    return {draw,defaults:()=>prefs};
}

// Scope navigation to a reload of this tab. Never serialize forms or router data.
function orbitPosition(win){
    const key='orbit.position.'+win.location.pathname;
    let saved=null;
    try{
        const raw=win.sessionStorage.getItem(key);
        win.sessionStorage.removeItem(key);
        if(raw&&win.performance.getEntriesByType('navigation')[0]?.type==='reload'){
            const s=JSON.parse(raw);
            if(Number.isInteger(s.tab)&&s.tab>=0&&s.tab<=11&&Number.isFinite(s.y)&&s.y>=0)saved=s;
        }
    }catch{}
    function remember(read){
        win.addEventListener('pagehide',()=>{
            try{win.sessionStorage.setItem(key,JSON.stringify({...read(),y:win.scrollY}))}catch{}
        });
    }
    function restore(ready,visible){
        if(!saved)return;
        // The VPN panels arrive after the first poll. Let any new user input win.
        const stop=new AbortController();
        for(const type of ['pointerdown','touchstart','wheel','keydown'])
            win.addEventListener(type,()=>stop.abort(),{passive:true,signal:stop.signal});
        Promise.resolve(ready).then(()=>win.requestAnimationFrame(()=>{
            if(!stop.signal.aborted&&visible())win.scrollTo({top:saved.y,behavior:'instant'});
            stop.abort();
        }));
    }
    return {saved,remember,restore};
}

function refreshOrbitView(win,body,draw){
    const top=win.scrollY;
    const scroller=body.querySelector('.scroll,.impact');
    const left=scroller?.scrollLeft,inner=scroller?.scrollTop;
    const ready=draw();
    if(scroller&&!scroller.isConnected){
        const next=body.querySelector('.scroll,.impact');
        if(next){next.scrollLeft=left;next.scrollTop=inner}
    }
    if(top!==win.scrollY)win.scrollTo({top,behavior:'instant'});
    return ready;
}

function orbitPanel(host, url, snapshotLabel='', send=null, probe={internet:false}) {
    const root = host.attachShadow({mode:'open'});
    const esc = v => String(v ?? '—').replaceAll('&','&amp;').replaceAll('<','&lt;')
        .replaceAll('>','&gt;').replaceAll('"','&quot;');
    const get = s => root.querySelector(s);
    const mbps = v => v == null ? '—' : v.toFixed(2);
    const age = n => Number.isFinite(n) ? Math.floor(n/86400)+'d '+Math.floor(n/3600%24)+'h '+Math.floor(n/60%60)+'m' : '—';
    const limit = n => !Number.isFinite(+n) || n == null ? '—' : +n === 0 ? 'Off' : (+n/1000)+' Mbps';
    let lastQueues,lastDeco, current = {}, prev = null, history = new Map(), selected = '', tab = 8, refreshClients, roomFilter="";
    const position=url?orbitPosition(window):null;
    let resume=position?.saved;
    if(resume){
        tab=resume.tab;
        if(typeof resume.iface==='string')selected=resume.iface;
        if(tab===7&&typeof resume.room==='string')roomFilter=resume.room;
    }
    const docs = [
        ['Interfaces','network/network'],['Routes','status/routes'],['DNS & DHCP','network/dhcp'],
        ['Wireless','network/wireless'],['Channel analysis','status/channel_analysis'],
        ['Connections','status/realtime/connections'],['Diagnostics','network/diagnostics'],
        ['System log','status/syslog'],['Kernel log','status/dmesg'],['Processes','status/processes']
    ];
    root.innerHTML = `<style>
    :host{display:block;color:#f0f5ff;font:14px/1.5 system-ui,sans-serif;text-align:left}
    *{box-sizing:border-box}article{background:#0e1724;padding:20px;border-radius:18px;border:1px solid #28374c}
    .row,nav{display:flex;align-items:center;gap:9px;flex-wrap:wrap}.row{justify-content:space-between}
    small,p{color:#a5b6cc}p{margin:8px 0}h2{font-size:20px;margin:0}h3{margin:14px 0 8px}
    nav{margin:16px 0}button,a,input{padding:9px 13px;border:1px solid #304058;border-radius:9px;background:#162338;color:inherit;font:inherit;text-decoration:none}
    button,a{cursor:pointer}a:hover,button:hover,[aria-pressed=true]{color:#59edd2;background:#123037;border-color:#33837e}
    input{width:100%;margin-bottom:12px}.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:10px}
    .tile{border-radius:12px;background:#172337;padding:14px;overflow-wrap:anywhere}
    strong{display:block;font-size:21px}.good{color:#55e7cf}.warn{color:#ffd38d}.up{color:#acacff}
    .scroll{overflow:auto}table{width:100%;border-collapse:collapse;white-space:nowrap}
    td,th{padding:10px 14px 10px 0;border-bottom:1px solid #27334a;text-align:left}th{color:#acbdd5;font-weight:500}
    svg{width:100%;height:126px;display:block;background:repeating-linear-gradient(#253246 0 1px,transparent 1px 31px)}
    .links{display:flex;gap:9px;flex-wrap:wrap;margin:12px 0}summary{cursor:pointer;color:#80eeda}
    @media(max-width:540px){article{padding:12px}.tiles{grid-template-columns:1fr 1fr}button{padding:7px 9px}strong{font-size:17px}}
    .linksGrid,.mesh{grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr))}
    .linksGrid button,.summary button{text-align:left;padding:16px;overflow:hidden}
    .linksGrid svg{height:68px;margin:8px 0}.rates{margin-top:14px;font-size:17px;font-weight:600}
    .summary{margin:20px 0}.summary strong{margin-top:5px}.event{border-top:1px solid #2a3b51;padding:9px}
    .mesh button{display:grid;grid-template-columns:46px 1fr;text-align:left;overflow-wrap:anywhere;align-items:center}
    .pod{grid-row:span 2;width:32px;height:40px;background:linear-gradient(90deg,#97a7bd,#fff,#bbcbe0);border-radius:50% / 15%;box-shadow:0 5px 14px #050912}
    .pod:before{content:'';display:block;background:#344562;border:3px solid #dce7f6;border-radius:50%;height:6px}
    .nodeDetails{padding:0 16px 16px;margin-top:16px;border-radius:14px;border:1px solid #304058}
    #alias{margin-top:6px}.mesh{margin-top:16px}
    :host{color-scheme:dark;--mint:#5ae7ce;--border:#243349}
    article{background:#080e18;border:none;border-radius:0;padding:0 0 18px}
    article.embedded{min-height:100vh;min-height:100dvh;padding:0 clamp(12px,2.6vw,48px) max(24px,env(safe-area-inset-bottom))}
    :focus-visible{outline:2px solid #8cead8;outline-offset:3px}
    button{transition:background .15s,border-color .15s}
    .top{display:flex;gap:clamp(22px,5vw,90px);align-items:center;border-bottom:1px solid var(--border);min-height:72px;margin-bottom:25px}
    .brand{display:flex;align-items:center;font-size:23px;letter-spacing:-1px;font-weight:700;gap:10px}
    .brand svg,nav svg{width:34px;height:34px;background:none}
    .top nav{margin:0;gap:18px}
    .top nav button{background:none;border:0;border-bottom:2px solid transparent;border-radius:0;display:flex;align-items:center;gap:8px;min-height:72px;padding:0 7px;color:#a6b6ca;font-weight:500}
    .top nav button[aria-pressed=true]{color:var(--mint);border-color:var(--mint)}
    .top nav button:hover{color:white}
    nav svg{width:18px;height:18px}
    #stamp{margin-left:auto;display:flex;align-items:center;gap:7px;font-weight:500;font-size:12px;color:#b6c6da}
    #stamp:before{display:block;width:7px;height:7px;border-radius:50%;content:'';background:#ffcd79}
    .embedded #stamp:before{background:var(--mint)}
    #board{margin:3px 0;color:#9badc6;font-size:13px}
    #body{min-width:0;overflow-anchor:none}
    #routerNav{margin:15px 0 20px}
    [hidden]{display:none!important}
    @container(max-width:1020px){.top{flex-wrap:wrap;gap:0;padding-top:13px;margin-bottom:17px}.top nav{width:100%;order:3;gap:6px;justify-content:space-between}.top nav button{min-height:50px;font-size:13px;padding:0 3px}.brand{font-size:20px}.brand svg{width:28px}.top nav svg{width:16px}.top #stamp{font-size:11px}.top nav button{gap:5px}}
    @container(max-width:510px){.top nav svg{display:none}.top nav{gap:1px}.top nav button{font-size:12px}#stamp{max-width:65%}}
    #language{font-size:13px;white-space:nowrap;color:var(--mint);padding:6px 11px;margin-left:12px}
    .top{column-gap:clamp(10px,2vw,34px)}
    @container(max-width:1020px){.top{column-gap:5px}#language{margin-left:5px}}
    @container(max-width:415px){#stamp{max-width:43%;font-size:10px;line-height:1.35}#language{padding:5px 8px;font-size:12px}}
    .vpnPage .row b{overflow-wrap:anywhere;max-width:100%}.vpnPage select:disabled,.vpnPage button:disabled{opacity:.55;cursor:default}
    .vpnPage .modeTag{width:fit-content}.vpnPage #vpnReview:not(:empty){padding:14px 18px;margin-top:15px;border:1px solid #827049;background:#151f30;border-radius:14px}
    .vpnPage #vpnReview .row{margin:7px 0}.vpnPage #vpnReview h3{margin-top:0}
    .activeVpn{margin:12px 0;padding:10px 12px;background:#123337;border:1px solid #28605e;color:var(--mint);border-radius:10px}
    .policyPicker{display:grid;gap:6px;margin:14px 0;max-width:100%;min-width:0}
    .policyPicker select,.policyPicker input{min-width:0;width:100%;color:inherit;background:#172639;border:1px solid #394e68;border-radius:9px;font:inherit;padding:11px}
    #reviewPolicy,#activatePolicy{color:#052a25;background:#62ddc6}
    .vpnPage[aria-busy=true]{opacity:.75}
    .vpnCatalog{border-bottom:1px solid #2a3b51;padding-bottom:18px;margin-bottom:18px}
    .vpnTools{margin:12px 0}.vpnTools input{margin:0;width:min(100%,310px)}
    #vpnFilters{gap:6px}#vpnFilters button{font-size:13px;padding:7px 10px}
    #vpnList{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(300px,100%),1fr));gap:12px;max-height:52vh;overflow:auto}
    .vpnCard{min-width:0;background:#142237;border:1px solid #31445d;border-radius:14px;padding:15px;overflow-wrap:anywhere}
    .vpnCard h3{font-size:19px;margin:3px 0 10px}.vpnCard .row{font-size:13px}
    .vpnCard button,.vpnCard .policyInfo{display:grid;grid-template-columns:1fr auto;align-items:center;width:100%;text-align:left;margin-top:6px}
    .vpnCard b,.vpnCard small{grid-column:1;min-width:0}.vpnCard i{grid-column:2;grid-row:1/3;font-style:normal;font-size:18px}
    .vpnProfiles{margin:14px 0;padding:0;border:0;min-width:0}
    .vpnProfiles legend{padding:0;margin-bottom:7px}
    .vpnProfiles>div{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(190px,100%),1fr));gap:9px}
    .vpnPage .vpnProfiles label{margin:0;display:flex;align-items:center;gap:10px;padding:13px;border:1px solid #334861;border-radius:12px;background:#142237;cursor:pointer;min-width:0}
    .vpnProfiles label:has(:checked){border-color:#55dbc5;background:#123337;color:var(--mint)}
    .vpnProfiles label:focus-within{outline:2px solid var(--mint);outline-offset:2px}
    .vpnPage .vpnProfiles input{width:16px;height:16px;flex:none;margin:0;padding:0;accent-color:var(--mint);cursor:pointer}
    .vpnProfiles b,.vpnProfiles small{display:block;overflow-wrap:anywhere}
    .vpnProfiles small{font-size:12px;margin-top:3px}
    #applyVpn,#reviewVpn:not(:disabled){color:#052a25;background:#62ddc6}
    @container(max-width:425px){.top nav button{font-size:11px;padding:0 1px}}
    #leave,#settings{font-size:13px;display:flex;align-items:center;gap:5px;padding:6px 9px}
    #settings svg{height:16px;width:16px;background:none}
    .settingsGrid{display:grid;grid-template-columns:1fr 1fr;gap:15px;margin-top:20px}
    .settingsGrid section{padding:18px;border:1px solid #2c3d55;background:#101b2b;border-radius:15px;min-width:0;overflow-wrap:anywhere}
    .settingsGrid h3:first-child{margin-top:0}.settingsGrid h3{font-size:17px}
    .settingsGrid p{font-size:13px;margin:8px 0 14px}.settingsGrid .row{margin-top:12px}
    .settingsGrid button{font-size:13px;color:var(--mint)}.settingsGrid label{display:grid;gap:5px;margin-bottom:12px}
    .settingsGrid select{width:100%;padding:10px;background:#172639;color:#edf5ff;border:1px solid #394e68;border-radius:8px;font:inherit}
    .modeTag{color:#88e8d3;background:#133334;padding:5px 10px;border-radius:8px;font-size:12px}
    @container(max-width:1180px){.top{flex-wrap:wrap;gap:6px;padding-top:12px}.top nav{order:3;width:100%;justify-content:space-between}.top nav button{min-height:45px}}
    @container(max-width:690px){.settingsGrid{grid-template-columns:1fr}.settingsGrid section{padding:14px}}
    @container(max-width:540px){.top #stamp{order:2;max-width:100%;width:100%;margin:3px 0}.top #language{margin-left:auto}.top #settings,.top #leave{font-size:12px;padding:6px}}
    .embedded .top{column-gap:clamp(8px,1.2vw,22px)}
    .sessionLinks{display:flex;gap:7px;align-items:center}
    .sessionLinks a{display:flex;align-items:center;gap:6px;font-size:13px;padding:6px 10px;white-space:nowrap}
    .sessionLinks svg{height:16px;width:16px;background:none}
    @container(max-width:1280px){
        .embedded .top{flex-wrap:wrap;gap:8px;padding-top:12px}
        .embedded .top nav{order:3;width:100%;justify-content:space-between}
        .embedded .top nav button{min-height:46px}
    }
    @container(max-width:650px){
        .embedded .top #stamp{order:2;width:100%;max-width:none;margin:0}
        .embedded .top #language{margin-left:auto}
        .embedded .top,.sessionLinks{gap:6px}
        .sessionLinks a{padding:8px}
        .sessionLinks span{display:none}
    }
    @container(max-width:380px){
        .embedded #settings{font-size:0;gap:0;padding:8px}
        .embedded .top nav{gap:2px}
    }
    </style><article class="${url?'embedded':''}">
    <header class=top><div class=brand><svg aria-hidden="true" viewBox="0 0 36 36" fill="none"><circle cx="18" cy="18" r="12" stroke="#52e5cf" stroke-width="4"/><ellipse cx="18" cy="18" rx="19" ry="6" transform="rotate(-37 18 18)" stroke="#949fff" stroke-width="2"/><circle cx="30" cy="8" r="3" fill="white"/></svg>Orbit</div>
    <nav aria-label="Primary"></nav><small id=stamp></small><button type=button id=language translate=no>中文</button><button id=settings><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h5m4 0h9M3 18h10m4 0h4"/><circle cx="10" cy="6" r="2.5"/><circle cx="15" cy="18" r="2.5"/></svg>Settings</button>
    ${url?`<div class="sessionLinks">
        <a href="${esc(url('status/overview'))}" title="Open LuCI" aria-label="Open LuCI"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 4h6v6M20 4 10 14M10 5H4v15h15v-6"/></svg><span>LuCI</span></a>
        <a href="${esc(url('logout'))}" title="Sign out" aria-label="Sign out"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 4H4v16h6m-1-8h12m-5-5 5 5-5 5"/></svg><span>Sign out</span></a>
    </div>`:'<button type=button id=leave>'+(snapshotLabel?'Lock snapshot':'Exit demo')+'</button>'}</header>
    <div id=routerHead hidden><h2>Router</h2><p id=board></p><nav id=routerNav aria-label="Router tools"></nav></div>
    <input hidden placeholder="Search leases by host, IP or MAC" aria-label="Search leases">
    <div id=body></div><div id=tools></div></article>`;
    orbitLanguage(root,!url);
    const labels = ['Traffic','Leases','SQM','Health','Tools','Overview','Inventory','Devices','Network map','Deco','Settings','VPN'];
    const events=[], policies=new Map();
    const choose=(i,iface)=>{
        const changed=i!==tab;
        resume=null;
        tab=i;if(i===0&&iface)selected=iface;
        if(i===9)mesh.open(iface);
        if(i===7){roomFilter=iface||'';refreshClients=null}
        draw();
        if(changed&&host.getBoundingClientRect().top<0)host.scrollIntoView({block:'start'});
    };
    const vpn=vpnView({send,live:!!url,esc,choose});
    const settings=orbitSettings({get,choose,probe,url,snapshotLabel,esc,limit});
    if(!url)get('#leave').onclick=()=>location.reload();
    get('#settings').onclick=()=>choose(10);
    const vitals=performancePanel(root,probe,!!url);
    const map=networkMap({root,vitals,initialNode:resume?.node,esc,choose,history,mbps,live:!!url,storageKey:'orbit.map.'+(url?'live':snapshotLabel?'snapshot':'demo')});
    const mesh=decoManager({root,choose,initial:resume,esc,label:map.label,live:!!url,send});
    const overview=overviewUI({get,esc,initialNode:resume?.node,mbps,age,history,choose,storageKey:'orbit.rooms.'+(url?'live':snapshotLabel?'snapshot':'demo')});
    const icon=[
        'M1 12h5l4-9 4 18 4-9h5',null,null,null,null,
        'M3 12h18v8H3zM6 12 3 4m15 8 3-8M6 16h1m3 0h1',
        null,'M2 4h14v12H2zM9 16v4m-4 0h8M18 9h4v11h-4z',
        'M9 3h6v6H9zM2 16h6v5H2zM16 16h6v5h-6zM12 9v4M5 16v-3h14v3',
        'M5 6a7 3 0 1 1 14 0a7 3 0 1 1-14 0v12a7 3 0 1 0 14 0V6M11 17h2'
    ];
    function addTab(container,i,primary){
        const b=document.createElement('button');
        b.type='button';
        if(primary&&icon[i])b.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" fill="none" stroke-width="1.7"><path d="'+icon[i]+'"/></svg>';
        b.append(primary&&i===5?'Router':labels[i]);
        b.dataset.tab=primary&&i===5?'router':i;
        b.onclick=()=>choose(i);
        get(container).append(b);
    }
    [8,9,7,0,11,5].forEach(i=>addTab('.top nav',i,true));
    [5,6,1,2,3,4].forEach(i=>addTab('#routerNav',i,false));
    get('input').oninput=draw;
    if(tab===1&&typeof resume?.query==='string')get('input').value=resume.query;
    position?.remember(()=>{
        const view=tab===7?refreshClients?.position():tab===11?vpn.position?.():
            tab===9?mesh.position():tab===8?map.position():tab===6?overview.position():
            tab===1?{query:get('input').value}:tab===0?{iface:selected}:{};
        return {tab,...view};
    });
    const tile = (name,v,sub='') => '<div class=tile><small>'+esc(name)+'</small><strong>'+esc(v)+'</strong>'+esc(sub)+'</div>';
    const table = (columns, rows) => '<div class=scroll><table><thead><tr>'+columns.map(c=>'<th>'+c+'</th>').join('')+
        '</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(c=>'<td>'+esc(c)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
    const link = ([title,path])=>url?'<a href="'+esc(url(path))+'">'+title+' ↗</a>':'<span class=tile>'+title+'</span>';
    function draw(){
        const {board,info,net,leases,sqm} = current;
        const body=get('#body');
        const routerTab=tab>0&&tab<7;
        get('#settings').setAttribute('aria-pressed',tab===10);
        get('#routerHead').hidden=!routerTab;
        root.querySelectorAll('nav button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.tab==='router'?routerTab:Number(b.dataset.tab)===tab));
        get('input').hidden=tab!==1;
        get('#tools').hidden=tab!==4;
        if(tab===7){
            const feed=current.deco||{leases:true,clients:(leases?.dhcp_leases||[]).map(l=>({
                name:l.hostname||'Unnamed device',ip:l.ipaddr,mac:l.macaddr
            }))};
            if(!refreshClients){
                const box=document.createElement('div');
                const summary=document.createElement('div');
                summary.id='deviceWan';
                body.replaceChildren(summary,box);
                refreshClients=clientTable(box,feed,url?'live':snapshotLabel?'snapshot':'sample',null,send,roomFilter,map.label,policies,settings.defaults(),{
                    activeLabels:vpn.activeLabels,
                    open:(c,render)=>vpn.device(root,c,current.vpn,render),
                    refresh:render=>vpn.refresh(current.vpn,render)
                },resume);
            }else refreshClients(feed);
            if(!get('#deviceWan').classList.contains('inspecting'))vitals.draw(get('#deviceWan'));
            return;
        }
        refreshClients=null;
        if(tab===11)return vpn(body,current.vpn,resume);
        if(tab===10)return settings.draw(body,current);
        if(tab===9){
            lastDeco=current.deco?.captured;
            return mesh.draw(body,current.deco);
        }
        if(tab===8)return map.draw(body,current);
        if(tab===4){body.textContent='';return}
        const missing = what => '<p class=warn>'+what+' unavailable. Check LuCI access and installed packages.</p>';
        if(tab===5)return overview.dashboard(body,current,events);
        if(tab===6)return overview.mesh(body,current);
        if(tab===0){
            const list=net?.interface || [];
            if(!list.length){body.innerHTML=missing('Interface data');return}
            const item=list.find(x=>x.interface===selected)||list.find(x=>x.interface==='wan')||list[0];
            selected=item.interface;
            const data=history.get(selected)||[], last=data.at(-1)||[];
            const peak=Math.max(1,...data.flat().filter(Number.isFinite));
            const dx=600/Math.max(1,data.length-1);
            const line=(idx,color)=>data.map((r,i)=>i&&r[idx]!=null&&data[i-1][idx]!=null?
                '<line stroke="'+color+'" stroke-width="2" vector-effect="non-scaling-stroke" x1="'+(dx*(i-1))+'" x2="'+(dx*i)+'" y1="'+(122-118*data[i-1][idx]/peak)+'" y2="'+(122-118*r[idx]/peak)+'"/>':'').join('');
            body.innerHTML='<h2>Network performance</h2><div id=performance></div><h2>Interface traffic</h2><div class=links>'+list.map((x,i)=>'<button type=button data-id="'+i+'" aria-pressed="'+(x===item)+'">'+esc(x.interface)+' · '+(x.up?'Up':'Down')+'</button>').join('')+'</div>'+
                '<div class=tiles>'+tile('Receive ↓',mbps(last[0]),'Mbps')+tile('Transmit ↑',mbps(last[1]),'Mbps')+
                tile('Interface uptime',age(item.uptime),item.l3_device||item.device)+'</div>'+
                '<p class=row><span><span class=good>Receive</span> / <span class=up>Transmit</span></span><small>Scale '+peak.toFixed(1)+' Mbps</small></p>'+
                '<div class=focusChart><output></output><svg tabindex=0 viewBox="0 0 600 126" preserveAspectRatio="none" role="img" aria-label="Recent interface traffic">'+line(0,'#55e7cf')+line(1,'#acacff')+'</svg></div>'+
                '<p>Last '+data.length+' samples · '+(last[0]==null?'Waiting for counters. ':'')+'Link state alone cannot confirm internet access.</p>'+
                table(['Protocol','IPv4','Gateway','DNS'],[[item.proto,item['ipv4-address']?.map(a=>a.address).join(', '),item.route?.find(r=>r.target==='0.0.0.0'&&+r.mask===0)?.nexthop,item['dns-server']?.join(', ')]]);
            vitals.draw(get('#performance'),true);
            inspectChart(body.querySelector('.focusChart svg'),data,mbps,data.map(r=>r.time));
            body.querySelectorAll('[data-id]').forEach(b=>b.onclick=()=>{selected=list[b.dataset.id].interface;draw()});
        } else if(tab===1){
            if(!Array.isArray(leases?.dhcp_leases)){body.innerHTML=missing('DHCP leases');return}
            const q=get('input').value.trim().toLowerCase();
            const rows=leases.dhcp_leases.filter(l=>[l.hostname,l.ipaddr,l.macaddr].join(' ').toLowerCase().includes(q));
            body.innerHTML='<p>'+rows.length+' IPv4 leases · A lease does not prove a device is online or identify its mesh node.</p>'+
                table(['Host','Address','MAC','Remaining'],rows.map(l=>[l.hostname||'Unknown',l.ipaddr,l.macaddr,l.expires===false?'Unlimited':age(Math.max(0,l.expires))]));
        } else if(tab===2){
            const previous=[...body.querySelectorAll('input')].map(x=>x.value);
            const rows=Object.values(sqm?.values||{}).filter(x=>x['.type']==='queue');
            body.innerHTML=(rows.length?table(['Device','Configured','Queue','Download','Upload','Overhead'],rows.map(x=>[x.interface,x.enabled==='1'?'Enabled':'Disabled',x.qdisc,limit(x.download),limit(x.upload),x.overhead])):sqm?.values?'<p>No SQM queues returned by LuCI.</p>':missing('SQM queues'))+
                '<p>Configured ceilings only. Zero disables shaping in that direction. Verify actual performance under load.</p>'+
                '<h3>Bandwidth calculator</h3><p>Enter measured speeds in Mbps and preview a percentage. No settings are applied.</p>'+
                '<div class=tiles><label>Download<input type=number min=0 max=100000 step=any value=500></label><label>Upload<input type=number min=0 max=100000 step=any value=40></label><label>Percent<input type=number min=1 max=100 value=90></label></div><strong class=good></strong>'+
                (url?'<div class=links>'+link(['Open SQM settings','network/sqm'])+'</div>':'');
            const fields=[...body.querySelectorAll('input')];
            function calc(){
                const [d,u,f]=fields.map(x=>x.valueAsNumber);
                body.querySelector('strong').textContent=fields.every(x=>x.checkValidity()&&x.valueAsNumber>0)?
                    '↓ '+Math.round(d*f*10)+' / ↑ '+Math.round(u*f*10)+' kbit/s':'Enter positive speeds and a percentage from 1 to 100.';
            }
            fields.forEach((x,j)=>{if(previous[j]!=null)x.value=previous[j];x.oninput=calc});calc();
        } else {
            if(!info){body.innerHTML=missing('System information');return}
            const mem=info.memory||{}, mib=x=>Number.isFinite(x)?Math.round(x/1048576)+' MiB':'—';
            body.innerHTML='<div class=tiles>'+tile('Uptime',age(info.uptime))+tile('Memory free',mib(mem.free),'of '+mib(mem.total))+tile('Available',mib(mem.available),'including reclaimable memory')+'</div>'+
                '<h3>System load</h3><div class=tiles>'+(info.load||[]).map((v,i)=>tile([1,5,15][i]+' min',(v/65536).toFixed(2))).join('')+'</div><p>Load averages count tasks, not CPU percentage.</p>';
        }
    }
    get('#tools').innerHTML='<p>'+(url?'Open native LuCI pages. Availability depends on firmware and permissions.':'Available through LuCI when installed. Preview links are inactive.')+'</p><div class=links>'+docs.map(link).join('')+'</div>';
    return function update(data,now){
        rememberTransitions(current.net,data.net,events,new Date().toLocaleTimeString());
        current=data;
        const list=data.net?.interface||[];
        const active=new Set(list.map(x=>x.interface));
        for(const name of history.keys())if(!active.has(name))history.delete(name);
        for(const x of list){
            const dev=x.l3_device||x.device, name=x.interface;
            const a=data.devices?.[dev]?.stats,b=prev?.names.get(name)===dev?prev?.devices?.[dev]?.stats:null;
            const rows=history.get(name)||[];
            rows.push(['rx_bytes','tx_bytes'].map(k=>rate(a?.[k],b?.[k],(now-prev?.now)/1000)));
            rows.at(-1).time=now;
            if(rows.length>61)rows.shift();
            history.set(name,rows);
        }
        vitals.record(wanSample(data.net,history,now,data.latency));
        prev={now,devices:data.devices,names:new Map(list.map(i=>[i.interface,i.l3_device||i.device]))};
        get('#board').textContent=[data.board?.model,data.board?.release?.description].filter(Boolean).join(' · ')||'Board information unavailable';
        get('#stamp').textContent=url?'Last check '+new Date().toLocaleTimeString():snapshotLabel||'Sample data · Offline';
        if(tab===9 && get('.deco') && current.deco?.captured===lastDeco && (!lastDeco||Date.now()/1000-lastDeco<=180)){
            mesh.check();return;
        }
        if(tab===8 && get('#roomName') && (root.activeElement===get('#roomName') || get('#roomName').value!==get('#roomName').defaultValue))return;
        if((tab===8||tab===0) && get('.inspecting'))return;
        if(tab===6 && get('#alias') && root.activeElement===get('#alias'))return;
        if(tab===6 && get('#alias') && get('#alias').value!==get('#alias').defaultValue)return;
        if(tab!==2 || !get('#body input') || JSON.stringify(data.sqm)!==lastQueues){
            const ready=refreshOrbitView(window,get('#body'),draw);
            if(resume){
                const target=tab;
                resume=null;
                position.restore(ready,()=>host.isConnected&&tab===target);
            }
        }
        lastQueues=JSON.stringify(data.sqm);
    };
}

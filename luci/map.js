function clientCount(n){
    return n+' '+(n===1?'client':'clients');
}

function meshLoad(feed){
    const online=feed.clients.filter(c=>c.online);
    return [...new Set(feed.nodes)].map((id,i)=>{
        const clients=online.filter(c=>c.node===id);
        return {id,i,clients,rates:nodeRates(clients),share:clients.length/Math.max(1,online.length)};
    });
}

// Room labels can change independently of the role reported by the controller.
function primaryDeco(nodes,details){
    return nodes.find(n=>details?.[n.id]?.main===true);
}

// Keep the collector's indices intact for selection, charts and outage simulation.
function decoOrder(nodes,details){
    const main=primaryDeco(nodes,details);
    const model=n=>String(details?.[n.id]?.model||'');
    const rank=n=>n===main?0:main&&model(n)===model(main)?1:2;
    return [...nodes].sort((a,b)=>rank(a)-rank(b)||model(a).localeCompare(model(b)));
}

function decoBadge(info={},esc){
    const model=String(info.model||'Deco');
    const family=/^BE/i.test(model)?'be':/^X/i.test(model)?'x':'other';
    const hw=String(info.hardware||'').replace(/^v(?=\d)/i,'');
    const fw=String(info.firmware||'').trim();
    const release=fw.match(/^v?(\d+(?:\.\d+)+)(?=\s|$)/i)?.[1]||fw;
    const role=info.main===true?'<span class=mainBadge>Main Deco</span>':'';
    return role+'<span class="modelTag '+family+'" translate=no>'+esc(model)+(hw?' · v'+esc(hw):'')+'</span>'+
        (release?'<span class=fwTag title="'+esc(fw)+'"><span>Firmware</span> <span translate=no>'+esc(release)+'</span></span>':'');
}

function simulatedRoute(links,disabled){
    return links.find(x=>x.up===true&&!disabled.has(x.interface))?.interface||null;
}

function inspectChart(svg,rows,mbps,times){
    const box=svg.parentElement,out=box.querySelector('output');
    let index=rows.length-1;
    function show(i){
        index=Math.max(0,Math.min(rows.length-1,i));
        const [rx,tx]=rows[index], left=index*100/Math.max(rows.length-1,1);
        const seconds=Math.round((times.at(-1)-times[index])/1000);
        out.textContent=(seconds?seconds+'s before latest':'Latest')+'  ·  ↓ '+mbps(rx)+'  ↑ '+mbps(tx)+' Mbps';
        box.style.setProperty('--cursor',left+'%');
        box.classList.add('inspecting');
        out.style.left=left+'%';
        out.style.transform='translateX(-'+left+'%)';
    }
    svg.onpointermove=svg.onpointerdown=e=>{
        const rect=svg.getBoundingClientRect();
        show(Math.round((rows.length-1)*(e.clientX-rect.left)/rect.width));
    };
    svg.onfocus=()=>show(index);
    svg.onkeydown=e=>{
        if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){
            e.preventDefault();
            show(e.key==='Home'?0:e.key==='End'?rows.length-1:index+(e.key==='ArrowLeft'?-1:1));
        }
    };
    svg.onblur=svg.onpointerleave=()=>box.classList.remove('inspecting');
}

// Pure what-if calculation. Preserve the original feed and every measured rate.
function meshScenario(nodes,details,outage,target,factor=1){
    const blocked=new Set();
    if(nodes.some(n=>n.id===outage)){
        blocked.add(outage);
        // Assume no alternate backhaul. A main Deco failure isolates the entire mesh.
        if(details[outage]?.main)nodes.forEach(n=>blocked.add(n.id));
        let size;
        do{
            size=blocked.size;
            for(const n of nodes)if(blocked.has(details[n.id]?.parent))blocked.add(n.id);
        }while(size!==blocked.size);
    }
    const options=nodes.filter(n=>!blocked.has(n.id)&&details[n.id]?.status==='connected');
    const destination=options.find(n=>n.id===target);
    const affected=nodes.filter(n=>blocked.has(n.id)).flatMap(n=>n.clients);
    const moving=destination?affected.filter(c=>/^band(2_4|5|6)(\+band(2_4|5|6))*$/.test(c.band)):[];
    const moved=new Set(moving);
    const rows=nodes.map(n=>{
        const failed=blocked.has(n.id);
        const clients=failed?[]:n===destination?n.clients.concat(moving):n.clients;
        const scaled=clients.map(c=>({
            down:Number.isFinite(c.down)?c.down*factor:null,
            up:Number.isFinite(c.up)?c.up*factor:null
        }));
        return {node:n,failed,count:clients.length,rates:nodeRates(scaled)};
    });
    return {options,rows,moving,stranded:affected.filter(c=>!moved.has(c))};
}

function openMeshScenario(root,feed,focus,label,esc){
    const nodes=meshLoad(feed),details=feed.details||{};
    const dialog=document.createElement('dialog');
    dialog.className='meshSim';
    dialog.setAttribute('aria-labelledby','meshSimTitle');
    const option=n=>'<option translate=no value="'+n.i+'">'+esc(label(n.id))+'</option>';
    dialog.innerHTML=`<div class=row><h3 id=meshSimTitle>Simulate Deco outage</h3><button id=closeSim>Close</button></div>
        <p>Simulation only · No router changes</p>
        <div class=simFields>
        <label>Failed Deco<select id=lost><option value="">No outage</option>${nodes.map(option).join('')}</select></label>
        <label>Move Wi-Fi clients to<select id=backup aria-describedby=simHint></select></label>
        <label>Traffic demand<select id=demand><option value="0.5">50%</option><option value="1" selected>100%</option><option value="1.5">150%</option><option value="2">200%</option><option value="3">300%</option></select></label></div>
        <p id=simHint></p><small>100% uses captured traffic. 200% doubles demand for every connected device.</small>
        <div id=impactSim aria-live=polite></div>
        <p>Assumes no alternate backhaul. Only Wi-Fi clients can move. Coverage and capacity are unknown. Rates show demand at the selected load.</p>
        <div class=row><small>Snapshot · ${feed.captured?new Date(feed.captured*1000).toLocaleString():'Sample data'}</small><button id=clearSim>Reset simulation</button></div>`;
    const get=q=>dialog.querySelector(q);
    const lost=get('#lost'),backup=get('#backup'),demand=get('#demand');
    function render(rebuild=false){
        const source=nodes[lost.value]?.id;
        if(rebuild){
            const {options}=meshScenario(nodes,details,source);
            backup.innerHTML='<option value="">Keep disconnected</option>'+options.map(option).join('');
            backup.disabled=!source||!options.length;
            get('#simHint').textContent=!source?'Choose a failed Deco to try moving clients.':
                details[source]?.main?'A main Deco outage isolates the entire mesh in this simulation.':
                !options.length?'No connected Deco remains outside the affected branch.':
                'Choose a backup for wireless devices. Wired devices stay disconnected.';
        }
        const {rows,moving,stranded}=meshScenario(nodes,details,source,nodes[backup.value]?.id,Number(demand.value));
        const max=Math.max(1,...rows.map(r=>Math.max(r.node.clients.length,r.count)));
        const list=(title,clients)=>'<details><summary>'+title+' · '+clients.length+'</summary><p translate=no>'+clients.map(c=>esc(c.name)).join(' · ')+'</p></details>';
        get('#impactSim').innerHTML='<div class=simLists>'+list('Moved',moving)+list('Disconnected',stranded)+'</div>'+
            '<div class=simCompare><small>Deco</small><small>Before</small><small>Simulated</small>'+
            rows.map(({node,failed,count,rates})=>
                '<div><b translate=no>'+esc(label(node.id))+'</b>'+(failed?'<small class=warn>Offline</small>':'')+'</div>'+
                '<div>'+clientCount(node.clients.length)+nodeSpeed(node.rates,true)+'<i style="width:'+100*node.clients.length/max+'%"></i></div>'+
                '<div>'+clientCount(count)+nodeSpeed(rates,true)+'<i style="width:'+100*count/max+'%"></i></div>'
            ).join('')+'</div><small>Client traffic · ↓ Download ↑ Upload · Mbps'+partialRates(rows.flatMap(r=>[r.rates,r.node.rates]))+'</small>';
    }
    lost.value=String(focus.i);
    lost.onchange=()=>render(true);
    backup.onchange=demand.onchange=()=>render();
    get('#clearSim').onclick=()=>{lost.value='';demand.value='1';render(true)};
    get('#closeSim').onclick=()=>dialog.close();
    dialog.onclose=()=>dialog.remove();
    render(true);
    root.append(dialog);
    dialog.showModal();
}

function networkMap({root,vitals,initialNode,esc,choose,history,mbps,storageKey,live}){
    const aliases=new Map(),disabled=new Set();
    let selected=initialNode,signal=false,editing=false,simulating=false,notice='';
    try{for(const [id,name] of JSON.parse(localStorage.getItem(storageKey)||'[]'))if(typeof name==='string')aliases.set(id,name)}catch{}
    const label=id=>aliases.get(id)||String(id).replaceAll('_',' ').replace(/\b\w/g,c=>c.toUpperCase());
    const colors=['#6ce1cd','#9fa7ff','#f2ba72','#79c6ff','#ee92bf','#bada79'];
    const title=x=>({wan:'Ethernet 1',secondwan:'Ethernet 2',wwan:'Wi-Fi repeater',tethering:'Tethering'}[x]||x);
    const art=(i,tall)=>i?'<svg viewBox="0 0 80 80"><defs><linearGradient id="d'+i+'"><stop stop-color="#78869c"/><stop offset=".3" stop-color="#edf6ff"/><stop offset=".7" stop-color="#d9e3f3"/><stop offset="1" stop-color="#8d9db7"/></linearGradient></defs><ellipse cx="40" cy="67" rx="26" ry="8" fill="#080f1b"/><path d="M16 '+(tall?18:29)+'V60a24 9 0 0 0 48 0V'+(tall?18:29)+'" fill="url(#d'+i+')"/><ellipse cx="40" cy="'+(tall?18:29)+'" rx="24" ry="9" fill="#f2f6ff"/><ellipse cx="40" cy="'+(tall?18:29)+'" rx="18" ry="6" fill="'+(tall?'#29354a':'#c3d1e1')+'"/><path d="M34 65h12" stroke="#00bb99" stroke-width="3" stroke-linecap="round"/></svg>':'<svg viewBox="0 0 130 80"><path d="M17 49L8 13M44 39L40 4M85 39L89 4M113 49L122 13" stroke="#899db9" stroke-width="6" stroke-linecap="round"/><path d="M5 50L29 32H100L125 50V65L65 75L5 65Z" fill="#24334b" stroke="#9eb1ce"/><path d="M5 50L29 32H100L125 50L65 61Z" fill="#586c8a"/><path d="M50 67h30" stroke="#53ffe0" stroke-width="3"/><text x="45" y="49" font-size="11" fill="white">GL.iNet</text></svg>'
    const style=document.createElement('style');
    style.textContent=`
    article{container-type:inline-size}.mapGrid{display:grid;grid-template-columns:minmax(0,1fr) 310px;gap:16px}
    .sky,.loadBox,.sim,.plotBox{border:1px solid #29394d;border-radius:16px;background:#101c2c;padding:16px;min-width:0}
    .sky{background:radial-gradient(ellipse,#13344799,transparent 67%),radial-gradient(#25364b .8px,transparent 1px) 0 0/18px 18px,#0a1320;display:flex;flex-direction:column}
    .stars{min-height:370px;position:relative;flex:1}.stars svg{background:none}
    .stars .orbits{position:absolute;inset:0;width:100%;height:100%}
    .orbitFlow{stroke-dasharray:2 25;animation:orbitDrift 4s linear infinite;stroke-linecap:round}
    @keyframes orbitDrift{to{stroke-dashoffset:-108}}
    .stars button{position:absolute;transform:translate(-50%,-50%);width:32%;padding:0;border:none;background:none;color:#edf5ff}
    .stars button svg{width:66px;height:61px;display:block;margin:auto;filter:drop-shadow(0 5px 8px #0009)}
    .stars button.hub svg{width:110px;height:72px}
    .stars button:hover svg,.stars button[aria-pressed=true] svg{filter:drop-shadow(0 0 11px var(--tone,#58efdd))}
    .stars button b,.stars button small{display:block;width:max-content;max-width:100%;background:#0c1a2aee;border-radius:5px;margin:auto;padding:0 4px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
    .stars button[aria-pressed=true] b{color:var(--tone)}.loadBox h3,.sim h3,.plotBox h3{margin:0}
    .loadBar{width:100%;margin-top:6px;text-align:left;padding:6px 8px;background:#122033;border-color:transparent}
    .loadBar i{display:block;height:4px;background:#28364c;border-radius:5px;margin-top:4px}
    .loadBar em{display:block;height:100%;background:var(--tone);border-radius:5px}
    .loadBar span span{max-width:75%;white-space:nowrap;text-overflow:ellipsis;overflow:hidden}
    .loadBox input{margin:6px 0}.loadBox .primary{background:#52e5cf;color:#071924;font-weight:600;width:100%;margin-top:10px}
    .sim,.plotBox{margin-top:15px}.sim button,.plotBox button,.loadBox button,.sky button{font-size:13px}
    .sim .tiles{margin-top:10px}.sim .tiles button{text-align:left}.sim b,.sim small{display:block}
    .focusChart{position:relative;margin:16px 0 8px}.focusChart svg{cursor:crosshair;touch-action:pan-y}
    .focusChart output{display:none;position:absolute;top:-9px;background:#060f1e;color:white;border:1px solid #38546a;padding:6px 8px;border-radius:8px;font-size:12px;white-space:nowrap;pointer-events:none;z-index:1}
    .focusChart.inspecting output{display:block}.focusChart.inspecting:after{content:'';position:absolute;top:0;bottom:0;left:var(--cursor);border-left:1px dashed #b6c4da;pointer-events:none}
    @container(max-width:860px){.mapGrid{grid-template-columns:1fr}.sky{padding:10px}.loadBox{padding:12px}}
    @container(max-width:480px){.stars button,.stars button small{font-size:11px}.stars button svg{width:49px}.stars button.hub svg{width:82px}.sim .tiles{grid-template-columns:1fr}.focusChart output{white-space:normal;min-width:155px}}
    .mainTitle{margin-bottom:20px;gap:12px}.mainTitle h2{font-size:29px;letter-spacing:-1px;line-height:1.2}
    .mainTitle p{margin:5px 0 0}.mainTitle button,.sky .switch button{display:flex;align-items:center;gap:8px}
    .mainTitle button svg,.editIcon svg,.sky .switch svg{width:17px;height:17px;background:none}
    .mainTitle .primary{background:#59e4cc;color:#04241f;border-color:#59e4cc;font-weight:650}
    .mainTitle .primary:hover,.loadBox .primary:hover{background:#95f1df}
    .mapGrid{grid-template-columns:minmax(0,1fr) minmax(304px,28%);gap:18px}
    .sky{background:radial-gradient(ellipse at 50% 49%,#1f56654d,transparent 53%),radial-gradient(#243446 .9px,transparent 1px) 0 0/19px 19px,#0c1522}
    .switch{display:flex;padding:3px;background:#09111d;border:1px solid #27394d;border-radius:10px}
    .sky .switch button{padding:5px 10px;background:none;border:none;font-size:12px;color:#9eb1c9;border-radius:7px}
    .sky .switch button[aria-pressed=true]{background:#1b3541;color:#70efda}
    .nodeSpeed{display:flex;gap:3px 9px;flex-wrap:wrap;font:600 13px/1.45 system-ui;font-variant-numeric:tabular-nums}
    .nodeSpeed span{white-space:nowrap}.nodeSpeed span:last-child{color:#aabbd1}
    .sky .nodeSpeed{justify-content:center;margin:3px auto 0;width:fit-content;background:#0c1522ed;border-radius:5px;padding:1px 3px}
    .sky .speedKey{font-size:12px;margin:7px 0 0;color:#b7c8dc}
    .sky .stars{min-height:426px}.stars button svg{transition:filter .2s,scale .2s;width:76px;height:68px}
    .stars button.hub svg{width:120px;height:76px}.stars button:hover svg{scale:1.09}
    .stars button b{font-size:14px}.stars button small{margin-top:1px}
    .stars button.hub:before{position:absolute;content:"";width:155px;height:66px;border:1px solid #42eedc42;border-radius:100%;top:28px;left:50%;transform:translateX(-50%);box-shadow:0 0 24px #65f2d51f,inset 0 0 22px #65f2d511}
    .stars button.hub b,.stars button.hub small{position:relative}.stars svg{overflow:visible}
    .loadBox,.plotBox,.sim{background:linear-gradient(130deg,#131f30,#101a29)}
    .loadBox{display:flex;flex-direction:column;gap:3px;padding:18px}.loadBox h3{font-size:17px;letter-spacing:-.35px}
    .loadBar{background:none;margin:0;padding:6px 9px}.loadBar[aria-pressed=true]{background:#1b293c;border-color:#3f5169;color:white}
    .loadBar[aria-pressed=true] b{color:var(--tone)}.loadBar b{font-variant-numeric:tabular-nums;font-weight:500}
    .loadBar:hover{background:#1b2a3e}.loadBar i{height:5px}.loadBar em{transition:width .3s}
    .nodeSummary{margin-top:auto;border-top:1px solid #2a384c;padding-top:12px}.nodeSummary h3{overflow-wrap:anywhere;max-width:78%}
    .nodeSummary .editIcon{padding:6px;color:#a3b9d2;background:none}
    .loadBox .primary{padding:11px}.loadBox .row:first-child{margin-bottom:6px}
    .sky small,.loadBox small{font-size:12px}.sky .status{color:#9fb3c9}
    .chartTitle{margin:22px 0 12px}.chartTitle h3{margin:0;font-size:18px;letter-spacing:-.5px}
    .plots{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,265px),1fr));gap:15px}
    .plotBox{margin:0;padding:15px 18px}.plotBox button{background:none;border:none;padding:0;font-size:15px;font-weight:650}
    .plotBox .rates{display:flex;gap:14px;align-items:baseline;font-size:18px;margin-top:10px;font-variant-numeric:tabular-nums}
    .rates small{font-size:12px;font-weight:500}.plotBox svg{height:82px}
    .focusChart{margin:12px 0 4px}.focusChart output{max-width:100%;white-space:normal;width:max-content}
    .meshSim{width:min(730px,96%);max-width:96%;max-height:92vh;overflow:auto;color:#edf5ff;background:#101b2b;border:1px solid #35516a;border-radius:18px;padding:20px;font:14px/1.45 system-ui}
    .meshSim::backdrop{background:#030812cc;backdrop-filter:blur(4px)}
    .meshSim h3{margin:0;font-size:19px}.meshSim p{font-size:13px;color:#b3c2d9;overflow-wrap:anywhere}.meshSim .row+p{color:#ffd491}
    .simFields,.simCompare,.simLists{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
    .simFields label{font-size:12px;color:#bed0e5;display:flex;flex-direction:column;justify-content:end}
    .simFields select{display:block;width:100%;margin-top:5px;background:#19293e;color:white;padding:9px 6px;border:1px solid #385069;border-radius:8px;font:14px system-ui}
    .simFields select:disabled{opacity:.5}.simLists{grid-template-columns:1fr 1fr;margin:14px 0}
    .simLists details{background:#143331;color:#78e5c9;border-radius:9px;padding:9px;min-width:0}.simLists details+details{background:#36262a;color:#ffb39d}.simLists summary{cursor:pointer}
    .simCompare{gap:0;font-size:13px;margin:12px 0}.simCompare>div{padding:8px 4px;border-top:1px solid #293a52;overflow-wrap:anywhere}
    .simCompare small{display:block}.simCompare>div:nth-child(3n){background:#132b38}.simCompare i{display:block;height:3px;background:#607998;margin-top:5px;border-radius:4px}.simCompare>div:nth-child(3n) i{background:#60e4ce}
    .simCompare .nodeSpeed{font-size:12px;gap:1px 6px}
    @media(max-width:560px){.meshSim{padding:12px}.simFields{grid-template-columns:1fr 1fr}.simFields label:last-child{grid-column:1/-1}.simCompare{font-size:12px}.simLists{font-size:12px}}
    .sim{margin:0 0 18px;border-color:#867044}.sim button[aria-pressed=true]{border-color:#67e9cc}
    @container(max-width:860px){.mapGrid{grid-template-columns:1fr}.loadBox{padding:14px;display:grid;grid-template-columns:1fr 1fr}.loadBox>.row,.nodeSummary{grid-column:1/-1}.nodeSummary{margin-top:8px}.sky{padding:12px}.loadBar span span{max-width:65%}}
    @container(max-width:520px){.mainTitle h2{font-size:24px}.mainTitle .row{width:100%}.mainTitle button{flex:1;justify-content:center;font-size:12px;padding:9px 4px}.sky>.row>b{font-size:12px}.sky .switch button{font-size:11px;padding:5px 7px}.stars button b{font-size:11px}.stars button small{font-size:10px}.stars button svg{width:57px}.stars button.hub svg{width:90px}.stars button.hub:before{width:115px}.sky .stars{min-height:405px}.sky .nodeSpeed{gap:0 4px;font-size:11px}.sky .speedKey{font-size:11px}.loadBar{padding:6px;font-size:12px}.loadBar .row{gap:3px}.loadBar span span{max-width:100%;flex-basis:100%}.loadBox>.row{margin-bottom:0}.nodeSummary{grid-row:1; margin:0 0 10px;border:0;border-bottom:1px solid #26384a;padding:0 0 14px}.chartTitle{gap:3px}.sky .status{font-size:11px}}
    .mainBadge,.modelTag{display:inline-flex;align-items:center;justify-content:center;width:fit-content;max-width:100%;padding:2px 7px;border-radius:6px;font:650 12px/1.4 system-ui;overflow-wrap:anywhere}
    .mainBadge{color:#2d210e;background:linear-gradient(110deg,#ffe6aa,#f6ba57);gap:5px;white-space:nowrap}
    .mainBadge:before,.mainLoad .row>span:before{display:inline-block;content:'';width:13px;height:11px;background:currentColor;clip-path:polygon(0 14%,26% 44%,50% 0,74% 44%,100% 14%,88% 80%,12% 80%,12% 88%,88% 88%,88% 100%,12% 100%)}
    .mainLoad .row>span:before{color:#ffcf76;margin-right:6px}
    .modelTag{color:#d1dced;background:#28364b}.modelTag.be{color:#87efdb;background:#103a39}.modelTag.x{color:#c5bbff;background:#292649}
    .fwTag{display:block;color:#b7c6dc;font-size:12px;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
    .selectedTags{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:6px 0}
    .sky .stars{min-height:548px;margin:8px 0}
    .sky .stars button:not(.hub){display:flex;flex-direction:column;align-items:center;gap:3px}
    .sky .stars button:not(.hub) svg{height:56px}
    .stars .mainUnit .mainBadge{position:absolute;bottom:100%;margin-bottom:1px}
    .stars button.mainUnit svg{filter:drop-shadow(0 0 13px #ffbb50ac)}
    .stars button.mainUnit b{color:#ffda8d}
    .stars button[aria-pressed=true]:not(.hub) b{box-shadow:0 0 0 1px currentColor}
    .stars .fwTag{background:#0c1522e6;padding:0 3px;border-radius:4px}
    .sky .mesh button{display:flex;flex-direction:column;gap:5px}.mesh .mainUnit{border-color:#ffcf76}
    @container(max-width:520px){
        .sky .stars{min-height:511px}.sky .stars button:not(.hub) svg{height:46px}
        .stars .mainBadge,.stars .modelTag,.stars .fwTag{font-size:10px;padding:1px 3px}
        .stars .mainBadge{gap:3px}.stars .mainBadge:before{width:11px;height:9px}
    }
    @container(max-width:335px){
        .stars button:not(.hub) b{font-size:10px;padding:0 1px}
    }
    @media(prefers-reduced-motion:reduce){.orbitFlow{animation:none}}`;
    root.append(style);
    function draw(body,data){
        const feed=data.deco;
        const nodes=feed?meshLoad(feed):[];
        const links=uplinks(data.net);
        const main=primaryDeco(nodes,feed?.details);
        const focus=nodes.find(n=>n.id===selected)||main||[...nodes].sort((a,b)=>b.clients.length-a.clients.length)[0];
        selected=focus?.id;
        const $=q=>body.querySelector(q);
        const now=feed?.captured?new Date(feed.captured*1000).toLocaleString():'';
        const stale=live&&feed&&Date.now()/1000-feed.captured>180;
        const stamp=stale?'Last known · '+now:now||'Sample data';
        const online=feed?.clients.filter(c=>c.online).length;
        const count=nodes.reduce((s,n)=>s+n.clients.length,0);
        const grid=nodes.length>6;
        const half=Math.ceil(nodes.length/2);
        const ordered=decoOrder(nodes,feed?.details);
        const slots=ordered.slice();
        if(main&&!grid&&half===3)[slots[0],slots[1]]=[slots[1],slots[0]];
        const points=[];
        slots.forEach((node,i)=>{
            const rowSize=i<half?half:nodes.length-half;
            points[node.i]=[(i%half+.5)*100/rowSize,i<half?20:82];
        });
        function lines(){
            return points.map(([x,y],i)=>{
                const node=nodes[i],d='M500 245 Q'+x*10+' 245 '+x*10+' '+y*5;
                const color=node===main?'#ffd17a':colors[i%6];
                return '<g stroke="'+color+'" opacity="'+(node===focus?1:.55)+'"><path d="'+d+'" stroke-width="'+(signal?1+node.share*14:1.5)+'" opacity=".55"/><path class=orbitFlow stroke-width="4" d="'+d+'"/></g>';
            }).join('');
        }
        function nodeButton(n){
            const [x,y]=points[n.i];
            const meta=feed.details?.[n.id];
            return '<button class="'+(n===main?'mainUnit':'')+'" data-pick="'+n.i+'" aria-pressed="'+(n===focus)+'" style="--tone:'+colors[n.i%6]+';left:'+x+'%;top:'+y+'%">'+art(n.i+1,meta?.model?.includes('BE'))+'<b>'+esc(label(n.id))+'</b>'+decoBadge(meta,esc)+'<small>'+clientCount(n.clients.length)+(signal?' · '+Math.round(n.share*100)+'%':'')+'</small>'+nodeSpeed(n.rates,true)+'</button>';
        }
        const model=data.board?.model?.replace(/^GL.iNet /,'')||'Gateway';
        const pencil='<svg aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="2"><path d="M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4"/></svg>';
        body.innerHTML=`<div class="mainTitle row"><div><h2>Network map</h2><p>${esc(model)} &nbsp; / &nbsp; ${focus?nodes.length+' Decos &nbsp; / &nbsp; '+online+' online devices':'Deco feed unavailable'}</p></div>
            <div class=row>${focus?'<button id=simDeco>Simulate Deco outage</button>':''}<button id=toggleSim aria-expanded="${simulating}"><svg aria-hidden="true" stroke="currentColor" stroke-width="1.8" fill="none" viewBox="0 0 24 24"><path d="M3 7h17l-4-4m5 14H4l4 4M20 7l-4 4M4 17l4-4"/></svg>${simulating?'Exit simulation':'Simulate failover'}</button>
            <button class=primary id=allClients>All devices →</button></div></div><div id=performance></div><div class=sim ${simulating?'':'hidden'}></div>`+(focus?`<div class=mapGrid><div class=sky>
            <div class=row><b>Mesh topology</b><div class=switch><button id=normal aria-pressed="${!signal}">Nodes</button><button id=weight aria-pressed="${signal}">Client load</button></div></div>
            <div class=speedKey>Client traffic · ↓ Download ↑ Upload · Mbps${partialRates(nodes.map(n=>n.rates))}</div>
            ${grid?'<div class="tiles mesh">'+ordered.map(n=>'<button class="'+(n===main?'mainUnit':'')+'" data-pick="'+n.i+'" aria-pressed="'+(n===focus)+'"><b>'+esc(label(n.id))+'</b>'+decoBadge(feed.details?.[n.id],esc)+'<small>'+n.clients.length+' devices</small>'+nodeSpeed(n.rates,true)+'</button>').join('')+'</div>':
            '<div class=stars><svg class=orbits viewBox="0 0 1000 500" preserveAspectRatio="none" fill="none" aria-hidden="true">'+lines()+'</svg><button class=hub style="left:50%;top:49%" id=gateway>'+art(0)+'<b>'+esc(model)+'</b><small>Gateway ↗</small></button>'+slots.map(nodeButton).join('')+'</div>'}
            <small class=status>Logical map · See Deco for reported uplinks${count<online?' · '+(online-count)+' unassigned':''}</small>
            </div><div class=loadBox><div class=row><h3>Client load</h3><small>${online} online</small></div>
            ${ordered.map(n=>'<button class="loadBar '+(n===main?'mainLoad':'')+'" data-pick="'+n.i+'" aria-pressed="'+(n===focus)+'" style="--tone:'+colors[n.i%6]+'"><span class=row><span>'+esc(label(n.id))+'</span><b>'+n.clients.length+' · '+Math.round(n.share*100)+'%</b></span><i><em style="width:'+100*n.share+'%"></em></i></button>').join('')}
            <div class=nodeSummary><div class=row><h3>${esc(label(focus.id))}</h3><button id=editRoom aria-label="Edit room label" title="Edit room label" class=editIcon>${pencil}</button></div>
            <div class=selectedTags>${decoBadge(feed.details?.[focus.id],esc)}</div>
            ${nodeSpeed(focus.rates)}
            <div ${editing?'':'hidden'}><label>Room label<input id=roomName maxlength=32 value="${esc(label(focus.id))}"></label>
            <div class=row><button id=saveName>Save label</button><button id=resetName>Reset</button><button id=cancelName>Cancel</button></div></div>
            <small role=status>${esc(notice)}</small>
            <button id=goDeco style="width:100%;margin-top:8px">Manage Deco →</button><button class=primary id=goClients>View ${clientCount(focus.clients.length)} →</button></div></div></div>
            <p class="${stale?'warn':''}" style="font-size:12px">Deco · ${esc(stamp)}</p>`:
            '<div class=loadBox><h3>Waiting for Deco data</h3><p>Connect to see nodes, Wi-Fi bands and device assignments.</p><button id=goDeco>Manage Deco →</button><button id=inventory>Browse DHCP candidates</button></div>')+
            '<div class="row chartTitle"><h3>Interface traffic</h3><small>Hover or tap to inspect · Mbps</small></div><div class=plots></div>';
        vitals.draw($('#performance'));
        $('#toggleSim').onclick=()=>{simulating=!simulating;disabled.clear();draw(body,data)};
        $('#allClients').onclick=()=>choose(7);
        if(focus){
            $('#simDeco').onclick=()=>openMeshScenario(root,feed,focus,label,esc);
            body.querySelectorAll('[data-pick]').forEach(b=>b.onclick=()=>{
                selected=nodes[+b.dataset.pick].id;notice='';editing=false;draw(body,data);
            });
            $('#weight').onclick=()=>{signal=true;draw(body,data)};
            $('#normal').onclick=()=>{signal=false;draw(body,data)};
            $('#goDeco').onclick=()=>choose(9,focus.id);
            $('#editRoom').onclick=()=>{editing=true;notice='';draw(body,data);$('#roomName').select()};
            $('#cancelName').onclick=()=>{editing=false;notice='';draw(body,data)};
            if($('#gateway'))$('#gateway').onclick=()=>choose(5);
            $('#goClients').onclick=()=>choose(7,focus.id);
            function save(name){
                if(name&&nodes.some(n=>n!==focus&&label(n.id).toLowerCase()===name.toLowerCase())){
                    $('.nodeSummary [role=status]').textContent='Choose a unique room name.';return;
                }
                editing=false; if(name)aliases.set(focus.id,name);else aliases.delete(focus.id);
                try{localStorage.setItem(storageKey,JSON.stringify([...aliases]));notice='Saved in this browser.'}
                catch{notice='Session only · Storage unavailable.'}
                draw(body,data);
            }
            $('#saveName').onclick=()=>save($('#roomName').value.trim());
            $('#roomName').onkeydown=e=>{if(e.key==='Enter')save(e.target.value.trim());if(e.key==='Escape')$('#cancelName').click()};
            $('#resetName').onclick=()=>save('');
        }else {$('#inventory').onclick=()=>choose(6);$('#goDeco').onclick=()=>choose(9)}
        const route=simulatedRoute(links,disabled);
        $('.sim').innerHTML='<div class=row><h3>Failover simulation</h3><button id=resetRoute>Reset simulation</button></div>'+
            '<p>Toggle a link to simulate failure in priority order. No routing changes are sent.</p><div class=tiles>'+
            links.map((x,i)=>'<button data-link="'+i+'" aria-pressed="'+(route===x.interface)+'" '+(!x.up?'disabled':'')+'><b>'+(i+1)+' · '+esc(title(x.interface))+'</b><small class="'+(route===x.interface?'good':disabled.has(x.interface)?'warn':'')+'">'+(!x.up?'Link down':disabled.has(x.interface)?'Failed · Restore':route===x.interface?'Simulated active · Fail':'Standby · Fail')+'</small></button>').join('')+
            '</div><p role=status class="'+(route?'good':'warn')+'">'+(route?'Simulated route → '+esc(title(route)):'No available simulated route')+'</p>';
        body.querySelectorAll('[data-link]').forEach(b=>b.onclick=()=>{
            const id=links[b.dataset.link].interface;
            if(disabled.has(id))disabled.delete(id);else disabled.add(id);
            draw(body,data);
        });
        $('#resetRoute').onclick=()=>{disabled.clear();draw(body,data)};
        $('.plots').innerHTML=links.map((x,i)=>{
            const rows=history.get(x.interface)||[], last=rows.at(-1)||[];
            return `<div class=plotBox><div class=row><button data-detail="${i}">${esc(title(x.interface))} ↗</button><small class="${x.up?'good':'warn'}">${x.up?'● Up':'○ Down'}</small></div>
            <div class=rates><span class=good>↓ ${mbps(last[0])}</span><span class=up>↑ ${mbps(last[1])}</span><small>Mbps</small></div>
            <div class=focusChart><output></output>${sparkline(rows)}</div>
            <div class=row><small>${rows.length>1?Math.round((rows.at(-1).time-rows[0].time)/1000)+'s earlier':'Waiting for samples'}</small><small>Latest</small></div></div>`;
        }).join('')||'<p>Interface data unavailable.</p>';
        body.querySelectorAll('[data-detail]').forEach(b=>{
            const x=links[+b.dataset.detail],rows=history.get(x.interface)||[];
            b.onclick=()=>choose(0,x.interface);
            const svg=b.closest('.plotBox').querySelector('svg');
            svg.setAttribute('aria-label',title(x.interface)+' traffic');
            if(rows.length){
                svg.setAttribute('tabindex','0');
                inspectChart(svg,rows,mbps,rows.map(r=>r.time));
            }
        });
    }
    return {draw,label,position:()=>({node:selected})};
}

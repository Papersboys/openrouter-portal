function meshLoad(feed){
    const online=feed.clients.filter(c=>c.online);
    return [...new Set(feed.nodes)].map((id,i)=>{
        const clients=online.filter(c=>c.node===id);
        return {id,i,clients,share:clients.length/Math.max(1,online.length)};
    });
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

function networkMap({root,esc,choose,history,mbps,storageKey,live}){
    const aliases=new Map(),disabled=new Set();
    let selected=null,signal=false,link='',notice='';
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
    @media(prefers-reduced-motion:reduce){.orbitFlow{animation:none}}`;
    root.append(style);
    function draw(body,data){
        const feed=data.deco;
        const nodes=feed?meshLoad(feed):[];
        const links=uplinks(data.net);
        const focus=nodes.find(n=>n.id===selected)||[...nodes].sort((a,b)=>b.clients.length-a.clients.length)[0];
        selected=focus?.id;
        const $=q=>body.querySelector(q);
        const now=feed?.captured?new Date(feed.captured*1000).toLocaleString():'';
        const stale=live&&feed&&Date.now()/1000-feed.captured>180;
        const stamp=stale?'Last known · '+now:now||'Sample data';
        const online=feed?.clients.filter(c=>c.online).length;
        const count=nodes.reduce((s,n)=>s+n.clients.length,0);
        const grid=nodes.length>6;
        const half=Math.ceil(nodes.length/2);
        const points=nodes.map(({i})=>[(i%half+.5)*100/(i<half?half:nodes.length-half),i<half?15:84]);
        function lines(){
            return points.map(([x,y],i)=>{
                const node=nodes[i],d='M500 245 Q'+x*10+' 245 '+x*10+' '+y*5;
                const color=colors[i%6];
                return '<g stroke="'+color+'" opacity="'+(node===focus?1:.55)+'"><path d="'+d+'" stroke-width="'+(signal?1+node.share*14:1.5)+'" opacity=".55"/><path class=orbitFlow stroke-width="4" d="'+d+'"/></g>';
            }).join('');
        }
        function nodeButton(n){
            const [x,y]=points[n.i];
            const meta=feed.details?.[n.id];
            return '<button data-pick="'+n.i+'" aria-pressed="'+(n===focus)+'" style="--tone:'+colors[n.i%6]+';left:'+x+'%;top:'+y+'%">'+art(n.i+1,meta?.model?.includes('BE'))+'<b>'+esc(label(n.id))+'</b><small>'+n.clients.length+' clients'+(signal?' · '+Math.round(n.share*100)+'%':'')+'</small></button>';
        }
        const model=data.board?.model||'Gateway';
        body.innerHTML=(focus?`<div class=mapGrid><div class=sky>
            <div class=row><b>${nodes.length} Decos · ${online} online clients</b><button id=weight aria-pressed="${signal}">Client load</button></div>
            ${grid?'<div class="tiles mesh">'+nodes.map(n=>'<button data-pick="'+n.i+'"><span class=pod></span>'+esc(label(n.id))+'<small>'+n.clients.length+' devices</small></button>').join('')+'</div>':
            '<div class=stars><svg class=orbits viewBox="0 0 1000 500" preserveAspectRatio="none" fill="none" aria-hidden="true">'+lines()+'</svg><button class=hub style="left:50%;top:49%" id=gateway>'+art(0)+'<b>'+esc(model)+'</b><small>Gateway ↗</small></button>'+nodes.map(nodeButton).join('')+'</div>'}
            <small>Logical connections · Physical backhaul unverified${count<online?' · '+(online-count)+' unassigned':''}</small>
            </div><div class=loadBox><div class=row><h3>Client load</h3><small>Share online</small></div>
            ${nodes.map(n=>'<button class=loadBar data-pick="'+n.i+'" aria-pressed="'+(n===focus)+'" style="--tone:'+colors[n.i%6]+'"><span class=row><span>'+esc(label(n.id))+'</span><b>'+n.clients.length+' · '+Math.round(n.share*100)+'%</b></span><i><em style="width:'+100*n.share+'%"></em></i></button>').join('')}
            <p>${esc(feed.details?.[focus.id]?.model||'Deco')} ${feed.details?.[focus.id]?.main?' · Main Deco':''}</p>
            <label>Room label<input id=roomName maxlength=32 value="${esc(label(focus.id))}"></label>
            <div class=row><button id=saveName>Save label</button><button id=resetName>Reset</button></div>
            <small role=status>${esc(notice)}</small>
            <button class=primary id=goClients>View ${focus.clients.length} clients →</button></div></div>
            <p class="${stale?'warn':''}">Deco · ${esc(stamp)}</p>`:
            '<div class=loadBox><h3>Waiting for Deco data</h3><p>Start the Deco collector to display room assignments and client load.</p><button id=inventory>Browse DHCP candidates</button></div>')+
            '<div class=sim></div><div class=plotBox></div>';
        if(focus){
            body.querySelectorAll('[data-pick]').forEach(b=>b.onclick=()=>{
                selected=nodes[+b.dataset.pick].id;notice='';draw(body,data);
            });
            $('#weight').onclick=()=>{signal=!signal;draw(body,data)};
            if($('#gateway'))$('#gateway').onclick=()=>choose(5);
            $('#goClients').onclick=()=>choose(7,focus.id);
            function save(name){
                if(name&&nodes.some(n=>n!==focus&&label(n.id).toLowerCase()===name.toLowerCase())){
                    $('[role=status]').textContent='Choose a unique room name.';return;
                }
                if(name)aliases.set(focus.id,name);else aliases.delete(focus.id);
                try{localStorage.setItem(storageKey,JSON.stringify([...aliases]));notice='Saved in this browser.'}
                catch{notice='Session only · Storage unavailable.'}
                draw(body,data);
            }
            $('#saveName').onclick=()=>save($('#roomName').value.trim());
            $('#roomName').onkeydown=e=>{if(e.key==='Enter')save(e.target.value.trim())};
            $('#resetName').onclick=()=>save('');
        }else $('#inventory').onclick=()=>choose(6);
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
        if(!links.some(x=>x.interface===link))link=links[0]?.interface;
        const rows=history.get(link)||[], last=rows.at(-1)||[];
        $('.plotBox').innerHTML='<div class=row><h3>Interface traffic</h3><small>Independent of simulation · Mbps</small></div><div class=links>'+
            links.map((x,i)=>'<button data-series="'+i+'" aria-pressed="'+(x.interface===link)+'">'+esc(title(x.interface))+'</button>').join('')+
            '</div><div class=row><b class=good>↓ Receive '+mbps(last[0])+'</b><b class=up>↑ Transmit '+mbps(last[1])+'</b></div><div class=focusChart><output></output>'+sparkline(rows)+'</div><small>Hover, tap or use arrow keys to inspect samples.</small>';
        body.querySelectorAll('[data-series]').forEach(b=>b.onclick=()=>{link=links[b.dataset.series].interface;draw(body,data)});
        if(rows.length){
            $('.plotBox svg').setAttribute('tabindex','0');
            inspectChart($('.plotBox svg'),rows,mbps,rows.map(r=>r.time));
        }
    }
    return {draw,label};
}

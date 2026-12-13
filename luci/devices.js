// This table is shared by the static export, the simulator and the LuCI view.
function clientMbps(kiloBytes){
    if(!Number.isFinite(kiloBytes)||kiloBytes<0)return '—';
    if(!kiloBytes)return '0';
    const rate=kiloBytes/125;
    return rate<0.01?'&lt;0.01':rate.toFixed(2);
}

// Each client belongs to at most one node. Do not roll satellite traffic into its parent.
function nodeRates(clients){
    function total(key){
        const values=clients.map(c=>c[key]).filter(v=>Number.isFinite(v)&&v>=0);
        if(!values.length)return '—';
        const sum=values.reduce((a,b)=>a+b,0);
        return (sum>0&&sum<1.25?(sum/125).toFixed(3):clientMbps(sum))+
            (values.length<clients.length?'*':'');
    }
    return {down:total('down'),up:total('up')};
}

function partialRates(rates){
    return rates.some(r=>r.down.endsWith('*')||r.up.endsWith('*'))?' · * Partial data':'';
}

function nodeSpeed({down,up},compact=false){
    return '<span class=nodeSpeed><span style="color:#72e6cd">↓'+down+'</span> <span style="color:#bbaeff">↑'+up+'</span>'+
        (compact?'':' <span>Mbps</span>')+'</span>';
}

function clientTable(host, feed, mode='snapshot',onTrace=null,send=null,initialRoom="",roomName=null,policies=new Map(),defaults={},vpn=null,resume=null){
    const root=host.attachShadow({mode:'open'});
    const $=selector=>root.querySelector(selector);
    const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
    const title=s=>s&&roomName?roomName(s):s?String(s).replaceAll('_',' ').replace(/\b\w/g,c=>c.toUpperCase()):'Unconfirmed';
    const band=s=>({band2_4:'2.4 GHz',band5:'5 GHz',band6:'6 GHz','band5+band6':'5 + 6 GHz',wired:'Wired'}[s]||s||'—');
    let room=initialRoom,sort=defaults.order||'total',reverse=false,previous='';
    root.innerHTML=`<style>
    :host{display:block;font:14px/1.45 system-ui,sans-serif;color:#edf3ff;--muted:#a1b1c8;--mint:#52e5cf;--violet:#abb1ff}
    *{box-sizing:border-box}.bar,.filters{display:flex;align-items:center;flex-wrap:wrap;gap:9px}.bar{justify-content:space-between}
    .actions .deviceVpn{padding:7px 5px;flex:none}.deviceVpn[aria-pressed=true]{background:#16403e;color:#78ebd7}
    .line .vpnBadge{display:block;width:fit-content;max-width:100%;margin-top:6px;padding:3px 7px;overflow-wrap:anywhere;
        color:#78ebd7;background:#123337;border:1px solid #28605e;border-radius:7px;font-size:12px;font-weight:600}
    .muted,small{color:var(--muted)}small{font-size:12px}h2{margin:0;font-size:23px;letter-spacing:-.7px}
    .links{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,148px),1fr));grid-auto-rows:1fr;gap:9px;margin:18px 0}
    .links button{display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:auto auto auto 1fr auto;min-width:0;text-align:left}
    .links .nodeTitle,.links .nodeMeta{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .links .nodeMeta{color:#a8b8d1;font-size:11px;min-height:1lh}
    .links .mainRoom{box-shadow:inset 0 3px #f0bd68}.mainRoom .nodeMeta{color:#ffda8d}
    .links b{display:block;font-size:21px;margin-top:5px}.links i{display:block;width:100%;height:3px;background:#2a374b;margin-top:8px}
    .links .nodeSpeed{display:flex;flex-wrap:wrap;align-content:start;gap:2px 6px;font-size:11px;font-variant-numeric:tabular-nums;margin:4px 0}
    .links em{display:block;height:100%;background:var(--mint)}
    button,select,input{font:inherit;border-radius:10px;padding:10px 12px;border:1px solid #2c3a51;color:inherit;background:#172235;max-width:100%}
    select,button{cursor:pointer}button:hover,button[aria-pressed=true]{background:#123239;color:var(--mint);border-color:#33817d}
    input{flex:1;min-width:180px;background:#0c1421}input::placeholder{color:var(--muted)}
    .legend{margin:14px 0;color:var(--muted);font-size:12px}.line{display:grid;grid-template-columns:minmax(160px,1.5fr) minmax(115px,1fr) minmax(90px,.8fr) repeat(2,minmax(90px,.9fr));align-items:center;gap:12px;border-bottom:1px solid #223146;padding:13px 9px}
    .head{position:sticky;top:0;background:#121e30;z-index:1;padding:8px 9px}.head button{border:0;text-align:left;background:none;padding:4px 0;font-size:13px;color:var(--muted)}
    .head button:hover,.head button.active{color:var(--mint)}.line:not(.head):hover{background:#162339}
    .line b{overflow-wrap:anywhere;display:block}.line small{display:block;margin-top:3px}.node{display:flex;gap:8px;align-items:center;overflow-wrap:anywhere}
    .node:before{content:'';display:block;border-radius:3px;width:8px;height:13px;background:var(--tone);flex:none}
    .rate{font-variant-numeric:tabular-nums;color:var(--mint);font-weight:600}.tx{color:var(--violet)}.rate i{display:block;margin-top:5px;height:3px;background:currentColor;border-radius:2px}
    .rtt{font-variant-numeric:tabular-nums;font-weight:600;color:#a1b1c8}
    .rtt i{display:block;height:3px;margin-top:5px;background:currentColor;border-radius:2px}
    .rtt small{display:inline}.rtt.low{color:#78e0bc}.rtt.mid{color:#ffca75}.rtt.high{color:#ffa495}
    .path small{margin-left:16px}.legend{gap:6px 14px}
    @media(max-width:880px){
        .line .rtt{grid-column:1/-1;display:flex;align-items:center;gap:6px}
        .line .rtt:before{content:'LAN latency';color:var(--muted);font-size:12px}
        :host(:lang(zh)) .line .rtt:before{content:'局域网延迟'}
        .line .rtt i{max-width:38%;margin:0 0 0 6px}
        .line .id{grid-column:1;min-width:0}.path{justify-self:end}
    }
    .pill{font-size:12px;background:#213045;padding:4px 8px;border-radius:8px;justify-self:start}
    .foot{color:#95a4bc;margin-top:16px;font-size:12px}.warn{color:#ffd489}
    @media(max-width:760px){.head{display:none}.line{grid-template-columns:1fr 1fr;gap:10px;padding:15px 4px}
    .line .rate:before{content:'↓ Download ';display:block;font-size:12px}.line .tx:before{content:'↑ Upload '}
    .links{grid-template-columns:repeat(2,minmax(0,1fr))}.links button{font-size:13px;padding:8px}.filters input{flex-basis:100%}select{flex:1;min-width:110px}}
    @media(max-width:880px){:host(:lang(zh)) .line .rate:before{content:'↓ 下载 '}:host(:lang(zh)) .line .tx:before{content:'↑ 上传 '}}
    </style><div class=bar><h2>Devices</h2><small id=time></small></div>
    <div id=nodes class=links></div>
    <div class=filters><input type=search placeholder="${vpn?'Search device, room, IP, MAC or VPN policy':'Search device, room, IP or MAC'}" aria-label="Search devices">
    <select id=scope aria-label="Device status"><option value=online>Online</option><option value=active>Moving data</option><option value=offline>Offline</option><option value=all>All devices</option></select>
    <select id=order aria-label="Order devices"><option value=total>Most traffic</option><option value=down>Download</option><option value=up>Upload</option><option value=lanMs>LAN latency</option><option value=name>Device name</option><option value=node>Mesh node</option><option value=band>Connection</option></select></div>
    <div class="bar legend"><span id=count aria-live=polite></span><span id=pathInfo></span></div>
    <div class=boostNote role=status aria-live=polite></div><div class="line head"></div><div id=rows></div><div class=foot id=note></div>`;
    $('#scope').value=initialRoom?'online':defaults.scope||'online';
    if(resume){
        const prefs=deviceDefaults(resume);
        sort=prefs.order;
        reverse=resume.reverse===true;
        $('#scope').value=prefs.scope;
        if(typeof resume.query==='string')$('input').value=resume.query;
    }
    $('#order').value=sort;
    const boost=boostControls(root,mode,send,policies);
    const bindControls=controlDialog(root,mode,send,esc,policies,title,boost);
    const keys=['name','node','down','up','lanMs'];
    const headings=['Device','Mesh node','↓ Download','↑ Upload','LAN latency'];
    keys.forEach((k,i)=>{
        const b=document.createElement('button');b.type='button';b.textContent=headings[i];
        b.onclick=()=>{reverse=k===sort?!reverse:false;sort=k;$('#order').value=k;render()};
        $('.head').append(b);
    });
    $('.head').insertAdjacentHTML('beforeend','<small>Controls</small>');
    const colors=['#6ce1cd','#9fa7ff','#f2ba72','#79c6ff','#ee92bf','#bada79'];
    const value=(r,k)=>k==='node'?(r.node?title(r.node):null):k==='total'?(r.down??0)+(r.up??0):r[k];
    function render(){
        const clients=feed?.clients||[], online=clients.filter(c=>c.online), nodes=feed?.nodes||[];
        const stamp=feed?.captured?new Date(feed.captured*1000).toLocaleString():'';
        const stale=mode==='live'&&Date.now()/1000-feed?.captured>180;
        $('#time').textContent=mode==='sample'?'Simulated devices':stamp?(stale?'Last known · ':'Snapshot · ')+stamp:'DHCP only';
        $('#time').className=stale?'warn':'';
        const options=['',...new Set(nodes)];
        if(!options.includes(room)||feed?.leases)room='';
        const groups=options.map(n=>online.filter(c=>!n||c.node===n));
        const counts=groups.map(g=>g.length),rates=groups.map(nodeRates);
        const meta=options.map(n=>n&&feed?.details?.[n]);
        const nodeKey=JSON.stringify([options,counts,rates,room,meta.map(m=>[m?.model,m?.main])]);
        if(previous!==nodeKey){
            $('#nodes').innerHTML=feed?.leases?'':options.map((n,i)=>{
                const info=meta[i];
                const heading=i?'<span class=nodeTitle translate=no>'+esc(title(n))+'</span>':'<span class=nodeTitle>All nodes</span>';
                const model=i?(info?.main?'Main Deco · ':'')+esc(info?.model||'Deco'):'Online devices';
                const share=100*counts[i]/Math.max(1,online.length);
                return '<button class="'+(info?.main?'mainRoom':'')+'" type=button aria-pressed="'+(n===room)+'">'+
                    heading+'<span class=nodeMeta>'+model+'</span><b>'+counts[i]+'</b>'+nodeSpeed(rates[i])+
                    '<i><em style="width:'+share+'%;background:'+(i?colors[(i-1)%6]:'#52e5cf')+'"></em></i></button>';
            }).join('');
            $('#nodes').querySelectorAll('button').forEach((b,i)=>b.onclick=()=>{room=options[i];$('#scope').value='online';render()});
            previous=nodeKey;
        }
        const q=$('input').value.toLowerCase().trim(),scope=$('#scope').value;
        $('#scope').hidden=!!feed?.leases;
        const routes=new Map(clients.map(c=>[c,vpn?.activeLabels(c.mac)||[]]));
        const rows=clients.filter(c=>(!room||c.node===room)&&(feed?.leases||scope==='all'||(scope==='offline'?!c.online:scope==='active'?c.online&&value(c,'total')>0:c.online))&&
            [c.name,c.ip,c.mac,c.node,title(c.node),band(c.band),...routes.get(c)].join(' ').toLowerCase().includes(q));
        rows.sort((a,b)=>{
            const av=value(a,sort),bv=value(b,sort);
            if(av==null||bv==null)return Number(av==null)-Number(bv==null);
            return (reverse?-1:1)*(typeof av==='number'?bv-av:String(av).localeCompare(String(bv)))||a.name.localeCompare(b.name);
        });
        $('.head').querySelectorAll('button').forEach((b,i)=>{
            const chosen=sort===keys[i];
            b.className=chosen?'active':'';
            b.textContent=headings[i]+(chosen?((i<2)!==reverse?' ↑':' ↓'):'');
        });
        $('#count').textContent=feed?.leases?rows.length+' leases · Connection status unavailable':rows.length+' shown · '+online.length+' online · '+(clients.length-online.length)+' offline';
        $('#pathInfo').textContent=(!feed?.lanProbe?'LAN latency unavailable':mode==='sample'?'Simulated LAN ping':feed.lanSource==='mac'?'LAN ping · Mac → device':'LAN ping · Collector → device')+partialRates(rates);
        const peak=Math.max(1,...rows.flatMap(c=>[c.down,c.up]).filter(Number.isFinite));
        function speed(n,up){
            if(!Number.isFinite(n))return '<span class="rate '+(up?'tx':'')+'">—</span>';
            return '<span class="rate '+(up?'tx':'')+'">'+clientMbps(n)+' <small style="display:inline">Mbps</small><i style="width:'+(n?Math.max(2,n*100/peak):0)+'%"></i></span>';
        }
        function latency(c){
            const ms=c.lanMs;
            if(!Number.isFinite(ms))return '<span class=rtt>'+(c.pingTimeout?'No reply':feed.lanProbe&&c.online&&!c.ip?'No IP':'—')+'</span>';
            const level=ms<10?'low':ms<50?'mid':'high';
            return '<span class="rtt '+level+'">'+ms.toFixed(1)+' <small>ms</small><i style="width:'+Math.max(3,Math.min(100,ms))+'%"></i></span>';
        }
        function vpnBadges(c,i){
            const labels=routes.get(c);
            if(!labels.length)return '';
            return '<div id="vpnRoute'+i+'">'+labels.map(label=>'<span class=vpnBadge><span>VPN policy</span> '+
                '<span translate=no>'+esc(label)+'</span></span>').join('')+'</div>';
        }
        function vpnButton(c,i){
            if(!vpn)return '';
            const active=routes.get(c).length>0;
            return '<button type=button class=deviceVpn data-vpn="'+i+'" aria-label="VPN · '+esc(c.name)+
                '" aria-pressed="'+active+'"'+(active?' aria-describedby="vpnRoute'+i+'"':'')+'>'+(active?'✓ VPN':'VPN')+'</button>';
        }
        $('#rows').innerHTML=rows.map((c,i)=>'<div class=line><div class=id>'+(onTrace?'<button type=button data-trace="'+i+'">'+esc(c.name)+' ↗</button>':'<b>'+esc(c.name)+'</b>')+'<small>'+esc([c.ip,c.mac].filter(Boolean).join(' · '))+'</small>'+vpnBadges(c,i)+'</div>'+
            '<div class=path>'+(c.node?'<span class=node style="--tone:'+colors[nodes.indexOf(c.node)%6]+'">'+esc(title(c.node))+'</span>':'<span class=muted>'+(!feed?.leases&&!c.online?'Offline':c.conflict?'Multiple reports':'Unconfirmed')+'</span>')+
            '<small>'+esc(band(c.band))+'</small></div>'+speed(c.down,false)+speed(c.up,true)+latency(c)+'<div class=actions>'+vpnButton(c,i)+'<button type=button class=boost data-boost="'+i+'"></button><button type=button class=manage data-control="'+i+'">Manage</button></div></div>').join('')||'<p>No matching devices.</p>';
        root.querySelectorAll('[data-trace]').forEach(b=>b.onclick=()=>onTrace(rows[b.dataset.trace]));
        if(vpn)root.querySelectorAll('[data-vpn]').forEach(b=>b.onclick=()=>vpn.open(rows[b.dataset.vpn],render));
        boost.bind(rows,clients,stale,bindControls(rows));
        $('#note').textContent=feed?.leases?'Only DHCP leases are available. Connect the Deco collector for mesh nodes and per-device rates.':'LAN latency measures the local path to each device. A device may ignore ping. A dash means no reading. Zero means idle.';
    }
    $('input').oninput=render;$('#scope').onchange=()=>{if(['all','offline'].includes($('#scope').value))room='';render()};$('#order').onchange=()=>{sort=$('#order').value;reverse=false;render()};
    render();
    if(vpn)vpn.refresh(render);
    const update=next=>{
        feed=next;
        render();
        if(vpn&&mode==='live'&&!document.hidden)vpn.refresh(render);
    };
    update.position=()=>({room,scope:$('#scope').value,order:sort,reverse,query:$('input').value});
    return update;
}

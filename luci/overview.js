    function sparkline(rows) {
        const peak=Math.max(0.1,...rows.flat().filter(Number.isFinite));
        const curve=index=>rows.map((r,j)=>{
            const v = r[index];
            if(!Number.isFinite(v))return '';
            return (Number.isFinite(rows[j-1]?.[index])?'L':'M')+(300*j/Math.max(1,rows.length-1))+' '+(58-53*v/peak);
        }).join('');
        return '<svg viewBox="0 0 300 64" preserveAspectRatio="none" role="img" aria-label="Receive and transmit rates">'+
            ['#55e7cf','#acacff'].map((c,i)=>'<path d="'+curve(i)+'" fill="none" stroke="'+c+'" stroke-width="2" vector-effect="non-scaling-stroke"/>').join('')+'</svg>';
    }
// Only use the configured WAN names or interfaces advertising a default route.
function uplinks(net) {
    const priority = ['wan','secondwan','wwan','tethering'];
    const rank = i => priority.includes(i.interface) ? priority.indexOf(i.interface) : priority.length;
    return (net?.interface || []).filter(i => rank(i)<priority.length ||
        i.route?.some(r=>Number(r.mask)===0 && ['0.0.0.0','::'].includes(r.target)))
        .sort((a,b)=>rank(a)-rank(b));
}

function meshCandidates(leases) {
    return (leases?.dhcp_leases || []).filter(l=>/^(deco|eero)([-_ .]|$)/i.test(l.hostname||''));
}

function rememberTransitions(previous, current, log, timestamp) {
    if(!previous || !current)return;
    const previousState = new Map(uplinks(previous).map(i=>[i.interface,i.up]));
    for(const i of uplinks(current)){
        const old = previousState.get(i.interface);
        if(typeof old==='boolean' && typeof i.up==='boolean' && old!==i.up)
            log.unshift({time:timestamp,name:i.interface,up:i.up});
    }
    log.length=Math.min(log.length,30);
}

function overviewUI({get,esc,initialNode,mbps,age,history,choose,storageKey}) {
    const labels = {wan:'Ethernet 1',secondwan:'Ethernet 2',wwan:'Wi-Fi repeater',tethering:'Tethering'};
    let aliases={}, selected=initialNode||'', failed=false;
    try{aliases=JSON.parse(localStorage.getItem(storageKey)||'{}')||{}}catch{failed=true}
    function dashboard(body,data,events){
        const links=uplinks(data.net);
        const nodes=meshCandidates(data.leases);
        const leaseCount=data.leases?.dhcp_leases?.length;
        body.innerHTML='<div class="row"><h3>Internet interfaces</h3><small>Link state · select for details</small></div>'+
            '<div class="tiles linksGrid">'+links.map((x,i)=>{
                const rows=history.get(x.interface)||[], v=rows.at(-1)||[];
                return '<button type="button" data-wan="'+i+'"><span class="row"><b>'+esc(labels[x.interface]||x.interface)+'</b><small class="'+(x.up?'good':'warn')+'">'+(x.up?'● Up':'○ Down')+'</small></span>'+
                    '<div class="rates"><span class="good">↓ '+mbps(v[0])+'</span> <span class="up">↑ '+mbps(v[1])+'</span> <small>Mbps</small></div>'+
                    sparkline(rows)+'<small>'+esc(x.l3_device||x.device)+' · '+age(x.uptime)+'</small></button>';
            }).join('')+'</div>'+(links.length?'':'<p class=warn>No WAN interface data available.</p>')+
            '<p>Rates use device counters. An up link does not establish which route is active.</p>'+
            '<div class="tiles summary">'+[
                ['Mesh candidates',leaseCount==null?'—':nodes.length,6],
                ['DHCP leases',leaseCount??'—',1],
                ['Router uptime',age(data.info?.uptime),3]
            ].map(([title,value,tab])=>'<button type="button" data-page="'+tab+'"><small>'+title+' ↗</small><strong>'+value+'</strong></button>').join('')+'</div>'+
            '<h3>Link changes</h3>'+(events.length?events.map(e=>'<div class="row event"><span>'+esc(labels[e.name]||e.name)+'</span><span class="'+(e.up?'good':'warn')+'">'+(e.up?'Link restored':'Link down')+' · '+esc(e.time)+'</span></div>').join(''):'<p>No transitions observed since opening this view.</p>');
        body.querySelectorAll('[data-wan]').forEach(b=>b.onclick=()=>choose(0,links[b.dataset.wan].interface));
        body.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>choose(Number(b.dataset.page)));
    }
    function mesh(body,data){
        const nodes=meshCandidates(data.leases);
        const key=n=>String(n.macaddr||n.ipaddr||'').toUpperCase();
        const name=n=>aliases[key(n)]||n.hostname;
        const focused=nodes.find(n=>key(n)===selected)||nodes[0];
        body.innerHTML='<div class="row"><h3>Mesh inventory</h3><small>Source · DHCP hostnames</small></div>'+
            '<p>These entries identify possible mesh devices. Parent links, radio bands and attached clients require controller data.</p>'+
            '<div class="tiles mesh">'+nodes.map((n,i)=>'<button type="button" data-node="'+i+'" aria-pressed="'+(n===focused)+'"><span class="pod"></span><b>'+esc(name(n))+'</b><small>'+esc(n.ipaddr==='Hidden'?n.macaddr:n.ipaddr)+'</small></button>').join('')+'</div>';
        if(!focused){
            body.insertAdjacentHTML('beforeend','<p class="warn">'+(data.leases?.dhcp_leases?'No Deco or eero hostnames found.':'DHCP data unavailable.')+'</p>');
            return;
        }
        selected=key(focused);
        body.insertAdjacentHTML('beforeend','<div class="nodeDetails"><h3>'+esc(focused.hostname)+'</h3><p>'+esc(focused.macaddr)+' · Lease '+(focused.expires===false?'unlimited':age(focused.expires))+'</p>'+
            '<label>Room label<input id="alias" maxlength="36" placeholder="Room name" value="'+esc(aliases[selected]||'')+'"></label>'+
            '<div class="row"><button type="button" id="saveRoom">Save label</button><small role="status">'+(failed?'Browser storage unavailable.':'Saved only in this browser. Clear the field to remove a label.')+'</small></div></div>');
        body.querySelectorAll('[data-node]').forEach(b=>b.onclick=()=>{selected=key(nodes[b.dataset.node]);mesh(body,data)});
        get('#saveRoom').onclick=()=>{
            const value=get('#alias').value.trim();
            if(value)aliases[selected]=value;else delete aliases[selected];
            try{localStorage.setItem(storageKey,JSON.stringify(aliases));failed=false}catch{failed=true}
            mesh(body,data);
            get('[role=status]').textContent=failed?'Session only · storage unavailable':value?'Label saved in this browser':'Label cleared';
        };
    }
    return {dashboard,mesh,position:()=>({node:selected})};
}

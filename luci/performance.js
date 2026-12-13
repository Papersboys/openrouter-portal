// Network totals use each physical uplink counter once. Never fill missing rates with zeros.
function wanSample(net,history,time,probe){
    const devices=new Set(), totals=[0,0];
    let complete=true;
    for(const link of uplinks(net)){
        if(!link.up)continue;
        const dev=link.l3_device||link.device;
        if(!dev){complete=false;continue}
        if(devices.has(dev))continue;
        devices.add(dev);
        const pair=history.get(link.interface)?.at(-1);
        for(let i=0;i<2;i++){
            if(pair?.time!==time||!Number.isFinite(pair[i]))totals[i]=null;
            else if(totals[i]!==null)totals[i]+=pair[i];
        }
    }
    const ok=complete&&devices.size;
    const ms=Number.isFinite(probe?.ms)&&probe.ms>=0?probe.ms:null;
    return {time,down:ok?totals[0]:null,up:ok?totals[1]:null,ms,
        timeout:ms===null&&probe?.timeout===true,source:probe?.source||'none'};
}

function performanceStats(rows){
    const times=rows.map(r=>r.ms).filter(Number.isFinite);
    const deltas=[];
    for(let i=1;i<rows.length;i++){
        const a=rows[i-1],b=rows[i];
        if(Number.isFinite(a.ms)&&Number.isFinite(b.ms)&&b.time-a.time<=20000)
            deltas.push(Math.abs(a.ms-b.ms));
    }
    const mean=arr=>arr.length?arr.reduce((a,b)=>a+b,0)/arr.length:null;
    return {average:mean(times),jitter:mean(deltas),replies:times.length,
        missed:rows.filter(r=>r.timeout).length};
}

function metricPlot(rows,key){
    const first=rows[0].time,span=rows.at(-1).time-first;
    const peak=Math.max(0.001,...rows.map(r=>r[key]).filter(Number.isFinite));
    const groups=[];
    let segment;
    for(const [i,row] of rows.entries()){
        const x=span?300*(row.time-first)/span:300;
        if(!Number.isFinite(row[key])){segment=null;continue}
        if(!segment||row.time-rows[i-1].time>20000){
            segment=[];groups.push(segment);
        }
        segment.push([x,52-48*row[key]/peak]);
    }
    const paths=groups.map(points=>{
        const path='M'+points.map(p=>p.join(' ')).join(' L');
        const start=points[0][0];
        if(points.length===1)return '<circle cx="'+start+'" cy="'+points[0][1]+'" r="2" fill="currentColor"/>';
        return '<path d="'+path+' V56 H'+start+' Z" fill="url(#fade-'+key+')"/>'+
            '<path d="'+path+'" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="2" vector-effect="non-scaling-stroke"/>';
    }).join('');
    return '<defs><linearGradient id="fade-'+key+'" x2="0" y2="1"><stop stop-color="currentColor" stop-opacity=".32"/><stop offset="1" stop-color="currentColor" stop-opacity=".01"/></linearGradient></defs>'+paths;
}

function internetStatus(item){
    if(item.source==='local')return ['Local response only','neutral'];
    if(item.timeout)return ['No ping reply','high'];
    if(!Number.isFinite(item.ms))return ['Latency unavailable','neutral'];
    return item.ms<50?['Low latency','low']:item.ms<100?['Moderate latency','mid']:['High latency','high'];
}

function performancePanel(root,probe,live){
    const series=[];
    let release;
    const style=document.createElement('style');
    style.textContent=`
    .vitals{margin:0 0 18px;min-width:0}h2+.vitals{margin-top:12px}
    .wanTitle{display:flex;align-items:center;flex-wrap:wrap;gap:6px 12px;margin:0 0 10px}
    .wanTitle b{font-size:16px}.wanTitle span{border-radius:6px;background:#1a2b3d;font-size:12px;padding:4px 9px;font-weight:650}
    .wanTitle .low{color:#6de5c6;background:#12332f}.wanTitle .mid{color:#ffd184;background:#382d21}.wanTitle .high{color:#ffa99d;background:#3c222c}
    .meters{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}
    .meter{background:linear-gradient(130deg,#142035,#0e1828);border:1px solid #273850;border-radius:16px;overflow:hidden;padding:13px 16px 6px;color:var(--ink);min-width:0;font-variant-numeric:tabular-nums}
    .meter .row{flex-wrap:nowrap;gap:5px}
    .meter b{display:flex;align-items:center;gap:7px;font-size:13px;font-weight:600;white-space:nowrap}
    .meter b svg{width:17px;height:17px;background:none}
    .meter small,.vitals small{font-size:12px;color:#aabbd1}
    .meter strong{display:inline;font-size:28px;letter-spacing:-1px;line-height:1.45;color:#f3f7ff}
    .meter .unit{font-weight:500;font-size:13px;margin-left:6px}
    .meter .trace{position:relative;margin:0 -5px}
    .trace svg{height:54px;width:100%;cursor:crosshair;touch-action:pan-y;overflow:visible;background:repeating-linear-gradient(#28384d77 0 1px,transparent 1px 25px)}
    .trace svg:focus-visible{outline-offset:2px}
    .vitals.inspecting .trace:after{content:'';position:absolute;top:0;bottom:0;width:1px;background:#d9f7ff88;left:var(--at);pointer-events:none}
    .vitals.inspecting .meter{border-color:var(--ink)}
    .meterFoot{margin:9px 2px 0;gap:5px 12px;font-size:12px;color:#abbcd2}
    .meterFoot output{color:#d4def0;font-weight:550}
    .meterFoot button{font-size:12px;padding:4px 9px;color:#97e5d3}
    .meterFoot .row{gap:8px}
    .meterFoot .timing{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
    .vitals .detail{padding:10px 0 0;color:#b7c8dc;font-size:13px}
    @container(max-width:780px){
        .meter{padding:11px 12px 6px}.meters{gap:9px}.meter .stat{display:none}
        .meter strong{font-size:23px}.meter b{font-size:12px}.meter .unit{font-size:12px}
    }
    @container(max-width:525px){
        .wanTitle{display:flex;align-items:center;flex-wrap:wrap;gap:6px 12px;margin:0 0 10px}
    .wanTitle b{font-size:16px}.wanTitle span{border-radius:6px;background:#1a2b3d;font-size:12px;padding:4px 9px;font-weight:650}
    .wanTitle .low{color:#6de5c6;background:#12332f}.wanTitle .mid{color:#ffd184;background:#382d21}.wanTitle .high{color:#ffa99d;background:#3c222c}
    .meters{grid-template-columns:repeat(2,minmax(0,1fr))}
        .meter:last-child{grid-column:1/-1;display:grid;grid-template-columns:40% 1fr;gap:0 12px}
        .meter:last-child .trace{grid-column:2;grid-row:1/3;margin:0}
        .meter .trace svg{height:42px}.meter:last-child .trace svg{height:50px}
        .meter strong{font-size:21px}.meter .unit{font-size:11px;margin-left:4px}
        .meterFoot,.meterFoot small{font-size:11px}.meter{border-radius:13px}
    }`;
    root.append(style);
    const metrics=[
        ['down','Download','#62e4ca','M12 3v17m-7-7 7 7 7-7'],
        ['up','Upload','#b1a5ff','M12 21V4m-7 7 7-7 7 7'],
        ['ms','Latency','#ffc27e','M2 12h5l3-8 4 16 3-8h5']
    ];
    const fmt=(v,ms)=>Number.isFinite(v)?v.toFixed(ms?1:2):'—';
    function record(row){
        if(series.length&&row.source!==series.at(-1).source){
            // Preserve rate history while avoiding a blend of local and Internet latency.
            series.forEach(r=>{r.ms=null;r.timeout=false});
        }
        series.push(row);
        if(series.length>61)series.shift();
    }
    function draw(host,details=false){
        if(!series.length)return;
        clearTimeout(release);
        const rows=series.map(r=>({...r})),last=rows.at(-1);
        const span=last.time-rows[0].time;
        const {average,jitter,replies,missed}=performanceStats(rows);
        const source=({demo:'Sample ping',mac:'Mac → 1.1.1.1',router:'Router → 1.1.1.1',local:'Browser → LuCI · HTTP',none:'Latency unavailable'})[last.source]||'Latency unavailable';
        const duration=span?Math.round(span/1000)+'s':'First sample';
        const card=([key,name,color,icon])=>{
            const peak=rows.map(r=>r[key]).filter(Number.isFinite);
            const stat=key==='ms'?'Avg '+fmt(average,true)+' ms':'Peak '+fmt(peak.length?Math.max(...peak):null,false)+' Mbps';
            return '<div class=meter style="--ink:'+color+'"><div class=row><b><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="'+icon+'"/></svg>'+(key==='ms'&&last.source==='local'?'LuCI response':name)+'</b><small class=stat>'+stat+'</small></div>'+
                '<div><strong></strong><small class=unit>'+(key==='ms'?'ms':'Mbps')+'</small></div>'+
                '<div class=trace><svg tabindex="0" role="img" aria-label="'+name+' history" viewBox="0 0 300 56" preserveAspectRatio="none">'+metricPlot(rows,key)+'</svg></div></div>';
        };
        host.className='vitals';
        host.innerHTML='<div class=wanTitle><b>Internet traffic</b><span></span><small>Throughput · Not a speed test</small></div><div class=meters>'+metrics.map(card).join('')+'</div><div class="meterFoot row"><div class=timing><output></output><small>All WANs · '+duration+'</small></div>'+
            '<div class=row><small>'+source+'</small>'+(live?'<button type=button class=probe>'+(probe.internet?'Stop ping':'Ping 1.1.1.1')+'</button>':'')+'</div></div>'+
            (details?'<div class="detail row"><span>Average latency &nbsp;'+fmt(average,true)+' ms</span><span>Jitter &nbsp;'+fmt(jitter,true)+' ms</span><span>'+replies+(replies===1?' reply':' replies')+' · '+missed+(missed===1?' timeout':' timeouts')+'</span></div>':'');
        const cards=host.querySelectorAll('.meter');
        const output=host.querySelector('output');
        let index=rows.length-1;
        function show(i,inspect=true){
            index=Math.max(0,Math.min(i,rows.length-1));
            const item=rows[index];
            clearTimeout(release);
            if(live&&inspect)release=setTimeout(()=>show(rows.length-1,false),8000);
            host.classList.toggle('inspecting',inspect);
            host.style.setProperty('--at',(span?(item.time-rows[0].time)*100/span:100)+'%');
            const badge=host.querySelector('.wanTitle span');
            [badge.textContent,badge.className]=internetStatus(item);
            const when=index===rows.length-1?'Latest':Math.round((last.time-item.time)/1000)+'s earlier';
            output.textContent=when+(item.timeout?' · Ping timed out':item.ms===null?' · No latency sample':'');
            cards.forEach((card,j)=>{
                const [key,name]=metrics[j];
                const v=fmt(item[key],key==='ms');
                card.querySelector('strong').textContent=v;
                card.querySelector('.trace svg').setAttribute('aria-label',name+' history · '+when+' · '+v+(j===2?' ms':' Mbps'));
            });
        }
        show(index,false);
        for(const svg of host.querySelectorAll('.trace svg')){
            svg.onpointermove=svg.onpointerdown=e=>{
                const r=svg.getBoundingClientRect();
                const time=rows[0].time+(e.clientX-r.left)*span/r.width;
                show(rows.reduce((n,row,i)=>Math.abs(row.time-time)<Math.abs(rows[n].time-time)?i:n,0));
            };
            svg.onfocus=()=>show(index);
            svg.onpointerleave=e=>{if(e.pointerType!=='touch')show(rows.length-1,false)};
            svg.onblur=()=>show(rows.length-1,false);
            svg.onkeydown=e=>{
                if(!['ArrowRight','ArrowLeft','Home','End','Escape'].includes(e.key))return;
                e.preventDefault();
                show(e.key==='Home'?0:e.key==='End'||e.key==='Escape'?rows.length-1:index+(e.key==='ArrowRight'?1:-1),e.key!=='Escape');
            };
        }
        const button=host.querySelector('.probe');
        if(button)button.onclick=()=>{
            clearTimeout(release);
            probe.internet=!probe.internet;
            button.textContent=probe.internet?'Stop ping':'Ping 1.1.1.1';
            output.textContent='Waiting for next sample…';
            host.classList.remove('inspecting');
        };
    }
    return {record,draw};
}

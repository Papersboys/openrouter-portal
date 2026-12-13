// Controller values are untrusted. Only allow links to the collector's private IPv4 host.
function decoPortal(host){
    if(typeof host!=='string'||!/^\d+\.\d+\.\d+\.\d+$/.test(host))return null;
    const octets=host.split('.').map(Number);
    if(octets.join('.')!==host||octets.some(n=>n>255))return null;
    const [a,b]=octets;
    if(a===10||a===192&&b===168||a===172&&b>=16&&b<=31)
        return 'https://'+host+'/webpages/index.html#networkMap';
    return null;
}

function decoReview(feed,id,live,now=Date.now()/1000){
    const node=feed.details?.[id];
    if(!node||node.role!=='slave'||node.main)return 'Select a satellite. The main Deco stays online.';
    if(node.status!=='connected'||!node.ip||!node.mac)return 'This satellite has no verified connection.';
    if(Object.values(feed.details).some(v=>v.parent===id))return 'Another Deco links through this unit. Review its downstream devices in TP-Link.';
    if(live&&(!feed.captured||now-feed.captured>180||now<feed.captured))return 'Wait for a fresh Deco reading.';
    if(live&&!feed.rebootEnabled)return 'Satellite reboot is disabled on the router.';
    return '';
}

function decoReport(feed){
    // Export a fixed set of diagnostics. Never copy whole controller records.
    const info=feed.system||{};
    const units=meshLoad(feed).map(n=>{
        const d=feed.details?.[n.id]||{};
        return {unit:n.i+1,model:d.model,hardware:d.hardware,firmware:d.firmware,
            role:d.role,status:d.status,internet:d.internet,clients:n.clients.length,
            parent:feed.nodes.includes(d.parent)?feed.nodes.indexOf(d.parent)+1:null,
            bands:d.bands,signal:d.signal};
    });
    const radios=(info.radios||[]).map(({band,guest,enabled,channel,width})=>
        ({band,guest,enabled,channel,width}));
    return {captured:feed.captured||null,mode:info.mode,cpu:info.load?.cpu_usage,
        memory:info.load?.mem_usage,units,radios};
}

// The service owns the controller address and session. The browser only sends named actions.
function decoControls({root,live,send,esc}){
    let status=null,sequence=0,busy=false,message='',ping=null;
    const secure=()=>location.protocol==='https:'&&window.self===window.top;
    const labels={delayed:'Deco timed out. Retrying in 60 seconds.',connecting:'Connecting to Deco…',refreshing:'Reading mesh…',online:'Live mesh',
        failed:'Connection lost. Check the controller and reconnect.',disconnected:'Deco disconnected'};
    function render(){
        const bar=root.querySelector('#decoControls');
        if(!bar)return;
        const phase=status?.phase;
        const waiting=busy||phase==='connecting'||phase==='refreshing';
        const enabled=live&&secure();
        const test=root.querySelector('#pingNode');
        if(live&&test&&!test.dataset.probing)test.disabled=!enabled||phase!=='online'||waiting;
        if(live){
            for(const id of ['#reviewRestart','#restart']){
                const b=root.querySelector(id);
                if(b&&b.dataset.inflight!=='true')
                    b.disabled=!enabled||waiting||!!status?.retry||phase!=='online'&&phase!=='unavailable';
            }
        }
        const label=!live?'Offline preview':!enabled?'Use HTTPS for Deco controls.':
            phase==='unavailable'?'Deco service unavailable.':labels[phase]||'Checking connection…';
        let buttons='';
        if(enabled&&status){
            if(status.connected){
                buttons='<button id=refreshMesh>Refresh now</button><button id=probeClients aria-pressed="'+!!status.probes+'">'+
                    (status.probes?'Stop client ping':'Start client ping')+'</button><button id=stopMesh>Disconnect</button>';
            }else if(phase==='unavailable')buttons='<button id=retryMesh>Check again</button>';
            else buttons='<button class=accent id=connectMesh>Connect Deco</button>';
        }
        const html='<div class=row><div><b class="'+(phase==='online'?'good':'')+'">'+esc(label)+'</b>'+
            (phase==='online'?'<br><small>Updates 60 seconds after each reading.</small>':'')+'</div><div class=row>'+buttons+
            '</div></div>'+(status?.retry?'<p>Wait for the previous satellite to reconnect before trying again.</p>':'')+
            (message?'<p role=status>'+esc(message)+'</p>':'');
        const key=html+waiting;
        if(bar.lastRender===key)return;
        bar.lastRender=key;
        bar.innerHTML=html;
        function bind(id,fn){
            const b=bar.querySelector('#'+id);
            if(b){b.disabled=waiting;b.onclick=fn}
        }
        bind('refreshMesh',()=>run('deco-refresh'));
        bind('probeClients',()=>run('deco-probes',{enabled:!status.probes}));
        bind('retryMesh',check);
        bind('connectMesh',()=>promptUser(true));
        bind('stopMesh',()=>promptUser(false));
    }
    function promptUser(connect){
        const box=document.createElement('dialog');
        box.className='meshPrompt';
        box.innerHTML='<form><h2>'+(connect?'Connect Deco':'Disconnect Deco?')+'</h2>'+
            (connect?'<p>Use the main Deco owner password. Reconnect after a router restart.</p><label>Deco password<input type=password required maxlength=256 autocomplete=off></label>':
             '<p>This stops updates for everyone and clears the mesh snapshot. Wi-Fi stays on.</p>')+
            '<div class=row><button type=button>Cancel</button><button type=submit>'+(connect?'Connect':'Disconnect')+'</button></div></form>';
        root.append(box);
        const input=box.querySelector('input');
        box.querySelector('button').onclick=()=>box.close();
        box.onclose=()=>{if(input)input.value='';box.remove()};
        box.querySelector('form').onsubmit=e=>{
            e.preventDefault();
            if(connect){run('deco-connect',{password:input.value});input.value=''}
            else run('deco-disconnect');
            box.close();
        };
        box.showModal();
    }
    async function run(action,params={}){
        if(!live||busy||!secure())return;
        const id=++sequence,change=action!=='deco-status';
        if(change){busy=true;message='';render()}
        try{
            const pending=send({action,...params});
            delete params.password;
            const next=await pending;
            if(id===sequence)status=next;
        }catch(e){
            if(id===sequence){
                if(change)message=e.message;
                else status={phase:'unavailable'};
            }
        }finally{
            if(id===sequence){busy=false;render()}
        }
    }
    function check(){
        render();
        if(root.querySelector('#decoControls'))run('deco-status');
    }
    function node(button,output,d){
        if(!button)return;
        button.disabled=live&&(!secure()||status?.phase!=='online');
        if(ping?.mac===d.mac)output.textContent=ping.result;
        button.onclick=async()=>{
            button.disabled=true;button.dataset.probing='true';
            output.textContent='Testing…';
            let result;
            try{
                const reading=live?await send({action:'deco-ping',mac:d.mac}):{lanMs:3.2};
                result=Number.isFinite(reading.lanMs)?reading.lanMs.toFixed(1)+' ms':'No reply';
            }catch(e){result=e.message}
            ping={mac:d.mac,result};
            output.textContent=result;delete button.dataset.probing;button.disabled=false;render();
        };
    }
    return {check,node,render};
}

function decoManager({root,choose,esc,label,live,send,initial}){
    const controls=decoControls({root,live,send,esc});
    let chosen=initial?.node,section=[0,1,2].includes(initial?.section)?initial.section:0;
    let reveal=false,notice='',pending=false,review=null,failed=false;
    const names=['Nodes','Wi-Fi','Maintenance'];
    const bands={band2_4:'2.4 GHz',band5:'5 GHz',band5_1:'5 GHz',band5_2:'5 GHz · 2',band6:'6 GHz',iot:'IoT',mlo:'MLO',wired:'Ethernet',ethernet:'Ethernet'};
    const band=k=>Object.hasOwn(bands,k)?bands[k]:k;
    const style=document.createElement('style');
    style.textContent=`
    .meshPrompt{background:#101b2b;color:#edf6ff;padding:22px;width:min(400px,90vw);border:1px solid #476085;border-radius:16px}
    .meshPrompt::backdrop{background:#050c19bc}.meshPrompt input{margin:8px 0 20px}.meshPrompt [type=submit]{background:#81e6d2;color:#062528}
    #decoControls{margin:14px 0;background:linear-gradient(100deg,#112d32,#111c30);border:1px solid #2c525f;padding:13px 16px;border-radius:14px}
    .deco{overflow-wrap:anywhere}.deco h3{margin:0}.deco .tabs{margin:18px 0}
    .deco .tabs button[aria-pressed=true],.deco .accent{background:#94e5d5;color:#082629;font-weight:650}
    .deco .stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:16px 0}
    .deco .stats strong{font-size:19px;line-height:1.3;margin-top:6px}
    .deco .stats i,.deco .load{display:block;height:4px;border-radius:8px;background:#2a394e;margin-top:10px;overflow:hidden}
    .deco em{display:block;height:100%;background:#91e8d4;border-radius:6px}
    .deco .stats div:last-child em{background:#aca7f5}
    .deco .split{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:16px;align-items:start}
    .deco .units{display:grid;grid-template-columns:1fr 1fr;gap:10px}
    .deco .units button{min-width:0;text-align:left;padding:16px;display:grid;grid-template-rows:auto auto 1fr auto auto auto;gap:8px;align-content:start;background:#111c2c;border-radius:14px}
    .deco .units button[aria-pressed=true]{border-color:#71d8be;background:#142f34}
    .deco .units .mainUnit{box-shadow:inset 0 3px #e9b75d;background:linear-gradient(145deg,#352c20,#141f30 65%)}
    .deco .mainUnit .pod{box-shadow:0 0 16px #ffc86580}
    .deco .unitTags{align-content:start;display:flex;gap:5px;flex-wrap:wrap;align-items:center}.unitTags .fwTag{width:100%}
    .deco .units button:hover{border-color:#71d8be}
    .deco .units b{font-size:16px}.deco .pod{width:24px;height:30px;display:block}
    .deco .sheet{padding:20px;border:1px solid #2a394e;border-radius:16px;background:#101b2b;min-width:0}
    .deco dl{margin:12px 0 16px}.deco dl div{display:flex;justify-content:space-between;gap:14px;padding:9px 0;border-bottom:1px solid #243348}
    .deco dt{color:#aabbd1}.deco dd{margin:0;text-align:right;max-width:67%}
    .deco .radio{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr));gap:12px;margin:14px 0}
    .deco .radio b{font-size:16px}.deco .radio .sheet{padding:16px}.deco .radio p{margin-bottom:0}
    .deco .danger{color:#ffbf94;border-color:#91583d}.deco .review{padding:14px;border-radius:12px;border:1px solid #80553f;margin-top:16px}
    .deco .impact{max-height:140px;overflow:auto;margin:14px 0}.deco button:disabled{opacity:.6;cursor:default}
    @container(max-width:830px){.deco .split{grid-template-columns:1fr}.deco .stats{grid-template-columns:1fr 1fr}.deco .units{grid-template-columns:repeat(3,minmax(0,1fr))}}
    @container(max-width:530px){.deco .units{grid-template-columns:repeat(2,minmax(0,1fr))}.deco .units button,.deco .sheet{padding:12px}.deco .stats strong{font-size:16px}.deco .tabs{gap:6px}.deco .tabs button{font-size:13px}}
    `;
    root.append(style);
    function draw(body,feed){
        const $=q=>body.querySelector(q);
        if(!feed?.nodes?.length){
            body.innerHTML='<div class=deco><h2>Deco management</h2><div id=decoControls></div><p>Connect to see nodes, Wi-Fi bands and device assignments.</p><button id=browseLeases>Browse DHCP candidates</button></div>';
            $('#browseLeases').onclick=()=>choose(6);
            controls.check();
            return;
        }
        const nodes=meshLoad(feed),details=feed.details||{},system=feed.system||{};
        const focus=nodes.find(n=>n.id===chosen)||primaryDeco(nodes,details)||nodes[0];
        const id=chosen=focus.id,d=details[id]||{},portal=decoPortal(feed.controller);
        const online=nodes.filter(n=>details[n.id]?.status==='connected').length;
        const stale=live&&Date.now()/1000-feed.captured>180;
        const stamp=feed.captured?new Date(feed.captured*1000).toLocaleString():'Sample data';
        const pair=(key,val)=>'<div><dt>'+esc(key)+'</dt><dd>'+esc(val||'—')+'</dd></div>';
        const stat=(k,v,n)=>'<div class=tile><small>'+k+'</small><strong>'+esc(v)+'</strong>'+
            (Number.isFinite(n)?'<i><em style="width:'+Math.min(100,Math.max(0,n))+'%"></em></i>':'')+'</div>';
        const gauge=(k,n)=>stat(k,Number.isFinite(n)?n+'%':'—',n);
        const state=v=>v===true?'<span class=good>On</span>':v===false?'Off':'Unknown';
        const link=portal?'<a target="_blank" rel="noopener noreferrer" href="'+portal+'">Open Deco portal ↗</a>':'';
        const title=esc(label(id));
        const status=n=>n.status==='connected'?'<small class=good>● Connected</small>':'<small class=warn>'+esc(n.status||'Unknown')+'</small>';
        function units(){
            const main=primaryDeco(nodes,details);
            const ordered=decoOrder(nodes,details);
            return '<div class=units>'+ordered.map(n=>{
                const item=details[n.id]||{};
                return '<button class="'+(n===main?'mainUnit':'')+'" data-unit="'+n.i+'" aria-pressed="'+(n.id===id)+'"><span class=row><i class=pod></i>'+status(item)+'</span><b>'+esc(label(n.id))+'</b><span class=unitTags>'+decoBadge(item,esc)+'</span><small>'+clientCount(n.clients.length)+'</small>'+nodeSpeed(n.rates)+'<i class=load><em style="width:'+n.share*100+'%"></em></i></button>';
            }).join('')+'</div>';
        }
        function rates(key){
            const value=focus.rates[key];
            return value==='—'?value:value.replace('*','')+' Mbps'+(value.endsWith('*')?' (partial)':'');
        }
        function nodeInfo(){
            const signal=(d.bands||[]).map(b=>band(b)+(d.signal?.[b]!=null?' · level '+d.signal[b]:'')).join(' / ');
            return '<p>Client traffic · ↓ Download ↑ Upload · Mbps'+(partialRates(nodes.map(n=>n.rates)))+'</p><div class=split>'+units()+'<div class=sheet id=unitInfo><div class=row><h2>'+title+'</h2>'+status(d)+'</div><dl>'+
                pair('Role',d.main?'Main Deco':d.role==='slave'?'Satellite':d.role)+pair('Model / hardware',[d.model,d.hardware].filter(Boolean).join(' · '))+
                pair('Firmware',d.firmware)+pair('IP address',d.ip)+pair('MAC address',d.mac)+pair('Internet',d.internet)+
                (d.main?'':pair('Parent',d.parent?label(d.parent):'Unreported')+pair('Uplink',signal||'Unreported'))+
                pair('Client download',rates('down'))+pair('Client upload',rates('up'))+
                '</dl><div class=row><button class=accent id=showClients>View '+clientCount(focus.clients.length)+' →</button><button id=manageUnit>Manage unit</button></div><div class=links><button id=pingNode>'+(live?'Ping node':'Simulate ping')+'</button><output id=pingNodeResult></output>'+(d.main?'':'<button class=danger id=restartPanel>Satellite reboot…</button>')+'</div></div></div>';
        }
        function wifi(){
            const rows=system.radios||[];
            return '<div class=row><h3>Wireless networks</h3>'+(rows.length?'<button id=ssids>'+(reveal?'Hide':'Show')+' network names</button>':'')+'</div><div class=radio>'+
                (rows.map(r=>'<div class=sheet><div class=row><b>'+esc(band(r.band))+(r.guest?' · Guest':'')+'</b>'+state(r.enabled)+'</div>'+
                (reveal?'<p class=ssid translate=no>'+esc(r.ssid||'Name unavailable')+'</p>':'')+
                '<p>'+esc([r.channel?'Channel '+r.channel:'',r.width].filter(Boolean).join(' · ')||(r.guest?'Guest network':r.band==='mlo'?'Multi-Link Operation':r.band==='iot'?'IoT network':'Channel unavailable'))+'</p></div>').join('')||'<p>No wireless settings reported by this controller.</p>')+
                '</div><p>Use the Deco app to change wireless settings. Orbit never saves Wi-Fi passwords.</p>';
        }
        function maintenance(){
            const reason=decoReview(feed,id,live),clock=system.clock||{};
            const connected=focus.clients.length;
            const systemLinks='<div class=sheet><h3>Controller tools</h3><dl>'+
                pair('Internet link',system.internet?.link)+pair('IPv4 / IPv6',[system.internet?.ipv4,system.internet?.ipv6].map(v=>v||'—').join(' / '))+
                pair('Deco clock',[clock.date,clock.time,clock.tz_region||clock.timezone].filter(Boolean).join(' '))+
                pair('Log categories',system.logs?.join(' · '))+'</dl>'+
                '<a id=report download="orbit-deco.json">Download diagnostics ↓</a><p>Includes firmware, signal, client counts and channels. Omits names and addresses.</p>'+
                '<p>For firmware upgrades, time settings or a system log export, open <b>Advanced → System</b> in the TP-Link portal. Owner sign-in may be required.</p>'+link+'</div>';
            return '<div class=split><div class=sheet><div class=row><h2>'+title+'</h2><button id=changeUnit>Change unit</button></div><dl>'+
                pair('Model',d.model)+pair('Firmware',d.firmware)+pair('MAC address',d.mac)+pair('IP address',d.ip)+'</dl>'+
                '<b>'+clientCount(connected)+' directly attached</b><div class=impact>'+focus.clients.map(c=>esc(c.name)).join(' · ')+'</div>'+
                (reason?'<p class=warn>'+esc(reason)+'</p>':'<button class=danger id=reviewRestart>'+(live?'Review reboot':'Simulate reboot')+'</button>')+
                '<div id=confirmUnit></div><p role=status class="'+(failed?'warn':'good')+'">'+esc(notice)+'</p></div>'+systemLinks+'</div>';
        }
        body.innerHTML='<div class=deco><div class=row><h2>Deco management</h2><small class="'+(stale?'warn':'')+'">'+esc((stale?'Last known · ':'')+stamp)+'</small></div>'+
            '<div id=decoControls></div><div class=stats>'+stat('Connected units',nodes.some(n=>details[n.id]?.status)?online+' / '+nodes.length:'—')+
            stat('Operating mode',system.mode==='AP'?'Access point':system.mode)+gauge('Main Deco CPU',system.load?.cpu_usage)+gauge('Main Deco memory',system.load?.mem_usage)+'</div>'+
            '<nav class=tabs aria-label="Deco tools">'+names.map((n,i)=>'<button data-section="'+i+'" aria-pressed="'+(i===section)+'">'+n+'</button>').join('')+'</nav>'+
            [nodeInfo,wifi,maintenance][section]()+'</div>';
        controls.node($('#pingNode'),$('#pingNodeResult'),d);
        if($('#restartPanel'))$('#restartPanel').onclick=()=>switchTo(2);
        function switchTo(i){
            review=null;notice='';section=i;reveal=false;draw(body,feed);
        }
        body.querySelectorAll('[data-section]').forEach(b=>b.onclick=()=>switchTo(+b.dataset.section));
        body.querySelectorAll('[data-unit]').forEach(b=>b.onclick=()=>{
            chosen=nodes[b.dataset.unit].id;switchTo(0);
            const panel=$('#unitInfo');
            if(panel.getBoundingClientRect().top>=innerHeight*.55)panel.scrollIntoView({block:'start'});
        });
        if($('#showClients'))$('#showClients').onclick=()=>choose(7,id);
        if($('#manageUnit'))$('#manageUnit').onclick=()=>{
            switchTo(2);
            if($('.deco').getBoundingClientRect().top<0)$('.deco').scrollIntoView({block:'start'});
        };
        if($('#changeUnit'))$('#changeUnit').onclick=()=>switchTo(0);
        if($('#ssids'))$('#ssids').onclick=()=>{reveal=!reveal;draw(body,feed)};
        if($('#report')){
            $('#report').href='data:application/json;charset=utf-8,'+encodeURIComponent(JSON.stringify(decoReport(feed),null,2));
        }
        if(!$('#reviewRestart'))review=null;
        if($('#reviewRestart')){
            const start=$('#reviewRestart');
            start.disabled=pending;start.dataset.inflight=String(pending);
            start.onclick=()=>{
                review={id,captured:feed.captured,mac:d.mac};
                notice='';draw(body,feed);
            };
            if(review&&(review.id!==id||review.captured!==feed.captured||review.mac!==d.mac)){
                review=null;$('[role=status]').textContent='Snapshot changed. Review again.';
            }
            if(review){
                start.hidden=true;
                $('#confirmUnit').innerHTML='<div class=review><b>Restart '+title+' only?</b><p>'+clientCount(focus.clients.length)+' may disconnect. Other devices may also rely on this satellite.</p><p class=warn>'+
                    (live?'Check the MAC above. Firmware support is experimental.':'Simulation only. No command will be sent.')+'</p><div class=row><button id=cancelRestart>Cancel</button><button class=danger id=restart>'+(live?'Reboot this satellite':'Confirm simulation')+'</button></div></div>';
                $('#cancelRestart').onclick=()=>switchTo(2);
                $('#restart').onclick=async()=>{
                    if(pending)return;
                    pending=true;failed=false;review=null;notice='Reviewing satellite…';draw(body,feed);
                    let message;
                    try{
                        if(live){
                            const res=await send({action:'deco-reboot',mac:d.mac,ip:d.ip,count:focus.clients.length,captured:feed.captured});
                            if(!res?.accepted)throw Error('Check Deco status before retrying.');
                        }
                        message=live?'Request accepted. Check the next readings for reconnection.':'Simulation complete. '+clientCount(focus.clients.length)+' could lose their connection. No reboot sent.';
                    }catch(e){failed=true;message=e.message||'Check Deco status before retrying.'}
                    pending=false;
                    if(chosen===id&&section===2){
                        notice=message;
                        const result=$('.deco [role=status]');
                        if(result){result.className=failed?'warn':'good';result.textContent=message}
                        if($('#reviewRestart')){delete $('#reviewRestart').dataset.inflight;$('#reviewRestart').disabled=false}
                    }
                };
            }
        }
        controls.check();
    }
    return {draw,position:()=>({node:chosen,section}),check:controls.check,open(id){if(id)chosen=id;review=null;section=0;notice='';reveal=false}};
}

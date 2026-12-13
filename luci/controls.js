function controlDialog(root, mode, send, esc, states=new Map(), title=node=>node, boost=null) {
    const demo = mode!=='live';
    const modal=document.createElement('dialog');
    const style=document.createElement('style');
    style.textContent=`
    .line{grid-template-columns:minmax(160px,1.5fr) minmax(105px,1fr) minmax(85px,.8fr) repeat(2,minmax(85px,.85fr)) 182px}
    .actions{display:flex;gap:7px;align-items:center}.actions button{flex:1;padding:8px;font-size:13px;white-space:nowrap}
    .boost{display:flex;align-items:center;justify-content:center;gap:5px;background:#123539;color:#78ebd7;border-color:#28605e;font-weight:600}
    .boost svg{width:14px;height:16px;fill:currentColor}.boost[aria-pressed=true]{background:#88efd9;color:#071921}
    .boost:disabled{opacity:.45;cursor:default}.boostNote{color:var(--muted);font-size:13px;overflow-wrap:anywhere}
    .boostNote:empty{display:none}.boostNote.on{color:var(--mint)}.boostNote.error{color:#ffd489}
    .boostNote button{padding:4px 10px;color:var(--mint);margin-left:8px}.boostNote b{color:#eaf5ff}
    .boostNote:not(:empty){border:1px solid #283b50;background:#111d2d;border-radius:10px;padding:10px 12px;margin-bottom:12px}
    .boostNote:focus{outline:2px solid var(--mint)}.line.boosted{background:#143131;box-shadow:inset 3px 0 var(--mint)}
    .id small{overflow-wrap:anywhere}
    .managed{color:#ffcd88}
    dialog{width:min(450px,94%);box-sizing:border-box;max-height:90vh;overflow:auto;background:#111d2e;color:#edf3ff;border:1px solid #384e6d;border-radius:18px;padding:22px;font:14px/1.5 system-ui;box-shadow:0 24px 90px #0008}
    dialog::backdrop{background:#030916c4;backdrop-filter:blur(5px)}
    dialog h2,dialog small{overflow-wrap:anywhere}dialog h2{font-size:20px}dialog h3{font-size:15px;margin:15px 0 8px}dialog p{color:#afbed4;margin:9px 0}
    dialog .danger{color:#ffbd9c;border-color:#845143}dialog .primary{background:#55e7cf;color:#0a232a;font-weight:650}
    dialog button{padding:8px 12px}dialog button:disabled{opacity:.45;cursor:default}
    dialog .caps{display:grid;grid-template-columns:1fr 1fr;gap:12px}dialog input{margin-top:4px;width:100%;min-width:0;box-sizing:border-box}
    dialog .bar{margin:12px 0}dialog hr{border:0;border-top:1px solid #304059;margin:18px 0}
    @media(max-width:880px){.line{grid-template-columns:1fr 1fr}.head{display:none}.line .id{grid-column:1/-1}.line .rate:before{content:'↓ Download ';display:block;font-size:12px}.line .tx:before{content:'↑ Upload '}.actions{grid-column:1/-1}.actions button{min-height:40px}}
    `;
    root.append(style,modal);
    const get=s=>modal.querySelector(s);
    const identity=c=>c.mac||c.name;
    const summary=s=>[s?.blocked?'Paused':'',s?.down?'↓ '+s.down/125:'',s?.up?'↑ '+s.up/125:''].filter(Boolean).join(' · ')+(s?.down||s?.up?' Mbps':'');
    const mark=()=>root.querySelectorAll('[data-control]').forEach(b=>{
        const s=states.get(b.dataset.client);
        b.textContent=s?.blocked?'Resume…':s?.down||s?.up?'Limits…':'Manage';
        b.classList.toggle('managed',!!summary(s));
        b.title=summary(s)||'Speed limits and internet access';
    });
    let busy=false;
    modal.oncancel=e=>{if(busy)e.preventDefault()};
    async function open(c){
        const id=identity(c);
        const heading='<div class=bar><h2>'+esc(c.name)+'</h2><button type=button id=close>Close</button></div><small>'+esc([c.ip,c.mac,c.node && title(c.node)].filter(Boolean).join(' · '))+'</small>'+
            (demo?'<p class=warn>Simulation only · No router changes</p>':'');
        function content(html){
            modal.innerHTML=heading+html;
            get('#close').onclick=()=>modal.close();
            get('#close').disabled=busy;
        }
        function fail(e){busy=false;content('<p role=alert>'+esc(e.message)+'</p>')}
        function paint(s, success=''){
            states.set(id,s);mark();boost?.refresh();
            const safe=s.safe&&(demo||s.ip===c.ip);
            const boosted=boost?.active===(c.mac?.toUpperCase()||c.name);
            const canLimit=safe&&!s.accelerated&&!boosted;
            content((success?'<p class=managed role=status>'+esc(success)+'</p>':'')+
                '<h3>Internet access · '+(s.blocked?'Paused':'Allowed')+'</h3>'+
                '<p>Pause blocks internet access until you resume it. The device may stay on Wi-Fi.</p>'+
                '<button id=pause class="'+(s.blocked?'primary':'danger')+'" '+(!safe&&!s.blocked?'disabled':'')+'>'+(s.blocked?'Resume internet':'Pause internet')+'</button><hr>'+
                '<h3>Speed limits · Mbps</h3><p>Leave a direction blank for unlimited speed.</p>'+
                '<div class=caps><label>↓ Download<input id=dl type=number step=0.008 min=0.008 max=10000 placeholder="Unlimited"></label><label>↑ Upload<input id=ul type=number step=0.008 min=0.008 max=10000 placeholder="Unlimited"></label></div>'+
                '<div class=bar>'+[[2,1],[5,2],[10,5],[25,10]].map(([a,b])=>'<button data-cap="'+a+','+b+'">'+a+' / '+b+'</button>').join('')+'</div>'+
                '<div class=bar><button id=apply class=primary '+(!canLimit?'disabled':'')+'>Review limits</button><button id=clear '+(boosted||!s.down&&!s.up?'disabled':'')+'>Clear limits</button></div>'+
                '<p id=error role=alert class=warn></p>'+
                (boosted?'<p class=managed>Undo boost on the device row before changing limits.</p>':'')+
                (s.accelerated?'<p>Network acceleration must be off to apply limits.</p>':'')+
                (!safe?'<p>Restrictions unavailable for this target. Verify the online client and admin device on the Flint.</p>':''));
            const dl=get('#dl'),ul=get('#ul');
            dl.value=s.down?s.down/125:'';ul.value=s.up?s.up/125:'';
            modal.querySelectorAll('[data-cap]').forEach(b=>b.onclick=()=>{[dl.value,ul.value]=b.dataset.cap.split(',')});
            get('#pause').onclick=()=>review(s.blocked?'resume':'pause');
            get('#clear').onclick=()=>review('clear');
            get('#apply').onclick=()=>{
                const vals=[dl,ul].map(x=>Math.round(x.valueAsNumber*125)||0);
                if(![dl,ul].every(x=>x.checkValidity())||!vals.some(Boolean)){
                    get('#error').textContent='Enter a positive cap in 0.008 Mbps steps, or clear both limits.';return;
                }
                review('limit',...vals);
            };
            function review(action,down=0,up=0){
                const next={...s};
                if(action==='pause'||action==='resume')next.blocked=action==='pause';
                else Object.assign(next,{down,up});
                const desc={pause:'Pause internet until resumed',resume:'Resume internet',clear:'Remove both speed limits',limit:'Set speed limits'}[action];
                const policy=v=>(v.blocked?'Paused':'Allowed')+' · ↓ '+(v.down?v.down/125+' Mbps':'Unlimited')+' · ↑ '+(v.up?v.up/125+' Mbps':'Unlimited');
                content('<h3>'+desc+'?</h3><p>Current · '+policy(s)+'</p><p>New · '+policy(next)+'</p><div class=bar><button id=back>Back</button><button class=primary id=confirm>'+(demo?'Simulate':'Confirm change')+'</button></div>');
                get('#back').onclick=()=>paint(s);
                get('#confirm').onclick=async()=>{
                    if(busy)return;
                    busy=true;content('<p>Checking router policy…</p>');
                    try{
                        const actual=demo?next:await send({action,mac:c.mac,ip:c.ip,expected:s,down,up});
                        busy=false;
                        paint(actual,demo?'Simulation updated · Reset on reload':'Router policy verified');
                    }catch(e){states.delete(id);mark();fail(e)}
                };
            }
        }
        busy=true;content('<p>Checking current settings…</p>');modal.showModal();
        try{
            const s=demo?(states.get(id)||{down:0,up:0,blocked:false,safe:!!c.online}):await send({action:'inspect',mac:c.mac});
            busy=false;
            paint(s);
        }catch(e){fail(e)}
    }
    return rows=>{
        root.querySelectorAll('[data-control]').forEach(b=>{
            const c=rows[b.dataset.control];
            b.dataset.client=identity(c);b.onclick=()=>open(c);
            b.setAttribute('aria-label','Manage '+c.name);
        });
        mark();
        return mark;
    };
}

// Shared across table remounts, scoped to one dashboard instance.
const boostSessions=new WeakMap();
function boostControls(root,mode,send,policies){
    const live=mode==='live';
    const session=boostSessions.get(policies)||{active:null,busy:false,configured:!live};
    boostSessions.set(policies,session);
    const note=root.querySelector('.boostNote');
    const identity=c=>c.mac?.toUpperCase()||c.name;
    const bolt='<svg aria-hidden="true" viewBox="0 0 16 20"><path d="M9 0 1 11h6l-1 9 9-12H9z"/></svg>';
    let rows=[],clients=[],stale=false;

    function refresh(){
        const {active,busy,configured,error,pending}=session;
        const selected=clients.find(c=>identity(c)===active);
        const effect={uncapped:'Limits lifted',priority:'Priority enabled',both:'Priority enabled · Limits lifted'}[session.mode];
        note.className='boostNote'+(error||pending?' error':active?' on':'');
        note.textContent=(live?'':'Simulation · ')+(error?error+' ':'')+(busy?'Checking boost…':
            active?(pending?'Check boost status':effect)+' · '+(selected?.name||active):
            configured?'Boost gives one device priority and lifts its speed limits until you undo it.':
            'Boost lifts existing speed limits. Traffic priority requires LAN CAKE queues.');
        if(active&&!busy){
            const undo=document.createElement('button');
            undo.type='button';undo.textContent='Undo boost';
            undo.onclick=()=>toggle(live?{mac:active}:{name:active},true);
            note.append(undo);
        }
        root.querySelectorAll('[data-boost]').forEach(b=>{
            const c=rows[b.dataset.boost],id=identity(c),on=active===id;
            const policy=policies.get(c.mac||c.name);
            const reason=on?'Restore previous policy':session.unavailable?'Check the Orbit control service':active?'Undo the current boost first':
                stale?'Wait for a fresh snapshot':c.online===false?'Device offline':
                policy?.blocked?'Resume internet first':live&&(!c.mac||!c.ip)?'Address unavailable':'';
            b.disabled=busy||(!on&&!!reason);
            b.setAttribute('aria-pressed',String(on));
            b.setAttribute('aria-label',(on?'Undo boost for ':'Boost ')+c.name);
            b.title=reason||(configured?'Prioritize this device and lift its speed limits':'Lift this device’s speed limits');
            b.innerHTML=bolt+(on?'Undo':'Boost');
            b.closest('.line').classList.toggle('boosted',on);
            b.onclick=()=>toggle(c,on);
            const manage=b.parentElement.querySelector('[data-control]');
            manage.disabled=busy;
            const msg=b.closest('.line').querySelector('.boostMessage');
            if(msg)msg.remove();
            if((error&&session.target===id)||on){
                const info=document.createElement('small');
                info.className='boostMessage '+(error||pending?'warn':'');
                info.textContent=error&&session.target===id?error:pending?'Check boost status':(live?'':'Simulated · ')+effect;
                b.closest('.line').querySelector('.id').append(info);
            }
        });
    }

    async function toggle(c,undo){
        const id=identity(c);
        if(session.busy||(undo?session.active!==id:!!session.active))return;
        session.busy=true;session.error='';session.target=id;refresh();
        try{
            if(live){
                const result=await send({action:undo?'unboost':'boost',mac:c.mac,ip:c.ip});
                if(result.active!==(undo?null:id))throw Error('Unexpected boost status. Reopen Devices.');
                Object.assign(session,result);
                policies.delete(c.mac);
            }else{
                const key=undo?session.key:c.mac||c.name;
                const policy=policies.get(key)||{down:0,up:0,blocked:false,safe:true};
                if(undo){
                    policies.set(key,{...policy,...session.previous});
                    session.active=null;
                }else{
                    if(policy.blocked||!c.online)throw Error('Select an online, unpaused device.');
                    session.key=key;session.active=id;
                    session.previous={down:policy.down,up:policy.up};
                    session.mode=policy.down||policy.up?'both':'priority';
                    policies.set(key,{...policy,down:0,up:0});
                }
            }
        }catch(e){
            session.error=e.message||'Could not verify boost. Check the router.';
            if(live){
                try{Object.assign(session,await send({action:'boost-status'}))}
                catch{session.unavailable=true;session.error+=' Reopen Devices to refresh.'}
            }
        }finally{
            session.busy=false;session.repaint();
        }
    }

    session.repaint=()=>{session.mark?.();refresh()};
    if(live&&!session.busy){
        session.busy=true;
        send({action:'boost-status'}).then(state=>{
            Object.assign(session,state,{error:'',unavailable:false});
        }).catch(()=>{session.unavailable=true;session.error='Boost unavailable. Check the Orbit control service.'})
          .finally(()=>{session.busy=false;session.repaint()});
    }
    return {
        get active(){return session.active},
        refresh,
        bind(next,all,isStale,mark){rows=next;clients=all;stale=isStale;session.mark=mark;refresh()}
    };
}

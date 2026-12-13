function controlDialog(root, mode, send, esc, states=new Map(), title=node=>node) {
    const demo = mode!=='live';
    const modal=document.createElement('dialog');
    const style=document.createElement('style');
    style.textContent=`
    .line{grid-template-columns:minmax(160px,1.5fr) minmax(105px,1fr) minmax(85px,.8fr) repeat(2,minmax(85px,.85fr)) 102px}
    .manage{padding:7px 10px;font-size:13px}.managed{color:#ffcd88}
    dialog{width:min(450px,94%);box-sizing:border-box;max-height:90vh;overflow:auto;background:#111d2e;color:#edf3ff;border:1px solid #384e6d;border-radius:18px;padding:22px;font:14px/1.5 system-ui;box-shadow:0 24px 90px #0008}
    dialog::backdrop{background:#030916c4;backdrop-filter:blur(5px)}
    dialog h2,dialog small{overflow-wrap:anywhere}dialog h2{font-size:20px}dialog h3{font-size:15px;margin:15px 0 8px}dialog p{color:#afbed4;margin:9px 0}
    dialog .danger{color:#ffbd9c;border-color:#845143}dialog .primary{background:#55e7cf;color:#0a232a;font-weight:650}
    dialog button{padding:8px 12px}dialog button:disabled{opacity:.45;cursor:default}
    dialog .caps{display:grid;grid-template-columns:1fr 1fr;gap:12px}dialog input{margin-top:4px;width:100%;min-width:0;box-sizing:border-box}
    dialog .bar{margin:12px 0}dialog hr{border:0;border-top:1px solid #304059;margin:18px 0}
    @media(max-width:880px){.line{grid-template-columns:1fr 1fr}.head{display:none}.line .id{grid-column:1/-1}.line .rate:before{content:'↓ Download ';display:block;font-size:12px}.line .tx:before{content:'↑ Upload '}.manage{grid-column:1/-1}}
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
            states.set(id,s);mark();
            const safe=s.safe&&(demo||s.ip===c.ip);
            const canLimit=safe&&!s.accelerated;
            content((success?'<p class=managed role=status>'+esc(success)+'</p>':'')+
                '<h3>Internet access · '+(s.blocked?'Paused':'Allowed')+'</h3>'+
                '<p>Pause blocks internet access until you resume it. The device may stay on Wi-Fi.</p>'+
                '<button id=pause class="'+(s.blocked?'primary':'danger')+'" '+(!safe&&!s.blocked?'disabled':'')+'>'+(s.blocked?'Resume internet':'Pause internet')+'</button><hr>'+
                '<h3>Speed limits · Mbps</h3><p>Leave a direction blank for unlimited speed.</p>'+
                '<div class=caps><label>↓ Download<input id=dl type=number step=0.008 min=0.008 max=10000 placeholder="Unlimited"></label><label>↑ Upload<input id=ul type=number step=0.008 min=0.008 max=10000 placeholder="Unlimited"></label></div>'+
                '<div class=bar>'+[[2,1],[5,2],[10,5],[25,10]].map(([a,b])=>'<button data-cap="'+a+','+b+'">'+a+' / '+b+'</button>').join('')+'</div>'+
                '<div class=bar><button id=apply class=primary '+(!canLimit?'disabled':'')+'>Review limits</button><button id=clear '+(!s.down&&!s.up?'disabled':'')+'>Clear limits</button></div>'+
                '<p id=error role=alert class=warn></p>'+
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
    };
}

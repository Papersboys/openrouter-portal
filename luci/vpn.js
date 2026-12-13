async function savedVpns(send){
    const rows=[];
    let revision;
    while(true){
        const part=await send({action:'vpn-catalog',offset:rows.length,revision});
        if(revision&&part.revision!==revision)throw Error('VPN changes unavailable or outdated. Refresh first.');
        revision=part.revision;
        // LuCI may serialize empty arrays as objects.
        const items=Array.isArray(part.items)?part.items:[];
        for(const p of items)rows.push({...p,policies:Array.isArray(p.policies)?p.policies:[]});
        if(rows.length===part.total)return rows;
        if(!items.length||rows.length>part.total)throw Error('Check saved VPN profiles.');
    }
}
function sampleVpns(s){
    return (s?.profiles||[]).map(p=>({...p,protocol:'wireguard',group:s.group,groupName:'',
        policies:(s.policies||[s]).filter(v=>v.selected===p.id).map(v=>({
            tunnel:v.tunnel,name:v.name,enabled:v.enabled,allDevices:v.members==null,count:v.members?.length
        }))}));
}
function filterVpns(rows,protocol,query){
    const term=query.trim().toLowerCase();
    return rows.filter(p=>(!protocol||p.protocol===protocol)&&
        [p.name,p.groupName,p.protocol,'#'+p.id,...p.policies.map(v=>v.name)].some(v=>String(v||'').toLowerCase().includes(term)));
}

// This view receives a narrow profile summary. Credentials stay in the local service.
function vpnView({send,live,esc,choose}){
    let draft=null;
    const caption=p=>'#'+p.id+' · '+esc(p.name||'WireGuard');
    function profileChoices(s,id,legend){
        return '<fieldset class=vpnProfiles id="'+id+'"><legend>'+legend+'</legend><div>'+
            s.profiles.map(p=>'<label><input type=radio name="'+id+'" value="'+p.id+'" '+
                (p.id===s.selected?'checked':'')+'><span><b translate=no>'+esc(p.name||'WireGuard')+'</b>'+
                '<small><span translate=no>#'+p.id+'</span> · <span>'+
                (p.monitor?'Failover eligible':'Manual only')+'</span></small></span></label>').join('')+
            '</div></fieldset>';
    }
    const matches=(p,mac)=>p.enabled&&(p.members==null||p.members.includes(mac));
    // Resolve each matching rule against its own peer, even while the
    // dialog is inspecting another saved policy for the same device.
    function policyLabel(state,p){
        const peer=state.profiles?.find(v=>v.id===p.selected);
        const profile=peer?.name||('WireGuard #'+p.selected);
        const name=p.name&&p.name!==profile?p.name+' → ':'';
        return (p.tunnel!=null?'#'+p.tunnel+' · ':'')+name+profile;
    }
    function activeLabels(state,mac){
        if(!state||state.empty)return [];
        return (state.policies||[state]).filter(p=>matches(p,mac?.toUpperCase())).map(p=>policyLabel(state,p));
    }
    function activeSummary(s,mac){
        return activeLabels(s,mac).map(label=>'<div class="row activeVpn"><span>Active VPN policy</span>'+
            '<b translate=no>'+esc(label)+'</b></div>').join('');
    }
    function picker(s){
        if(!s.policies)return '';
        return '<label class=policyPicker>VPN policy<select class=policySelect>'+
            s.policies.map(p=>'<option translate=no value="'+p.tunnel+'" '+(s.tunnel===p.tunnel?'selected':'')+'>'+
                esc(policyLabel(s,p))+'</option>').join('')+
            '</select></label>';
    }
    function mount(body,feed,resume){
        if(body.querySelector('.vpnPage'))return;
        const page=document.createElement('div');
        page.className='vpnPage';
        body.replaceChildren(page);
        const get=s=>page.querySelector(s);
        page.innerHTML=`<section class=vpnCatalog>
            <div class=row><h2><span>Saved VPNs</span> <span class=up id=vpnTotal></span></h2>
            <button id=reloadCatalog>Refresh</button></div>
            <div class="row vpnTools"><div class=row id=vpnFilters></div>
            <input type=search id=vpnSearch placeholder="Search profile, group or policy" aria-label="Search profile, group or policy"></div>
            <div id=vpnList aria-live=polite></div></section><div id=vpnDetail></div>`;
        const detail=get('#vpnDetail'),list=get('#vpnList'),search=get('#vpnSearch'),filters=get('#vpnFilters');
        let rows=[],protocol='',current=null;
        if(['wireguard','openvpn'].includes(resume?.protocol))protocol=resume.protocol;
        if(typeof resume?.query==='string')search.value=resume.query;
        const tunnel=Number.isInteger(resume?.tunnel)?resume.tunnel:undefined;
        mount.position=()=>({tunnel:current?.tunnel??tunnel,protocol,query:search.value,
            expanded:!!detail.querySelector('details')?.open,listTop:list.scrollTop});
        function policyLine(p,v){
            const selectable=p.protocol==='wireguard'&&current&&p.group===current.group&&
                (current.policies||[current]).some(rule=>rule.tunnel===v.tunnel&&rule.selected===p.id);
            const scope=v.allDevices?'All devices':v.count===1?'1 device':Number.isInteger(v.count)?v.count+' devices':'Custom scope';
            const label='<b translate=no>'+esc(v.name||'#'+v.tunnel)+'</b><small><span class="'+(v.enabled?'good':'')+'">'+
                (v.enabled?'Enabled':'Disabled')+'</span> · <span>'+scope+'</span></small>';
            return selectable?'<button data-tunnel="'+v.tunnel+'" aria-pressed="'+(current.tunnel===v.tunnel)+'">'+label+'<i aria-hidden=true>↓</i></button>':
                '<div class=policyInfo>'+label+'</div>';
        }
        function renderList(){
            const visible=filterVpns(rows,protocol,search.value);
            list.innerHTML=visible.map(p=>'<div class=vpnCard><div class=row><span class=up>'+
                (p.protocol==='wireguard'?'WireGuard':'OpenVPN')+'</span><small translate=no>'+
                esc(p.groupName||(p.group!=null?'#'+p.group:''))+'</small></div>'+
                '<h3 translate=no>'+esc(p.name||'#'+p.id)+'</h3>'+
                (p.policies.length?p.policies.map(v=>policyLine(p,v)).join(''):'<p>No linked policy</p>')+'</div>').join('')||
                '<p>'+(rows.length?'No matching VPNs.':'No saved VPN profiles.')+'</p>';
            for(const btn of list.querySelectorAll('button'))btn.onclick=async()=>{
                const tunnel=Number(btn.dataset.tunnel);
                if(current.tunnel!==tunnel)await load({action:'vpn-status',tunnel});
                detail.scrollIntoView({block:'nearest'});
            };
        }
        function showRows(data){
            rows=data;
            get('#vpnTotal').textContent=String(rows.length);
            search.disabled=false;
            filters.innerHTML=[['','All VPNs'],['wireguard','WireGuard'],['openvpn','OpenVPN']].map(([id,title])=>
                '<button data-protocol="'+id+'" aria-pressed="'+(id===protocol)+'"><span>'+title+'</span> · '+
                rows.filter(p=>!id||id===p.protocol).length+'</button>').join('');
            for(const btn of filters.querySelectorAll('button'))btn.onclick=()=>{
                protocol=btn.dataset.protocol;
                for(const b of filters.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b===btn));
                renderList();
            };
            renderList();
        }
        search.oninput=renderList;
        get('#reloadCatalog').onclick=()=>load(current?{action:'vpn-status',tunnel:current.tunnel}:undefined);
        async function load(request){
            // Keep the previous layout until both reads finish. An empty panel
            // would clamp the viewport to the top while the router is replying.
            if(page.inert)return;
            const before=mount.position();
            page.inert=true;
            page.setAttribute('aria-busy','true');
            if(!current)list.innerHTML='<p role=status>Checking VPN configuration…</p>';
            try{
                let state,error;
                try{
                    state=live?await send(request||{action:'vpn-status'}):draft||feed;
                    if(!state)throw Error('VPN data unavailable');
                }catch(e){
                    error=e;
                    // A previously viewed policy may have been removed since reload.
                    if(resume&&request?.action==='vpn-status'){
                        try{state=await send({action:'vpn-status'})}catch{}
                    }
                }
                // Read after any write, so both panels describe the saved change.
                let data,catalogError;
                try{data=live?await savedVpns(send):sampleVpns(state)}
                catch(e){catalogError=e}
                const position=resume||before;
                resume=null;
                current=null;
                try{
                    if(!state)throw error;
                    draw(state,request?.action==='vpn-apply');
                    const details=detail.querySelector('details');
                    if(details&&position.tunnel===state.tunnel)details.open=position.expanded===true;
                }catch(e){
                    detail.innerHTML='<h2>VPN failover</h2><p class=warn role=alert>'+esc(e.message)+'</p><p>Check the VPN service and GL.iNet dashboard before retrying.</p>';
                }
                if(catalogError){
                    get('#vpnTotal').textContent='';
                    filters.replaceChildren();
                    search.disabled=true;
                    list.innerHTML='<p class=warn role=alert>'+esc(catalogError.message)+'</p>';
                }else{
                    showRows(data);
                    list.scrollTop=position.listTop||0;
                }
            }finally{
                page.removeAttribute('aria-busy');
                page.inert=false;
            }
        }
        function draw(s,saved=false){
            current=last=s;
            if(s.empty){
                detail.innerHTML='<p>No VPN policies yet. Choose a device to create the first policy.</p><button id=pickDevice>Choose devices →</button>';
                get('#pickDevice').onclick=()=>choose(7);
                return;
            }
            const profile=id=>'<span translate=no>'+caption(s.profiles.find(p=>p.id===id))+'</span>';
            const tag=live?'Live router':draft?'Simulation':s.captured?'Private snapshot':'Sample data';
            const status=(name,value)=>'<div class=row><span>'+name+'</span><b>'+value+'</b></div>';
            detail.innerHTML=`<div class=row><h2>VPN failover</h2><b class=modeTag>${tag}</b></div>
            <p>${live?'Readings update when you refresh.':'Simulation only · No router changes'} ${s.captured&&!draft?' · '+esc(s.captured):''}</p>
            ${saved?'<p class=good role=status>'+(live?'Configuration read back. Check handshake status.':'Simulation updated')+'</p>':''}
            ${picker(s)}
            <div class=settingsGrid>
              <section><h3>WireGuard · ${s.tunnel}</h3>
                ${status('Tunnel',s.enabled?'Enabled':'Disabled')}
                ${status('Selected profile',profile(s.selected))}
                ${status('Device scope',summary(s))}
                ${s.members?'<details><summary>Saved device list</summary><p translate=no>'+s.members.map(esc).join(' · ')+'</p></details>':''}
                <button id=pickDevice>Choose devices →</button>
                ${status('Handshake',s.health+(Number.isFinite(s.age)&&s.age>=0?' · '+s.age+' s':''))}
                ${status('Automatic failover',s.backup?'Enabled':'Off')}
                ${s.backup?status('Backup',profile(s.backup))+status('Recovery window',s.delay+' s'):''}
                <p class=modeTag>${esc(s.event)}</p>
                ${status('VPN kill switch',s.kill?'Enabled':'Off')}
                ${status('Direct default route',s.direct?'Enabled':'Disabled')}
                <p class=warn>${s.direct&&!s.kill?'Traffic may use the internet directly when the tunnel is down.':'Check fallback and blocking rules in the GL.iNet VPN Dashboard.'}</p>
                <button id=refreshVpn>${live?'Refresh':'Reset simulation'}</button>
              </section>
              <section><h3>Configure failover</h3>
                <label>WireGuard tunnel<select id=vpnEnabled><option value=off>Disabled</option><option value=on>Enabled</option></select></label>
                ${profileChoices(s,'vpnPrimary','Primary profile')}
                <label>Backup profile<select id=vpnBackup></select></label>
                <label>Recovery window<select id=vpnDelay><option value=30>30 s</option><option value=60>60 s</option><option value=120>120 s</option></select></label>
                <p id=vpnHint></p>
                <p>Orbit checks every 15 seconds. A missing handshake or one older than 180 seconds starts the recovery window.</p>
                <p>One switch only. Return to the primary manually. Monitoring ends when the service stops.</p>
                <div class=row><button id=testVpn>Simulate failure</button><button id=reviewVpn>${live?'Review changes':'Review simulation'}</button></div>
                ${s.monitorElsewhere?'<p class=warn>Another policy is being monitored. Stop its failover plan before editing.</p>':live&&!s.writable?'<p class=warn>Read only. Start the control service with --vpn-writes to allow changes.</p>':''}
              </section>
            </div><div id=vpnReview role=status></div>`;
            const enabled=get('#vpnEnabled'),primary=get('#vpnPrimary'),backup=get('#vpnBackup'),delay=get('#vpnDelay'),review=get('#vpnReview');
            const active=()=>enabled.value==='on';
            const primaryId=()=>Number(primary.querySelector('input:checked').value);
            const plan=()=>({primary:primaryId(),backup:active()&&backup.value?Number(backup.value):null,delay:Number(delay.value),enabled:active()});
            enabled.value=s.enabled?'on':'off';
            delay.value=String(s.delay);
            function sync(){
                review.innerHTML='';
                backup.disabled=!active();
                delay.disabled=!active()||!backup.value;
                get('#testVpn').disabled=!active();
                get('#reviewVpn').disabled=live&&!s.writable;
                get('#vpnHint').textContent=!active()?'Enable the tunnel in this draft to choose a backup.':
                    !backup.value?'No automatic switch. Select a different saved profile for failover.':'The backup must have keepalive enabled. A handshake does not test internet access.';
            }
            function rebuild(id){
                const can=s.profiles.find(p=>p.id===primaryId()).monitor;
                backup.innerHTML='<option value="">Manual only</option>'+s.profiles.filter(p=>can&&p.monitor&&p.id!==primaryId()).map(p=>'<option translate=no value="'+p.id+'">'+caption(p)+'</option>').join('');
                backup.value=id?String(id):'';
                sync();
            }
            rebuild(s.backup);
            primary.onchange=()=>rebuild(null);
            backup.onchange=delay.onchange=enabled.onchange=sync;
            get('#pickDevice').onclick=()=>choose(7);
            if(s.policies)get('.policySelect').onchange=e=>load({action:'vpn-status',tunnel:Number(e.target.value)});
            get('#refreshVpn').onclick=()=>{draft=null;load({action:'vpn-status',tunnel:s.tunnel})};
            function preview(test){
                const p=plan();
                review.innerHTML='<h3>'+(test?'Simulated primary failure':'Review changes')+'</h3>'+
                    status('Tunnel',p.enabled?'Enabled':'Disabled')+
                    status('Device scope',summary(s))+
                    status('Primary profile',profile(p.primary))+
                    status('Backup profile',p.backup?profile(p.backup):'Manual only')+
                    (p.backup?status('Recovery window',p.delay+' s'):'')+
                    (test&&p.backup?'<div class="row modeTag">'+profile(p.primary)+' → '+p.delay+' s → '+profile(p.backup)+'</div>':'')+
                    (test?'<p>'+(p.backup?'After the recovery window, Orbit requests the backup profile. Connection is not guaranteed.':'No backup selected. The tunnel stays on the failed profile.')+'</p>':
                    '<p class=warn>'+(live?'Changing this tunnel can interrupt connections for all devices. Existing routing and kill switch settings stay in place.':'Simulation only · No router changes')+'</p>')+
                    (s.direct&&!s.kill?'<p class=warn>Traffic may use the internet directly when the tunnel is down.</p>':'')+
                    '<div class=row><button id=cancelVpn>Cancel</button>'+(test?'':'<button id=applyVpn>'+(live?'Apply to router':'Save simulation')+'</button>')+'</div>';
                get('#cancelVpn').onclick=sync;
                if(!test)get('#applyVpn').onclick=()=>{
                    if(live){
                        load({...p,action:'vpn-apply',tunnel:s.tunnel,confirm:true,revision:s.revision,previousBackup:s.backup,previousDelay:s.delay});
                    }else{
                        draft={...s,...p,selected:p.primary,health:p.enabled?'Simulated':'Disabled',event:p.backup?'Simulated':'Manual only'};
                        draw(draft,true);
                        showRows(sampleVpns(draft));
                    }
                };
                review.scrollIntoView({block:'nearest'});
            }
            get('#testVpn').onclick=()=>preview(true);
            get('#reviewVpn').onclick=()=>preview(false);
        }
        return load(tunnel===undefined?undefined:{action:'vpn-status',tunnel});
    }
    let last=null;
    const summary=s=>s.members==null?'All devices':s.members.length===1?'1 device':s.members.length+' devices';
    mount.activeLabels=mac=>activeLabels(last,mac);
    mount.included=mac=>mount.activeLabels(mac).length>0;
    let refreshing=false;
    mount.refresh=async(feed,render)=>{
        if(refreshing)return;
        refreshing=true;
        const before=last;
        let next;
        try{next=live?await send({action:'vpn-status'}):draft||feed}
        catch{next=null}
        finally{refreshing=false}
        // A newer modal read or write takes precedence over a background poll.
        if(last!==before)return;
        last=next;
        if(before!==next&&(!next?.revision||before?.revision!==next.revision))render();
    };
    mount.device=async(root,c,feed,render)=>{
        const modal=document.createElement('dialog');
        modal.className='meshSim vpnPage';
        root.append(modal);
        modal.onclose=()=>modal.remove();
        const mac=c.mac?.toUpperCase();
        const heading='<div class=row><h3>Device VPN</h3><button id=closeDeviceVpn>Close</button></div>'+
            '<p translate=no>'+esc(c.name)+' · '+esc(mac||'—')+' · '+esc(c.ip||'—')+'</p>';
        function show(html){
            modal.innerHTML=heading+html;
            modal.querySelector('#closeDeviceVpn').onclick=()=>modal.close();
        }
        const dedicated=p=>p.members?.length===1&&p.members[0]===mac;
        const unused=s=>s.profiles.filter(p=>!s.policies.some(t=>t.selected===p.id&&dedicated(t)));
        function newPolicy(s){
            const field=sel=>modal.querySelector(sel);
            const available=unused(s);
            const initial=available.find(p=>p.id===s.selected)||available[0];
            const overlap=s.policies.some(p=>matches(p,mac));
            const hint=overlap?'Another active policy already covers this device. Check VPN policies first.':
                'Only this device will use the new policy. The kill switch blocks direct access if the VPN fails.';
            const suggested=p=>((c.name||'Device').replace(/[^a-zA-Z0-9_-]/g,'').slice(0,22)||'Device')+
                '-'+(p.name||String(p.id)).replace(/[^a-zA-Z0-9_-]/g,'').slice(0,22);
            show('<h3>New VPN policy</h3>'+profileChoices({profiles:available,selected:initial.id},'newProfile','VPN profile')+
                '<label class=policyPicker>Policy name<input id=policyName maxlength=48 autocomplete=off></label>'+
                '<p>'+hint+'</p>'+
                '<div class=row><button id=backPolicy>Back</button><button id=reviewPolicy>Review policy</button></div>');
            const name=field('#policyName');
            name.value=suggested(initial);
            let edited=false;
            name.oninput=()=>{edited=true};
            const chosen=()=>available.find(p=>p.id===Number(field('#newProfile input:checked').value));
            field('#newProfile').onchange=()=>{if(!edited)name.value=suggested(chosen())};
            field('#backPolicy').onclick=()=>s.empty?modal.close():loadDevice(s.tunnel,true);
            field('#reviewPolicy').onclick=()=>{
                const profile=chosen(),title=name.value.trim();
                if(!title){name.focus();return}
                show('<h3>Review policy</h3><b translate=no>'+esc(title)+'</b><p translate=no>'+caption(profile)+'</p>'+
                    '<div class=row><span>VPN kill switch</span><b>Enabled</b></div>'+
                    '<p>'+hint+'</p>'+
                    '<div class=row><button id=backPolicy>Back</button><button id=createPolicy>Save disabled policy</button>'+
                    (overlap?'':'<button id=activatePolicy>Create and enable</button>')+'</div>');
                field('#backPolicy').onclick=()=>newPolicy(s);
                async function save(enabled){
                    show('<p role=status>Waiting for the router to confirm the policy…</p>');
                    try{
                        const created=await send({action:'vpn-create',tunnel:s.tunnel,confirm:true,enabled,mac,ip:c.ip,
                            name:title,profile:profile.id,revision:s.revision,previousBackup:s.backup,previousDelay:s.delay});
                        last=created;
                        render();
                        show('<p class=good role=status>'+(enabled?'Policy created and enabled.':'Policy saved and verified. VPN remains off for this policy.')+'</p>'+
                            (enabled?activeSummary(created,mac):'<b translate=no>'+esc(title)+'</b><p translate=no>'+caption(profile)+'</p>')+
                            (enabled?'<div class=row><span>Handshake</span><b>'+esc(created.health)+'</b></div>':'')+
                            '<button id=showPolicy>View policy</button>');
                        field('#showPolicy').onclick=()=>loadDevice(created.tunnel);
                    }catch(e){
                        deviceError(e);
                    }
                }
                field('#createPolicy').onclick=()=>save(false);
                if(!overlap)field('#activatePolicy').onclick=()=>save(true);
            };
        }
        modal.showModal();
        const refreshButton='<button id=readDeviceVpn>Refresh VPN status</button>';
        function readAgain(tunnel){
            const button=modal.querySelector('#readDeviceVpn');
            button.onclick=()=>loadDevice(tunnel);
        }
        function deviceError(e,tunnel){
            show('<p class=warn role=alert>'+esc(e.message)+'</p>'+refreshButton);
            readAgain(tunnel);
        }
        async function loadDevice(tunnel,browse=false){
            show('<p>Checking VPN configuration…</p>');
            try{
                const s=live?await send(tunnel==null?{action:'vpn-status'}:{action:'vpn-status',tunnel}):draft||feed;
                if(s?.empty)s.policies=[];
                if(tunnel==null&&s?.policies){
                    const match=s.policies.find(p=>matches(p,mac))||s.policies.find(dedicated)||s.policies.find(p=>p.members?.includes(mac));
                    if(match&&match.tunnel!==s.tunnel)return loadDevice(match.tunnel);
                }
                if(!s)throw Error('VPN data unavailable');
                last=s;
                render();
                if(!modal.open)return;
                const included=matches(s,mac);
                const canCreate=live&&s.writable&&s.direct&&s.policies?.length<5&&!s.backup&&mac&&c.ip&&c.online!==false;
                const offer=canCreate&&unused(s).length>0;
                if(offer&&!browse&&tunnel==null&&!s.policies.some(p=>matches(p,mac)||dedicated(p)))return newPolicy(s);
                if(s.empty){
                    const reason=!s.writable?'Read only. Start the control service with --vpn-writes to allow changes.':
                        !s.direct?'Review the active network-wide policy in GL.iNet first.':'Verify this online device and its address in GL.iNet.';
                    return deviceError(Error(reason));
                }
                const lastOne=included&&s.members?.length===1;
                const blocked=!s.direct||s.enabled&&s.members==null?'Review the active network-wide policy in GL.iNet first.':
                    !mac||!included&&(!c.ip||c.online===false)?'Verify this online device and its address in GL.iNet.':
                    !s.enabled&&s.members&&(s.members.length!==1||s.members[0]!==mac)?'This policy has a different saved device list. Create a new policy instead.':
                    !included&&s.policies?.some(p=>p.tunnel!==s.tunnel&&matches(p,mac))?'Another active policy already covers this device. Check VPN policies first.':
                    s.monitorElsewhere?'Another policy is being monitored. Stop its failover plan before editing.':
                    live&&!s.writable?'Read only. Start the control service with --vpn-writes to allow changes.':'';
                const profile=s.profiles.find(p=>p.id===s.selected);
                const saved=!s.enabled&&s.members?.includes(mac);
                const canChoose=!blocked&&!s.enabled&&!s.members&&s.profiles.length>1&&(!live||s.deviceProfile);
                const action=included?'Remove from VPN':saved?'Enable this policy':'Enable VPN for this device';
                const message=lastOne?'This is the last device. The tunnel will turn off and keep its saved device list.':
                    included?'This device will return to the direct route. Other VPN devices stay selected.':
                    s.enabled?'This device will join the current VPN group. Existing devices stay selected.':
                    saved?'Enabling this policy routes only this device through the selected profile.':
                    'This replaces the inactive rule’s device selection and starts the tunnel for this device only.';
                show('<b class=modeTag>'+(live?'Live router':'Simulation only · No router changes')+'</b>'+
                    activeSummary(s,mac)+picker(s)+
                    (canChoose?profileChoices(s,'deviceProfile','VPN profile'):
                        '<div class=row><h3>Selected profile</h3><span translate=no>'+caption(profile)+'</span></div>')+
                    (s.enabled?'<p>All devices on this tunnel share one profile.</p>':'')+
                    '<div class=row><span>VPN rule</span><b>'+(included?'Included':saved?'Saved but disabled':'Not included')+'</b></div>'+
                    '<div class=row><span>Handshake</span><b>'+esc(s.health)+'</b></div>'+
                    '<div class=row><span>VPN kill switch</span><b>'+(s.kill?'Enabled':'Off')+'</b></div>'+
                    '<p class=warn>'+(blocked||message)+'</p>'+
                    (!s.kill?'<p>Traffic may use the internet directly when the tunnel is down.</p>':'')+
                    '<div class=row>'+(live?refreshButton:'')+(offer?'<button id=newPolicy>New VPN policy</button>':'')+
                    (blocked?'':'<button id=applyDeviceVpn>'+action+'</button>')+'</div>');
                if(live)readAgain(s.tunnel);
                if(s.policies)modal.querySelector('.policySelect').onchange=e=>loadDevice(Number(e.target.value));
                if(offer)modal.querySelector('#newPolicy').onclick=()=>newPolicy(s);
                if(blocked)return;
                modal.querySelector('#applyDeviceVpn').onclick=async()=>{
                    const selected=canChoose?Number(modal.querySelector('#deviceProfile input:checked').value):s.selected;
                    show('<p role=status>'+(live?'Waiting for the router to confirm the policy…':'Checking VPN configuration…')+'</p>');
                    try{
                        if(live){
                            last=await send({action:'vpn-device',tunnel:s.tunnel,confirm:true,include:!included,mac,ip:c.ip,profile:selected,
                                revision:s.revision,previousBackup:s.backup,previousDelay:s.delay});
                        }else{
                            const members=lastOne?[mac]:included?s.members.filter(m=>m!==mac):[...(s.enabled?s.members:[]),mac];
                            draft=last={...s,members,selected,enabled:!lastOne,health:lastOne?'Disabled':'Simulated',
                                backup:lastOne?null:s.backup,event:lastOne?'Manual only':'Simulated'};
                        }
                        render();
                        show('<p class=good role=status>'+(live?'Configuration read back. Check handshake status.':'Simulation updated')+'</p>'+
                            (mount.included(mac)?activeSummary(last,mac):'<b>Not included</b> · <span translate=no>'+
                                caption(last.profiles.find(p=>p.id===last.selected))+'</span>')+
                            (live?'<div class=row><span>Handshake</span><b>'+esc(last.health)+'</b></div>'+
                                refreshButton:''));
                        if(live)readAgain(s.tunnel);
                    }catch(e){
                        last=null;render();
                        deviceError(e,s.tunnel);
                    }
                };
            }catch(e){deviceError(e,tunnel)}
        }
        await loadDevice();
    };
    return mount;
}

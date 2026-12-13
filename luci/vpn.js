// This view receives a narrow profile summary. Credentials stay in the local service.
function vpnView({send,live,esc,choose}){
    let draft=null;
    function mount(body,feed){
        if(body.querySelector('.vpnPage'))return;
        const page=document.createElement('div');
        page.className='vpnPage';
        body.replaceChildren(page);
        const get=s=>page.querySelector(s);
        async function load(request){
            page.innerHTML='<p role=status>Checking VPN configuration…</p>';
            try{
                const state=live?await send(request||{action:'vpn-status'}):draft||feed;
                if(!state)throw Error('VPN data unavailable');
                draw(state,!!request);
            }catch(e){
                page.innerHTML='<h2>VPN failover</h2><p class=warn role=alert>'+esc(e.message)+'</p><p>Check the VPN service and GL.iNet dashboard before retrying.</p><button>Refresh</button>';
                get('button').onclick=()=>load();
            }
        }
        function draw(s,saved=false){
            last=s;
            const caption=p=>'#'+p.id+' · '+esc(p.name||'WireGuard');
            const profile=id=>'<span translate=no>'+caption(s.profiles.find(p=>p.id===id))+'</span>';
            const options=s.profiles.map(p=>'<option translate=no value="'+p.id+'">'+caption(p)+'</option>').join('');
            const tag=live?'Live router':draft?'Simulation':s.captured?'Private snapshot':'Sample data';
            const status=(name,value)=>'<div class=row><span>'+name+'</span><b>'+value+'</b></div>';
            page.innerHTML=`<div class=row><h2>VPN failover</h2><b class=modeTag>${tag}</b></div>
            <p>${live?'Readings update when you refresh.':'Simulation only · No router changes'} ${s.captured&&!draft?' · '+esc(s.captured):''}</p>
            ${saved?'<p class=good role=status>'+(live?'Configuration read back. Check handshake status.':'Simulation updated')+'</p>':''}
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
                <label>Primary profile<select id=vpnPrimary>${options}</select></label>
                <label>Backup profile<select id=vpnBackup></select></label>
                <label>Recovery window<select id=vpnDelay><option value=30>30 s</option><option value=60>60 s</option><option value=120>120 s</option></select></label>
                <p id=vpnHint></p>
                <p>Orbit checks every 15 seconds. A missing handshake or one older than 180 seconds starts the recovery window.</p>
                <p>One switch only. Return to the primary manually. Monitoring ends when the service stops.</p>
                <div class=row><button id=testVpn>Simulate failure</button><button id=reviewVpn>${live?'Review changes':'Review simulation'}</button></div>
                ${live&&!s.writable?'<p class=warn>Read only. Start the control service with --vpn-writes to allow changes.</p>':''}
              </section>
            </div><div id=vpnReview role=status></div>`;
            const enabled=get('#vpnEnabled'),primary=get('#vpnPrimary'),backup=get('#vpnBackup'),delay=get('#vpnDelay'),review=get('#vpnReview');
            const active=()=>enabled.value==='on';
            const plan=()=>({primary:Number(primary.value),backup:active()&&backup.value?Number(backup.value):null,delay:Number(delay.value),enabled:active()});
            enabled.value=s.enabled?'on':'off';
            primary.value=String(s.selected);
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
                const can=s.profiles.find(p=>p.id===Number(primary.value)).monitor;
                backup.innerHTML='<option value="">Manual only</option>'+s.profiles.filter(p=>can&&p.monitor&&p.id!==Number(primary.value)).map(p=>'<option translate=no value="'+p.id+'">'+caption(p)+'</option>').join('');
                backup.value=id?String(id):'';
                sync();
            }
            rebuild(s.backup);
            primary.onchange=()=>rebuild(null);
            backup.onchange=delay.onchange=enabled.onchange=sync;
            get('#pickDevice').onclick=()=>choose(7);
            get('#refreshVpn').onclick=()=>{draft=null;load()};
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
                        load({...p,action:'vpn-apply',confirm:true,revision:s.revision,previousBackup:s.backup,previousDelay:s.delay});
                    }else{
                        draft={...s,...p,selected:p.primary,health:p.enabled?'Simulated':'Disabled',event:p.backup?'Simulated':'Manual only'};
                        draw(draft,true);
                    }
                };
                review.scrollIntoView({block:'nearest'});
            }
            get('#testVpn').onclick=()=>preview(true);
            get('#reviewVpn').onclick=()=>preview(false);
        }
        load();
    }
    let last=null;
    const summary=s=>s.members==null?'All devices':s.members.length===1?'1 device':s.members.length+' devices';
    mount.included=mac=>!!(last?.enabled&&(last.members==null||last.members.includes(mac?.toUpperCase())));
    mount.refresh=async(feed,render)=>{
        try{last=live?await send({action:'vpn-status'}):draft||feed}
        catch{last=null}
        render();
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
        show('<p>Checking VPN configuration…</p>');
        modal.showModal();
        try{
            const s=live?await send({action:'vpn-status'}):draft||feed;
            if(!s)throw Error('VPN data unavailable');
            last=s;
            render();
            if(!modal.open)return;
            const included=mount.included(mac);
            const lastOne=included&&s.members?.length===1;
            const blocked=!s.direct||s.enabled&&s.members==null?'Review the active network-wide policy in GL.iNet first.':
                !mac||!included&&(!c.ip||c.online===false)?'Verify this online device and its address in GL.iNet.':
                live&&!s.writable?'Read only. Start the control service with --vpn-writes to allow changes.':'';
            const profile=s.profiles.find(p=>p.id===s.selected);
            const action=included?'Remove from VPN':'Enable VPN for this device';
            const message=lastOne?'This is the last device. The tunnel will turn off and keep its saved device list.':
                included?'This device will return to the direct route. Other VPN devices stay selected.':
                s.enabled?'This device will join the current VPN group. Existing devices stay selected.':
                'This replaces the inactive rule’s device selection and starts the tunnel for this device only.';
            show('<b class=modeTag>'+(live?'Live router':'Simulation only · No router changes')+'</b>'+
                '<div class=row><h3>Selected profile</h3><span translate=no>#'+s.selected+' · '+esc(profile.name)+'</span></div>'+
                '<div class=row><span>VPN rule</span><b>'+(included?'Included':'Not included')+'</b></div>'+
                '<div class=row><span>Handshake</span><b>'+esc(s.health)+'</b></div>'+
                '<div class=row><span>VPN kill switch</span><b>'+(s.kill?'Enabled':'Off')+'</b></div>'+
                '<p class=warn>'+(blocked||message)+'</p>'+
                (!s.kill?'<p>Traffic may use the internet directly when the tunnel is down.</p>':'')+
                (blocked?'':'<button id=applyDeviceVpn>'+action+'</button>'));
            if(blocked)return;
            modal.querySelector('#applyDeviceVpn').onclick=async()=>{
                show('<p>Checking VPN configuration…</p>');
                try{
                    if(live){
                        last=await send({action:'vpn-device',confirm:true,include:!included,mac,ip:c.ip,
                            revision:s.revision,previousBackup:s.backup,previousDelay:s.delay});
                    }else{
                        const members=lastOne?[mac]:included?s.members.filter(m=>m!==mac):[...(s.enabled?s.members:[]),mac];
                        draft=last={...s,members,enabled:!lastOne,health:lastOne?'Disabled':'Simulated',
                            backup:lastOne?null:s.backup,event:lastOne?'Manual only':'Simulated'};
                    }
                    render();
                    show('<p class=good role=status>'+(live?'Configuration read back. Check handshake status.':'Simulation updated')+'</p>'+
                        '<b>'+(mount.included(mac)?'Included':'Not included')+'</b>');
                }catch(e){
                    last=null;render();
                    show('<p class=warn role=alert>'+esc(e.message)+'</p><p>Check the VPN service and GL.iNet dashboard before retrying.</p>');
                }
            };
        }catch(e){show('<p class=warn role=alert>'+esc(e.message)+'</p>')}
    };
    return mount;
}

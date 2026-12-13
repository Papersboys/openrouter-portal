'use strict';
'require view';
'require rpc';
'require poll';

const reads = [
    ['board','system','board'],
    ['info','system','info'],
    ['net','network.interface','dump'],
    ['devices','luci-rpc','getNetworkDevices'],
    ['leases','luci-rpc','getDHCPLeases'],
    ['sqm','uci','get',['config']],
    ['deco','file','read',['path']]
];

return view.extend({
    render: function() {
        const host = document.createElement('div');
        // Keep the theme override in this view's light DOM. LuCI removes it
        // with the view, leaving native dialogs and the other admin pages intact.
        host.id='orbit-page';
        const layout=document.createElement('style');
        layout.textContent=`
            html, body { margin:0!important; padding:0!important; background:#080e18!important }
            body > header, body > footer { display:none!important }
            body #maincontent, body #view, #orbit-page {
                margin:0!important; padding:0!important; border:0!important;
                width:100%!important; max-width:none!important; min-width:0!important;
                box-sizing:border-box; background:#080e18;
            }
        `;
        host.append(layout);
        async function control(payload) {
            const res=await fetch(L.url('admin','orbit_control'),{
                method:'POST', credentials:'same-origin', redirect:'error',
                body:new URLSearchParams({token:L.env.token,payload:JSON.stringify(payload)})
            });
            if(!res.ok)throw Error('Orbit controls require an authenticated root session.');
            const result=await res.json();
            if(!result.state)throw Error(result.error||'Unable to verify the change.');
            return result.state;
        }
        const probe={internet:false};
        const update = orbitPanel(host, path => L.url('admin', ...path.split('/')), '', control,probe);
        const calls = reads.map(([key,object,method,params=[]]) => {
            const read = rpc.declare({object,method,params,reject:true});
            return () => L.resolveDefault(key==='deco'?read('/tmp/orbit-clients.json'):key==='sqm'?read('sqm'):read(), null);
        });
        const refresh = async () => {
            const internet=probe.internet;
            const started=performance.now();
            let local=null;
            const samples=calls.map((run,i)=>run().then(value=>{
                if(i===0&&value)local=performance.now()-started;
                return value;
            }));
            const ping=internet&&!document.hidden?
                control({action:'latency'}).catch(()=>({})):null;
            const results=await Promise.all(samples);
            const measured=performance.now();
            const result=await ping;
            const data={latency:probe.internet?
                {source:'router',ms:result?.ms,timeout:result?.timeout}:
                {source:'local',ms:local}};
            reads.forEach(([key],i)=>data[key]=results[i]);
            try{
                const parsed=JSON.parse(data.deco?.data);
                data.deco=Array.isArray(parsed.clients)&&Array.isArray(parsed.nodes)&&Number.isFinite(parsed.captured)?parsed:null;
            }catch{data.deco=null}
            update(data,measured);
        };
        poll.add(refresh,5);
        return host;
    },
    handleSaveApply:null, handleSave:null, handleReset:null
});

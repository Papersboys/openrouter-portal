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
        const update = orbitPanel(host, path => L.url('admin', ...path.split('/')));
        const calls = reads.map(([key,object,method,params=[]]) => {
            const read = rpc.declare({object,method,params,reject:true});
            return () => L.resolveDefault(key==='deco'?read('/tmp/orbit-clients.json'):key==='sqm'?read('sqm'):read(), null);
        });
        const refresh = () => Promise.all(calls.map(run=>run())).then(results=>{
            const data={};
            reads.forEach(([key],i)=>data[key]=results[i]);
            try{
                const parsed=JSON.parse(data.deco?.data);
                data.deco=Array.isArray(parsed.clients)&&Array.isArray(parsed.nodes)&&Number.isFinite(parsed.captured)?parsed:null;
            }catch{data.deco=null}
            update(data,performance.now());
        });
        poll.add(refresh,5);
        return host;
    },
    handleSaveApply:null, handleSave:null, handleReset:null
});

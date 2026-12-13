const names=['Flint 2','Family room','Office','Upstairs','Kitchen','Garage','Bedroom','Eero Home'];
const counts=[61,14,12,10,8,6,11];
const series=(seed,k)=>Array.from({length:60},(_,i)=>Math.round(k*(.56+.15*Math.sin(i/3+seed)+.2*Math.sin(i*.68+seed)+.13*Math.cos(i*7.3+seed)+.13*Math.sin(i*37))))
function client(i,j){return ['Laptop','Phone','Watch','Speaker','TV','Tablet'][j%6]+' '+i+'-'+(j+1)}
function sampleDevices(){
    const clients=[];
    for(let i=1;i<=6;i++)for(let j=0;j<counts[i];j++){
        clients.push({i,j,mac:'02:00:00:00:01:'+(clients.length+1).toString(16).padStart(2,'0').toUpperCase(),name:client(i,j),node:names[i],ip:'192.0.2.'+(clients.length+1),online:true,
            lanMs:j===4?null:j===2?87.6:2+i+j*1.3,pingTimeout:j===4,band:['band2_4','band5','band6'][j%3],down:j%3===0?i*51+j:0,up:j%3===0?i*3+j:0});
    }
    const nodes=names.slice(1,7);
    const details=Object.fromEntries(nodes.map((n,i)=>[n,{
        model:i<3?'BE11000':'X60',main:i===0,role:i?'slave':'master',status:'connected',
        firmware:i<3?'1.3.5 (sample)':'1.7.1 (sample)',hardware:i<3?'2.0':'4.0',internet:'online',
        mac:'02:00:00:00:00:0'+i,ip:'192.0.2.'+(20+i),parent:i?nodes[0]:null,
        bands:i?i<3?['band5','band6']:['band2_4','band5']:[],signal:{band2_4:2,band5:3,band6:2}
    }]));
    return {lanProbe:true,clients,nodes,details,system:{
        mode:'AP',load:{cpu_usage:16,mem_usage:38},internet:{link:'plugged',ipv4:'online',ipv6:'offline'},
        clock:{time:'12:00',tz_region:'UTC'},logs:['ALL','ERROR','WARNING','INFO'],
        radios:['band2_4','band5_1','band6','iot','mlo'].map((band,i)=>({
            band,ssid:['Example','Example','Example','Home IoT','Home MLO'][i],enabled:i!==3,
            channel:[1,44,85][i],width:['HT20','HT80','HT160'][i]
        })).concat([{band:'band5_1',ssid:'Visitors',guest:true,enabled:false}])
    }};
}
function showOpenWrt(){
    const host=document.getElementById('host');
    const update=orbitPanel(host,null);
    const net={interface:['wan','secondwan','wwan','lan'].map((name,i)=>({
        interface:name,up:true,l3_device:['eth1','lan1','wlan0','br-lan'][i],
        proto:i===3?'static':'dhcp',uptime:8000+i*1200,
        'ipv4-address':[{address:'192.0.2.'+(i+10)}],
        route:i===3?[]:[{target:'0.0.0.0',mask:0,nexthop:'192.0.2.1'}],
        'dns-server':['192.0.2.2']
    }))};
    const leases={dhcp_leases:names.slice(1).map((hostname,i)=>({hostname:i===6?'Eero Home':i<3?'deco-BE11000':'deco-X60',ipaddr:'192.0.2.'+(20+i),macaddr:'02:00:00:00:00:0'+i,expires:900+i*1000}))};
    const sqm={values:{sample:{'.type':'queue',interface:'eth1',enabled:'1',qdisc:'cake',download:'450000',upload:'36000',overhead:18}}};
    const info={memory:{free:159383552,total:1073741824,available:346030080},load:[16384,8192,4096],uptime:900700};
    let devices={};
    const samples=net.interface.map((_,i)=>[series(i+1,150),series(i+3,36)]);
    for(let t=0;t<=60;t++){
        const next={};
        net.interface.forEach((item,i)=>{
            const name=item.l3_device,stats=devices[name]?.stats;
            const delta=j=>t&&item.up?samples[i][j][t-1]*625000:0;
            next[name]={stats:{rx_bytes:(stats?.rx_bytes||0)+delta(0),tx_bytes:(stats?.tx_bytes||0)+delta(1)}};
        });
        devices=next;
        const latency={source:'demo',ms:16+Math.cos(t*.42)*2.5+Math.sin(t*2.6)*1.8+(t===18?19:t===42?14:0)};
        update({vpn:{members:null,tunnel:1,selected:2,profiles:[{id:1,name:'North',monitor:true},{id:2,name:'West',monitor:true}],
            enabled:false,kill:false,direct:true,health:'Disabled',event:'Manual only',backup:null,delay:60},latency,deco:sampleDevices(),board:{model:'GL-MT6000',release:{description:'OpenWrt 21.02 · example readings'}},info,net,devices,leases,sqm},t*5000);
    }
}

showOpenWrt();

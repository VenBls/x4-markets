// Only anonymous, existing research fixtures enter the page. No save path,
// player identifier, upload, X4 process or server is needed by the simulator.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
export function inputs(){
  const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
  const json=p=>JSON.parse(read('evidence/'+p+'.json'));
  const lex=JSON.parse(read('data/market-zh.json'));
  const tape=json('desk-replay').tapes.find(t=>t.id==='9A');
  const sectors=json('footprint-9a').byFaction;
  const totals=json('listing-stats-9')[0].listings;
  const recipes=json('products-9').filter(v=>!v.isShip).map(({id,method,inputs})=>({id,method,inputs}));
  const shifts={ARG:0,TEL:20,PAR:40,ANT:21,BOR:28,FRF:35,HOP:42,VIG:49,PIO:56,SCA:3,ZYA:10,TER:17,HAT:24};
  const home={
    ARG:['阿贡主星','黑洞太阳 IV','阿贡之晨','第二接触点 II'],
    TEL:['大交易所 I','十八亿','利润中心阿尔法'],PAR:['圣三一 III','圣三一 VII','圣骑士的执着'],
    ANT:['安提戈涅纪念碑','第二接触点 闪点','虚空'],BOR:['王国末路 I','大珊瑚礁','海洋幻想'],
    FRF:['自由家庭','族长的指引'],HOP:['圣视','神圣主张','神圣复仇'],VIG:['风落 I','风落 III'],
    PIO:['先驱者的探索','布伦南的胜利'],SCA:['自由港','灰市中转站'],ZYA:['扎亚斯统治 IV','族长的陨落'],
    TER:['火星','月球','地球','金星','木星'],HAT:['哈蒂克瓦的抉择 I','哈蒂克瓦的抉择 III']
  };
  const countries=lex.countries.map(country=>{
    const owner=tape.firms.find(f=>f.house[0]===country.code).owner;
    const {sectors:land,stationNodes:stations,building,queued}=sectors.find(s=>s.id===owner);
    const names=home[country.code];
    const count=Math.max(names.length,land,...tape.firms.filter(f=>f.owner===owner).map(f=>f.sectorCount));
    const zones=Array.from({length:count},(_,i)=>({
      id:country.code+'-'+i,idx:i,name:names[i]||country.code+' 工业带 '+String(i+1).padStart(2,'0'),
      home:i<land,facilities:0,heads:[],modules:0
    }));
    return {...country,owner,shift:shifts[country.code],land,stations,building,queued,zones};
  });
  const materials=Object.fromEntries(lex.products.map(r=>[r.id,r]));
  const cn={hydrogen:'氢',scrapmetal:'废金属',methane:'甲烷',khaakscrapmetal:'卡克废料',nividium:'尼维迪姆',rawkhaakscrap:'卡克残骸',ore:'矿石',rawscrap:'废料',silicon:'硅',helium:'氦',ice:'冰'};
  for(const [k,name] of Object.entries(cn))materials[k]={id:k,name,sector:'基础资源'};
  const firstPrice={ore:4800,hydrogen:5800,helium:4100,methane:7400,ice:3400,silicon:12100};
  for(const f of tape.firms){
    const c=countries.find(r=>r.owner===f.owner), key=f.product;
    const stats=totals.find(s=>s.owner===f.owner&&s.product===key);
    if(!stats||f.hq!==f.sites[0]||f.sites.length!==stats.n)throw Error('Inconsistent listing '+f.code);
    const choices=recipes.filter(r=>r.id===key);
    const rec=choices.find(r=>r.method===(f.owner==='teladi'?'teladi':'default'))||choices.find(r=>r.method==='default')||choices[0];
    if(!rec)throw Error('Missing recipe for '+key);
    const baseZone=key==='hullparts'||key==='computronicsubstrate'?0:parseInt(f.code.slice(-2),10)%Math.min(c.land||2,Math.max(2,Math.ceil(c.zones.length*.58)));
    const sites=f.sites.map((code,i)=>{
      const z=c.zones[(baseZone+i%f.sectorCount)%c.zones.length];
      const modules=Math.floor(stats.modules/stats.n)+Number(i<stats.modules%stats.n);
      z.modules+=modules;z.facilities++;
      if(i===0)z.heads.push(f.code);
      return {code,zone:z.id,modules};
    });
    Object.assign(f,{layout:sites,stats,inputs:rec.inputs,method:rec.method,cc:c.code});
    delete f.house;delete f.title;
    firstPrice[key]??=f.tape[0][1];
    // Keep actual sample endpoints at complete minute boundaries plus the last endpoint.
    const raw=f.tape;
    f.minutes=Array.from({length:Math.floor(tape.end*tape.step/60)+2},(_,m)=>raw.findLast(p=>p[0]*tape.step<=60*m).slice(1,3));
    f.tape=[raw[0]];
  }
  if(tape.firms.reduce((n,f)=>n+f.sites.length,0)!==627)throw Error('Unexpected station count');
  // The historical desk tape covered only trading factions. The XEN power
  // group below is a separate, anonymised single observation. Never invent
  // earlier ticks or use the simulator's stock levels in a real save.
  const xen=sectors.find(s=>s.id==='xenon');
  const count=json('market-coverage-9').worlds[0].owners.find(s=>s.owner==='xenon').products.energycells;
  const zones=Array.from({length:xen.sectors},(_,i)=>({id:'XEN-'+i,idx:i,name:'零号节点 '+(i+1),home:true,facilities:0,heads:[],modules:0}));
  const layout=Array.from({length:count},(_,i)=>{
    const z=zones[i%zones.length];z.facilities++;z.modules++;
    return {code:'GRID-'+(i+1),zone:z.id,modules:1};
  });
  zones[0].heads.push('XEN-07');
  countries.push({code:'XEN',name:'X 族 · 氙族机器集群',venue:'零号节点交易所',currency:'算力马克',index:'XEN 拆家综合指',owner:'xenon',
    shift:0,land:xen.sectors,stations:xen.stationNodes,building:xen.building,queued:xen.queued,zones});
  tape.firms.push({owner:'xenon',cc:'XEN',code:'XEN-07',hq:layout[0].code,good:'能量电池',product:'energycells',method:'太阳能',
    sites:layout.map(z=>z.code),layout,inputs:{},stats:{operating:count,waiting:0},tape:[[0,1511,3764482]],minutes:[[1511,3764482]]});
  const machineRecipe=json('products-9').find(s=>s.id==='ship_xen_xl_destroyer_01_a').inputs;
  const md=read('extension/x4m_exchange/md/x4m_exchange.xml');
  return {countries,materials,tape,firstPrice,machineRecipe,md,hash:createHash('sha256').update(md).digest('hex').slice(0,12)};
}

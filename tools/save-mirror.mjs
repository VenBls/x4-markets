// Offline only. No X4 process, save writes, player data or live account.
import {readFileSync,writeFileSync,openSync,closeSync,writeSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {createSandbox} from './md-sandbox.mjs';

const xml=readFileSync(new URL('../extension/x4m_exchange/md/x4m_exchange.xml',import.meta.url),'utf8');
const load=name=>JSON.parse(readFileSync(name+'.json','utf8'));
function series(rows,key,key2,end,delay){
  const list=[];
  for(const p of rows){
    list.push([p.time,p[key]]);
    if(p.t2!=null)list.push([p.t2,p[key2]]);
  }
  list.sort((a,b)=>a[0]-b[0]);
  let i=0;
  return Array.from({length:end+1},(_,m)=>{
    while(i+1<list.length&&list[i+1][0]<=60*m+delay)i++;
    return list[i][0]<=60*m+delay ? (list[i][1]??0) : 0;
  });
}
export function mirror(prefix,mode,seed=111,delay=0,script=xml){
  assert.ok(Number.isInteger(delay)&&delay>=0&&delay<60);
  assert.ok(['hold','cycle','stagger'].includes(mode));
  const meta=load(prefix+'-snapshot'),end=Math.floor((meta.time-delay)/60);
  assert.ok(end>=2);
  if(meta.dynamic)assert.ok(mode==='hold'&&delay===0,'Commissioning uses historical windows only');
  const stations=load(prefix+'-candidates').filter(r=>meta.dynamic || (r.askHistory?.[0]?.time===0&&
    r.cargoHistory?.[0]?.time===0&&r.askHistory[0].priceRaw>0&&r.modules>0));
  const histories=new Map(stations.map(r=>[r.code,{
    ask:series(r.askHistory,'priceRaw','price2Raw',end,delay),
    stock:series(r.cargoHistory,'v','v2',end,delay),states:r.productionStates,
    product:r.product,inferred:r.inferred,admit:r.admit??0
  }]));
  assert.equal(histories.size,stations.length);
  const firms=stations.map(r=>({owner:r.owner,product:r.product,good:r.product,
    sites:[r.code],tape:[[0,histories.get(r.code).ask[0],histories.get(r.code).stock[0]]]}));
  const {makeWorld}=createSandbox(script,assert);
  const world=makeWorld({firms},false,seed,c=>{
    // Midgame windows must not receive the special new-universe price filter.
    c.player.age=Math.floor(meta.start??0)+delay;
    for(const s of c.world.sites){
      const template=s.productions[0];
      const h=histories.get(s.idcode);
      if(h.inferred)s.originalproduct=null;
      if(h.admit>0)s.isoperational=false;
      // Module states are endpoint observations, not minute histories.
      s.productions=histories.get(s.idcode).states.map(state=>({...template,
        isproducing:state==='producing',iswaitingforresources:state==='waitingforresources'}));
    }
  });
  world.cmd('leave');
  const feed=world.world.sites.map((s,i)=>({s,k:histories.get(s.idcode).product,
    h:histories.get(s.idcode),speed:0.55+(i*137%97)/100}));
  function step(){
    const m=world.x.$Minute+1;
    for(const {s,k,h,speed} of feed){
      if(m<h.admit)continue;
      if(m===h.admit)s.isoperational=true;
      // Stress paths reflect time at the endpoints, avoiding a discontinuous
      // wrap from the final inventory to the initial inventory.
      const t=m<=end?m:mode==='hold'?end:
        Math.abs(end-Math.floor((m-end)*(mode==='cycle'?1:speed))%(2*end));
      if(h.ask[t]>0)s.sellprice[k]=h.ask[t];else delete s.sellprice[k];
      s.cargo[k].count=h.stock[t];
    }
    world.step();
    assert.equal(world.x.$Minute,m);
  }
  return {world,step,end,sites:feed.length,version:meta.version,start:meta.start??0,dynamic:meta.dynamic};
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const [mode,prefix,out,minutes='1440',seed='111']=process.argv.slice(2);
  if(mode==='extract'){
    const dll=fileURLToPath(new URL('./X4Research/bin/Release/net8.0/X4Research.dll',import.meta.url));
    for(const op of ['snapshot','candidates']){
      const buf=execFileSync('dotnet',[dll,op,prefix],{maxBuffer:256*1024**2});
      writeFileSync(out+'-'+op+'.json',buf);
    }
  }else{
    assert.ok(Number.isSafeInteger(+minutes)&&+minutes>0);
    const start=performance.now(),{world:w,step,end,sites,version,start:origin,dynamic}=mirror(prefix,mode,+seed);
    if(dynamic)assert.ok(+minutes<=end);
    const fd=openSync(out,'w'),log=row=>writeSync(fd,JSON.stringify(row)+'\n');
    const header={mode,end,sites,version,origin,seed:+seed,minutes:+minutes,
      assets:w.book().map(s=>[s.$code,s.$kind,s.$ware?.id])};
    const tape=dynamic?[]:null;
    if(!dynamic)log(header);
    for(let m=0;m<=+minutes;m++){
      if(m)step();
      const row=w.book().map(s=>[s.$price,+!!s.$active,s.$band||0,+!!s.$valid]);
      if(dynamic)tape.push(row);
      else{assert.equal(row.length,header.assets.length);log(row)}
      if(m===end||m%360===0||m===+minutes)console.log(m,sites,w.book().length,(performance.now()-start)/1000);
    }
    if(dynamic){
      header.initial=header.assets.length;
      header.assets=w.book().map(s=>[s.$code,s.$kind,s.$ware?.id]);
      header.inferred=w.book().reduce((a,s)=>a+(s.$inferred||0),0);
      log(header);
      for(const row of tape){
        while(row.length<header.assets.length)row.push([0,0,0,0]);
        log(row);
      }
    }
    closeSync(fd);
  }
}

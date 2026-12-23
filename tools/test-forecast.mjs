import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {history,metrics,pair,predict,rates,replay,validate,windowSeconds} from './forecast.mjs';
import {scenarios,report,summary} from './forecast-report.mjs';
import {createSandbox} from './md-sandbox.mjs';
import {forecastExample,plant,line} from './production-fixtures.mjs';
const read=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8');
const check=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);

// P01. Both sides of the cut use their own duration and stock check.
const entry=(kind,time,v,endTime=time,endValue=v)=>({kind,time,v,endTime,endValue});
const log=[entry('init',0,9),entry('produce',50,12,100,15),entry('trade',130,11)];
const site={id:'s',method:'default',owner:'ARG',region:'core',product:'hullparts',log,stock:11};
const first={time:300,version:900,build:611726,run:'run',branch:'a',sites:[site]};
const last={...first,time:750,sites:[{...site,stock:14,log:[...log,entry('produce',400,20),entry('trade',750,14)]}]};
const [result]=pair(first,last);
assert.equal(result.a.q,48);assert.equal(result.b.q,48);
assert.equal(result.b.p,72);assert.equal(result.b.opening,11);
assert.equal(pair(first,{...last,sites:[]})[0].b.reason,'lost');
assert.equal(pair(first,{...last,sites:[{...site,owner:'TEL'}]})[0].b.reason,'boundary');
for(const key of ['branch','run','version','build'])assert.throws(()=>pair(first,{...last,[key]:'different'}));
assert.equal(replay(log,70,300,11).reason,'straddle');
assert.equal(replay([...log,entry('trade',290,9)],300,750,9,log).reason,'backfill');
assert.equal(replay(log,0,70,11).reason,'straddle');
assert.equal(replay(log,0,300,12).reason,'stock');
assert.equal(replay(log,0,300,11,[entry('init',0,10)]).reason,'prefix');
assert.equal(replay([...log,entry('trade',140,10,150,9)],0,300,9).reason,'ambiguous');
assert.equal(replay([...log,entry('trade',129,9)],0,300,9).reason,'time');
assert.equal(rates(1,0,0),null);
assert.equal(windowSeconds(900),4800);assert.equal(windowSeconds(3000),12000);
assert.equal(rates(20,0,3600).q+rates(0,20,3600).q,0);

// P02/P03. Only use the pre-cut history and disclosure. A fill is a volume
// weighted price, not a subsequent quote. Firm orders do not stack by default.
const sample={...site,modules:1,published:5100,history:{end:5400,seconds:5400,continuous:true,moduleSeconds:5400,
  produced:150,external:240,priced:100,value:1500,fulfilledRate:40,g:-300},cycle:900,materialRate:90,
  capacity:110,space:0,free:80,ownUse:20,unitCost:17,expenses:20,materialCost:16,allocation:150,due:200,deliveryRate:120};
const cut={...first,revision:1,at:5400,horizon:3600,sites:[sample]};
const view=patch=>predict({...cut,sites:[{...sample,...patch}]})[0];
const v=view({});
assert.deepEqual([v.pRaw,v.p,v.core,v.q,v.extra,v.clearance,v.price,v.margin,v.g,v.fulfilled],[100,90,90,90,0,30,15,-90,-200,120]);
assert.equal(view({stoppedThrough:9000}).q,0);
assert.equal(view({history:null}).status,'cold');
assert.equal(view({method:'unknown'}).status,'cold');
assert.equal(view({history:{...sample.history,external:null}}).status,'cold');
assert.equal(view({history:{...sample.history,produced:0}}).q,0);
assert.equal(view({history:{...sample.history,external:0}}).q,0);
assert.equal(view({history:{...sample.history,external:30},space:100,overlap:100}).q,70);
assert.equal(view({history:{...sample.history,external:30},space:100,overlap:100,allocation:0}).q,20);
assert.equal(view({unitCost:null}).g,null);
assert.equal(view({history:{...sample.history,external:30},overlap:100}).p,20);
assert.equal(view({history:{...sample.history,moduleSeconds:null}}).n,null);
assert.equal(view({published:null}),undefined);
assert.equal(view({history:{...sample.history,priced:0},ask:20}).price,20);
assert.equal(view({history:{...sample.history,priced:0},ask:20,free:0,catalog:22}).price,22);
const zero=metrics([[3,0],[0,0]]);
assert.equal(zero.wape,null);assert.equal(zero.falseUnits,3);assert.equal(zero.zeroHits,1);
assert.equal(metrics([[-1,-3],[1,-5]],true).direction,0.5);
const peer={...sample,id:'b',history:{...sample.history,produced:60,external:30}};
const local=predict({...cut,sites:[sample,peer,{...sample,id:'c',region:'elsewhere'}]})[0];
assert.deepEqual([local.peers,local.peerP,local.peerQ,local.p,local.q],[1,40,20,70,70]);
assert.deepEqual(predict({...cut,sites:[sample,{...peer,published:5401}]}),[v]);

const data=scenarios(),saved=predict(data[0].cut);
const edit=structuredClone(data);
edit[0].target.sites[0].owner='other';
Object.assign(edit[0].target.sites[0],{ask:999,external:0,fulfilled:0});
edit[0].cut.sites[0].intervals.push({end:14400,published:14401,start:13200,external:2e6});
assert.deepEqual(predict(edit[0].cut),saved);
const bins=data[0].cut.sites[0].intervals;
assert.equal(history(bins,14400,4800).seconds,4800);
assert.equal(history(bins.slice(0,-1),14400,4800),null);
assert.throws(()=>validate([{...data[0],target:data[2].target}]));
const base=summary();
assert.deepEqual(base,JSON.parse(read('evidence/forecast-m5.json')));
assert.equal(base.archive.matched,26);assert.equal(base.archive.excluded.straddle,2);
assert.equal(base.gridRows,600);
assert.ok(base.groups.some(g=>g.failures.includes('damage')));
assert.ok(base.groups.every(g=>g.decision==='baseline'&&g.scores.q.candidate.n===g.scores.q.directP.n));
const rerun=report(edit);
for(const fold of base.folds){
  assert.ok(!fold.training.includes(fold.run));
  if(fold.run==='S1'){
    const other=rerun.folds.find(f=>f.run===fold.run&&f.product===fold.product);
    for(const k of ['minutes','alpha','beta'])assert.equal(fold.best[k],other.best[k]);
  }
}

// Default extension, not an emulation of the forecast formulas.
const xml=read('extension/x4m_exchange/md/x4m_exchange.xml');
for(const zeroEqualsNull of [false,true]){
  const {makeWorld,resumeWorld}=createSandbox(xml,assert,{zeroEqualsNull});
  const w=forecastExample(makeWorld),control=forecastExample(makeWorld,true);
  const a=w.book()[0].$sites[0],node=w.x.$Finance.$bySite[a.id];
  const f=w.packet().$survey.$observation.$forecast;
  assert.deepEqual([f.$status,f.$seconds,f.$p,f.$sales,f.$q,f.$qCore,f.$priceCt,f.$yard],
    ['ready',4800,1102.5,750,750,750,17600,35000]);
  check(f.$marginCt,750*(17600-5676760/294));
  const formal=s=>[s.x.$Cash,s.x.$NAV,s.player.money,s.world.transfers,s.book().map(b=>b.$price),s.world.draw()];
  assert.deepEqual(formal(w),formal(control));
  const snapshot=structuredClone(f);
  a.sellprice.hullparts=88888;a.cargo.graphene.count=40;
  const restored=resumeWorld(w);
  restored.step();assert.equal(node.$forecast.$qCore,294);
  assert.deepEqual(f,snapshot);
  a.cargo.graphene.count=0;restored.step();assert.equal(node.$forecast.$qCore,0);
  restored.step(6);assert.ok(node.$history.$bins.length<=17);
  a.cargo.hullparts.count++;restored.step();assert.equal(node.$forecast.$status,'balance');
  assert.equal(node.$history,undefined);
  a.isknown=false;restored.step();assert.equal(node.$forecast,undefined);
  a.isknown=true;restored.step();assert.equal(node.$forecast.$status,'gap');
  restored.player.age+=600;restored.step();assert.equal(node.$forecast.$q,undefined);
  const paused=makeWorld(null,false,111,c=>{
    const s=plant(c,[0]);s.productions[0].ispaused=true;
    const b=c.world.sites.find(v=>v!==s&&v.originalproduct===s.originalproduct&&v.trueowner===s.trueowner);
    b.productions=[line(c.ware,0)];b.cargo=structuredClone(s.cargo);b.cargo.list=s.cargo.list.slice();b.buyprice={...s.buyprice};
  });
  paused.step(80);
  const [s,b]=paused.book()[0].$sites.map(x=>paused.x.$Finance.$bySite[x.id]);
  assert.equal(s.$forecast.$q,0);assert.equal(b.$forecast.$status,'cycles');
  assert.equal(b.$forecast.$peers,1);assert.equal(b.$forecast.$peerP,0);
  b.$ref.productions=[line(paused.ware,1)];paused.step();
  assert.equal(b.$forecast.$status,'gap');assert.equal(b.$forecast.$peers,0);
  console.log('M5 P01-P04, scenario, visibility, stock, no lookahead and holdouts passed. zeroEqualsNull =',zeroEqualsNull);
}

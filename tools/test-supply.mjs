// N01-N05, synthetic 9.00 states. Exercise the actual MD and an independent
// oracle. Only the latter accepts known ETAs and linked replacement events.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createSandbox} from './md-sandbox.mjs';
import {yardFixture,plant} from './production-fixtures.mjs';
import {backlog,available,allocate,campaigns} from './supply-network.mjs';
const xml=readFileSync(new URL('../extension/x4m_exchange/md/x4m_exchange.xml',import.meta.url),'utf8');
const task={id:'ship',kind:'ship',yard:'A',state:'building',issueAt:55,remaining:{hullparts:80000}};
const order={id:'delivery',destination:'A',ware:'hullparts',state:'confirmed',usable:true,eta:60,units:11000,inStock:2000,lost:1000};
const demand={yard:'A',ware:'hullparts',end:60,stock:20000,tasks:[task,task,{...task,id:'later',issueAt:61}],
  orders:[order,order,...[{destination:'B'},{state:'cancelled'},{eta:null},{eta:61},{usable:false},{ware:'energycells'}].map((p,i)=>({...order,...p,id:'ignore'+i}))]};
assert.deepEqual(backlog(demand),{required:80000,inbound:8000,gap:52000});
assert.equal(backlog({...demand,stock:28000,orders:[{...order,inStock:10000}]}).gap,52000);
assert.equal(backlog({...demand,tasks:[task,{...task,rev:1,state:'cancelled'}]}).gap,0);
const buyer=(id,gap)=>({id,gap,bid:70000,limit:22000});
const source=(id,stock)=>({id,stock,offer:stock});
const route=()=>({allowed:true,hops:0,price:19539});
assert.deepEqual(allocate([buyer('A',52000)],[source('s',35000)],route).yards,[['A',35000,17000]]);
const shared={id:'s',stock:40000,release:5000,internal:5000,committed:5000,offer:35000};
assert.equal(available(shared),35000);
assert.equal(available({...shared,offer:30000}),30000);
assert.equal(available({...shared,internal:41000}),0);
const both=[buyer('A',35000),buyer('B',17000)];
const split=allocate(both,[shared],route);
assert.deepEqual(split,allocate([...both].reverse(),[shared],route));
assert.deepEqual(split.yards,[['A',23558,11442],['B',11442,5558]]);
const news=['loss','queued','ordered','delivered','built'].map((stage,i)=>({id:'update'+i,campaign:'c',sequence:i,stage}));
for(let i=0;i<news.length;i++){
  const state=campaigns([...news.slice(0,i+1).reverse(),{id:'rumour',stage:'loss'}]);
  assert.deepEqual([...state.linked.values()],[news[i]]);
  assert.equal(state.unlinked.length,1);
}
for(const zeroEqualsNull of [false,true]){
  const {makeWorld,resumeWorld}=createSandbox(xml,assert,{zeroEqualsNull});
  // Even an active assignment and a later cancellation must not create a
  // transaction or consume a draw in the market simulation.
  const disabled=makeWorld(null,false,111,c=>{yardFixture(c);c.Exchange.$FinanceOff=true});
  const active=makeWorld(null,false,111,yardFixture);
  const formal=w=>[w.x.$Cash,w.x.$NAV,w.player.money,w.world.transfers,w.book().map(s=>s.$price)];
  for(let minute=1;minute<=5;minute++){
    for(const sim of [disabled,active]){
      if(minute===3)sim.x.$Regions[0].$yards[0].builds.queued[0].iscancelled=true;
      sim.step();sim.cmd('scope',2);
    }
    assert.equal(disabled.packet().$survey.$supply,undefined);
    assert.equal(active.packet().$survey.$supply.$matched,minute<3?35000:0);
    assert.deepEqual(formal(active),formal(disabled));
  }
  assert.equal(active.world.draw(),disabled.world.draw());
  let a,y,good,job;
  const w=makeWorld(null,false,111,c=>{({a,y,good,job}=yardFixture(c))});
  const read=()=>w.x.$Finance.$network.hullparts[y.id];
  const next=()=>{w.step();return read()};
  const first=next();
  assert.deepEqual([first.$required,first.$stock,first.$jobs,first.$reserved,first.$gap,first.$matched,first.$hops],
    [80000,20000,1,8000,60000,35000,0]);
  w.cmd('scope',2);
  assert.deepEqual(w.packet().$survey.$supply,first);
  assert.ok(Object.values(first).every(x=>typeof x!=='object'));
  y.builds.queued.push({...job,id:'upgrade',isshipbuild:false});
  const ask=a.sellOffers[0],bid=y.buyOffers[0];
  for(const d of [-1,null]){
    a.gatedistance[y.id]=d;assert.equal(next().$matched,0);
  }
  a.gatedistance[y.id]=0;
  for(const [quote,id] of [[ask,y.id],[bid,a.id]]){
    quote.cantradewith[id]=false;assert.equal(next().$matched,0);
    quote.cantradewith[id]=true;assert.equal(next().$matched,35000);
  }
  bid.unitprice=1000;assert.equal(next().$matched,0);bid.unitprice=22000;
  bid.amount=220;assert.equal(next().$matched,220);bid.amount=70000;
  job.iscancelled=true;assert.equal(next().$gap,0);job.iscancelled=false;
  a.resources.list=[good];assert.equal(next().$matched,0);a.resources.list=[];
  a.isknown=false;assert.equal(next().$matched,0);a.isknown=true;
  y.cargo.hullparts.count=28000;y.reservations.hullparts.buy=0;
  assert.equal(next().$gap,52000);
  assert.equal(read().$gap-read().$matched,17000);
  delete y.buildresources.job1.hullparts;
  assert.equal(next().$valid,false);assert.equal(read().$gap,undefined);
  y.buildresources.job1.hullparts={count:30000};
  assert.equal(next().$gap,2000);
  delete w.x.$Finance.$network;
  resumeWorld(w).step();assert.equal(read().$matched,2000);
  y.builds={inprogress:[],queued:[]};assert.equal(next().$gap,0);
  y.builds.queued=Array(257).fill(job);assert.equal(next().$valid,false);
  y.isknown=false;assert.equal(next(),undefined);
  // Stable ID tie and unequal competition, same physical seller and two yards.
  let z,b;
  const v=makeWorld(null,false,111,c=>{
    ({a,y,good}=yardFixture(c));
    z={...y,id:'yard-B',idcode:'yard-B',cargo:{...y.cargo,hullparts:{count:63000,target:90000}},
      builds:{inprogress:[],queued:[{...y.builds.queued[0],id:'job2'}]},buildresources:{job2:y.buildresources.job1}};
    c.world.sites.push(z);c.world.yards.push(z);
    y.cargo.hullparts.count=45000;
    a.gatedistance[z.id]=0;a.sellOffers[0].cantradewith[z.id]=true;
    b=c.world.sites.find(s=>s!==a&&s.originalproduct===good&&s.trueowner===c.faction.argon);
  });
  const pair=()=>{
    v.step();
    const p=v.x.$Finance.$network.hullparts;
    return [p[y.id],p[z.id]].map(s=>s.$matched);
  };
  assert.deepEqual(pair(),[23558,11442]);
  v.x.$Regions[0].$yards.reverse();v.x.$Finance.$sites.reverse();
  assert.deepEqual(pair(),[23558,11442]);
  z.cargo.hullparts.count=45000;a.sellOffers[0].amount=1;
  assert.deepEqual(pair(),[1,0]);
  z.builds.queued[0].iscancelled=true;a.sellOffers[0].amount=35000;
  assert.deepEqual(pair(),[35000,0]);
  // Two independent suppliers. Zero gates vs three gates, same and different prices.
  b.cargo.hullparts.count=35000;
  b.sellOffers=[{...a.sellOffers[0]}];b.gatedistance={[y.id]:3};
  y.buyOffers[0].cantradewith[b.id]=true;
  for(const price of [19539,17500,21000]){
    b.sellOffers[0].unitprice=price;
    assert.deepEqual(pair(),[35000,0]);
    const expected=allocate([buyer('A',35000)],[source('a',35000),source('b',35000)],
      id=>id==='a'?route():{...route(),hops:3,price});
    const view=v.x.$Finance.$network.hullparts[y.id];
    assert.equal(view.$candidates,2);
    assert.equal(view.$top,expected.lots[0][2]);assert.equal(view.$code,a.id);
  }
  // Reallocate the remaining demand after one source saturates.
  b.gatedistance[y.id]=0;a.gatedistance[y.id]=6;
  b.sellOffers[0].amount=5000;b.sellOffers[0].unitprice=19539;
  assert.deepEqual(pair(),[35000,0]);
  assert.equal(v.x.$Finance.$network.hullparts[y.id].$top,30000);
  const multi=makeWorld(null,false,111,c=>plant(c,[0,1,2]));
  const site=multi.book()[0].$sites[0];
  site.cargo.refinedmetals.count=0;multi.step();
  const routes=()=>multi.x.$Finance.$bySite[site.id].$last.$plan.$routes;
  const impact=(r,id)=>r.$inputs.find(m=>m.$name===id)?.$sensitivity??0;
  const [common,teladi,recycling]=routes();
  assert.ok(impact(common,'refinedmetals')>0&&impact(teladi,'teladianium')>0);
  assert.equal(impact(teladi,'refinedmetals')+impact(common,'teladianium')+impact(recycling,'refinedmetals'),0);
  const need=routes().reduce((n,r)=>n+r.$inputs.find(m=>m.$name==='energycells').$queue*3600/r.$cycle,0);
  for(const r of routes()){
    const n=r.$inputs.find(m=>m.$name==='energycells').$n;
    assert.ok(Math.abs(impact(r,'energycells')-(1-1832/need)*n/r.$out)<1e-9);
  }
  site.cargo.energycells.count=need;multi.step();
  assert.ok(routes().every(r=>impact(r,'energycells')===0));
  console.log('M4 N01-N05: synthetic supply checks passed, zeroEqualsNull =',zeroEqualsNull);
}

// M3 F01-F05. X4 8.00 history and X4 9.00 pilot inputs, plus explicit
// synthetic double-entry events. All money comparisons are exact integer ct.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {ReferenceBooks,flowBalance,windows} from './statement-ledger.mjs';
import {createSandbox} from './md-sandbox.mjs';
import {plant,evidence,reportExample} from './production-fixtures.mjs';
{
  const rows=evidence('comparison-8').hullParts.flows;
  assert.equal(rows.length,63);
  const totals={opening:0,produced:0,tradeOut:0,closing:0};
  for(const {flow} of rows){
    assert.equal(flowBalance(flow),0);
    for(const k of Object.keys(totals))totals[k]+=flow[k];
  }
  assert.deepEqual(totals,{opening:541973,produced:142764,tradeOut:244886,closing:439851});
  const m=evidence('valuation-9'),bounds=[m.left,m.split,m.time];
  for(const {primary:s} of evidence('stations-9').examples){
    const parts=windows(s.cargoHistory,bounds);
    if(s.code==='CXD-220')assert.equal(parts,null);
    else assert.equal(parts.length,2);
  }
  console.log('F01: 63 station balances, 439851 units, compressed CXD-220 excluded.');
}
{
  const b=new ReferenceBooks(),site='A';
  b.post('s','opening',{site,qty:100n,ct:100000n});
  b.post('p','purchase',{site,qty:100n,ct:140000n,credit:true});
  assert.deepEqual(b.stock(site),{qty:200n,ct:240000n});
  b.post('out','sale',{site,qty:150n,ct:240000n,credit:true});
  const r=b.close();
  assert.deepEqual([r.cost,r.stock,r.sales,r.profit,r.receivable,r.cash],[180000n,60000n,240000n,60000n,240000n,0n]);
  assert.throws(()=>b.post('div','declare',{ct:1n}));
  b.post('in','collect',{ct:240000n});
  b.post('in','collect',{ct:240000n}); // replay
  assert.throws(()=>b.post('in','collect',{ct:120000n}));
  const paid=b.close();
  assert.deepEqual([paid.cash,paid.sales,paid.receivable,paid.profit],[240000n,0n,0n,0n]);
  b.post('pay','settle',{ct:140000n});
  assert.equal(b.close().liabilities,0n);
  const odd=new ReferenceBooks();
  odd.post('begin','opening',{site,qty:3n,ct:100n});
  for(let i=0;i<3;i++)odd.post('sale'+i,'sale',{site,qty:1n,ct:40n});
  assert.throws(()=>odd.post('extra','sale',{site,qty:1n,ct:40n}));
  assert.equal(odd.close().cost,100n);
  assert.equal(odd.balance('cash'),120n);
  assert.equal(odd.stock(site).ct,0n);
  console.log('F02/F04: moving cost, rounding, AR/AP and collection across periods.');
}
{
  const b=new ReferenceBooks();
  b.post('start','opening',{site:'A',qty:100n,ct:100000n});
  const entry=b.post('ship','dispatch',{site:'A',qty:100n,internalCt:150000n});
  assert.equal(entry.eliminated,50000n);
  b.post('part','receive',{site:'B',ref:'ship',qty:30n});
  assert.equal(b.balance('transit'),70000n);
  assert.equal(b.close().assets,100000n);
  b.post('rest','receive',{site:'B',ref:'ship',qty:70n});
  assert.throws(()=>b.post('again','receive',{site:'B',ref:'ship',qty:70n}));
  const r=b.close();
  assert.deepEqual([r.sales,r.profit,r.stock,r.assets],[0n,0n,100000n,100000n]);
  b.post('use','issue',{site:'B',qty:10n});assert.equal(b.balance('work'),10000n);
  b.post('finish','complete',{site:'product',qty:5n,ref:'use'});
  assert.equal(b.stock('product').ct,10000n);
  assert.equal(b.close().stock,100000n);
  console.log('F03: transfer markup eliminated, partial receipts, transit and production.');
}
{
  const b=new ReferenceBooks();
  b.post('s','site',{ct:100000n});b.post('k','capital',{ct:50000n});
  b.post('b','borrow',{ct:10000n});b.post('build','build',{ct:20000n});
  const start=b.close();
  assert.deepEqual([start.capital,start.profit,start.equity,start.cash,start.investing,start.financing],
    [150000n,0n,150000n,40000n,-20000n,60000n]);
  b.post('r','repay',{ct:10000n});b.post('int','interest',{ct:100n});
  b.post('p','purchase',{site:'A',qty:20n,ct:20000n});
  b.post('out','sale',{site:'A',qty:15n,ct:30000n});
  b.post('d','destroy',{ct:3000n});
  b.post('div','declare',{ct:5000n});
  const r=b.close();
  assert.deepEqual([r.cash,r.profit,r.declared,r.equity,r.liabilities],[39900n,11900n,5000n,156900n,5000n]);
  assert.throws(()=>b.post('tooMuch','pay',{ct:5001n}));
  b.post('cash','pay',{ct:5000n});
  const paid=b.close();
  assert.deepEqual([paid.cash,paid.liabilities,paid.profit,paid.equity],[34900n,0n,0n,r.equity]);
  assert.throws(()=>b.post('overflow','capital',{ct:2n**63n}));
  console.log('F05: opening capital, debt, construction, sales, loss, declaration and payment reconcile.');
}
const target='extension/x4m_exchange/md/x4m_exchange.xml';
const root=new URL('../',import.meta.url);
const xml=readFileSync(new URL(target,root),'utf8');
let old;
try {old=execFileSync('git',['show','841e599:'+target],{cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe']})}
catch {console.log('No M2 git revision. Skipping the additional 1.23 upgrade test.')}
for(const zeroEqualsNull of [true,false]){
  const {makeWorld,resumeWorld}=createSandbox(xml,assert,{zeroEqualsNull});
  if(old){
    const from=createSandbox(old,assert,{zeroEqualsNull}).makeWorld(null,false,111,c=>plant(c));
    const w=resumeWorld(from);
    w.cmd('scope',1);assert.equal(w.packet().$financial,undefined);
    w.step();w.cmd('scope',1);
    assert.equal(w.packet().$financial.$current.$start,w.player.age);
    assert.equal(w.packet().$financial.$latest,undefined);
  }
  const w=reportExample(makeWorld);
  const snapshot=w.packet(),site=snapshot.$survey.$observation.$latest,group=snapshot.$financial.$latest;
  assert.equal(group.$publishedAt,group.$start+3600);
  assert.deepEqual([group.$sites,group.$paired,group.$transferIn,group.$transferOut],[3,100,100,100]);
  assert.deepEqual([group.$sold,group.$sellPriced,group.$soldCt,group.$sellEstimated,group.$sellEstCt],[304,294,5744466,10,209000]);
  assert.deepEqual([group.$purchased,group.$buyPriced,group.$buyCt],[3,3,3000]);
  assert.deepEqual([group.$opening,group.$received,group.$sent,group.$closing],[13289,103,404,12988]);
  assert.equal(site.$capitalCt,90828160);
  assert.equal(site.$materialsCt,5676760+193087);
  assert.equal(site.$opening+site.$received-site.$sent,site.$closing);
  assert.equal(group.$unexplained,0);
  assert.equal(site.$unexplained,0);
  assert.equal(site.$publishedAt,group.$publishedAt);
  assert.equal(group.$funded,1);assert.equal(group.$balanced,3);
  for(const key of ['$cash','$profit','$debt','$receivable','$dividends'])assert.ok(!(key in group));
  const history=w.x.$Finance.$statements.$archive[1];
  assert.equal(history.length,1);
  const ref=structuredClone(group);
  const resumed=resumeWorld(w);
  resumed.cmd('open');resumed.step();resumed.cmd('scope',1);
  assert.equal(resumed.packet().$financial.$current.$start,group.$finish);
  assert.equal(resumed.packet().$financial.$current.$sold,undefined);
  assert.deepEqual(resumed.packet().$financial.$latest,ref);
  const [a,b]=w.book()[0].$sites;
  b.isknown=false;w.cmd('scope',1);assert.equal(w.packet().$financial,undefined);
  b.isknown=true;
  w.player.age+=7200;w.step();w.cmd('scope',1);
  assert.equal(history.length,1);
  assert.equal(w.packet().$financial.$current.$start,w.player.age);
  assert.equal(w.packet().$financial.$current.$sold,undefined);
  const sell=(q,p)=>w.emit('event_trade_completed',{param:w.tradeOrder(a,w.world.yards[1],w.ware.hullparts,{unitprice:p,transferredamount:q})});
  w.ware.hullparts.averageprice=0;
  sell(7,0);w.step();w.cmd('scope',1);
  const u=w.packet().$financial.$current;
  assert.equal(u.$sold,7);assert.equal(u.$sellEstCt,undefined);assert.equal(u.$soldCt,undefined);
  sell(1000000000,1000000000);w.step();w.cmd('scope',1);
  assert.equal(w.packet().$financial.$current.$invalid,true);
  assert.equal(w.x.$Cash,0);
  const mixed=makeWorld(null,false,111,c=>plant(c,[0,1]));
  const [seller,buyer]=mixed.book()[0].$sites;
  const buyerNode=mixed.x.$Finance.$bySite[buyer.id];
  const sale=mixed.tradeOrder(seller,mixed.world.yards[1],mixed.ware.hullparts,{transferredamount:9,unitprice:1250});
  mixed.emit('event_trade_completed',{param:sale});
  const transfer=mixed.tradeOrder(seller,buyer,mixed.ware.hullparts,{transferredamount:7,unitprice:9999});
  mixed.emit('event_trade_completed',{param:transfer});
  const gift=mixed.tradeOrder(seller,mixed.world.yards[1],mixed.ware.hullparts,{transferredamount:4,unitprice:18000,sellfree:true});
  mixed.emit('event_trade_completed',{param:gift});
  mixed.step();mixed.cmd('scope',1);
  const current=mixed.packet().$financial.$current;
  assert.equal(current.$paired,7);assert.equal(current.$sold,9);
  assert.equal(current.$sent,20);assert.equal(current.$unexplained,13);
  assert.equal(current.$materialsCt,undefined);
  assert.equal(current.$soldCt,11250);
  // Ownership notice invalidates the visible statement before the next tick.
  mixed.emit('event_object_changed_true_owner',{object:buyer,param:mixed.faction.teladi,param2:mixed.faction.argon});
  assert.ok(buyerNode.$ownerChangedAt);
  mixed.cmd('scope',1);assert.equal(mixed.packet().$financial,undefined);
  assert.deepEqual(w.world.transfers,[]);
  console.log('M3 shipped MD: actual event prices, estimates, permission, missing prices, gaps, reload, bounds. zeroEqualsNull =',zeroEqualsNull);
}

// More than a day of simulated time. Only the 24 most recent reports survive.
{
  const {makeWorld}=createSandbox(xml,assert);
  const w=makeWorld(),begin=w.player.age;
  w.step(25*60);
  const history=w.x.$Finance.$statements.$archive[1];
  assert.equal(history.length,24);
  assert.equal(history[0].$data.$start,begin+3600);
  assert.equal(history.at(-1).$data.$finish,w.player.age);
  console.log('M3: 25 hours, 24 reports retained, consecutive boundaries.');
}

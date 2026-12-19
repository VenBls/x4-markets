// Standalone rules, no installed game, no external dependencies.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import R from '../lite/engine.js';
const read=path=>JSON.parse(readFileSync(new URL('../evidence/'+path,import.meta.url),'utf8'));
const data=read('lite-8.json');
const create=()=>R.create(data), quote=R.prices, last=m=>m.history.at(-1);
const go=(m,t)=>R.advance(m,t-m.t);
let checks=0;
function test(name,run){run();checks++;console.log('OK',name)}
function ok(r){assert.ok(!r.error,r.error);return r}
function no(r){assert.ok(r.error)}
function safe(m){
  assert.ok(Number.isSafeInteger(m.cash)&&m.cash>=0);
  assert.ok(m.hold.every(p=>Number.isSafeInteger(p.cost)&&p.cost>=0&&Number.isSafeInteger(p.qty)&&p.qty>=0&&(p.cost===0)===(p.qty===0)));
  const a=R.account(m);
  assert.equal(m.cash,R.seed+m.log.reduce((n,l)=>n+l.net,0));
  const gains=a.positions.concat(a.spots).reduce((n,p)=>n+p.pnl,0);
  assert.equal(a.nav,R.seed+m.realized+gains+(m.listing?.raised??0)-m.interest);
  assert.equal(a.owned,Math.round(a.nav*a.share));
  assert.ok(a.positions.every(p=>!p.breach||!R.active(p.i,m.t)));
}
test('samples are grouped, disjoint and correctly labeled',()=>{
  assert.equal(R.list.length,20);
  assert.equal(new Set(data.groups.flatMap(g=>g.sites)).size,87);
  assert.equal(data.groups.slice(0,9).flatMap(g=>g.sites).length,84);
  const copy=structuredClone(data);
  copy.groups.reverse();assert.throws(()=>R.create(copy));
  assert.equal(R.changes([0,0],[2,1],[3,5]),null);
  assert.equal(R.changes([2,1],[2,0],null),null);
});
test('independent X4 9.00 universes support diverse sectors',()=>{
  const {worlds}=read('market-coverage-9.json');
  assert.deepEqual(worlds.map(w=>[w.qualified,w.poolsAtLeastThree,w.ownersWithThreePools]),[[840,135,12],[819,120,11]]);
  const shared=worlds[0].owners.map(x=>Object.keys(x.products).filter(p=>x.products[p]>=3&&worlds[1].owners.find(y=>y.owner===x.owner)?.products?.[p]>=3).length);
  assert.equal(R.sum(shared),98);assert.equal(shared.filter(n=>n>=3).length,11);
  const pair=read('market-context-8.json');
  assert.equal(pair.early.byFaction[0].production.waitingforresources,36);
  assert.equal(pair.late.byFaction[0].production.waitingforresources,6);
  assert.equal(pair.changedContested,1);
});
const full=create();go(full,R.end);
test('35 price changes per core stock, 33 mixed markets with 0.3% threshold',()=>{
  const ticks=full.history.slice(1).filter(x=>R.live(x.t)).map(x=>x.deltas.slice(0,9));
  const v=ticks.flat();
  assert.deepEqual([ticks.length,v.filter(x=>x>0).length,v.filter(x=>x<0).length,v.filter(x=>x===0).length],[35,173,135,7]);
  assert.equal(ticks.filter(row=>row.some(d=>d>.3)&&row.some(d=>d<-.3)).length,33);
  assert.ok(v.every(x=>Math.abs(x)<=3.00000001));
  assert.deepEqual(quote(full),[11492,10188,11685,11115,10759,9380,10765,11102,11035,10637,11122,10418,10967,10836,10121,10084,10037,23122,1891,6991]);
  assert.equal(R.advance(full,1).error,'没有后续样本');
});
test('no future observations, no random returns on a flat tape',()=>{
  const flat=structuredClone(data);
  for(const g of flat.groups)g.samples=g.samples.map((p,t)=>t<=R.entry?p:g.samples[R.entry]);
  const s=R.create(flat);
  assert.deepEqual(s.history,create().history);
  const early=quote(s);go(s,R.end);
  assert.deepEqual(quote(s),early.map((v,i)=>i===9?R.issue:v));
});
test('national and composite indices, cross rates share common inputs',()=>{
  for(const {prices:p,currency:u} of full.history){
    for(let j=0;j<3;j++)assert.equal(p[j+10],Math.round(R.mean(p.slice(j*3,j*3+3))));
    assert.equal(p[13],Math.round(R.mean(p.slice(0,9))));
    assert.equal(p[14],Math.round(10000*u[0]/u[1]));
    assert.ok(Math.abs(p[14]-p[15]*p[16]/10000)<1.6);
  }
});
test('closure freezes equities, keeps FX open and prices the entire gap once',()=>{
  const s=create();go(s,20);
  const p=quote(s);go(s,21);
  no(R.trade(s,0,1,'buy'));no(R.trade(s,10,1,'long',2));
  ok(R.trade(s,14,1,'buy'));go(s,23);
  assert.deepEqual(quote(s).slice(0,14),p.slice(0,14));
  assert.notDeepEqual(quote(s).slice(14),p.slice(14));
  go(s,24);
  assert.equal(last(s).signals[0].ask,data.groups[0].samples[24][0]-data.groups[0].samples[20][0]);
  safe(s);
});
test('bad orders cannot mutate player funds or positions',()=>{
  const s=create(),before=structuredClone(s);
  for(const n of [-1,0,.1,NaN,Infinity,Number.MAX_SAFE_INTEGER,1e6+1])no(R.trade(s,0,n,'buy'));
  for(const args of [[-1,2,'sell'],[0,1,'sell'],[9,1,'buy'],[0,1,'long',3],[1,2,'other'],[0,1e6,'buy']])no(R.trade(s,...args));
  assert.deepEqual(s,before);
});
test('spot round trips pay two fees for every available ticker',()=>{
  const s=create();go(s,24);
  for(const i of R.list.slice(0,17).keys()){
    const start=s.cash,n=R.capacity(s,i,'buy',1);
    no(R.trade(s,i,n+1,'buy'));
    const r=ok(R.trade(s,i,n,'buy'));ok(R.trade(s,i,n,'sell'));
    assert.equal(s.cash,start-2*r.charge);safe(s);
  }
});
test('commodity futures trade continuously, cash settle at expiry, and do not roll',()=>{
  const s=create();go(s,21);
  no(R.trade(s,17,1,'buy'));no(R.trade(s,18,1,'sell'));
  ok(R.trade(s,17,10,'long',2));ok(R.trade(s,18,10,'short',2));safe(s);
  go(s,24);safe(s);assert.equal(s.contracts.length,0);
  assert.equal(s.log.filter(l=>l.kind==='到期').length,2);
  assert.equal(R.expiry(24),48);go(s,48);safe(s);assert.equal(s.log.length,4);
});
test('partial exits preserve exact total book cost',()=>{
  const s=create();
  ok(R.trade(s,0,101,'buy'));R.advance(s);
  ok(R.trade(s,0,100,'buy'));ok(R.trade(s,0,17,'sell'));safe(s);
  ok(R.trade(s,0,184,'sell'));safe(s);
  assert.equal(s.hold[0].cost,0);
});
test('long and short P&L offset except fees, top-ups shift the liquidation threshold',()=>{
  const s=create();
  for(const side of ['long','short'])ok(R.trade(s,0,100,side,5));
  const [a,b]=s.contracts,p=R.trigger(a),q=R.trigger(b);
  ok(R.addMargin(s,a.id,50000));ok(R.addMargin(s,b.id,50000));
  assert.ok(R.trigger(a)<p&&R.trigger(b)>q);go(s,20);
  ok(R.close(s,a.id));ok(R.close(s,b.id));no(R.close(s,b.id));
  assert.equal(s.cash,R.seed-s.fees);safe(s);
});
test('forced settlement checks opening gap and limits loss to isolated margin',()=>{
  const s=create();
  ok(R.trade(s,1,100,'short',20));go(s,23);
  assert.equal(s.contracts.length,1);
  no(R.close(s,1));go(s,24);assert.equal(s.contracts.length,0);assert.equal(s.log.at(-1).kind,'强平');safe(s);
  const t=create();
  ok(R.trade(t,0,100,'short',20));const paid=t.cash;go(t,26);
  assert.equal(t.contracts.length,0);assert.equal(t.cash,paid);safe(t);
});
test('single loan, early payoff, automatic repayment and overdue restrictions',()=>{
  const s=create();ok(R.borrow(s,2000000));no(R.borrow(s,2000000));safe(s);
  ok(R.repay(s));assert.equal(s.cash,R.seed-40000);safe(s);
  const clean=create();ok(R.borrow(clean,5000000));go(clean,39);
  assert.equal(clean.loan,null);assert.equal(clean.cash,R.seed-100000);safe(clean);
  const debt=create();ok(R.borrow(debt,5000000));
  const n=R.capacity(debt,0,'buy',1);
  ok(R.trade(debt,0,n,'buy'));go(debt,39);
  assert.ok(R.overdue(debt));no(R.trade(debt,1,1,'buy'));
  ok(R.trade(debt,0,n,'sell'));ok(R.repay(debt));safe(debt);
});
test('IPO reservations, lock, new listing and opening below issue price',()=>{
  const s=create();no(R.subscribe(s,201));
  ok(R.subscribe(s,200));safe(s);ok(R.subscribe(s,0));assert.equal(s.cash,R.seed);
  ok(R.subscribe(s,100));go(s,21);no(R.subscribe(s,0));go(s,24);
  assert.equal(s.frozen,0);assert.equal(quote(s)[9],9899);assert.equal(s.hold[9].qty,100);
  safe(s);ok(R.trade(s,9,100,'sell'));safe(s);
});
test('founder equity is unchanged on issuance and borrower is rechecked',()=>{
  const s=create();no(R.applyIPO(s));go(s,24);ok(R.applyIPO(s));go(s,36);
  const a=R.account(s);assert.equal(a.share,.8);assert.equal(a.owned,R.seed);assert.equal(a.nav,12500000);
  no(R.applyIPO(s));safe(s);
  const t=create();go(t,24);ok(R.applyIPO(t));ok(R.borrow(t,2000000));go(t,36);assert.equal(t.listing,null);safe(t);
});
test('business actions scale with market share, do not repeat and affect only exposed markets',()=>{
  for(const [tier,expected] of [[0,10770],[1,10811],[2,11027]]){
    const s=create(),base=create();ok(R.schedule(s,0,'order',tier));no(R.schedule(s,0,'war'));
    go(s,16);go(base,16);assert.equal(quote(s)[0],expected);no(R.schedule(s,0,'order',tier));
    assert.equal(quote(s)[3],quote(base)[3]);assert.equal(quote(s)[15],quote(base)[15]);
    if(tier===2){assert.equal(quote(s)[10],10812);assert.equal(quote(s)[14],10136)}
  }
  const s=create();ok(R.schedule(s,0,'supply',2));go(s,16);assert.ok(quote(s)[0]<10768);
});
test('war and ceasefire during closure offset for stocks and still move FX',()=>{
  const s=create(),base=create();go(s,20);go(base,20);
  no(R.schedule(s,0,'peace'));ok(R.schedule(s,0,'war'));go(s,21);go(base,21);
  assert.equal(quote(s)[0],quote(base)[0]);assert.ok(quote(s)[14]<quote(base)[14]);
  ok(R.schedule(s,0,'peace'));go(s,24);go(base,24);
  assert.deepEqual(quote(s).slice(0,14),quote(base).slice(0,14));
});
test('skipping time and ticking one minute at a time agree',()=>{
  const s=create();ok(R.borrow(s,2000000));ok(R.subscribe(s,100));
  ok(R.trade(s,1,100,'short',20));ok(R.schedule(s,2,'embargo'));
  const b=structuredClone(s);go(s,R.end);
  while(b.t<R.end){R.advance(b);safe(b)}
  assert.deepEqual(s.log,b.log);assert.deepEqual(R.account(s),R.account(b));
  no(R.trade(s,1,1,'buy'));ok(R.trade(s,9,100,'sell'));safe(s);
});
test('40 deterministic mixed portfolios reconcile after each change',()=>{
  for(let j=0;j<40;j++){
    const s=create();
    if(j%2)R.borrow(s,2000000);
    if(j%3===0)R.subscribe(s,10+j);
    while(s.t<R.end){
      const i=(j+s.t*3)%R.list.length;
      if(s.t%5===0)R.schedule(s,j%3,['war','order','embargo','supply','peace','convoy'][s.t%6],s.t%3);
      R.trade(s,i,10+j,['buy','short','long','sell'][(j+s.t)%4],[2,5,10,20][j%4]);safe(s);
      if(s.contracts.length>3)R.close(s,s.contracts[0].id);
      R.advance(s);safe(s);
    }
  }
});
console.log(checks,'offline scenarios passed.');

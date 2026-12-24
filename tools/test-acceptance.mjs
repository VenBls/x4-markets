import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createSandbox} from './md-sandbox.mjs';
import {plant,forecastExample,distributionExample} from './production-fixtures.mjs';
const file='extension/x4m_exchange/md/x4m_exchange.xml';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const xml=read(file), tapes=JSON.parse(read('evidence/desk-replay.json')).tapes;
const legacy=()=>execFileSync('git',['show','5212a0f:'+file],{encoding:'utf8',cwd:new URL('../',import.meta.url)});
function fixture(c) {
  const a=plant(c);
  for(const s of c.world.sites)if(s!==a&&s.trueowner===a.trueowner&&s.originalproduct===a.originalproduct)s.isknown=false;
}
function deposit(w,n=10000000){
  w.request('deposit',{$amount:n});
  w.request('confirm',{$confirmop:'deposit',$confirmamount:n});
}
import {transact} from './corporate-ledger.mjs';
function corporate(){
  const initial={
    seq:0,period:1,complete:true,profit:1003n,retained:301n,reserve:100n,restricted:200n,due:500n,equity:3000n,
    cash:{firm:1800n,alice:3000n,bob:2500n,payable:0n,debtor:75n,expenses:0n,senior:0n,ordinary:0n},
    shares:{alice:4n,bob:3n,treasury:1n},issued:8n,price:100n,close:100n,limit:94n,stop:92n,
    derivativeEntry:98n,maintenancePrice:90n,multiplier:10n,cost:80n,orderQty:2n,indexIncome:0n
  };
  for(const [changes,reason] of [[{due:1500n},'restricted'],[{complete:false},'incomplete'],[{retained:-1n},'loss'],[{equity:0n},'equity']]){
    const x=transact({...initial,...changes},1,'declare');
    assert.equal(x.reason,reason);assert.deepEqual(x.cash,initial.cash);
  }
  let x=transact(initial,1,'declare');
  assert.equal(x.cash.payable,294n);assert.equal(x.retained,7n);
  x=transact(x,2,'trade','bob','alice',3n);
  const before=structuredClone(x);
  x=transact(x,3,'ex');
  assert.deepEqual([x.price,x.close,x.stop,x.limit,x.maintenancePrice],[58n,58n,50n,52n,48n]);
  assert.equal(x.price-x.derivativeEntry,initial.price-initial.derivativeEntry);
  assert.equal(7n*x.price+x.indexIncome,7n*initial.price);
  assert.equal(x.equity,before.equity);
  const paid=transact(structuredClone(x),4,'pay');
  assert.equal(paid.cash.alice-before.cash.alice,168n);
  assert.equal(paid.cash.bob-before.cash.bob,126n);
  assert.equal(paid.cash.payable,0n);
  assert.equal(transact(paid,4,'pay'),paid);
  assert.throws(()=>transact(paid,5,'pay'));
  assert.throws(()=>transact(before,4,'pay'));
  assert.deepEqual(transact(transact(before,3,'ex'),4,'pay'),paid);
  x=transact(initial,1,'issue','bob',3n,5n,80n);
  assert.deepEqual([x.price,x.cash.firm,x.shares.bob,x.issued],[94n,2040n,6n,11n]);
  x=transact(x,2,'repurchase','alice',2n);
  assert.equal(x.shares.treasury,3n);
  const y=transact(x,3,'split',2n);
  assert.equal(y.issued*y.price,x.issued*x.price);assert.equal(y.multiplier*y.price,x.multiplier*x.price);
  assert.equal(y.shares.bob*y.cost,x.shares.bob*x.cost);
  assert.throws(()=>transact(x,3,'split',3n));assert.equal(x.issued,11n);
  const z={...initial,destroyed:true,reconciled:true,receivable:100n,claims:{expenses:75n,senior:1000n,ordinary:100n}};
  assert.throws(()=>transact({...z,destroyed:false},1,'liquidate'));
  const liquid=transact(z,1,'liquidate');
  assert.equal(liquid.cash.alice,3400n);assert.equal(liquid.cash.bob,2800n);
  const failed=transact({...z,claims:{...z.claims,senior:3000n}},1,'liquidate');
  assert.equal(failed.cash.alice,3000n);assert.equal(failed.defaults.senior,1200n);assert.equal(failed.defaults.ordinary,100n);
  const huge={...initial,cash:{...initial.cash,alice:9223372036854775806n}};
  assert.throws(()=>transact(huge,1,'trade','bob','alice',1n),/cash range/);
  assert.deepEqual(huge.shares,initial.shares);
  console.log('Reference book D01-D05, C07 and U04: escrow, ex, priority, replay and exact split passed.');
}
corporate();

// V01-V03 use the appendix inputs independently of all MD outputs.
const stock=1832*16+1394*166+12289*209+6562*148+4757*21+1963*66;
const B=57036805+stock,shares=Math.round(B/100);
const normal=16*(294*209-80*16-40*166-280*148);
const scenario=(replacement=0)=>16*(294*19539-80*1884-40*15938-280*(17459+300*replacement));
const value=r=>100*B+4*(scenario(r)-100*normal);
assert.deepEqual([B,normal,scenario(),value(0),shares],[61066553,193376,1083296,6033638084,610666]);
assert.equal((value(0)/100/shares).toFixed(6),'98.804225');
assert.deepEqual([1,.5,0].map(r=>(value(r)-value(0))/100),[-53760,-26880,0]);
// Optional public events have one basis per incident. This input is disabled in the extension.
function premium(at,events,booked){
  const seen=new Map();
  for(const e of events)if(e.release<=at&&!booked.has(e.id)&&(!seen.has(e.id)||seen.get(e.id).release<e.release))seen.set(e.id,e);
  return [...seen.values()].reduce((sum,e)=>sum+e.ct,0);
}
const e={id:'war',ct:-100,release:10};
assert.deepEqual([premium(9,[e],new Set()),premium(10,[e,e],new Set()),premium(11,[e],new Set(['war']))],[0,-100,0]);
const risk=(w)=>{Object.assign(w.x.$Access,{$tier:8,$xp:24000});w.cmd('open')};
const cash=x=>x.$Cash+x.$Reserved+x.$Clearing.$cash+x.$Clearing.$fees+x.$Clearing.$enterprise+
 x.$Positions.reduce((a,p)=>a+(p.$side?p.$margin+(p.$risk??0):0),0)+x.$Book.reduce((a,s)=>a+s.$locked,0);
function register(w){
  let stocks=0,total=0;
  for(const s of w.book().filter(s=>s.$kind===1&&s.$shares)){
    const r=s.$register;
    assert.ok(r,s.$code);
    const funds=w.x.$League.filter(q=>q.$role>0&&q.$id===s.$id).reduce((n,q)=>n+q.$qty,0);
    const float=s.$shares-funds-s.$qty;
    assert.ok(float>=0,s.$code);
    assert.equal(funds,r.$funds);
    assert.equal(r.$claims,funds+r.$excess);
    assert.equal(r.$dividend,0);
    stocks++;total+=r.$excess;
  }
  assert.ok(stocks&&total>0);
  return stocks;
}
function compare(w){
  const x=w.x;
  return structuredClone([x.$Cash,x.$Wallet,x.$Clearing,x.$Positions,x.$History,x.$League,x.$Fills,
    w.book().map(s=>[s.$price,s.$tape,s.$bars,s.$order,s.$locked,s.$qty])]);
}
for(const zeroEqualsNull of [false,true]){
  const sandbox=createSandbox(xml,assert,{zeroEqualsNull}),{makeWorld,resumeWorld}=sandbox;
  const fresh=()=>{const w=makeWorld();deposit(w);risk(w);return w};
  for(const tape of tapes){
    const w=makeWorld(tape,false,111,c=>c.player.age=0);
    const n=register(w);
    deposit(w);w.trade('buy',{$qty:10});w.step(10);register(w);
    console.log('C01',tape.id,n,'stocks, zero over-issued. zeroEqualsNull =',zeroEqualsNull);
  }
  {
    const w=fresh(),s=w.book()[0],x=w.x,total=cash(x);
    s.$shares=3;w.runCue('RegisterShares');
    w.trade('buy',{$qty:4});assert.equal(s.$qty,0);
    const px=s.$price;
    s.$price+=500;w.trade('bid',{$qty:5,$limit:px});s.$price=px;
    assert.equal(cash(x),total);
    w.step();assert.equal(s.$qty,3);assert.equal(s.$size,2);
    assert.equal(s.$locked,px*2+Math.ceil(px*2/2000));assert.equal(cash(x),total);
    w.step();assert.equal(s.$qty,3);assert.equal(s.$order,1);
    w.trade('cancel');const balance=x.$Cash;w.cmd('confirm');
    assert.equal(x.$Cash,balance);assert.equal(x.$Frozen,0);assert.equal(cash(x),total);
    w.trade('sell',{$qty:3});assert.equal(cash(x),total);
    assert.equal(x.$Cash,10000000-2*Math.ceil(px*3/2000));
  }
  for(const move of [-5,-1,0,1,5]){
    const w=fresh(),x=w.x,s=w.book()[0],price=s.$price,total=cash(x);
    w.trade('long',{$qty:1000000,$lev:1000});assert.equal(x.$Cash,10000000);
    for(const qty of [120,880])w.trade('long',{$qty:qty,$lev:1000});
    assert.equal(x.$Positions.length,2);
    assert.ok(x.$Frozen+x.$Invested>=price*125);
    w.trade('short',{$qty:1000,$lev:1000});assert.equal(x.$Positions.length,0);
    for(const site of s.$sites)site.sellprice.hullparts=20000+200*move;
    w.step();assert.equal(x.$Frozen,0);assert.equal(cash(x),total);
    assert.equal(x.$Wallet.$available,10000000-x.$Clearing.$fees);
    assert.ok(x.$Clearing.$fees>=price);
  }
  for(const side of ['long','short']){
    const w=fresh(),x=w.x,s=w.book()[0],v=x.$Clearing;
    v.$cash=50;
    const before=cash(x);
    w.trade(side,{$qty:1000,$lev:1000});
    s.$price=50000;
    w.trade('close',{$ticket:1});
    assert.equal(x.$Positions.length,0);assert.equal(cash(x),before);
    assert.equal(x.$Wallet.$available,0);assert.equal(w.world.transfers.length,1);
    assert.ok(side==='long'?v.$unpaid>0:v.$arrears>0);
    const snapshot=structuredClone(v);
    w.trade('long',{$qty:1,$lev:2});w.trade('bid',{$qty:1,$limit:5000});
    assert.equal(x.$Orders,0);assert.equal(x.$Holding,0);assert.deepEqual(v,snapshot);
    assert.equal(v.$journal.at(-1).$due+v.$journal.at(-1).$unpaid,v.$arrears+v.$unpaid);
  }
  {
    const w=makeWorld();deposit(w);
    const x=w.x,total=cash(x);
    w.step(59);w.trade('issue');w.step();w.cmd('open');
    assert.equal(x.$Founder,80);assert.equal(x.$Clearing.$enterprise,2500000);assert.equal(x.$Cash,10000000);
    w.trade('buy',{$qty:500});
    for(const site of w.book()[0].$sites)site.sellprice.hullparts+=1000;
    w.step();w.trade('sell',{$qty:500});assert.equal(cash(x),total);
    assert.ok(x.$Wallet.$available<=x.$Personal&&x.$Wallet.$available<=x.$Cash);
    const amount=x.$Wallet.$available+100;
    w.request('withdraw',{$amount:amount});w.request('confirm',{$confirmop:'withdraw',$confirmamount:amount});
    assert.equal(w.world.transfers.length,1);assert.equal(cash(x),total);
    const cap=x.$Wallet.$available;
    assert.equal(cap,10163316); // Includes the adverse sell-side spread after the price shock.
    for(const n of [6000000,cap-6000000]){
      w.request('withdraw',{$amount:n});w.request('confirm',{$confirmop:'withdraw',$confirmamount:n});
      w.cmd('open');
    }
    assert.equal(x.$Wallet.$available,0);
    assert.equal(x.$Personal,0);
    assert.equal(x.$Cash,40829);
    assert.equal(cash(x),total-cap);
    deposit(w,10001);assert.equal(x.$Wallet.$available,10001);
    assert.equal(x.$Clearing.$enterprise,2500000);
  }
  {
    const pair=[false,true].map(off=>makeWorld(null,false,111,c=>{fixture(c);c.Exchange.$ShadowOff=off}));
    for(let w of pair){
      deposit(w);w.trade('long',{$qty:5,$lev:5});w.trade('bid',{$qty:3,$limit:8000});
      w.step();w.cmd('open');
      const a=w.packet().$shadow;
      if(w===pair[0]){
        assert.equal(a.$book,B*100);assert.equal(a.$trial,a.$official);
      }else assert.equal(a,undefined);
      const site=w.book()[0].$sites[0];
      site.cargo.hullparts.count+=10000;site.sellprice.hullparts-=700;
      w.step();w.cmd('open');w.cmd('open');
      // A quote and a delivery alone are not verified earnings. B uses
      // opening inventory; a new facility is an observable asset change.
      if(a)assert.equal(w.packet().$shadow.$fair,a.$fair);
      site.buildresourcevalue+=500000000;
      w.step();w.cmd('open');
      const b=w.packet().$shadow;
      if(a){
        assert.ok(b.$fair>a.$fair);
        assert.ok(Math.abs(b.$trial-a.$trial-b.$assetMove-b.$earnMove-b.$otherMove)<1e-7);
        assert.ok(b.$trial<=a.$trial*1.03);
      }
      site.isoperational=false;w.step();w.cmd('open');
      if(a)assert.equal(w.packet().$shadow.$status,'stale');
      site.isoperational=true;w.step(4);
      const r=resumeWorld(w);r.runCue('WebReload');r.cmd('open');r.step();
    }
    assert.deepEqual(compare(pair[0]),compare(pair[1]));
    assert.equal(pair[0].world.draw(),pair[1].world.draw());
  }
  // V04/V05: the shadow series runs on the real MD session clock, not
  // an independently coded price formula. No prints in the closed interval.
  {
    const w=makeWorld(null,false,111,fixture);
    const a=w.book()[0].$sites[0],track=w.x.$Finance.$shadows[1];
    let prev=track.$view.$trial;
    w.step(2);assert.equal(track.$view.$trial,prev);
    a.buildresourcevalue*=5;
    for(let minute=3;minute<=61;minute++){
      w.step();
      const p=track.$view.$trial;
      assert.ok(p>=prev&&p<=Math.floor(prev*1.03));
      assert.ok(p<=Math.floor(track.$close*1.1));
      if(minute>=45&&minute<60)assert.equal(p,prev);
      if(minute===60)assert.ok(p>prev);
      prev=p;
    }
    w.x.$Regions[0].$halt=70;
    a.buildresourcevalue/=5;w.step();assert.equal(track.$view.$trial,prev);
    w.step(61);assert.equal(track.$tape.length,120);
    a.isknown=false;w.step();w.cmd('open');assert.equal(w.packet().$shadow,undefined);
  }
  {
    const w=forecastExample((t,l,s,prepare)=>makeWorld(t,l,s,c=>{
      prepare(c);
      for(const a of c.world.sites)
        if(a.trueowner===c.faction.argon&&a.originalproduct===c.ware.hullparts&&!a.buildresourcevalue)a.isknown=false;
    }));
    const v=w.x.$Finance.$shadows[1].$view;
    assert.equal(v.$status,'scenario');
    assert.equal(Math.round(v.$normal),4834400);assert.equal(Math.round(v.$earn),-1281531);
    assert.equal(v.$raw,v.$book+4*(v.$earn-v.$normal));
    assert.ok(v.$fair<v.$trial&&v.$earnMove<0);
    console.log('V03 minute',v.$minute,'official/trial/fair in ct',v.$official,v.$trial,v.$fair.toFixed(2));
  }
  {
    const prices=[];
    for(const missing of [true,false]){
      const w=makeWorld(null,false,111,c=>{
        for(const s of c.world.sites)if(s.cargo.hullparts)s.cargo.hullparts.target=1000;
      });
      w.step();
      const leg=w.book()[0],site=leg.$sites[1],prior=leg.$price;
      if(missing)site.sellprice.hullparts=0;
      else site.isoperational=false;
      w.step();
      prices.push([leg.$lastN,leg.$modules,leg.$price-prior]);
    }
    assert.deepEqual(prices,[[2,3,0],[2,2,-150]]);
    const issues=[111,222].map(seed=>{
      const w=makeWorld(null,false,seed,fixture);
      w.step();w.cmd('open');
      const v=w.packet().$shadow;
      assert.equal(v.$issueUnits,610666);
      assert.equal(v.$intrinsic,v.$issuePrice);
      assert.equal(v.$trial,v.$official);
      return v.$issuePrice;
    });
    assert.equal(issues[0],issues[1]);
  }
  {
    let w=distributionExample(makeWorld);
    const initial=compare(w),audit=structuredClone(w.packet().$audit);
    assert.equal(audit.$samples,241);assert.equal(audit.$gaps,0);
    const d=w.packet().$distribution;
    assert.equal(d.$status,'cash');assert.equal(d.$paid,0);
    assert.deepEqual([d.$margin,d.$per,d.$amount,d.$mine],[6692960,66,1980000,660]);
    assert.equal(d.$ex,w.book()[0].$price-66);
    assert.equal(w.packet().$financial.$latest.$matchedOutput,294);
    w=resumeWorld(w);w.runCue('WebReload');w.cmd('open');w.cmd('open');
    assert.deepEqual(w.packet().$distribution,d);assert.deepEqual(compare(w),initial);
    assert.deepEqual(w.packet().$audit,audit);
    const archive=w.x.$Finance.$statements.$archive[1];
    const r=archive.at(-1).$data;
    for(const [k,n,why] of [['$sellPriced',100,'pricing'],['$unmatchedStock',1,'inventory'],['$start',0,'boundary'],['$materialsCt',50000000,'loss']]){
      const old=r[k];r[k]=n;w.cmd('open');
      assert.equal(w.packet().$distribution.$status,why);
      assert.equal(w.packet().$distribution.$per,undefined);
      if(old===undefined)delete r[k];else r[k]=old;
    }
    const a=w.book()[0].$sites[0];a.isknown=false;w.cmd('open');
    assert.equal(w.packet().$distribution,undefined);assert.equal(w.packet().$shadow,undefined);
    a.isknown=true;w.player.age+=600;w.runCue('Clock');w.cmd('open');
    assert.equal(w.packet().$audit.$gaps,1);
    assert.equal(w.packet().$audit.$longest,600);
    assert.equal(w.packet().$distribution?.$per,undefined);
    assert.equal(w.world.transfers.length,1);
    console.log('2.00 RC5: R4, deterministic issue, 4h production and dividend gate, reload, gap and visibility passed.');
  }
  let old;
  try{old=createSandbox(legacy(),assert,{zeroEqualsNull})}catch(err){
    if(!process.argv.includes('--check')||!err.status)throw err;
    console.log('U03 skipped: missing 1.21 history.');
  }
  if(old){
    const w=old.makeWorld();deposit(w);w.trade('buy',{$qty:5});
    w.book()[0].$shares=3;
    const x=w.x,r=resumeWorld(w);
    r.cmd('open');assert.equal(x.$Positions[0].$qty,5);
    assert.equal(w.book()[0].$register.$disputed,2);
    r.trade('buy',{$qty:1});assert.equal(x.$Positions[0].$qty,5);
    r.trade('reduce',{$ticket:1,$qty:3});assert.equal(x.$Positions[0].$qty,2);
    const before=structuredClone(x.$Clearing);
    resumeWorld(r).cmd('open');assert.deepEqual(x.$Clearing,before);
  }
  console.log('MD shadow, float, reserves, netting, partial fill, claims and corporate cash OK.',zeroEqualsNull);
}

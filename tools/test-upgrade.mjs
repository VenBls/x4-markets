// Run both revisions of the shipped MD on one in-memory fixture, across a
// simulated load. No game process, production saves or user settings are used.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createSandbox} from './md-sandbox.mjs';
const root=new URL('../',import.meta.url);
const file='extension/x4m_exchange/md/x4m_exchange.xml';
const v117='f75de15198ac0260858540a8f8a6229a3074ceeb';
const source=readFileSync(new URL(file,root),'utf8');
let previous;
const check=process.argv[2]==='--check';
try {
  previous=process.argv[2]&&!check
    ? readFileSync(process.argv[2],'utf8')
    : execFileSync('git',['show',v117+':'+file],{cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe']});
} catch(e) {
  if(!check)throw e;
  console.log('Skipped 1.17 upgrade replay. Supply its MD XML or use a checkout with release history.');
  process.exit(0);
}
assert.ok(previous.includes('version=117')&&previous.includes("'levcap'"),'Expected 1.17 game script');
function snapshot(w){
  const {x}=w;
  return {
    code:w.book().map(s=>s.$code),wallet:w.player.money,cash:x.$Cash,debt:x.$Debt,due:x.$Due,
    holdings:x.$Positions.map(p=>[p.$ticket,p.$symbol,p.$side,p.$qty,p.$lev,p.$basis]),
    ask:w.book().map(s=>[s.$order,s.$orderlev,s.$locked,s.$limit]),clock:x.$Minute,
    loans:x.$Bank.$score,xp:x.$Access.$xp,tier:x.$Access.$tier,transfers:w.world.transfers.length
  };
}
for(const zeroEqualsNull of [false,true]){
  const old=createSandbox(previous,assert,{zeroEqualsNull});
  const current=createSandbox(source,assert,{zeroEqualsNull});
  for(const entry of ['open','clock']){
    const w=old.makeWorld();
    w.request('deposit',{$amount:10000000});
    w.request('confirm',{$confirmop:'deposit',$confirmamount:10000000});
    assert.equal(w.x.$Cash,10000000);
    w.trade('loan',{$amount:2000000,$term:4});
    w.trade('buy',{$qty:20});
    w.trade('long',{$qty:10,$lev:2});
    w.step(3);
    const oldPrice=w.book()[0].$price;
    Object.assign(w.x.$Access,{$tier:3,$xp:360});
    w.cmd('open');
    w.trade('limitshort',{$qty:10,$lev:20,$trigger:1,$limit:oldPrice-200});
    w.cmd('levcap',5);
    assert.equal(w.x.$Access.$allowed,5);
    w.cmd('leave');
    const before=snapshot(w);
    assert.ok(before.debt>0&&before.holdings.length===2&&before.ask[0][2]>0);
    const v=current.resumeWorld(w);
    v.runCue('WebReload');
    if(entry==='open'){
      v.cmd('open');
      assert.deepEqual(snapshot(v),before);
    }
    v.step();
    v.cmd('open');
    const after=snapshot(v);
    for(const k of ['cash','debt','due','wallet','code','ask','holdings','loans','transfers','tier']){
      assert.deepEqual(after[k],before[k],entry+' changed '+k);
    }
    assert.equal(v.x.$Access.$cap,undefined);
    assert.equal(v.x.$Access.$allowed,20);
    assert.equal(v.packet().$items[0].$legacyhold,true);
    assert.ok(v.packet().$league.length>1);
    assert.equal(v.packet().$league.filter(q=>q.$role===0).length,1);
    const initial=after.cash;
    v.trade('cancel');
    assert.equal(v.x.$Cash,initial+before.ask[0][2]);
    v.step(20);v.cmd('open');
    assert.equal(v.player.money,before.wallet);
    assert.equal(v.x.$Positions.length,2);
    assert.equal(v.packet().$orders,0);
    assert.ok(v.packet().$published>=20);
    assert.equal(v.x.$WebChannel,0);
    assert.equal(v.player.entity.$X4M_Live,undefined);
    assert.ok(v.packet().$regions.every(r=>r.$lens&&r.$macro));
  }
}
console.log('1.17 upgrade OK · real previous script, menu-first and timer-first, both null modes, debt, 2 positions, frozen order, refunds and rankings.');

// Since 1.21 the first new mandates can affect prices only AFTER publication.
 // Before that boundary the legacy tape must match. Then verify each cent
 // of the NAV difference at the current price, and repeat the same migration.
const v118='4dceceb0fe82d5d6e585793246930d18a3ab2627';
for(const [version,revision] of [
  [118,v118],[120,"963c35ca2d1fd9f9630f11bab0e2d2367ec52b26"],
  // The public 1.22 HF catalogue and 1.21 have the same MD blob
  // (bad85a38e909f97be08dc627503b6b6d88ab4381). Use the revision on main
  // so a fresh clone need not have the separate UI-only hotfix branch.
  ['122 HF',"5212a0f96c18bc68f3f18fac2280c79f6f6d8c86"],
  [129,"2f16dba7880538642f79f1c30c442c333220dc4e"],[200,"cc958dc"],[200,"8dfffd2"],[200,"b4e57e1"],[200,"41061be"],
  [200,"2d624792149c6f58aa5ad9531076d9a45087a447"],[201,"4270fbdfff31ed0e224f9107a98cae768878256e"]
]){
let last;
try {
  last=execFileSync('git',['show',revision+':'+file],{cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe']});
} catch {
  console.log('Skipped '+version+' price comparison. Release history unavailable.');
}
if(last){
  assert.ok(last.includes('version='+(version==='122 HF'?121:version)));
  for(const zeroEqualsNull of [false,true]){
    const old=createSandbox(last,assert,{zeroEqualsNull});
    const current=createSandbox(source,assert,{zeroEqualsNull});
    function replay(script){
      const w=old.makeWorld();
      w.request('deposit',{$amount:10000000});
      w.request('confirm',{$confirmop:'deposit',$confirmamount:10000000});
      assert.equal(w.x.$Cash,10000000);
      w.trade('loan',{$amount:2000000,$term:4});
      w.trade('buy',{$qty:20});
      w.trade('long',{$qty:10,$lev:2});
      w.step(3);
      w.trade('limitshort',{$qty:10,$lev:2,$trigger:1,$limit:w.book()[0].$price-200});
      const before=snapshot(w);
      const prevPrice=w.book().map(s=>s.$price);
      const v=script.resumeWorld(w);
      v.runCue('WebReload');v.cmd('open');
      assert.deepEqual(snapshot(v),before);
      assert.deepEqual(v.book().map(s=>s.$price),prevPrice);
      assert.ok(v.packet().$news.length>0);
      v.trade('cancel');
      const history=[];
      for(let i=0;i<30;i++){
        v.step();
        history.push(v.book().map(s=>s.$price));
      }
      v.cmd('open');
      if(script===current) {
        assert.ok(v.packet().$league.some(q=>q.$role===11&&q.$employer>0));
        assert.ok(v.packet().$regions[0].$macro.$wealth>0);
        assert.equal(v.book()[13].$name,'星际标普综合指');
        assert.ok(v.book()[1].$name.match(/宁德星代电池|比亚电储能|特斯拉满电/));
      }
      return {history,account:snapshot(v),nav:v.packet().$nav};
    }
    const prev=replay(old),next=replay(current);
    assert.deepEqual(next.history.slice(0,7),prev.history.slice(0,7));
    assert.deepEqual(next.account,prev.account);
    assert.equal(next.nav-prev.nav,30*(next.history.at(-1)[0]-prev.history.at(-1)[0]));
    assert.deepEqual(replay(current),next);
  }
  console.log(version+' upgrade OK · saved news, orders, debt, cash, original quotes through the first disclosure, 30 min valuation and repeatability in both null modes.');
}
}

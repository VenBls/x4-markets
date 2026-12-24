// Historical controls for M1. Only the frozen 1.21 script is expected to
// reproduce the accounting defects. C01/C03/C05 will test the repaired ledger.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {plant} from './production-fixtures.mjs';
import {createSandbox} from './md-sandbox.mjs';

const root=new URL('../',import.meta.url);
const read=name=>readFileSync(new URL(name,root),'utf8');
const file='extension/x4m_exchange/md/x4m_exchange.xml';
const revision='5212a0f96c18bc68f3f18fac2280c79f6f6d8c86';
const tapes=JSON.parse(read('evidence/desk-replay.json')).tapes;
const current=read(file);
let baseline;
try {
  baseline=process.argv[2]&&process.argv[2]!=='--check' ? readFileSync(process.argv[2],'utf8')
    : execFileSync('git',['show',revision+':'+file],{cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe']});
} catch(error) {
  if(process.argv[2]!=='--check')throw error;
  console.log('Skipped historical M1 comparisons. Supply the 1.21 MD XML or use a checkout with 5212a0f.');
  parity();
  process.exit(0);
}
assert.match(baseline,/version=121'/);
const {makeWorld}=createSandbox(baseline,assert);
function deposit(w) {
  w.request('deposit',{$amount:10000000});
  w.request('confirm',{$confirmop:'deposit',$confirmamount:10000000});
  assert.equal(w.x.$Cash,10000000);
}
const counts=tapes.map(tape=>{
  const w=makeWorld(tape,false,111,c=>c.player.age=0);
  const stocks=w.book().filter(s=>s.$kind===1&&s.$shares);
  const over=stocks.filter(s=>w.x.$League.filter(q=>q.$role>0&&q.$id===s.$id)
    .reduce((n,q)=>n+q.$qty,0)>s.$shares);
  return [tape.id,over.length,stocks.length];
});
assert.deepEqual(counts,[['9A',28,136],['9B',28,122],['8L',29,119]]);
console.log('1.21 R1 · excess non-player holdings / stocks',counts);

const available=[-5,-1,0,1,5].map(move=>{
  const w=makeWorld();
  deposit(w);
  Object.assign(w.x.$Access,{$tier:8,$xp:24000});
  w.cmd('open');
  for(const side of ['long','short'])w.trade(side,{$qty:1000,$lev:1000});
  for(const site of w.book()[0].$sites)site.sellprice.hullparts=20000+200*move;
  w.step();
  for(const p of [...w.x.$Positions])w.trade('close',{$ticket:p.$ticket});
  return w.x.$Wallet.$available;
});
assert.deepEqual(available,[10394695,10053354,9939240,10053126,10393785]);
console.log('1.21 R2 · offsetting exposure, available ct',available);
{
  const w=makeWorld();
  deposit(w);
  w.step(59);w.trade('issue');w.step();w.cmd('open');
  w.trade('buy',{$qty:500});
  for(const site of w.book()[0].$sites)site.sellprice.hullparts+=1000;
  w.step();w.trade('sell',{$qty:500});
  assert.deepEqual([w.x.$Personal,w.x.$Wallet.$available],[10169665,10212082]);
  console.log('1.21 R3 · available exceeds personal equity by',w.x.$Wallet.$available-w.x.$Personal,'ct');
}
for(const missing of [true,false]){
  const w=makeWorld(null,false,111,c=>{
    for(const s of c.world.sites)if(s.cargo.hullparts)s.cargo.hullparts.target=1000;
  });
  w.step();
  const s=w.book()[0],before=s.$price;
  if(missing)s.$sites[1].sellprice.hullparts=0;
  else s.$sites[1].isoperational=false;
  w.step();
  assert.deepEqual([before,s.$price,s.$modules,s.$plants],[15190,15040,2,missing?3:2]);
}
console.log('1.21 R4 · one missing offer / one offline site both give 2 modules, 15190 → 15040 ct.');

// Compare the complete tradeable tape and account, including the first
// publication after a reload. Inputs are synthetic; the XML drives both runs.
function account(w) {
  const {x}=w;
  return {
    wallet:w.player.money,transfers:w.world.transfers,limits:x.$Wallet,bank:x.$Bank,
    balances:[x.$Cash,x.$NAV,x.$Debt,x.$Due,x.$Personal,x.$Frozen,x.$Reserved,x.$Minute,x.$Invested,x.$Float],
    issue:[x.$IPO,x.$Apply,x.$Founder,x.$Owned],tickets:[x.$Serial,x.$Holding,x.$Orders],
    positions:x.$Positions,fills:x.$Fills,news:x.$History,league:x.$League?.map(({$exposure,...legacy})=>({...legacy,$qty:$exposure??legacy.$qty})),
    access:x.$Access,credit:x.$CreditFile,deliveries:x.$PreviousFlow,span:x.$Span,
    regions:x.$Regions.map(r=>[r.$flow,r.$turnover]),
    book:w.book().map(s=>[s.$id,s.$code,s.$venue,s.$price,s.$ref,s.$valid,s.$active,s.$shares,s.$order,s.$limit,
      s.$band,s.$bottom,s.$ceiling,s.$ma5,s.$ma20,s.$ordercap,s.$expiry,
      s.$qty,s.$cost,s.$size,s.$orderlev,s.$trigger,s.$locked,s.$tape,s.$bars,s.$periods,s.$valuation,
      s.$sold,s.$bought,s.$modules])
  };
}
function replay(start,after,entry,disabled=false){
  // Replay historical pricing with its quote filter. The changed R4
  // behavior has its own paired test against the live defaults.
  let w=start.makeWorld(null,false,111,c=>{c.Exchange.$QuotedOnly=true;if(disabled)c.Exchange.$FinanceOff=true});
  deposit(w);
  w.trade('loan',{$amount:2000000,$term:4});
  w.trade('buy',{$qty:20});
  // Keep the parity replay same-side. C03 separately tests intentional reverse netting.
  w.trade('short',{$qty:10,$lev:2});
  w.trade('limitshort',{$qty:10,$lev:2,$trigger:1,$limit:w.book()[0].$price-1200});
  const prices=[];
  for(let i=0;i<32;i++){
    if(i===3||i===17){
      const before=structuredClone(account(w));
      w=after.resumeWorld(w);
      w.runCue('WebReload');
      if(entry==='menu')w.cmd('open');
      assert.deepEqual(account(w),before);
    }
    const s=w.book()[0].$sites[1];
    s.sellprice.hullparts=i===5||i===14?0:20000+100*(i%4);
    s.cargo.hullparts.count=400+i;
    if(i===8||i===17){
      const order=w.tradeOrder(s,w.world.yards[1],w.ware.hullparts,{transferredamount:30,unitprice:20000});
      const event={param:order};
      w.emit('event_trade_completed',event);w.emit('event_trade_completed',event);
      w.emit('event_trade_completed',{param:{exists:false},param2:order});
    }
    w.step();
    prices.push({
      quotes:w.book().map(q=>[q.$price,q.$ref,q.$active,q.$valid,q.$sold,q.$bought,q.$modules]),
      flows:w.x.$Regions.map(r=>[r.$flow,r.$turnover]),journal:structuredClone(w.x.$PreviousFlow)
    });
    if(disabled)assert.equal(w.x.$Finance,undefined);
    if(start!==after&&i===3)assert.equal(w.x.$Finance.$seconds,0);
  }
  return {prices,account:account(w),nextDraw:w.world.draw()};
}

// The recorded inputs are group totals. Split them over the original site
// list, including branches, without consulting either simulation's prices.
function tapeParity(old,next){
  let checks=0;
  for(const tape of tapes){
    const control=(old??next).makeWorld(tape,false,111,c=>{if(!old)c.Exchange.$FinanceOff=true});
    const pilot=next.makeWorld(tape,false,111);
    const worlds=[control,pilot];
    const byCode=worlds.map(w=>new Map(w.world.sites.map(s=>[s.idcode,s])));
    for(const w of worlds){
      deposit(w);
      w.trade('buy',{$qty:20});
      w.trade('long',{$qty:10,$lev:2});
    }
    const compare=minute=>{
      assert.deepEqual(account(pilot),account(control),`${tape.id}, minute ${minute}`);
      checks+=pilot.book().length;
    };
    compare(0);
    for(let minute=1;minute*60<=tape.end*tape.step;minute++){
      for(const f of tape.firms){
        const [,ask,total]=f.tape.findLast(([t])=>t*tape.step<=minute*60);
        f.sites.forEach((code,i)=>{
          const count=Math.floor(total/f.sites.length)+Number(i<total%f.sites.length);
          for(const map of byCode){
            const site=map.get(code);
            site.sellprice[f.product]=ask;
            site.cargo[f.product].count=count;
          }
        });
      }
      for(const w of worlds)w.step();
      compare(minute);
    }
    assert.equal(pilot.world.draw(),control.world.draw());
  }
  return checks;
}

function parity(){
  let checks=0;
  for(const zeroEqualsNull of [false,true]){
    const old=baseline&&createSandbox(baseline,assert,{zeroEqualsNull});
    const next=createSandbox(current,assert,{zeroEqualsNull});
    let historicalPricing;
    // Financial observations must still be inert under the current pricing model.
    checks+=tapeParity(null,next);
    if(old){
      // Retain the original cross-version parity test with the intentionally
      // changed pricing libraries pinned to the historical model only in this VM.
      let archived=current.replace("10000.0 * ($S.$stock - $Stock) / [$Stock + $S.$stock,200].max","5000.0 * ($S.$stock - $Stock) / [$S.$stock,100].max");
      // 1.21 charged 10 bp, RC5 charges 5. Match the old rate in the
      // historical VM only. The current VM is checked separately above.
      archived=archived.replace(/<set_value name="\$(?:PendingFee|Fee|RemainingCost)"[^>]*% \(?2000[^>]*\/>/g,
        line=>line.replaceAll('2000','1000'));
      for(const name of ['OpeningDiscovery','OperatingAnchor','PriceBook']){
        const slice=text=>{
          const a=text.indexOf('<library name="'+name+'"'),b=text.indexOf('</library>',a);
          assert.ok(a>=0&&b>a);return text.slice(a,b+10);
        };
        archived=archived.replace(slice(archived),()=>slice(baseline));
      }
      historicalPricing=createSandbox(archived,assert,{zeroEqualsNull});
      checks+=tapeParity(old,historicalPricing);
    }
    // A real recipe path must be as inert as unmatched tape modules.
    const measured=next.makeWorld(null,false,111,c=>plant(c));
    const control=next.makeWorld(null,false,111,c=>{plant(c);c.Exchange.$FinanceOff=true});
    for(let i=0;i<62;i++){
      if(i===2){
        for(const w of [measured,control]){
          const site=w.book()[0].$sites[0];
          const param=w.tradeOrder(site,w.world.yards[1],w.ware.hullparts,{unitprice:19539,transferredamount:294});
          w.emit('event_trade_completed',{param});
        }
      }
      measured.step();control.step();
      measured.cmd('scope',1);control.cmd('scope',1);
      assert.equal(measured.packet().$survey.$observation.$plan.$base,4704);
      if(i>=59)assert.equal(measured.packet().$financial.$latest.$soldCt,5744466);
      assert.equal(control.packet().$financial,undefined);
      assert.deepEqual(account(measured),account(control));
      assert.equal(measured.world.draw(),control.world.draw());
    }
    for(const entry of ['clock','menu']){
      const disabled=replay(next,next,entry,true);
      assert.deepEqual(replay(next,next,entry),disabled);
      if(old){
        const expected=replay(old,old,entry);
        assert.deepEqual(replay(historicalPricing,historicalPricing,entry,true),expected);
        assert.deepEqual(replay(old,historicalPricing,entry),expected);
        // RC5 charges impact on actual fills, so compare upgraded books to
        // each other with the same quotes, not to 1.21 future cash flows.
        assert.deepEqual(replay(old,next,entry),replay(old,next,entry));
      }
    }
  }
  console.log(`M1 ${baseline?'1.21 controls + RC5 off / on':'off / on'} · ${checks} symbol checks across 9A, 9B and 8L, including opening quotes, in both null modes.`);
  console.log(`M1 legacy quote-filter parity · on/off${baseline?' and 1.21 upgrades':''}, both null modes and entry paths, two loads, 32 ticks: quotes, logistics, history, orders, portfolio, wallet and RNG agree.`);
}
parity();

// A narrow, fail-closed interpreter for this project's MD subset. It exercises the shipped
// action trees on fixture objects. It cannot establish Egosoft's runtime types or callbacks.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const target=new URL('../extension/x4m_exchange/md/x4m_exchange.xml',import.meta.url);
import {createSandbox} from './md-sandbox.mjs';
import {plant,reportExample,supplyExample,forecastExample,distributionExample} from './production-fixtures.mjs';
import {observationTests,observationExample} from './observation-fixtures.mjs';
import {machineFixture} from './machine-fixture.mjs';
const {makeWorld,cache}=createSandbox(readFileSync(target,'utf8'),assert);
// Rebuild a minimal world from the bundled, anonymous station groups. The aggregate
// offer and inventory totals come from the replay. Module flags below are fixtures.
const replay=JSON.parse(readFileSync(new URL('../evidence/desk-replay.json',import.meta.url),'utf8')).tapes;
// Model an existing 1.13 save for tests that use a historical 100k starting
// balance. makeWorld() itself always exercises the current, unfunded start.
function priorAccount(tape,legacy,seed,prepare){
  const w=makeWorld(tape,legacy,seed,prepare);
  assert.equal(w.x.$Cash,0);
  delete w.x.$SelfFunded;
  delete w.x.$Wallet.$opening;
  w.x.$Cash=10000000;
  w.x.$CreditFile.$window=[10000000];
  w.x.$Access.$tier=5;w.x.$Access.$xp=2160; // Prequalified account for legacy 100x regression tickets.
  w.cmd('open');
  assert.equal(w.packet().$wallet.$gift,10000000);
  return w;
}
// Fix only the reference prices for the existing exact-cent accounting and factor
// comparisons. Catalogue, history replay and new-game cases run unmodified prices.
function benchmark(){
  const w=priorAccount(null,false,111,ctx=>{ctx.Exchange.$NewsLag=0});
  for(const s of w.book()){
    if(s.$kind===4)continue;
    s.$price=10000;
    if(s.$ref)s.$ref=10000;
    if(s.$kind===1){
      s.$ceiling=11000;s.$bottom=9000;
      if(s.$valuation)s.$valuation.$fair=s.$valuation.$normal=s.$valuation.$target=s.$valuation.$base=10000;
      delete s.$sum20;delete s.$sum5;s.$ma5=s.$ma20=10000;
    }
    for(const p of s.$tape)p.$c=10000;
    for(const b of [...s.$bars,...(s.$periods||[]).flatMap(k=>k.$history)]){
      b.$o=b.$l=b.$h=b.$c=10000;
    }
  }
  // The opening fund portfolios must inherit the same benchmark quotes.
  // Otherwise the fixture itself creates an FX crash and a market rally.
  for(const r of w.x.$Regions){
    r.$strength=1;
    delete r.$desks;delete r.$fxStart;delete r.$indexStart;
  }
  w.runCue('PublicReport');
  w.cmd('open');
  return w;
}
let count=0;
// Independent reference integration in whole cents across marginal liquidity tiers.
function charge(s,n,price,used=0){
  const d=s.$bookDepth||0;
  let bp=0,start=0;
  for(const [end,rate] of [[Math.floor(d/10),0],[Math.floor(d/2),2],[d,8],[Infinity,20]]){
    bp+=Math.max(0,Math.min(used+n,end)-Math.max(used,start))*rate;
    start=end;
  }
  const impact=d?BigInt(bp+n*s.$spreadBP)*BigInt(price):0n;
  return Math.ceil(n*price/2000)+Number((impact+9999n)/10000n);
}
const test=(name,fn)=>{fn();count++;console.log('OK',name)};
test('an explicit zero pricing cursor seeds all nine original companies even under zero/null coercion',()=>{
  const {makeWorld:coercing}=createSandbox(readFileSync(target,'utf8'),assert,{zeroEqualsNull:true});
  for(const seed of [111,42,750]){
    const a=coercing(null,false,seed),b=makeWorld(null,false,seed);
    const nominal=w=>w.book().map(s=>[s.$name,s.$price,s.$ref,s.$ceiling,s.$bottom]);
    const before=nominal(a);
    assert.deepEqual(before,nominal(b));
    assert.ok(new Set(before.slice(0,9).map(([,p])=>p)).size>=8);
    assert.ok(a.book().slice(0,9).every(s=>s.$brand&&s.$ref===s.$price&&s.$band===0));
    assert.equal(a.book()[9].$price,10000);
    assert.ok(a.book().slice(10,14).every(s=>s.$price>50000));
    a.runCue('Targets');assert.deepEqual(nominal(a),before);
    for(const bad of [{$qty:0},{$symbol:0},{$lev:0}]){
      a.request('long',bad);assert.equal(a.x.$Pending,'');
    }
    a.step(2);b.step(2);assert.deepEqual(nominal(a),nominal(b));
    const current=nominal(a);
    delete a.x.$PricedThrough;a.runCue('Targets');
    assert.deepEqual(nominal(a),current);
  }
});
test('session zero and partial same-session bands initialise before the first price clamp',()=>{
  const w=benchmark(),x=w.x,s=w.book()[0];
  assert.equal(x.$Regions[0].$session,0);
  for(const key of ['$session','$ref','$ceiling','$bottom','$band'])delete s[key];
  w.runCue('PriceBook');
  assert.deepEqual([s.$session,s.$ref,s.$ceiling,s.$bottom,s.$band],[0,10000,11000,9000,0]);
  s.$ref=9900;
  for(const key of ['$ceiling','$bottom','$band']){
    delete s[key];w.step();
    assert.deepEqual([s.$session,s.$ref,s.$ceiling,s.$bottom,s.$band],[0,9900,10890,8910,0]);
  }
  for(const id of x.$Stocks){
    const a=x.$Book[id-1];
    assert.ok(a.$bottom>0&&a.$bottom<=a.$ref&&a.$ceiling>=a.$ref&&Number.isFinite(a.$band));
  }
});
test('1.12 quote recovery keeps account, orders, good prints and the last real price on open or tick',()=>{
  for(const first of ['open','clock']){
    const w=benchmark(),x=w.x,s=w.book()[0];
    w.trade('long',{$qty:8,$lev:2});w.trade('bid',{$qty:20,$limit:7300});
    const snapshot=()=>[x.$Cash,x.$Frozen,x.$Positions[0].$ticket,x.$Positions[0].$qty,x.$Positions[0].$basis,
      x.$Positions[0].$margin,s.$order,s.$limit,s.$size,x.$Fills.length,w.player.money];
    const prior=snapshot();
    w.cmd('leave');
    delete x.$Quotes113;delete s.$price;delete s.$delta;delete s.$ceiling;delete s.$band;
    s.$tape.push({$t:1},{$t:2,$c:0});
    s.$bars.push({$t:3,$c:null},{$t:6,$o:5,$c:3,$h:2,$l:1});
    s.$periods[0].$history.push({$t:6,$o:0,$c:0,$h:0,$l:0});
    s.$sum5=s.$sum20=123456;
    if(first==='clock')w.step();
    w.cmd('open');
    assert.equal(x.$Quotes113,true);assert.equal(s.$price,10000);assert.equal(s.$ceiling,11000);
    assert.equal(w.packet().$items[0].$price,10000);assert.deepEqual(snapshot(),prior);
    if(first==='open'){
      assert.equal(s.$active,false);assert.equal(s.$valid,false);
      assert.deepEqual(s.$tape,[{$t:0,$c:10000}]);
      assert.equal(s.$bars.length,1);assert.equal(s.$periods[0].$history.length,1);
      w.cmd('open');assert.deepEqual(snapshot(),prior);w.step();
    }
    assert.equal(s.$ma5,10000);assert.equal(s.$ma20,10000);
    assert.ok(s.$active&&s.$valid);assert.deepEqual(snapshot(),prior);
    assert.equal(w.world.transfers.length,0);
    assert.deepEqual(x.$CreditFile.$lots.$p1.$age,1);
  }
});
test('first invalid print falls back to saved opening basis, with no anchor there is no execution',()=>{
  const w=makeWorld(),x=w.x,[s,b]=w.book(),opening=s.$valuation.$base,prior=x.$Cash;
  delete x.$Quotes113;
  for(const q of [s,b]){
    delete q.$price;delete q.$ref;delete q.$bottom;delete q.$session;
    q.$tape=[{$t:0}];q.$bars=[{$t:0}];
    for(const p of q.$periods)p.$history=[{$t:0}];
  }
  delete b.$valuation;
  w.cmd('open');
  assert.equal(s.$price,opening);
  assert.equal(s.$ref,opening);assert.equal(s.$session,0);
  assert.equal(b.$price,0);assert.equal(b.$valid,false);assert.equal(b.$active,false);
  w.cmd('select',b.$id);w.request('buy',{$qty:50});w.request('confirm');
  assert.equal(x.$Positions.length,0);assert.equal(x.$Cash,prior);
  w.player.age+=60;w.runCue('Clock');
  assert.equal(s.$tape.length,1);assert.ok(s.$tape[0].$c>0);
  assert.equal(b.$tape.length,0);assert.equal(b.$valid,false);assert.equal(b.$active,false);
  assert.equal(x.$Cash,prior);assert.equal(x.$Frozen,0);
});
test('news cooldown writes MD string keys and does not expose the key prefix in bulletin IDs',()=>{
  const w=makeWorld(),x=w.x,r=x.$Regions[0];
  moveMoney(w,'deposit',10000000);
  w.trade('buy',{$qty:10});w.step();
  assert.ok(x.$CreditFile.$lots.$p1);
  const queue=n=>w.world.yards[0].builds.queued=Array.from({length:n},()=>({isshipbuild:true,iscancelled:false}));
  r.$topics={};r.$lastQ=0;r.$projects=1;queue(16);
  w.step();
  assert.equal(r.$topics.$orders.$rank,1);assert.equal(r.$topics.$brief.$until,22);
  const reports=()=>x.$History.filter(a=>a.$key?.startsWith('ARG-brief-')).length;
  const before=reports();assert.ok(before>0);
  r.$projects=2;w.step();assert.equal(reports(),before);
  queue(26);w.step();assert.equal(r.$topics.$orders.$rank,2);
  w.step(17);r.$projects=3;w.step();assert.equal(reports(),before+1);
});
test('fresh listings vary once, keep true futures, IPO and internally consistent cross rates',()=>{
  const a=makeWorld(replay[0]), b=makeWorld(replay[0],false,42),c=makeWorld(replay[0]);
  const prices=w=>w.book().map(s=>s.$price);
  const groups=k=>a.book().filter(s=>s.$kind===k);
  const stocks=groups(1).filter(s=>s.$id!==10);
  const num=new Set(stocks.map(s=>s.$price)).size;
  assert.ok(num>stocks.length*0.9);
  assert.deepEqual(prices(a),prices(c));
  assert.notDeepEqual(prices(a),prices(b));
  assert.equal(a.book()[9].$price,10000);
  assert.ok(groups(4).every(s=>s.$price===b.book()[s.$id-1].$price));
  assert.ok(groups(2).every(s=>s.$price>50000));
  assert.ok(groups(3).every(s=>s.$price!==10000));
  assert.ok(a.book().every(s=>s.$delta===0 && s.$tape.length<=1));
  const rates=a.x.$Regions.map(r=>r.$strength);
  for(const [i,[f,q]] of [[0,1],[2,1],[0,2]].entries()){
    assert.equal(a.book()[14+i].$price,Math.trunc(10000*rates[f]/rates[q]));
  }
  const start=prices(a);
  a.cmd('leave');a.cmd('open');a.step(31);
  assert.deepEqual(prices(a),start);
  console.log('Opening quotes:',stocks.length,'non-IPO shares,',num,'distinct, first nine',stocks.slice(0,9).map(s=>s.$price/100).join(', '));
});
test('v1.10 migration does not rebase saved shares, indices, currencies or open positions',()=>{
  const w=benchmark(),x=w.x;
  w.trade('long',{$qty:47,$lev:100});w.trade('bid',{$qty:50,$limit:8123});
  const before=JSON.stringify(x.$Positions);
  delete x.$PricedThrough;
  w.runCue('Targets');w.step(16);
  assert.ok(w.book().every(s=>s.$kind===4||s.$price===10000));
  assert.equal(JSON.stringify(x.$Positions),before);
  assert.equal(w.book()[0].$limit,8123);
});
function fastForward(w,minutes){
  w.player.age+=60*minutes;
  w.runCue('Clock');
  assert.ok(w.x.$Cash>=0&&w.x.$Debt>=0&&Number.isSafeInteger(w.x.$Debt));
}
function moveMoney(w,op,amount){
  w.request(op,{$amount:amount});assert.equal(w.x.$Pending,op);
  w.request('confirm',{$confirmop:op,$confirmamount:amount});
  assert.equal(w.x.$Pending,'');
  return w.packet();
}
test('unfunded account, refresh spam, unconfirmed funds, wrong tiers and leverage over 5x cannot create experience or trades',()=>{
  const w=makeWorld(),x=w.x,a=x.$Access;
  w.step(2);w.cmd('levcap',1000);
  for(const op of ['long','short','limitlong','limitshort']){
    w.request(op,{$lev:6,$qty:1,$limit:10000});assert.equal(x.$Pending,'');assert.match(x.$Message,/最高 5/);
  }
  for(const cap of [0,4,5.5,1001,'20',1000]){w.cmd('levcap',cap);assert.equal(a.$cap,undefined);assert.equal(a.$allowed,5)}
  w.cmd('license',10);assert.equal(x.$Pending,'');
  w.request('deposit',{$amount:10000000});w.request('dismiss');
  assert.deepEqual([a.$xp,a.$tier,a.$minutes,a.$rate,a.$allowed,x.$Positions.length,x.$Cash],[0,1,0,0,5,0,0]);
  moveMoney(w,'deposit',10000000);
  for(let i=0;i<4;i++){w.cmd('open');w.cmd('select',1);w.runCue('AdvanceRank')}
  assert.equal(a.$xp,0);fastForward(w,720);
  assert.deepEqual([a.$xp,a.$minutes,a.$stable],[2,1,0]);
  w.runCue('SettlePortfolio');w.cmd('open');assert.equal(a.$xp,2);
  moveMoney(w,'withdraw',10000000);w.step();assert.equal(a.$xp,2);assert.equal(a.$rate,0);
});
test('sustained player capital, credit, tickets and risk capital change only the rate, with no charge for promotion',()=>{
  const w=makeWorld(),x=w.x,a=x.$Access;
  moveMoney(w,'deposit',150000000);
  assert.equal(a.$capital,0);w.step(14);assert.equal(a.$capital,0);
  w.step();assert.equal(a.$capital,2);assert.equal(a.$rate,4);assert.equal(a.$xp,32);
  for(let i=0;i<3;i++)w.trade('buy',{$qty:400});
  w.step(4);assert.equal(a.$volume,0);w.step();assert.equal(a.$volume,1);
  assert.ok(x.$CreditFile.$tickets===3&&x.$CreditFile.$turnover>=10000000);
  const cash=x.$Cash,wallet=w.player.money;
  w.step(16);assert.equal(a.$tier,2);assert.equal(a.$owned,10);
  assert.equal(x.$Cash,cash);assert.equal(w.player.money,wallet);
  const xp=a.$xp; x.$Bank.$score=30;w.cmd('open');
  assert.equal(a.$credit,0);assert.equal(a.$tier,2);assert.equal(a.$xp,xp);
  w.step();assert.ok(a.$xp>xp);assert.equal(a.$tier,2);
});
test('every rank opens its leverage automatically, all the way to 1000x',()=>{
  const w=makeWorld(),x=w.x,a=x.$Access;
  moveMoney(w,'deposit',100);
  const cash=x.$Cash,wallet=w.player.money,milestones=[];
  // Exercise the actual rank clock for 200 hours without running unrelated
  // sector scans 12000 times. The prior case verifies the normal clock path.
  for(let minute=1;minute<=12001;minute++){
    x.$Minute=minute;const start=a.$tier;w.runCue('AdvanceRank');
    if(a.$tier!==start)milestones.push([minute,a.$owned,a.$allowed]);
  }
  assert.deepEqual(milestones,[[60,10,10],[180,20,20],[450,50,50],[1080,100,100],[2700,200,200],[6000,500,500],[12000,1000,1000]]);
  assert.equal(a.$xp,24000);assert.equal(a.$tier,8);assert.equal(a.$rate,0);
  assert.equal(x.$Cash,cash);assert.equal(w.player.money,wallet);
  assert.equal(x.$History.filter(n=>n.$text.startsWith('晋升 Lv.')).length,7);
  assert.equal(x.$History.at(-1).$category,4);
  moveMoney(w,'withdraw',100);w.cmd('leave');w.cmd('open');assert.equal(a.$tier,8);
  moveMoney(w,'deposit',10000000);
  w.request('long',{$qty:1000,$lev:101});assert.equal(x.$Pending,'long');w.cmd('dismiss');
  w.request('long',{$qty:1000,$lev:1001});assert.equal(x.$Pending,'');
  w.trade('long',{$qty:1000,$lev:1000});
  const p=x.$Positions[0],s=w.book()[0];assert.equal(p.$lev,1000);assert.equal(p.$paid,charge(s,1000,s.$price));
  assert.equal(p.$margin,w.book()[0].$price);w.trade('close',{$ticket:p.$ticket});
  assert.equal(a.$net,-p.$paid-charge(s,1000,s.$price,1000));assert.equal(x.$Cash,10000000+a.$net);
});
test('realized contest records aggregate exits within a minute and account for FIFO sales, partial fees and liquidations',()=>{
  const w=benchmark(),x=w.x,a=x.$Access,s=w.book()[0],cash=x.$Cash;
  w.trade('buy',{$qty:10});w.trade('buy',{$qty:20});s.$price=10200;
  w.trade('sell',{$qty:15});assert.deepEqual([a.$rounds,a.$wins,a.$net],[1,1,2848]);
  s.$price=9700;w.trade('reduce',{$ticket:x.$Positions[0].$ticket,$qty:15});
  assert.deepEqual([a.$rounds,a.$wins,a.$losses,a.$record],[1,0,1,-1]);
  assert.equal(a.$net,x.$Cash-cash);
  s.$price=10000;w.trade('long',{$qty:100,$lev:100});externalPrint(s,9700);w.step();
  assert.equal(x.$Positions.length,0);assert.equal(a.$forced,1);
  assert.equal(a.$rounds,2);assert.equal(a.$net,x.$Cash-cash);
  const net=a.$net;w.cmd('open');w.cmd('leave');w.cmd('open');assert.equal(a.$net,net);
});
test('a profitable record is cumulative across history rotation and affects the score without re-awarding or demoting',()=>{
  const w=benchmark(),x=w.x,a=x.$Access,s=w.book()[0];
  const start=x.$Cash;
  for(let i=0;i<32;i++){
    w.step();s.$price=10000;w.trade('long',{$qty:1000,$lev:5});s.$price=10500;
    w.trade('close',{$ticket:x.$Positions[0].$ticket});s.$price=10000;
    if(i===0)assert.equal(a.$record,1);
    if(i===4)assert.equal(a.$record,2);
  }
  assert.equal(a.$rounds,32);assert.equal(a.$wins,32);assert.equal(a.$losses,0);
  assert.equal(x.$Fills.length,60);assert.equal(a.$net,x.$Cash-start);
  assert.equal(a.$record,3);assert.equal(a.$tier,5);
});
test('1.15 save adoption leaves positions intact, pauses high pending orders and permits reductions, funding and cancellation',()=>{
  const w=benchmark(),x=w.x,s=w.book()[0];
  w.trade('long',{$qty:100,$lev:100});
  w.trade('limitlong',{$qty:10,$lev:50,$trigger:1,$limit:9980});
  const p=x.$Positions[0],ticket={$ticket:p.$ticket},before=JSON.stringify(p),cash=x.$Cash,locked=s.$locked;
  delete x.$Access;w.cmd('open');assert.equal(x.$Access.$allowed,5);
  assert.equal(JSON.stringify(p),before);w.step();
  assert.equal(s.$order,2);assert.equal(s.$locked,locked);assert.equal(x.$Cash,cash);
  w.trade('increase',{...ticket,$qty:20,$lev:2});assert.equal(p.$qty,100);assert.equal(x.$Cash,cash);
  w.trade('fund',{...ticket,$amount:5000});assert.equal(p.$extra,5000);
  w.trade('reduce',{...ticket,$qty:20});assert.equal(p.$qty,80);
  w.trade('close',ticket);assert.equal(x.$Positions.length,0);
  const available=x.$Cash;w.trade('cancel');assert.equal(x.$Cash,available+locked);
  x.$Access.$tier=3;x.$Access.$xp=360;w.cmd('open');
  w.trade('limitshort',{$qty:10,$lev:20,$trigger:1,$limit:9980});
  w.step();assert.equal(s.$order,0);assert.equal(x.$Positions[0].$lev,20);
});
test('1.17 personal ceiling migrates to automatic tiers without activating a manually paused order',()=>{
  const w=benchmark(),x=w.x,s=w.book()[0],a=x.$Access;
  w.trade('limitshort',{$qty:10,$lev:20,$trigger:1,$limit:9980});
  a.$cap=5;a.$allowed=5;
  const locked=s.$locked,cash=x.$Cash;
  w.cmd('open');w.step();w.cmd('open');
  assert.equal(a.$allowed,100);assert.equal(a.$cap,undefined);
  assert.equal(s.$order,-2);assert.equal(s.$locked,locked);assert.equal(x.$Cash,cash);
  assert.equal(w.packet().$items[0].$legacyhold,true);
  w.trade('cancel');assert.equal(s.$legacyhold,undefined);assert.equal(x.$Cash,cash+locked);
  w.trade('limitshort',{$qty:10,$lev:20,$trigger:1,$limit:9980});w.step();
  assert.equal(s.$order,0);assert.equal(x.$Positions[0].$lev,20);
});
function deniedLoan(w,args,why){
  const x=w.x;
  const state=()=>[x.$Cash,x.$Debt,x.$Due,x.$Bank.$log.length,x.$Bank.$score,w.player.money,w.world.transfers.length];
  const before=state();
  w.request('loan',args);assert.equal(x.$Pending,'');assert.match(x.$Message,why);
  w.request('confirm');assert.deepEqual(state(),before);
}
test('three-minute 1,128,232 Cr player account, full 50k approval, in-game expiry, no wallet debit',()=>{
  for(const zeroEqualsNull of [false,true]){
    const w=createSandbox(readFileSync(target,'utf8'),assert,{zeroEqualsNull}).makeWorld();
    const x=w.x;
    w.request('deposit',{$wirecr:1128232,$wirect:0});
    w.request('confirm',{$confirmop:'deposit',$wirecr:1128232,$wirect:0});
    w.step(3);
    const b=x.$Bank,wallet=w.player.money;
    assert.deepEqual([x.$Minute,x.$Cash,b.$grade,b.$score,b.$available,b.$profile.$high,b.$profile.$rising],[3,112823200,'AAA',100,5000000,0,3]);
    w.runCue('Input',{param3:{$cmd:'loan',$rev:x.$Revision,$loanhi:5,$loanlo:0,$term:2}});
    assert.equal(x.$Pending,'loan',x.$Message);
    assert.equal(x.$Cash,112823200);assert.equal(x.$Debt,0);
    const quoteRev=x.$Revision;
    w.cmd('confirm');assert.match(x.$Message,/借款到账/);
    assert.deepEqual([x.$Cash,x.$NAV,b.$principal,b.$interest,x.$Debt,x.$Due,b.$available],[117823200,112723200,5000000,100000,5100000,123,0]);
    assert.equal(w.packet().$wallet.$available,112723200);
    w.cmd('confirm',0,quoteRev);assert.equal(x.$Cash,117823200);assert.equal(b.$log.length,1);
    fastForward(w,119);assert.equal(x.$Debt,5100000);assert.equal(x.$Cash,117823200);
    w.step();assert.equal(x.$Debt,0);assert.equal(x.$Cash,112723200);assert.equal(b.$settled,1);
    assert.equal(w.player.money,wallet);assert.deepEqual(w.world.transfers,[-112823200]);
  }
});
test('native loan encoding, malformed amounts, changing limits, issuance, term and stale quote rejection',()=>{
  const w=priorAccount(),x=w.x,valid={$loanhi:5,$loanlo:0,$term:2};
  for(const term of [0,1,2.5,3,9,11,'2',null])deniedLoan(w,{...valid,$term:term},/期限无效/);
  for(const fields of [{$loanlo:1},{$loanhi:2},{$loanhi:0,$loanlo:0},{...valid,$loanhi:-1},{...valid,$loanhi:2.5},
    {...valid,$loanlo:10000},{...valid,$loanlo:'0'},{...valid,$loanlo:0.5},{...valid,$amount:5000000},
    {...valid,$loanhi:214748,$loanlo:3648}])deniedLoan(w,{$term:2,...fields},/金额无效/);
  deniedLoan(w,{...valid,$loanlo:1},/超过当前可借额度/);
  deniedLoan(w,{...valid,$qty:1},/混入/);
  x.$Apply=60;deniedLoan(w,valid,/发行审核/);x.$Apply=-1;
  w.request('loan',valid);const rev=x.$Revision;
  w.step();w.cmd('confirm',0,rev);assert.equal(x.$Debt,0);assert.equal(x.$Cash,10000000);
  w.request('loan',valid);assert.equal(x.$Pending,'loan');
  x.$Bank.$score=70;w.request('confirm');assert.match(x.$Message,/超过当前可借额度/);assert.equal(x.$Debt,0);
  x.$Bank.$score=39;deniedLoan(w,valid,/守约分不足/);
});
test('bank requests at each digit boundary preserve all whole credits through single-precision event fields',()=>{
  for(const amount of [1,9999,10000,20000,50000,50001,16777217,30050001,2147483647]){
    const w=makeWorld(),x=w.x;
    x.$Cash=500000000000;x.$CreditFile.$high=x.$Cash;
    w.cmd('open');assert.equal(x.$Bank.$limit,214748364700);
    w.trade('loan',{$loanhi:Math.fround(Math.floor(amount/10000)),$loanlo:Math.fround(amount%10000),$term:4});
    assert.equal(x.$Bank.$principal,amount*100);
    assert.equal(x.$Debt,amount*100+Math.ceil(amount*360/100));assert.equal(x.$Cash,500000000000+amount*100);
    assert.deepEqual(w.world.transfers,[]);
  }
});
function vessel(ctx,owner,id,role='fight',size='l',value=500000000,sector){
  const ship={trueowner:ctx.faction[owner],id,primarypurpose:role,fight:role==='fight',class:size,
    isclass:{ship_l:size==='l',ship_m:size==='m',ship_xl:size==='xl'},sector:sector||ctx.world.sectors.find(a=>a.owner===ctx.faction[owner]),
    value,isoperational:true,docked:false};
  ctx.world.ships.push(ship);return ship;
}
test('default XEN board trades all five instruments without issuing a grant or fabricating a factory offer',()=>{
  const w=makeWorld(null,false,111,machineFixture),x=w.x;
  assert.equal(x.$Cash,0);
  const ids=['XEN-07','XEN-K','XEN-S','XEN-IX','XEN-CR'];
  const listed=w.book().filter(q=>q.$country===x.$MachineBoard);
  assert.deepEqual(listed.map(q=>q.$code),ids);
  const region=x.$Regions[x.$MachineBoard-1];
  assert.equal(region.$f,w.faction.xenon);assert.equal(region.$info.$venue,'零号节点交易所');
  assert.equal(region.$shipyards,1);assert.equal(region.$tradeCount,6);assert.equal(region.$shipCount,2);
  assert.equal(region.$plants,4);assert.equal(region.$land,1);
  assert.ok(listed.every(q=>q.$active&&q.$valid&&q.$price>0));
  assert.ok(x.$History.some(n=>n.$id===region.$indexid&&n.$market===x.$MachineBoard&&n.$text.includes('零号节点')));
  moveMoney(w,'deposit',5000000);
  for(const s of listed){
    w.cmd('select',s.$id);
    const q=w.packet().$items[s.$id-1];
    if(q.$network){
      assert.ok(q.$ask==null&&q.$stock==null);assert.match(q.$detail,/矿石 820\/1000，硅 800\/1000/);
      assert.ok(q.$valuation.$fair>0);assert.equal(q.$valuation.$base,q.$valuation.$fair);
    }
    w.trade('buy',{$qty:1});assert.equal(s.$qty,1);w.trade('sell',{$qty:1});
    w.trade('short',{$qty:2,$lev:5});assert.equal(x.$Positions[0].$symbol,s.$id);
    w.trade('close',{$ticket:x.$Positions[0].$ticket});assert.equal(x.$Positions.length,0);
  }
  const grid=listed[0];assert.equal(grid.$front,0);assert.equal(grid.$lastN,3);
  assert.equal(w.book()[18].$price,Math.trunc((1800*9+1511*3)/12));
  assert.ok(!w.book().some(q=>q.$kind===4&&['ore','silicon'].includes(q.$ware?.id)));
  assert.deepEqual(w.world.transfers,[-5000000]);
});
test('XEN mineral disruption, shipbuilding, expansion, damage, and no repeated territory shock',()=>{
  const make=()=>makeWorld(null,false,222,machineFixture);
  const w=make(),z=w.world.machine,x=w.x;
  const by=(w,c)=>w.book().find(s=>s.$code==='XEN-'+c);
  const yard=by(w,'K'),supply=by(w,'S'),ix=by(w,'IX'),fx=by(w,'CR'),grid=by(w,'07');
  const before=[yard,supply,ix,fx,grid].map(s=>s.$price);
  z.yard.cargo.ore.count=40;z.yard.cargo.silicon.count=55;w.step();
  assert.ok(yard.$price<before[0]&&supply.$price<before[1]&&ix.$price<before[2]&&fx.$price<before[3]);
  assert.ok(supply.$drivers.$supply<yard.$drivers.$supply&&yard.$drivers.$supply<0);
  assert.ok(x.$History.some(n=>n.$id===supply.$id&&n.$text.includes('矿石 40/1000')));
  w.step();assert.equal(supply.$drivers.$supply,0);
  z.yard.cargo.ore.count=950;z.yard.cargo.silicon.count=950;
  z.yard.builds.inprogress=[{isshipbuild:true,iscancelled:false,faction:w.faction.xenon}];w.step();
  assert.ok(yard.$drivers.$fleet>0&&supply.$drivers.$supply>0);
  z.yard.hullpercentage=28;w.step();assert.equal(yard.$stress,2);assert.ok(yard.$delta<=0);
  const victory=make(),control=make();
  victory.world.sectors[4].owner=victory.faction.xenon;
  victory.step();control.step();
  for(const k of ['K','S','IX','CR'])assert.ok(by(victory,k).$price>by(control,k).$price,k);
  assert.ok(victory.x.$History.some(n=>n.$id===by(victory,'IX').$id&&n.$text.includes('战线热度')));
  victory.step();assert.equal(by(victory,'K').$drivers.$territory,0);
  assert.equal(victory.x.$History.filter(n=>n.$text.includes('战线热度')).length,1);
  const killed=make(),ship=killed.world.machine.ships[0];
  killed.runCue('HullLoss',{object:ship,param2:'hitbybullet'});ship.isoperational=false;killed.step(3);
  assert.ok(by(killed,'S').$drivers.$attack<0);
});
test('XEN changing or missing inventory targets do not count as a shipment or a shortage',()=>{
  const w=makeWorld(null,false,222,machineFixture),cargo=w.world.machine.yard.cargo;
  const supply=w.book().find(s=>s.$code==='XEN-S'),yard=w.book().find(s=>s.$code==='XEN-K');
  const initial=supply.$delivery;
  for(const [ore,silicon,mask] of [[1000,0,1],[0,1000,2],[0,0,0],[1000,1000,3]]){
    cargo.ore.target=ore;cargo.silicon.target=silicon;
    cargo.ore.count=90;cargo.silicon.count=980;w.step();
    assert.equal(supply.$lastNode.$mix,mask);
    assert.equal(supply.$drivers.$supply,0);assert.equal(yard.$drivers.$supply,0);
    assert.equal(supply.$delivery,initial);
  }
  cargo.silicon.count=280;w.step();
  assert.ok(supply.$delivery<initial&&supply.$drivers.$supply<0&&yard.$drivers.$supply<0);
});
test('1.14 migration appends XEN once and keeps every existing symbol, basis, frozen order and diplomacy baseline',()=>{
  const w=makeWorld(),x=w.x;
  moveMoney(w,'deposit',5000000);
  w.trade('long',{$qty:3,$lev:2});w.trade('bid',{$qty:1,$limit:1000});
  // Reconstruct a pre-enrollment book. Keep live order and position objects.
  x.$Book=x.$Book.filter(q=>q.$country!==x.$MachineBoard);
  x.$Stocks=x.$Stocks.filter(id=>id<=x.$Book.length);
  x.$Factions.pop();x.$Regions.pop();x.$Codes.pop();x.$Offsets.pop();
  delete x.$MachineBoard;x.$PricedThrough=x.$Book.length;
  const original=x.$Book.map(q=>[q.$id,q.$code,q.$name,q.$price]);
  const held=[x.$Cash,x.$Frozen,x.$Positions[0].$basis,x.$Book[0].$limit];
  w.faction.argon.ishostileto.xenon=true;w.faction.argon.relationto.xenon=-1;
  w.cmd('open');w.cmd('open');w.runCue('Targets');
  assert.equal(x.$Book.length,original.length+5);
  assert.deepEqual(x.$Book.slice(0,original.length).map(q=>[q.$id,q.$code,q.$name,q.$price]),original);
  assert.deepEqual([x.$Cash,x.$Frozen,x.$Positions[0].$basis,x.$Book[0].$limit],held);
  assert.equal(x.$Codes.filter(code=>code==='XEN').length,1);
  w.step();assert.equal(x.$Regions[0].$outbreak,0);assert.equal(x.$Regions[0].$rel,0);
});
test('watched capital and freighter kills, removal, completed hulls, missing denominator and trailing-hour rolloff',()=>{
  const w=makeWorld(null,false,111,c=>{c.Exchange.$NewsLag=0;vessel(c,'argon','ship1');vessel(c,'argon','ship2','mine','m',90000000);vessel(c,'argon','ship3','trade');vessel(c,'teladi','ship4')});
  const x=w.x,r=x.$Regions[0],[a,b,c]=w.world.ships;
  assert.equal(x.$HullWatch.size,4);assert.equal(x.$YardWatch.size,3);assert.ok(x.$HullWatch.has(b));
  assert.equal(r.$warCount,1);assert.equal(r.$tradeCount,2);assert.equal(r.$replacement,-1);
  a.docked=true;a.dock={};w.step();assert.equal(r.$shipCount,0);assert.equal(r.$strengthFleet,1);assert.equal(r.$warLost,0);
  w.runCue('HullLoss',{object:c,param2:'removed'});assert.equal(r.$tradeLost,0);
  w.runCue('HullLoss',{object:a,param2:'hitbybullet'});w.runCue('HullLoss',{object:b,param2:'lowattentionattack'});
  w.runCue('HullLoss',{object:b,param2:'lowattentionattack'});
  a.isoperational=b.isoperational=false;w.step();
  assert.equal(r.$warLost,1);assert.equal(r.$tradeLost,1);assert.equal(r.$replacement,-1);assert.equal(r.$killedValue,590000000);
  const ship=vessel(w,'argon','ship5','fight','xl',1000000000);
  const made=cancel=>w.runCue('Commission',{object:w.world.yards[0],param3:{buildobject:ship,isshipbuild:true,iscancelled:cancel}});
  made(true);assert.equal(r.$deliveries,0);made(false);w.step();
  assert.ok(x.$HullWatch.has(ship));assert.equal(r.$deliveries,1);assert.equal(r.$replacement,.59);
  fastForward(w,58);assert.equal(r.$killedValue,0);assert.equal(r.$builtValue,1000000000);
  w.step();assert.equal(r.$replacement,-1);assert.equal(r.$losses.length,0);
});
test('the same hit reaches the public at +3, only live sensors see the early note, no double pricing',()=>{
  const near=makeWorld(),far=makeWorld(),a=near.book()[0],q=far.book()[0],ref=a.$price;
  a.$hq.isinliveview=true;q.$hq.isinliveview=false;
  a.$hq.hullpercentage=q.$hq.hullpercentage=25;
  for(let i=1;i<=3;i++){
    near.step();far.step();assert.equal(a.$price,ref);assert.equal(q.$price,ref);
    assert.equal(a.$stress,0);assert.equal(q.$stress,0);assert.match(a.$hqline,/100\/100/);
    assert.equal(a.$valuation.$fair,q.$valuation.$fair);
  }
  const early=near.x.$History.filter(z=>z.$source==='雷达直报');
  assert.equal(early.length,1);assert.equal(early[0].$minute,1);
  assert.ok(!far.x.$History.some(z=>z.$source==='雷达直报'));
  near.step();far.step();
  assert.ok(a.$price<ref);assert.equal(q.$price,a.$price);
  assert.equal(a.$stress,2);assert.match(a.$hqline,/25\/100/);
  const late=far.x.$History.find(z=>z.$source==='上市核验');
  assert.equal(late.$event,'damage');
  assert.equal(late.$minute,4);assert.equal(late.$asof,1);assert.equal(late.$key,early[0].$key);
  near.step(5);assert.equal(near.x.$History.filter(z=>z.$key===late.$key).length,2);
});
test('a hostile capital is reported once per front. A passing neutral never counts as a blockade',()=>{
  const w=makeWorld(null,false,111,c=>{c.faction.argon.ishostileto.teladi=true;vessel(c,'teladi','tel-1')});
  const ship=w.world.ships[0],s=w.book()[0],p=s.$price;
  vessel(w,'paranid','par-1','fight','l',500000,s.$hq.sector);
  w.step();assert.equal(s.$exposure,0);
  ship.sector=s.$hq.sector;ship.isinliveview=true;
  w.step(3);assert.equal(s.$exposure,0);assert.equal(s.$price,p);
  assert.equal(w.x.$History.filter(n=>n.$source==='雷达直报').length,1);
  w.step();assert.equal(s.$exposure,3);assert.ok(s.$price<p);
  assert.equal(w.x.$History.filter(n=>n.$source==='星区通讯').length,1);
  ship.sector=w.world.sectors[1];w.step(4);assert.equal(s.$exposure,0);
});
test('navies do not lose value just for docking. Both single-sided claims precede the audited tally',()=>{
  const w=makeWorld(null,false,111,c=>{vessel(c,'argon','ship-a');vessel(c,'teladi','ship-b')});
  const [a,b]=w.world.ships, x=w.x,fx=w.book()[14].$price;
  a.dock={};w.step(4);assert.equal(w.book()[14].$price,fx);a.dock=null;
  const drop=(object,param)=>{w.runCue('HullLoss',{object,param,param2:'hitbybullet'});object.isoperational=false};
  drop(a,b);drop(b,a);w.step();
  assert.equal(x.$History.filter(m=>m.$source.includes('单方战报')).length,2);
  assert.ok(x.$Regions.slice(0,2).every(r=>r.$warLost===0));
  w.step(2);assert.equal(x.$History.filter(m=>m.$source==='战损核验').length,2);
  assert.ok(x.$Regions.slice(0,2).every(r=>r.$warLost===1&&r.$burn>0));
  w.step(5);assert.equal(x.$History.filter(m=>m.$source==='战损核验').length,2);
});
test('station inspector distinguishes physical flows, purchase offers, target stocks and habitation',()=>{
  const w=benchmark(),x=w.x,h=w.book()[0],a=h.$hq,y=w.world.yards[0],q=w.ware.hullparts;
  a.workforce={amount:380,capacity:600,optimal:500,bonus:.17,races:[{id:'argon',name:'Argon'}],argon:{amount:380,capacity:600}};
  const req=(amount,unitprice)=>({ware:q,amount,unitprice});
  y.resources.list=[q];y.cargo[q.id]={count:286,target:1250};
  y.buyOffers=[req(500,21000),req(150,21500)];
  a.sellOffers=[req(45,20100),req(34,21100)];
  const delivery=(buyer,seller,n)=>w.runCue('Delivery',{param:{buyer,seller,ware:q,transferredamount:n+5,unitprice:21000},param2:{transferredamount:n,unitprice:21000}});
  const carrier={id:'cargo-ship',trueowner:w.faction.teladi};
  delivery(carrier,a,23);delivery(carrier,a,36);delivery(y,carrier,12);
  w.step();
  assert.equal(h.$sold,59);assert.equal(h.$bought,0);
  assert.equal(h.$staff,380);assert.equal(h.$ideal,500);
  assert.equal(x.$Regions[0].$flow,(59-12)*21000);
  assert.equal(h.$yardInput.$stored,286);assert.equal(h.$yardInput.$target,1250);
  assert.equal(h.$yardInput.$requested,650);assert.equal(h.$yardInput.$received,12);
  w.cmd('scope',1);let u=w.packet().$survey;
  assert.equal(u.$span,1);assert.equal(u.$code,a.idcode);assert.equal(u.$workers,380);
  assert.equal(u.$crew[0].$n,380);assert.equal(u.$rows[0].$quote.$ask,79);assert.equal(u.$rows[0].$quote.$ap,20100);
  assert.equal(u.$rows[0].$trade.$sold,59);assert.equal(w.player.entity.$X4M_Area,a.sector);
  w.cmd('scope',2);u=w.packet().$survey;const row=u.$rows[0];
  assert.equal(row.$trade.$bought,12);assert.equal(row.$count,286);assert.equal(row.$quote.$bid,650);assert.equal(row.$quote.$bp,21500);
  assert.ok(!JSON.stringify(u).includes('trueowner'));
  w.step();assert.equal(h.$sold,0);assert.equal(h.$yardInput.$received,0);
  assert.equal(w.packet().$survey.$rows[0].$trade,null);
  a.isknown=false;w.cmd('scope',3);w.cmd('place',200);u=w.packet().$survey;
  assert.ok(u.$count>3&&u.$number===u.$count);assert.notEqual(u.$code,a.idcode);
  w.cmd('scope',0);assert.equal(w.packet().$survey,undefined);assert.equal(w.player.entity.$X4M_Area,undefined);
});
test('queue and stock reports require evidence, suppress repetitions and allow a more severe grade',()=>{
  const w=benchmark(),s=w.book()[0],yard=w.world.yards[0];
  const messages=source=>w.x.$History.filter(h=>h.$source===source);
  const queue=n=>yard.builds.queued=Array.from({length:n},()=>({isshipbuild:true,iscancelled:false}));
  for(const a of s.$sites)a.cargo.hullparts.target=5000;
  queue(14);w.step();assert.equal(messages('船厂采购').length,0);
  queue(15);w.step();assert.equal(messages('船厂采购').length,1);
  queue(0);w.step();queue(16);w.step();assert.equal(messages('船厂采购').length,1);
  queue(25);w.step(5);assert.equal(messages('船厂采购').length,2);
  assert.equal(messages('产业监测').length,0);
  w.step();let stories=messages('产业监测');
  assert.equal(stories.length,1);assert.equal(stories[0].$asof,1);
  for(const a of s.$sites)a.cargo.hullparts.count=210;
  w.step(3);assert.equal(messages('产业监测').length,2);
  for(const a of s.$sites)delete a.cargo.hullparts.target;
  w.step(25);assert.equal(s.$ratio,-1);
  assert.equal(messages('产业监测').length,2);assert.equal(messages('船厂采购').length,2);
});
test('cease and reopen cycles are discounted while a real loss remains on the books',()=>{
  const w=makeWorld(null,false,111,c=>{c.Exchange.$NewsLag=0;vessel(c,'argon','ship1')});
  const r=w.x.$Regions[0],a=w.faction.argon,t=w.faction.teladi;
  const conflict=hostile=>{
    a.ishostileto.teladi=t.ishostileto.argon=hostile;
    a.relationto.teladi=t.relationto.argon=hostile?-1:0;w.step();
  };
  conflict(true);const first=r.$surprise;assert.ok(first>0);
  w.step(2);assert.equal(r.$surprise,0);conflict(false);conflict(true);
  assert.ok(r.$surprise>=0&&r.$surprise<first*.25);
  const object=w.world.ships[0];object.isoperational=false;
  w.runCue('HullLoss',{object,param:{trueowner:t},param2:'hitbybullet'});w.step();
  assert.equal(r.$warLost,1);assert.equal(r.$killedValue,500000000);
  conflict(false);assert.equal(r.$warLost,1);
});
test('venue transfer keeps stable IDs, basis, price limits, order locks and physical site identity',()=>{
  const w=benchmark(),x=w.x,h=w.book()[0],site=h.$hq;
  const area=site.sector,owner=site.trueowner;
  w.trade('long',{$qty:30,$lev:2});w.trade('bid',{$qty:20,$limit:7123});
  const initial=[h.$id,h.$shares,h.$ref,h.$bottom,h.$ceiling,h.$limit,x.$Positions[0].$basis,x.$Positions[0].$ticket,x.$Frozen];
  area.iscontested=true;area.owner=w.faction.teladi;w.step(4);
  assert.equal(h.$venue,1);assert.equal(h.$stable,0);
  area.iscontested=false;w.step(4);assert.equal(h.$stable,0);assert.equal(h.$venue,1);
  assert.equal(h.$code,'ARG-11');assert.equal(h.$offshore,3);
  assert.equal(site.trueowner,owner);
  site.trueowner=w.faction.teladi;w.step(2);assert.equal(h.$stable,2);assert.equal(h.$venue,1);
  w.step();assert.equal(h.$venue,2);assert.equal(h.$code,'TEL-ARG-11');
  assert.deepEqual([h.$id,h.$shares,h.$ref,h.$bottom,h.$ceiling,h.$limit,x.$Positions[0].$basis,x.$Positions[0].$ticket,x.$Frozen],initial);
  site.trueowner=w.faction.teladi;w.runCue('Targets');w.step();
  assert.equal(w.book().filter(q=>q.$sites?.includes(site)).length,1);
  assert.ok(h.$sites.includes(site));assert.equal(h.$ownerName,'teladi');
  area.owner=w.faction.xenon;w.step(4);assert.equal(h.$venue,2);assert.equal(h.$code,'TEL-ARG-11');
  assert.equal(site.trueowner,w.faction.teladi);assert.equal(h.$id,initial[0]);
  area.owner=owner;site.trueowner=owner;w.step(3);assert.equal(h.$venue,1);assert.equal(h.$code,'ARG-11');
  assert.equal(x.$Positions.length,1);assert.equal(h.$limit,7123);
  w.trade('cancel');w.trade('close',{$ticket:x.$Positions[0].$ticket});assert.equal(x.$Positions.length,0);
});
test('a locked direction rejects fresh orders and additions; closing an existing position still works',()=>{
  for(const [op,dir] of [['long',1],['short',-1]]){
    const w=benchmark(),s=w.book()[0];w.trade(op,{$qty:40,$lev:3});
    s.$band=dir;
    const p=w.x.$Positions[0],cash=w.x.$Cash;
    w.trade(op,{$qty:30,$lev:5});assert.equal(w.x.$Positions.length,1);assert.match(w.x.$Message,/封板/);
    w.trade('increase',{$qty:10,$ticket:p.$ticket});assert.equal(w.x.$Cash,cash);assert.equal(p.$qty,40);
    w.trade('close',{$ticket:p.$ticket});assert.equal(w.x.$Positions.length,0);
  }
});
test('same balance, different history: mature capital survives withdrawal, flash deposits and repeated UI refreshes do not count',()=>{
  const old=benchmark(),fresh=benchmark(),b=old.x.$Bank;
  assert.equal(b.$limit,5000000);
  moveMoney(old,'deposit',300000000);
  old.step(14);
  for(let k=0;k<5;k++)old.cmd('open');
  assert.equal(b.$limit,5000000);assert.equal(b.$profile.$high,10000000);
  old.step();assert.equal(b.$profile.$high,310000000);
  assert.equal(b.$limit,155000000);
  moveMoney(old,'withdraw',300000000);
  assert.equal(old.x.$Cash,fresh.x.$Cash);
  assert.equal(b.$profile.$base,190000000);assert.equal(b.$limit,95000000);
  assert.equal(fresh.x.$Bank.$limit,5000000);
  for(let j=0;j<3;j++){moveMoney(fresh,'deposit',300000000);fresh.step();moveMoney(fresh,'withdraw',300000000);fresh.step()}
  assert.equal(fresh.x.$Bank.$limit,5000000);
  assert.equal(fresh.x.$Bank.$profile.$turnover,0);
  const after=JSON.stringify(old.x.$CreditFile);
  old.cmd('leave');old.cmd('open');old.runCue('SampleCredit');
  assert.equal(JSON.stringify(old.x.$CreditFile),after);
  old.step(16);assert.equal(b.$limit,95000000);
  assert.equal(old.x.$CreditFile.$window.length,15);
});
test('100x contracts only contribute own paid principal once, never notional, extra collateral, borrowed money or short-lived churn',()=>{
  const w=benchmark(),b=w.x.$Bank;
  w.trade('long',{$qty:1000,$lev:100});
  w.step(4);assert.equal(b.$profile.$turnover,0);
  w.trade('fund',{$ticket:1,$amount:1800000});w.step();
  assert.equal(b.$profile.$turnover,100000);assert.equal(b.$profile.$tickets,1);
  assert.equal(b.$profile.$tradePlus,6000);
  w.step(5);assert.equal(b.$profile.$turnover,100000);
  w.trade('increase',{$qty:500,$ticket:1});w.step(5);
  assert.equal(b.$profile.$turnover,150000);assert.equal(b.$profile.$tickets,1);
  w.trade('reduce',{$qty:500,$ticket:1});w.step(5);
  w.trade('increase',{$qty:500,$ticket:1});w.step(5);
  assert.equal(b.$profile.$turnover,150000);
  w.trade('close',{$ticket:1});w.step();assert.equal(Object.keys(w.x.$CreditFile.$lots).length,0);
  w.trade('buy',{$qty:100});w.trade('close',{$ticket:2});w.step(6);assert.equal(b.$profile.$turnover,150000);
  w.trade('loan',{$amount:1000000,$term:2});w.trade('buy',{$qty:200});w.step(7);
  assert.equal(b.$profile.$turnover,150000);assert.equal(b.$available,0);
});
test('real trading history improves the personal grade without counting the same ticket twice',()=>{
  const w=benchmark(),b=w.x.$Bank;w.step(15);
  for(let i=1;i<=3;i++){
    w.trade('buy',{$qty:500});w.step(5);w.trade('close',{$ticket:i});
  }
  assert.equal(b.$profile.$turnover,15000000);assert.equal(b.$profile.$tickets,3);
  assert.equal(b.$grade,'AAA+');assert.ok(b.$limit>5700000);
  const cap=b.$limit;w.x.$Fills.length=0;w.cmd('leave');w.cmd('open');
  assert.equal(b.$limit,cap);assert.equal(b.$profile.$turnover,15000000);
});
test('good payments raise credit, overdue balances disqualify a loan, instant recycling and tiny debts do not earn it',()=>{
  const w=benchmark(),b=w.x.$Bank;w.step(15);
  w.trade('loan',{$amount:2000000,$term:2});assert.equal(b.$available,0);
  w.step(30);w.trade('repay');
  assert.equal(b.$profile.$repaid,2000000);assert.equal(b.$profile.$good,1);
  assert.equal(b.$grade,'AAA+');assert.equal(b.$limit,5711200);
  w.trade('loan',{$amount:2000000,$term:2});w.x.$Cash=0;fastForward(w,120);
  assert.equal(b.$score,75);assert.equal(b.$available,0);assert.equal(b.$misses,1);
  assert.ok(b.$limit<5711200);
  w.x.$Cash=w.x.$Debt+10000000;w.step();
  assert.equal(b.$cured,1);assert.equal(b.$profile.$good,1);
  w.trade('loan',{$amount:2000000,$term:2});w.trade('repay');
  assert.equal(b.$profile.$good,1);assert.equal(b.$score,75);
  w.trade('loan',{$amount:100,$term:2});fastForward(w,30);w.trade('repay');
  assert.equal(b.$profile.$good,1);assert.equal(b.$score,75);
  w.trade('loan',{$amount:1000000,$term:2});fastForward(w,120);
  assert.equal(b.$profile.$good,2);assert.equal(b.$score,79);assert.equal(b.$profile.$repaid,3000000);
  assert.equal(w.world.transfers.length,0);
});
test('large history-backed loans clear the former caps and check the personal ceiling and cents on confirmation',()=>{
  const w=benchmark(),x=w.x,b=x.$Bank;w.player.money=9000000000;
  for(let i=0;i<6;i++)moveMoney(w,'deposit',1000000000);
  w.step(15);assert.equal(b.$limit,3005000000);
  const initial=x.$Cash;
  deniedLoan(w,{$term:2,$amount:b.$limit+100},/超过当前可借额度/);
  w.request('loan',{$term:2,$amount:214748364800});assert.equal(x.$Pending,'');
  w.request('deposit',{$amount:1000000100});assert.equal(x.$Pending,'deposit');
  w.cmd('dismiss');assert.equal(x.$Pending,'');assert.equal(x.$Cash,initial);
  w.trade('loan',{$term:2,$amount:3005000000});
  assert.equal(x.$Debt,3065100000);assert.equal(x.$Cash,initial+3005000000);
  fastForward(w,120);assert.equal(x.$Debt,0);assert.equal(x.$Cash,initial-60100000);
  assert.equal(b.$profile.$repaid,3005000000);assert.equal(w.world.transfers.length,6);
});
test('skipped clocks, public issue proceeds and uncrystallised P&L cannot manufacture a credit history',()=>{
  const w=benchmark(),x=w.x,b=x.$Bank;
  moveMoney(w,'deposit',500000000);fastForward(w,120);
  assert.equal(b.$profile.$observed,1);assert.equal(b.$profile.$high,0);
  assert.equal(b.$limit,5000000);
  moveMoney(w,'withdraw',500000000);w.step(15);
  assert.equal(b.$profile.$high,10000000);
  x.$Wallet.$public=30000000;x.$Cash+=30000000;w.step(15);
  assert.equal(b.$profile.$high,10000000);
  x.$NAV+=76000000;x.$Float=76000000;w.runCue('CreditTerms');
  assert.equal(b.$profile.$now,10000000);
  assert.equal(b.$limit,5000000);assert.equal(x.$CreditFile.$window.length,15);
});
test('loan calculator, exact-cent rounding, terms and automatic settlement without player money',()=>{
  for(const [term,rate] of [[2,200],[4,360],[8,640],[10,750]]){
    const w=priorAccount(),x=w.x,bank=x.$Bank,amount=1278900;
    const fee=Math.ceil(amount*rate/10000);
    w.trade('loan',{$amount:amount,$term:term});
    assert.equal(bank.$bp,rate);assert.equal(bank.$interest,fee);
    assert.equal(x.$Due,60*term);assert.equal(x.$Cash,10000000+amount);
    assert.equal(x.$Debt,amount+fee);
    deniedLoan(w,{$amount:100,$term:2},/未结清/);assert.equal(x.$Debt,amount+fee);
    fastForward(w,60*term-15);assert.ok(bank.$warned&&x.$Debt>0);
    fastForward(w,15);assert.equal(x.$Debt,0);assert.equal(x.$Cash,10000000-fee);
    assert.equal(bank.$settled,1);assert.equal(bank.$misses,0);
    assert.equal(bank.$score,100);assert.equal(w.world.transfers.length,0);
  }
});
test('invalid or over-limit borrowing rejected, partial early payment preserves total interest',()=>{
  const w=priorAccount(),x=w.x;
  for(const q of [{},{$term:2},{$amount:1000},{$amount:10,$term:2},{$amount:12345,$term:2},{$amount:1000,$term:'2'},{$amount:1e9+1,$term:2},{$amount:10,$term:9}]){
    w.request('loan',q);assert.equal(x.$Pending,'');assert.equal(x.$Debt,0);
  }
  deniedLoan(w,{$amount:5000100,$term:4},/超过当前可借额度/);
  w.trade('loan',{$amount:5000000,$term:2});
  x.$Cash=174201;w.trade('repay');assert.equal(x.$Cash,0);assert.equal(x.$Debt,5100000-174201);
  assert.equal(x.$Bank.$score,100);assert.equal(x.$Bank.$misses,0);
  x.$Cash=x.$Debt;w.trade('repay');assert.equal(x.$Debt,0);assert.equal(x.$Bank.$settled,1);
});
test('short automatic debit, retries, non-compounding fee, downgrade, credit and IPO recovery',()=>{
  const w=priorAccount(),x=w.x,b=x.$Bank,wallet=w.player.money;
  w.trade('loan',{$amount:2000000,$term:2});
  x.$Cash=40000;fastForward(w,120);
  assert.equal(x.$Cash,0);assert.equal(x.$Debt,2020000);assert.equal(b.$score,75);
  assert.equal(b.$grade,'AA');assert.equal(b.$extra,75);assert.equal(b.$misses,1);
  assert.equal(b.$fees,20000);assert.equal(b.$lateDue,20000);assert.equal(b.$failures,1);
  assert.equal(w.packet().$wallet.$available,0);
  w.trade('buy',{$qty:1});assert.equal(x.$Positions.length,0);
  fastForward(w,59);assert.equal(b.$failures,2);assert.equal(b.$fees,20000);assert.equal(b.$score,75);
  fastForward(w,1);assert.equal(b.$fees,30000);assert.equal(b.$score,73);
  assert.equal(x.$Debt,2030000);assert.equal(b.$grade,'A');assert.equal(b.$misses,1);
  x.$Cash=17000;w.step();assert.equal(b.$lateDue,13000);assert.equal(x.$Debt,2013000);
  x.$Cash=x.$Debt+10000000;w.step();assert.equal(x.$Debt,0);assert.equal(b.$cured,1);
  assert.equal(b.$limit,2500000);assert.equal(x.$Cash,10000000);
  x.$Streak=100;w.trade('issue');assert.equal(x.$Apply,-1);
  deniedLoan(w,{$amount:2600000,$term:2},/超过当前可借额度/);
  w.trade('loan',{$amount:1000000,$term:2});assert.equal(x.$Debt,1040000);
  w.trade('repay');fastForward(w,59);assert.equal(b.$score,73);
  fastForward(w,1);assert.equal(b.$score,75);assert.equal(b.$grade,'AA');
  fastForward(w,8*60);assert.equal(b.$score,91);assert.equal(b.$grade,'AAA');
  x.$Streak=100;w.trade('issue');assert.ok(x.$Apply>=0);
  fastForward(w,10*60);assert.equal(b.$score,100);assert.equal(b.$recoverAt,-1);
  assert.equal(w.player.money,wallet);assert.equal(w.world.transfers.length,0);
});
test('frozen funds count as a failed debit, long arrears cap, history and deposit recovery',()=>{
  const w=benchmark(),x=w.x,b=x.$Bank;
  w.trade('loan',{$amount:2000000,$term:2});
  w.trade('bid',{$qty:1200,$limit:9900});assert.ok(x.$Cash<x.$Debt&&x.$Frozen>x.$Debt);
  fastForward(w,120);const due=x.$Debt-b.$lateDue;
  assert.ok(b.$misses===1&&x.$Cash===0&&b.$fees>0);
  fastForward(w,100*60);
  assert.equal(b.$score,0);assert.equal(b.$grade,'C');assert.equal(b.$limit,0);
  assert.equal(b.$fees,Math.ceil(due/5));assert.equal(x.$Debt,due+b.$fees);
  assert.equal(w.world.transfers.length,0);
  const required=x.$Debt;
  moveMoney(w,'deposit',required);
  assert.equal(x.$Cash,required);assert.equal(x.$Debt,required);
  w.step();assert.equal(x.$Cash,0);assert.equal(x.$Debt,0);assert.equal(b.$misses,1);
  assert.deepEqual(w.world.transfers,[-required]);
  w.trade('cancel');fastForward(w,50*60);assert.equal(b.$score,100);
});
test('legacy debt retains its due date and amount without charging retroactive fees',()=>{
  const w=priorAccount(),x=w.x;delete x.$Bank;delete x.$Wallet;
  x.$Debt=44444;x.$Due=73;x.$Cash=0;
  w.cmd('open');assert.ok(x.$Bank.$legacy);assert.equal(x.$Debt,44444);assert.equal(x.$Due,73);
  fastForward(w,1000);assert.equal(x.$Bank.$fees,445);assert.equal(x.$Bank.$misses,1);
  w.cmd('open');w.cmd('open');assert.equal(x.$Bank.$fees,445);
});
test('new 1.14 account: zero grant, no credit before funding and no hidden barrier to withdrawing profit',()=>{
  const raw=readFileSync(target,'utf8');
  for(const zeroEqualsNull of [true,false]){
    const w=createSandbox(raw,assert,{zeroEqualsNull}).makeWorld();
    const x=w.x,start=w.player.money;
    assert.equal(x.$SelfFunded,true);
    const checkEmpty=()=>{
      const p=w.packet();
      for(const n of [p.$nav,p.$personal,p.$cash,p.$wallet.$opening,p.$wallet.$gift,p.$wallet.$available,
        p.$bank.$available,p.$bank.$profile.$now,p.$bank.$profile.$base])assert.equal(n,0);
      assert.equal(w.player.money,start);assert.deepEqual(w.world.transfers,[]);
    };
    checkEmpty();
    w.trade('buy',{$qty:1});w.trade('long',{$qty:1,$lev:5});
    deniedLoan(w,{$amount:100,$term:2},/尚无可借额度/);moveMoney(w,'withdraw',1);
    assert.equal(x.$Positions.length,0);assert.equal(x.$Debt,0);
    w.cmd('leave');w.step();w.cmd('open');checkEmpty();
    moveMoney(w,'deposit',350001);
    assert.equal(x.$Bank.$limit,175000);
    assert.equal(x.$Wallet.$available,350001);
    w.trade('buy',{$qty:2});
    assert.equal(x.$Positions.length,1);
    w.book()[0].$price+=1000;w.cmd('open');
    assert.equal(x.$Float,2000);assert.equal(x.$Wallet.$available,x.$Cash);
    w.trade('sell',{$qty:2});
    const after=x.$Cash,gain=after-350001;
    assert.ok(gain>0&&after<10000000);
    assert.equal(x.$Wallet.$available,after);
    moveMoney(w,'withdraw',after);
    assert.equal(w.player.money,start+gain);assert.equal(x.$Cash,0);
    assert.equal(x.$Wallet.$withdrawn-x.$Wallet.$deposited,gain);
    assert.equal(x.$Wallet.$gift,0);assert.equal(x.$Wallet.$available,0);
    w.step(15);w.cmd('leave');w.cmd('open');
    assert.equal(x.$Bank.$limit,0);assert.equal(x.$Cash,0);
  }
});
test('1.14 cannot cash out borrowed funds, and the legacy threshold survives with a spent grant',()=>{
  const w=makeWorld();
  moveMoney(w,'deposit',500000);
  w.trade('loan',{$amount:200000,$term:2});
  assert.equal(w.x.$Cash,700000);assert.equal(w.x.$Debt,204000);
  assert.equal(w.x.$Wallet.$available,496000);
  moveMoney(w,'withdraw',496001);assert.equal(w.x.$Cash,700000);
  moveMoney(w,'withdraw',496000);assert.equal(w.x.$Cash,204000);
  assert.equal(w.x.$Wallet.$available,0);
  const old=priorAccount();
  old.x.$Cash=0;old.cmd('open');assert.equal(old.x.$Wallet.$gift,0);
  old.cmd('leave');old.cmd('open');assert.equal(old.x.$Wallet.$opening,10000000);
  moveMoney(old,'deposit',100);
  assert.equal(old.x.$Cash,100);assert.equal(old.x.$Wallet.$available,100);
  assert.equal(old.x.$Wallet.$gift,0);
});
test('legacy wallet boundary: start-up grant locked, screenshot earnings, deposits and exact balances',()=>{
  const w=priorAccount(),x=w.x,b=w.player.money;
  assert.equal(w.packet().$wallet.$available,0);
  moveMoney(w,'withdraw',100);assert.equal(w.world.transfers.length,0);
  x.$Cash=13779897;w.cmd('open');assert.equal(w.packet().$wallet.$available,3779897);
  moveMoney(w,'withdraw',3779897);assert.equal(w.player.money,b+3779897);
  assert.equal(x.$Cash,10000000);assert.equal(w.packet().$wallet.$available,0);
  moveMoney(w,'deposit',7654321);assert.equal(x.$Cash,17654321);
  assert.equal(w.packet().$wallet.$available,7654321);
  moveMoney(w,'withdraw',7654321);assert.equal(w.player.money,b+3779897);
  assert.equal(x.$Wallet.$history.length,3);
  x.$Cash=7000000;w.cmd('open');moveMoney(w,'deposit',100000);
  assert.equal(w.packet().$wallet.$available,100000);
  moveMoney(w,'withdraw',100000);assert.equal(x.$Cash,7000000);
});
test('wallet readback: both directions reconcile the 1.13 screenshot even without a usable transfer result',()=>{
  const w=priorAccount(),x=w.x,amount=392851699;
  const initial=1203554800,stock=402851699;
  w.player.money=initial;x.$Cash=stock;w.cmd('open');
  assert.equal(w.packet().$wallet.$available,amount);
  for(const result of [0,null,1,amount+1]){
    w.world.transferResult=result;
    const count=x.$Wallet.$history.length;
    let snap=moveMoney(w,'withdraw',amount);
    assert.equal(w.player.money,1596406499);
    assert.equal(snap.$cash,10000000);
    assert.equal(snap.$nav,10000000);
    assert.equal(snap.$wallet.$available,0);
    assert.equal(snap.$wallet.$history.length,count+1);
    assert.equal(snap.$wallet.$history.at(-1).$amount,amount);
    assert.equal(snap.$wallet.$balance,w.player.money);
    assert.equal(snap.$cash+w.player.money,stock+initial);
    w.request('confirm',{$confirmop:'withdraw',$confirmamount:amount});
    assert.equal(w.player.money,1596406499);
    w.cmd('leave');w.cmd('open');
    snap=moveMoney(w,'deposit',amount);
    assert.equal(snap.$cash,stock);assert.equal(snap.$nav,stock);
    assert.equal(snap.$wallet.$balance,initial);
    assert.equal(snap.$wallet.$available,amount);
    assert.equal(snap.$wallet.$history.length,count+2);
    assert.equal(w.player.money,initial);assert.equal(snap.$cash+w.player.money,stock+initial);
  }
  assert.equal(x.$Wallet.$withdrawn,4*amount);
  assert.equal(x.$Wallet.$deposited,4*amount);
  assert.equal(w.world.transfers.length,8);
});
test('large transfers preserve fractional credits, reject conflicting inputs and post whole-credit partial payments',()=>{
  const w=priorAccount(),x=w.x,wire={$wirecr:3928516,$wirect:99};
  const b=w.player.money;
  for(const p of [{$wirecr:1},{$wirect:90},{...wire,$wirect:-1},{...wire,$wirect:100},{...wire,$wirecr:3.5},
    {...wire,$wirect:2.5},{...wire,$wirect:'99'},{...wire,$amount:1},{...wire,$wirecr:10000000},
    {$wirehi:2},{...wire,$wirehi:-1},{...wire,$wirehi:0.5},{...wire,$wirehi:'1'},{...wire,$wirehi:10000000}]){
    w.request('deposit',p);assert.equal(x.$Pending,'');
  }
  x.$Cash=402851699;w.cmd('open');
  w.request('withdraw',wire);assert.equal(x.$Amount,392851699);
  const confirm={$confirmop:'withdraw',...wire};
  w.request('confirm',{...confirm,$wirect:98});assert.equal(x.$Cash,402851699);
  w.request('withdraw',wire);w.request('confirm',{...confirm,$confirmamount:392851699});
  assert.deepEqual(w.world.transfers,[]);
  w.world.transferCap=392851600;w.world.transferResult=0;
  w.request('withdraw',wire);w.request('confirm',confirm);
  assert.equal(x.$Cash,10000099);assert.equal(x.$Wallet.$available,99);
  assert.equal(x.$Wallet.$withdrawn,392851600);assert.equal(w.player.money,b+392851600);
  assert.equal(x.$Wallet.$last.$requested,392851699);assert.equal(x.$Wallet.$last.$amount,392851600);
  assert.match(x.$Message,/部分到账/);
  assert.equal(x.$Cash+w.player.money,402851699+b);
});
test('wallet readback: check exact receipts, stale previews, partial execution and unrelated money',()=>{
  const w=priorAccount(),x=w.x;
  w.player.money=125000000001;w.world.transferResult=0;w.world.transferCap=12345;
  w.request('deposit',{$amount:392851699});
  const revision=x.$Revision;
  w.player.money+=107; // station pays the wallet between preview and confirmation
  w.request('confirm',{$confirmop:'deposit',$confirmamount:392851699});
  let last=x.$Wallet.$last;
  assert.equal(last.$rev,revision);
  assert.equal(last.$before,125000000108);assert.equal(last.$balance,last.$before-12345);
  assert.equal(last.$amount,12345);assert.equal(last.$requested,392851699);
  assert.equal(last.$cashBefore,10000000);assert.equal(last.$cash,10012345);
  assert.equal(x.$Wallet.$deposited,12345);assert.match(x.$Message,/部分到账/);
  w.world.transferCap=1;
  moveMoney(w,'withdraw',12345);assert.equal(x.$Cash,10012344);
  assert.equal(x.$Wallet.$withdrawn,1);assert.equal(x.$Wallet.$last.$amount,1);
  w.world.transferResult=100;w.world.transferCap=0;
  moveMoney(w,'deposit',100);assert.equal(x.$Cash,10012344);
  assert.equal(x.$Wallet.$last.$amount,0);
  assert.equal(x.$Wallet.$history.length,2);
  assert.match(x.$Message,/未检测到钱包变动/);
  for(const offset of [400,-400]){
    w.world.walletOffset=offset;
    moveMoney(w,'withdraw',123);
    assert.equal(x.$Cash,10012344);assert.equal(x.$Wallet.$withdrawn,1);
    assert.equal(x.$Wallet.$last.$unexpected,true);assert.equal(x.$Wallet.$last.$amount,0);
    assert.equal(x.$Wallet.$history.length,2);
  }
  const calls=w.world.transfers.length;
  w.cmd('leave');w.step(2);w.cmd('open');
  assert.equal(w.world.transfers.length,calls);
  assert.equal(x.$Cash,10012344);
});
test('wallet boundary: no paper gains, frozen cash, loan proceeds or newly raised capital',()=>{
  const w=benchmark(),x=w.x;
  w.trade('long',{$lev:10,$qty:200});w.book()[0].$price=12000;w.cmd('open');
  assert.equal(x.$Float,400000);assert.equal(w.packet().$wallet.$available,0);
  w.trade('close',{$ticket:1});assert.equal(w.packet().$wallet.$available,397800);
  w.trade('loan',{$amount:1200000,$term:2});assert.equal(w.packet().$wallet.$available,373800);
  w.trade('repay');moveMoney(w,'withdraw',373800);
  w.step(59);w.trade('issue');w.step();
  assert.ok(x.$Wallet.$public>0);assert.equal(x.$Founder,80);assert.equal(w.packet().$wallet.$available,0);
  moveMoney(w,'deposit',120079);assert.equal(w.packet().$wallet.$available,120079);
  const frozen=benchmark();moveMoney(frozen,'deposit',10000000);
  frozen.trade('bid',{$qty:2000,$limit:9900});
  assert.ok(frozen.x.$Frozen>10000000);assert.equal(frozen.packet().$wallet.$available,frozen.x.$Cash);
});
test('wallet transfers above 10M check available funds, high digits, single-use and partial receipts',()=>{
  const w=makeWorld(),x=w.x,n=1234567890123;
  const wire={$wirehi:1234,$wirecr:5678901,$wirect:23};
  w.player.money=n;w.cmd('open');
  w.request('deposit',wire);assert.equal(x.$Amount,n);
  w.request('confirm',{...wire,$confirmop:'deposit',$wirehi:1233});
  w.request('deposit',wire);w.player.money--;
  w.request('confirm',{...wire,$confirmop:'deposit'});
  assert.deepEqual(w.world.transfers,[]);
  w.player.money=n;
  moveMoney(w,'deposit',n);
  assert.equal(x.$Cash,n);assert.equal(w.player.money,0);
  moveMoney(w,'withdraw',n+1);assert.equal(x.$Cash,n);
  w.world.transferCap=n-1;
  w.request('withdraw',wire);
  for(let i=0;i<2;i++) w.request('confirm',{...wire,$confirmop:'withdraw'});
  assert.equal(x.$Cash,1);assert.equal(w.player.money,n-1);
  assert.deepEqual(w.world.transfers,[-n,n-1]);
  assert.equal(x.$Wallet.$last.$amount,n-1);
  w.request('fund',{$amount:1000000001,$ticket:1});assert.equal(x.$Pending,'');
});
test('withdrawal confirmation is purpose-bound, revision-bound, single-use and settles actual native amount',()=>{
  const w=priorAccount(),x=w.x;const b=w.player.money;
  for(const p of [{},{$amount:0},{$amount:1.1},{$amount:-1},{$amount:'200'}]){
    w.request('deposit',p);assert.equal(x.$Pending,'');
  }
  const request={$amount:100000},confirm={$confirmop:'deposit',$confirmamount:100000};
  w.request('deposit',request);w.request('confirm');
  w.request('deposit',request);w.request('confirm',{...confirm,$confirmop:'withdraw'});
  w.request('deposit',request);w.request('confirm',{...confirm,$confirmamount:99999});
  w.request('deposit',request);w.step();w.request('confirm',confirm);
  w.request('deposit',request);w.cmd('leave');w.cmd('open');w.request('confirm',confirm);
  w.request('deposit',request);w.player.money=4400;w.request('confirm',confirm);
  assert.equal(w.world.transfers.length,0);assert.equal(x.$Cash,10000000);
  w.player.money=b;w.world.transferCap=2500;
  moveMoney(w,'deposit',100000);w.request('confirm',confirm);assert.deepEqual(w.world.transfers,[-2500]);
  assert.equal(x.$Cash,10002500);assert.equal(w.player.money,b-2500);
  w.world.transferCap=500;moveMoney(w,'withdraw',2500);assert.equal(x.$Cash,10002000);
  assert.equal(w.player.money,b-2000);
  w.world.transferCap=0;moveMoney(w,'withdraw',2000);assert.equal(x.$Cash,10002000);
  assert.equal(w.player.money,b-2000);
});
test('startup, packet, exact fee roundtrip, stale requests, close and re-open',()=>{
  const {x,packet,book,cmd,execute,step,runCue}=benchmark();
  assert.equal(book().length,29);
  assert.equal(packet().$items.length,29);
  assert.equal(x.$Cash,10000000);
  execute('buy');assert.equal(x.$Cash,9899950);assert.equal(book()[0].$qty,10);
  const rev=x.$Revision;cmd('buy');cmd('confirm',0,rev);assert.equal(book()[0].$qty,10);
  cmd('buy');step();cmd('confirm');assert.equal(book()[0].$qty,10);
  execute('sell');assert.equal(x.$Cash,9999900);
  cmd('colors');assert.equal(packet().$red,false);
  cmd('qty',-4);assert.equal(x.$Qty,10);
  cmd('leave');assert.equal(packet(),undefined);step(2);
  const minute=x.$Minute;runCue('Clock');assert.equal(x.$Minute,minute);
  cmd('open');assert.equal(packet().$minute,3);assert.equal(packet().$items[0].$bars.length,2);
});
test('same Xenon shock and order for a safe supplier, a hit, a ruined HQ and a front-line group',()=>{
  const safe=benchmark(),hit=benchmark(),hurt=benchmark(),front=benchmark();
  const cases=[safe,hit,hurt,front];
  for(const w of cases){
    w.world.sectors[4].owner=w.faction.xenon;
    w.world.yards[0].builds.inprogress=[{isshipbuild:true,iscancelled:false,faction:w.faction.argon}];
  }
  hit.book()[0].$hq.hullpercentage=67;
  hurt.book()[0].$hq.hullpercentage=24;
  front.world.sectors[0].iscontested=true;
  for(const w of cases)w.step();
  // At equal news, thinner front-line depth absorbs less of the initial gap.
  const depths=cases.map(w=>w.book()[0].$valuation.$depth);
  assert.ok(depths[0]>depths[2]&&depths[0]>depths[3]);
  for(const w of cases){
    const v=w.book()[0].$valuation;
    const cushion=Math.min(.145,.045+v.$depth*.0000045);
    assert.ok(Math.abs(v.$maker+Math.min(60,Math.max(-60,cushion*(v.$target-10000))))<.00001);
  }
  assert.deepEqual(cases.map(w=>w.book()[0].$price),[10135,9997,9844,9708]);
  assert.equal(safe.x.$Xpower,104);
  assert.ok(safe.book()[0].$price>safe.book()[2].$price);
  assert.ok(hurt.book()[0].$price<10000);
  assert.ok(front.book()[0].$price<safe.book()[0].$price);
  assert.ok(hurt.x.$History.some(v=>v.$category===3));
  const equity=safe.book()[0], premium=equity.$valuation.$premium;
  safe.step();assert.equal(equity.$valuation.$pulse,0);
  assert.ok(equity.$valuation.$premium<premium);
});
test('mood, queued orders, cancelled work, refits and resupply alone never increase a ship supplier quote',()=>{
  const w=benchmark(),r=w.world.yards[0],h=w.book()[0];
  const job={isshipbuild:true,iscancelled:false,faction:w.faction.player};
  w.faction.argon.mood.aggression='veryhigh';
  r.builds.queued.push(job);r.builds.inprogress.push({...job,iscancelled:true},{isshipbuild:false,iscancelled:false});
  w.step();assert.equal(h.$price,10000);
  const view=w.packet();assert.match(view.$regions[0].$report,/进攻倾向极高.*排队 1/);
  assert.match(view.$items[0].$hint,/舰体/);
  r.builds.queued=[];r.builds.inprogress.push(job);w.step();
  assert.match(w.packet().$regions[0].$report,/造舰 1（玩家 1）.*排队 0/);
  assert.equal(h.$price,10133);
  const npc=benchmark();npc.world.yards[0].builds.inprogress.push({...job,faction:npc.faction.argon});npc.step();
  assert.equal(h.$price,npc.book()[0].$price);
  w.step(12);assert.ok(h.$price<10133&&h.$price>=10000);assert.equal(h.$valuation.$pulse,0);
});
test('expansion exposure and port disruptions have distinct effects on different industries',()=>{
  const w=benchmark(),h=w.book()[0],m=w.book()[2];
  w.world.yards[0].buildstorage={builds:{inprogress:[{isexpansion:true,iscancelled:false},{isexpansion:true,iscancelled:true}]}};
  w.step(14);assert.equal(h.$price,10000);w.step();
  assert.equal(w.x.$Regions[0].$projects,1);
  assert.ok(h.$price>m.$price&&m.$price>10000);
  const expansion=h.$price;w.step(15);assert.ok(h.$price<expansion);const a=h.$price,b=m.$price;
  w.x.$Regions[0].$ports[0].sector.iscontested=true;w.step();
  assert.ok(h.$price<a&&m.$price<b);assert.match(w.packet().$regions[0].$report,/风险商站 1\/1/);
  const closed=h.$price;w.step();assert.equal(h.$valuation.$pulse,0);
  w.x.$Regions[0].$ports[0].sector.iscontested=false;w.step();assert.ok(h.$price>closed);
});
test('refresh preserves genuine moves and does not hide destruction on the refresh minute',()=>{
  const w=benchmark(),s=w.book()[0];
  w.step(14);w.world.sites.reverse();
  s.$sites[0].cargo.hullparts.count=300;
  w.step();assert.ok(s.$price>10000);assert.equal(s.$rumour,20);
  const u=benchmark(),h=u.book()[0];
  u.step(14);
  const old=h.$hq;
  u.world.sites.push({...old,idcode:'ARG-NEW',cargo:{hullparts:{count:20}}});
  old.isoperational=false;u.step();
  assert.equal(h.$stress,3);assert.ok(h.$price<10000);
  const hurt=h.$price;u.step(15);
  assert.notEqual(h.$hq,old);assert.equal(h.$stress,0);assert.equal(h.$drivers.$hq,0);assert.ok(h.$price>=hurt&&h.$price<10000);
});
test('changing the identity of one of three sellers does not create a fake return or confirm a rumour',()=>{
  const w=benchmark(),s=w.book()[0],off=s.$sites[2];
  w.step(12);s.$sites[0].cargo.hullparts.count=300;w.step();
  assert.equal(s.$rumour,18);
  const prior=s.$price;w.step();
  off.isoperational=false;
  w.world.sites.push({...off,isoperational:true,idcode:'NEW',cargo:{hullparts:{count:2}}});
  w.step(4);assert.equal(s.$lastN,3);assert.equal(s.$valuation.$pulse,0);assert.ok(s.$price<=prior);
  assert.ok(w.x.$History.some(z=>z.$category===5&&z.$text.includes('未获证实')));
});
test('same-product player entry and input prices move different channels',()=>{
  const w=benchmark(),h=w.book()[0],p=w.x.$PlayerSites;
  for(const site of p)site.productions[0].isproducing=false;
  w.step();assert.ok(h.$price>10000);
  const prior=h.$price;
  for(const site of p)site.productions[0].isproducing=true;
  w.step();assert.ok(h.$price<prior);
  for(const site of h.$sites)site.buyprice.energycells=2160;
  const then=h.$price;w.step();assert.ok(h.$price<then);
  const before=w.book()[14].$price;
  w.faction.argon.relationto.teladi=-.3;w.step();
  assert.ok(w.book()[14].$price<before);
});
test('verified and unverified news resolve without duplicate impulses',()=>{
  const w=benchmark(),h=w.book()[0];
  h.$sites[0].cargo.hullparts.count=300;w.step();
  assert.equal(w.x.$History.filter(n=>n.$category===2).length,1);
  const px=h.$price;w.step(5);
  assert.equal(w.x.$History.filter(n=>n.$category===5).length,1);assert.ok(h.$price<px&&h.$price>=10000);assert.equal(h.$valuation.$pulse,0);
  const [tip,review]=w.x.$History.filter(n=>n.$id===h.$id&&[2,5].includes(n.$category));
  assert.equal(tip.$event,'tight');assert.equal(review.$event,'unconfirmed');
  assert.equal(review.$reviewOf,tip.$minute);
});
test('same issuer shortage and later confirmation carry independent display facts',()=>{
  const w=benchmark(),h=w.book()[0];
  h.$sites[0].cargo.hullparts.count=300;w.step();
  h.$sites[0].cargo.hullparts.count=180;w.step(5);
  const [tip,check]=w.x.$History.filter(n=>n.$id===h.$id&&[2,5].includes(n.$category));
  assert.equal(tip.$event,'tight');assert.equal(check.$event,'tight');
  assert.equal(check.$reviewOf,tip.$minute);assert.match(check.$text,/库存继续下降/);
  w.cmd('open');
  assert.ok(w.packet().$news.some(n=>n.$reviewOf===tip.$minute&&n.$event==='tight'));
  assert.equal(w.packet().$items[0].$warTilt,h.$warTilt);
  assert.equal(typeof h.$warTilt,'number');
});
test('three independent exchange hours, foreign exchange while closed',()=>{
  const w=benchmark();w.step(5);
  assert.deepEqual(w.x.$Regions.slice(0,3).map(r=>r.$open),[true,false,true]);
  w.cmd('select',4);w.execute('buy');assert.equal(w.book()[3].$qty,0);
  w.cmd('select',15);w.execute('buy');assert.equal(w.book()[14].$qty,10);
  w.step(20);assert.deepEqual(w.x.$Regions.slice(0,3).map(r=>r.$open),[true,true,false]);
  w.step(20);assert.deepEqual(w.x.$Regions.slice(0,3).map(r=>r.$open),[false,true,true]);
});
test('price-triggered buys check balances on execution and stop loss closes only the contract',()=>{
  const w=benchmark(),h=w.book()[0];w.execute('bid');assert.equal(h.$limit,9900);
  h.$sites[0].cargo.hullparts.count=800;w.step();assert.equal(h.$qty,10);assert.equal(h.$order,0);
  w.cmd('lev',5);w.execute('long');w.execute('guard');assert.equal(h.$lots,10);
  h.$sites[0].cargo.hullparts.count=1100;w.step();h.$sites[0].cargo.hullparts.count=1500;w.step();
  assert.equal(h.$lots,0);assert.equal(h.$qty,10);
  assert.ok(w.x.$History.some(e=>e.$text.includes('触发止损')));
});
test('margin, top-up, forced liquidation and duplicate close',()=>{
  const w=benchmark(),h=w.book()[0];w.cmd('lev',20);w.execute('short');
  h.$sites[0].cargo.hullparts.count=300;w.step();
  h.$sites[0].cargo.hullparts.count=100;w.step();
  assert.equal(h.$lots,0);assert.ok(w.x.$History.some(n=>n.$text.includes('保证金强平')));
  const after=w.x.$Cash;w.execute('close');assert.equal(after,w.x.$Cash);
  w.execute('long');const old=h.$floor;w.execute('add');assert.equal(h.$floor,old);assert.equal(w.x.$Cash+h.$margin+w.x.$Frozen+charge(h,10,h.$price),after);
});
test('loan, OTC maturity, spot blocked on futures, IPO and rolling chart bound',()=>{
  const w=benchmark();w.execute('loan20');w.execute('subscribe');assert.equal(w.x.$Reserved,100000);
  w.cmd('select',18);w.execute('buy');assert.equal(w.book()[17].$qty,0);
  w.execute('short');const f=w.book()[17];assert.equal(f.$entry,20000);
  w.step(60);assert.equal(w.book()[9].$qty,10);assert.equal(w.x.$Reserved,0);
  w.step(60);assert.equal(f.$lots,0);assert.equal(f.$expiry,240);assert.equal(f.$bars.length,41);
  assert.equal(w.x.$Debt,0);assert.equal(w.x.$Cash,9859800);
  assert.ok(w.x.$History.some(n=>n.$text.includes('期货到期')));
});
test('founder issue requires player industry and preserves personal equity',()=>{
  const w=benchmark();w.execute('issue');assert.equal(w.x.$Apply,-1);
  w.step(59);w.execute('issue');assert.equal(w.x.$Apply,60);w.step();
  assert.equal(w.x.$Founder,80);assert.equal(w.x.$NAV,12500000);assert.equal(w.x.$Personal,10000000);
  w.execute('issue');assert.equal(w.x.$Apply,-1);
});
test('missing samples suspend trading and release orders without confiscating positions',()=>{
  const w=benchmark(),h=w.book()[0];w.execute('buy');w.execute('short');w.execute('bid');
  const lost=[...h.$sites];for(const site of lost)site.isoperational=false;w.step();
  assert.equal(h.$active,false);assert.equal(h.$qty,10);assert.equal(h.$retired,false);
  w.step(59);assert.equal(h.$retired,false);w.step();assert.equal(h.$retired,false);
  assert.deepEqual([h.$lots,h.$qty,h.$order],[10,10,0]);
  assert.equal(w.x.$Cash+w.x.$Invested+w.x.$Frozen,9999900);
  for(const site of lost)site.isoperational=true;w.step(14);assert.equal(h.$retired,false);
  w.step(2);assert.equal(h.$retired,false);assert.equal(h.$active,true);
});
test('no credit when stock, margin, loan or permissions are invalid',()=>{
  const w=benchmark(),h=w.book()[0];w.cmd('qty',1000);w.execute('buy');assert.equal(h.$qty,0);
  w.execute('sell');w.execute('close');assert.equal(w.x.$Cash,10000000);
  w.execute('loan50');w.cmd('loan20');assert.equal(w.x.$Pending,'');assert.match(w.x.$Message,/未结清/);assert.equal(w.x.$Cash,15000000);
  w.execute('repay');assert.equal(w.x.$Cash,9900000);
  w.cmd('select',10);w.execute('long');assert.equal(w.book()[9].$lots,0);
});
// For pure accounting and candle tests, pin V and P to the same specified
// observation. The production pricing action still runs. No such adjustment
// is used for observed tapes or for shock, risk and convergence tests.
function externalPrint(s,price){
  s.$price=price;
  if(s.$valuation)Object.assign(s.$valuation,{$base:price,$fair:price,$normal:price,$premium:0});
  s.$ma20=0;
}
test('price conditions choose side independently for spot buy, FIFO sell, long breakout and short breakdown',()=>{
  const w=benchmark(),s=w.book()[0],x=w.x;
  const print=px=>{externalPrint(s,px);w.step()};
  w.trade('bid',{$trigger:1,$limit:10100,$qty:10});
  assert.equal(s.$order,1);assert.equal(s.$trigger,1);assert.equal(s.$locked,101051);
  assert.equal(w.packet().$items[0].$trigger,1);
  print(10099);assert.equal(x.$Positions.length,0);
  print(10130);assert.equal(x.$Positions.length,1);assert.equal(s.$qty,10);assert.equal(s.$locked,0);
  assert.equal(x.$Positions[0].$basis,101300);assert.equal(s.$order,0);
  w.trade('ask',{$trigger:-1,$limit:9950,$qty:6});
  assert.equal(s.$order,-1);print(10000);assert.equal(s.$qty,10);
  print(9950);assert.equal(s.$qty,4);assert.equal(x.$Positions.length,1);
  w.trade('limitlong',{$trigger:1,$limit:10000,$qty:40,$lev:20,$autocap:123400});
  print(9999);assert.equal(s.$order,2);
  print(10001);const p=x.$Positions[1];
  assert.equal(p.$autoCap,123400);assert.equal(p.$lev,20);assert.equal(p.$side,1);
  w.trade('limitshort',{$trigger:-1,$limit:9990,$qty:49,$lev:7,$autocap:25000});
  print(10001);assert.equal(s.$order,-2);
  print(9980);assert.equal(x.$Positions.length,2);const q=x.$Positions[1];
  assert.equal(q.$side,-1);assert.equal(q.$lev,7);assert.equal(q.$qty,9);
  assert.equal(q.$autoCap,25000);assert.equal(q.$entry,9980);
  assert.equal(s.$trigger,0);assert.equal(s.$ordercap,0);assert.equal(s.$locked,0);
  print(9980);assert.equal(x.$Positions.length,2);assert.equal(x.$Orders,0);
});
test('a conditional order never fills at placement and waits through closure and a locked direction; cancellation returns the full reserve',()=>{
  const w=benchmark(),x=w.x,s=w.book()[0],before=x.$Cash;
  w.trade('limitlong',{$trigger:1,$qty:20,$lev:12,$limit:9500,$autocap:50000});
  assert.equal(x.$Positions.length,0);assert.ok(x.$Cash<before);
  w.trade('cancel');assert.equal(x.$Cash,before);assert.equal(s.$trigger,0);assert.equal(s.$ordercap,0);
  w.trade('limitlong',{$trigger:1,$qty:20,$lev:12,$limit:9500});
  x.$Regions[0].$halt=3;w.step(2);assert.equal(x.$Positions.length,0);
  externalPrint(s,11000);w.step();assert.equal(s.$band,1);assert.equal(s.$order,2);
  externalPrint(s,10999);w.step();assert.equal(s.$order,0);assert.equal(x.$Positions.length,1);
  assert.equal(x.$Positions[0].$autoCap,0);
});
test('automatic collateral is isolated, restores initial margin, respects the cumulative cap through edits, manual funding and partial exits',()=>{
  const w=benchmark(),x=w.x,s=w.book()[0];
  w.trade('long',{$qty:100,$lev:100,$autocap:8000});
  w.trade('long',{$qty:50,$lev:5});
  const [p,other]=x.$Positions,initial=x.$Cash;
  const print=px=>{externalPrint(s,px);w.step()};
  print(9951);assert.equal(p.$autoUsed,0);
  print(9950);assert.equal(p.$autoUsed,5000);assert.equal(p.$extra,5000);
  assert.equal(x.$Cash,initial-5000);assert.equal(p.$margin+p.$pnl,10000);assert.equal(other.$extra,0);
  print(9950);assert.equal(x.$Cash,initial-5000);
  w.trade('stopfund',{$ticket:1});assert.equal(p.$autoCap,0);
  w.trade('autofund',{$ticket:1,$autocap:2000});assert.equal(p.$autoCap,0);
  w.trade('autofund',{$ticket:1,$autocap:8000});assert.equal(p.$autoCap,8000);
  w.trade('fund',{$ticket:1,$amount:2000});assert.equal(p.$autoUsed,5000);assert.equal(p.$extra,7000);
  print(9880);assert.equal(p.$extra,10000);assert.equal(p.$autoUsed,8000);
  w.trade('reduce',{$ticket:1,$qty:50});assert.equal(p.$extra,5000);
  assert.equal(p.$autoUsed,8000);assert.equal(p.$autoCap,8000);
  print(9825);assert.equal(x.$Positions.length,1);assert.equal(x.$Positions[0],other);
  assert.equal(x.$Fills.filter(f=>f.$op==='autofund').length,2);
  assert.equal(w.world.transfers.length,0);
});
test('a futile rescue, a triggered exit, guarded stop, reserved debt and a quote gap never waste collateral',()=>{
  for(const mode of ['gap','debt','stop','exit','halt']){
    const w=benchmark(),x=w.x,s=w.book()[0];
    w.trade('long',{$qty:100,$lev:mode==='stop'?10:100,$autocap:mode==='gap'?1000:70000});
    const p=x.$Positions[0],t={$ticket:p.$ticket};
    if(mode==='exit')w.trade('atexit',{...t,$trigger:-1,$limit:9940});
    if(mode==='stop')w.trade('guard',t);
    if(mode==='debt'){x.$Cash=15000;x.$Debt=14000;x.$Due=87}
    if(mode==='halt')x.$Regions[0].$halt=5;
    const initial=x.$Cash;
    externalPrint(s,({gap:9880,debt:9910,stop:9450,exit:9940,halt:9940})[mode]);w.step();
    assert.equal(p.$autoUsed,0);assert.equal(p.$extra,0);assert.equal(w.world.transfers.length,0);
    assert.equal(x.$Positions.length,mode==='halt'?1:0);
    if(mode==='halt')assert.equal(x.$Cash,initial);
    else assert.match(x.$Fills.at(-1).$text,mode==='stop'?/止损/:mode==='exit'?/到价平仓/:/保证金强平/);
  }
});
test('contract exit thresholds are ticket-specific; editing and cancelling a level cannot arm another leg',()=>{
  const w=benchmark(),s=w.book()[0],x=w.x;
  w.trade('long',{$qty:8,$lev:5});w.trade('long',{$qty:8,$lev:5});
  w.trade('atexit',{$ticket:1,$trigger:-1,$limit:9990});
  w.trade('atexit',{$ticket:2,$trigger:1,$limit:10100});w.trade('noexit',{$ticket:1});
  externalPrint(s,9950);w.step();assert.equal(x.$Positions.length,2);
  externalPrint(s,10100);w.step();assert.equal(x.$Positions.length,1);
  assert.equal(x.$Positions[0].$ticket,1);
  w.trade('autofund',{$ticket:2,$autocap:4000});assert.equal(x.$Positions[0].$autoCap,0);
  w.trade('atexit',{$ticket:1,$trigger:1,$limit:10000});assert.equal(x.$Positions.length,1);
  w.step();assert.equal(x.$Positions.length,0);
});
test('invalid automation parameters, stale reviews, IPO shares and spot tickets cannot enable automated spending',()=>{
  const w=benchmark(),x=w.x;
  for(const [cmd,values] of [['autofund',{}],['autofund',{$ticket:1,$autocap:0}],['short',{$autocap:1000000001}],['buy',{$autocap:500}],
     ['long',{$autocap:-1}],['long',{$autocap:'900'}],['atexit',{$ticket:1,$trigger:1}],['atexit',{$ticket:1,$limit:4000}],
     ['ask',{$trigger:2,$limit:4500}],['ask',{$trigger:-1,$limit:0}],['short',{$trigger:1,$limit:1}]]){
    w.request(cmd,values);assert.equal(x.$Pending,'',cmd);
  }
  w.trade('buy',{$qty:10});const p=x.$Positions[0];
  w.trade('autofund',{$ticket:1,$autocap:10000});assert.equal(p.$autoCap,0);
  w.trade('long',{$qty:10,$lev:30});const q=x.$Positions[1];
  w.request('autofund',{$ticket:2,$autocap:10000});w.step();w.request('confirm');
  assert.equal(q.$autoCap,0);assert.equal(w.world.transfers.length,0);
});
function picture(){
  const w=benchmark();w.cmd('select',5);
  const s=w.book()[4];externalPrint(s,10745);w.step();
  w.trade('long',{$qty:1000,$lev:100});
  externalPrint(s,10789);w.step();s.$delta=44;
  w.runCue('Snapshot');
  return w;
}
test('TEL-07, 100x, 107.45 to 107.89, addition, collateral, partial release and final cash',()=>{
  const w=picture(),x=w.x,p=x.$Positions[0],$ticket=p.$ticket;
  assert.equal(w.book()[4].$code,'TEL-07');assert.equal(w.packet().$float,44000);
  assert.equal(p.$pnl,44000);assert.equal(p.$margin,107450);assert.equal(p.$liq,10664);
  assert.equal((p.$pnl/p.$margin*100).toFixed(2),'40.95');
  w.trade('increase',{$ticket,$qty:1000,$lev:2});
  assert.equal(x.$Positions.length,1);assert.equal(p.$entry,10767);assert.equal(p.$qty,2000);
  assert.equal(p.$lev,100);assert.equal(p.$margin,215340);assert.equal(p.$pnl,44000);
  const nav=x.$NAV,liq=p.$liq;
  w.trade('fund',{$ticket,$amount:100000});
  assert.equal(x.$NAV,nav);assert.equal(p.$margin,315340);assert.equal(p.$liq,liq-50);
  assert.equal(p.$qty,2000);assert.equal(p.$entry,10767);
  w.trade('reduce',{$ticket,$qty:500});
  assert.equal(p.$qty,1500);assert.equal(p.$extra,75000);assert.equal(p.$pnl,33000);
  w.trade('close',{$ticket});
  assert.equal(x.$Positions.length,0);assert.equal(x.$Invested,0);
  const s=w.book()[4];
  assert.equal(x.$Cash,10000000+44000-charge(s,1000,10745)-charge(s,1000,10789)-charge(s,500,10789,1000)-charge(s,1500,10789,1500));
});
test('reverse offset, independent spot / long tickets, guard isolation and 100x auto-close',()=>{
  const w=benchmark(),x=w.x,s=w.book()[0];
  w.trade('long',{$qty:13,$lev:100});w.trade('short',{$qty:7,$lev:27});assert.equal(x.$Positions[0].$qty,6);w.trade('long',{$qty:7,$lev:27});w.trade('buy',{$qty:11});
  w.trade('long',{$qty:3,$lev:100});
  const [a,b,c,d]=x.$Positions;
  w.trade('guard',{$ticket:b.$ticket});assert.equal(a.$guard,0);assert.equal(b.$guard,1);
  w.trade('increase',{$ticket:b.$ticket,$qty:22});assert.equal(b.$qty,29);assert.equal(b.$side,1);
  w.trade('increase',{$ticket:c.$ticket,$qty:6});assert.equal(c.$qty,17);assert.equal(s.$qty,17);
  externalPrint(s,a.$liq);w.step();
  assert.deepEqual(x.$Positions.map(p=>p.$ticket),[b.$ticket,c.$ticket]);
  assert.equal(x.$Fills.filter(f=>f.$text.includes('保证金强平')).length,2);
  const cash=x.$Cash;
  w.trade('increase',{$ticket:d.$ticket});assert.equal(x.$Cash,cash);
  w.cmd('select',2);w.trade('close',{$ticket:b.$ticket});assert.equal(x.$Cash,cash);
});
test('cash, quantity and fractional entry basis conserve cents across staggered cuts',()=>{
  for(const side of ['buy','long','short']){
    const w=benchmark(),s=w.book()[0],x=w.x;
    let fees=0,basis=0,realized=0,qty=0;
    for(const [units,price] of [[19,8937],[11,9654],[43,9214],[36,9579]]){
      s.$price=price;
      w.trade(qty?'increase':side,{$qty:units,$ticket:qty?1:0,$lev:5});
      fees+=Math.ceil(units*price/2000);basis+=units*price;qty+=units;
      assert.equal(x.$Positions[0].$basis,basis);
    }
    if(side!=='buy')w.trade('fund',{$amount:50889,$ticket:1});
    for(const [cut,price] of [[7,9512],[29,9714],[17,9950],[55,9290],[1,9413]]){
      s.$price=price;w.trade('reduce',{$ticket:1,$qty:cut});
      realized+=cut*price;fees+=Math.ceil(cut*price/2000);
    }
    assert.equal(x.$Positions.length,0);assert.equal(x.$Cash,10000000+(side==='short'?-1:1)*(realized-basis)-fees);
  }
});
test('parked stock and leveraged limits reserve funds, fill once and release on cancel',()=>{
  const w=benchmark(),s=w.book()[0],x=w.x;
  w.trade('limitlong',{$qty:100,$lev:50,$limit:9500});
  assert.equal(s.$order,2);assert.equal(x.$Frozen,119225);assert.equal(x.$NAV,10000000);
  w.trade('bid',{$qty:2,$limit:9000});assert.equal(x.$Frozen,119225);
  w.trade('cancel');assert.equal(x.$Cash,10000000);assert.equal(x.$Frozen,0);
  w.trade('limitshort',{$qty:100,$lev:50,$limit:10400});externalPrint(s,10500);w.step(2);
  assert.equal(x.$Positions.length,1);assert.equal(x.$Positions[0].$entry,10500);
  assert.equal(x.$Positions[0].$lev,50);assert.equal(x.$Positions[0].$side,-1);assert.equal(x.$Frozen,110250);
  w.trade('bid',{$qty:10,$limit:10600});assert.equal(s.$qty,10);assert.equal(s.$order,0);
  w.trade('buy',{$qty:15});w.trade('ask',{$qty:8,$limit:10800});
  w.trade('sell',{$qty:18});assert.equal(s.$qty,25);
  w.trade('sell',{$qty:13});assert.equal(s.$qty,12);assert.equal(x.$Positions[1].$qty,12);
  externalPrint(s,10800);w.step();assert.equal(s.$qty,4);assert.equal(s.$order,0);
});
test('invalid quantity, ticket, symbol, amount, leverage, revision and stale confirmations',()=>{
  const w=benchmark(),x=w.x;
  for(const arg of [{$qty:0},{$qty:2.8},{$qty:1000001},{$qty:'1'},{$lev:101},{$lev:1},{$amount:0},{$limit:-1},{$ticket:-1},{$symbol:2}]){
    w.request('long',arg);assert.equal(x.$Pending,'');w.request('confirm');
  }
  w.request('increase');assert.equal(x.$Pending,'');
  w.cmd('select',0);w.cmd('select',999);w.cmd('select',1.2);assert.equal(x.$Pick,1);
  w.request('long',{$qty:57,$lev:88});w.step();w.request('confirm');
  assert.equal(x.$Positions.length,0);assert.equal(x.$Cash,10000000);
  w.request('long',{$qty:20,$lev:12});w.request('confirm',{$lev:100,$qty:200});
  assert.equal(x.$Positions[0].$qty,20);assert.equal(x.$Positions[0].$lev,12);
  w.cmd('fav',22);assert.equal(w.packet().$items[21].$fav,true);
  w.cmd('leave');w.step();w.cmd('open');assert.equal(w.packet().$items[21].$fav,true);
});
test('old book upgrades on open and on clock, preserves outstanding tickets and cash exactly once',()=>{
  for(const first of ['open','clock']){
    const w=makeWorld(undefined,true),x=w.x,s=w.book()[0];
    delete x.$SelfFunded;
    x.$Cash=7200211;x.$Debt=50000;x.$Due=50;x.$Reserved=500000;
    for(const a of w.book())Object.assign(a,{$active:true,$ok:true});
    for(const r of x.$Regions)r.$report='legacy';
    Object.assign(s,{$qty:20,$cost:200200,$lots:40,$side:-1,$entry:10000,$margin:130000,$leverage:5,$paid:400,$stop:1,
      $order:1,$size:12,$limit:7500,$bars:[{$o:10000,$c:10000,$l:10000,$h:10000,$t:0}]});
    if(first==='clock')w.step();w.cmd('open');w.cmd('leave');w.cmd('open');
    assert.equal(x.$DeskVersion,110);assert.equal(x.$Positions.length,2);
    assert.equal(x.$Positions[0].$basis,200200);assert.equal(x.$Positions[1].$extra,50000);
    assert.equal(x.$Positions[1].$guard,1);assert.equal(s.$size,12);assert.equal(x.$Orders,1);
    assert.equal(x.$Cash,7200211);assert.equal(x.$Debt,50000);assert.equal(x.$Reserved,500000);
    assert.equal(x.$NAV,7200211-50000+500000+200000+130000);
    w.trade('cancel');assert.equal(x.$Cash,7200211);
    w.trade('increase',{$ticket:2,$qty:5});assert.equal(x.$Positions[1].$qty,45);
  }
});
for(const [i,tape] of replay.entries())test('catalogue built from '+tape.id+' real station groups, no duplicate re-indexing',()=>{
  const w=makeWorld(tape),x=w.x,items=w.packet().$items;
  assert.equal(w.world.sites.length,[627,586,553][i]);
  const branches=[2,3,3][i];
  assert.equal(x.$Stocks.length,tape.firms.length+branches+3);
  assert.ok(x.$Regions.every(r=>r.$listingCount>=3));
  const stations=Array.from(x.$Stocks,id=>x.$Book[id-1].$sites).flat();
  assert.equal(new Set(stations).size,w.world.sites.length);
  assert.equal(stations.length,w.world.sites.length);
  assert.deepEqual([1,2,3,4].map(k=>items.filter(s=>s.$kind===k).length),[tape.firms.length+branches+3,15+x.$Industries.filter(group=>group.$members>=4).length,17,[41,36,35][i]]);
  assert.equal(new Set(items.map(s=>s.$code)).size,items.length);
  assert.ok(items.filter(s=>s.$code.startsWith("XSE-S")).length>=7);
  assert.ok(x.$Stocks.every(k=>(x.$Book[k-1].$shares||0)===10000*x.$Book[k-1].$sites.length));
  assert.deepEqual(items.filter(s=>s.$code.startsWith('XEN-')).map(s=>s.$code),['XEN-07','XEN-K','XEN-S','XEN-IX','XEN-CR']);
  assert.ok(items.filter(s=>s.$code.startsWith('XEN-')).every(s=>!s.$open)); // No XEN observations in this replay.
  const pilot=x.$Finance.$sites;
  const hull=tape.firms.find(f=>f.owner==='argon'&&f.product==='hullparts');
  assert.deepEqual(pilot.filter(n=>n.$ware===w.ware.hullparts).map(n=>n.$ref.idcode).sort(),[...hull.sites].sort());
  assert.equal(pilot.length,hull.sites.length+1);
  assert.equal(x.$Finance.$control.originalproduct,w.ware.energycells);
  for(const f of tape.firms){
    const item=items.find(s=>s.$code===f.code);assert.ok(item,f.code);
    assert.equal(item.$good,f.good);assert.equal(items.filter(z=>z.$kind===1&&z.$code.startsWith(f.code)).reduce((n,z)=>n+z.$samples,0),f.sites.length);
  }
  const foreign=items.find(s=>s.$code.startsWith('TER-')&&s.$kind===1);
  w.cmd('select',foreign.$id);assert.equal(w.packet().$selected,foreign.$id);
  assert.equal(w.packet().$observation,undefined);
  assert.equal(items.filter(s=>s.$bars).length,1);assert.equal(x.$Regions.length,14);
  const s=w.book()[foreign.$id-1];
  w.step(17);assert.ok(s.$active);
  moveMoney(w,'deposit',10000000);
  w.trade('buy',{$qty:4});assert.equal(s.$qty,4);
  const before=s.$price;
  s.$sites[0].sellprice[s.$ware.id]*=2;w.step();assert.ok(s.$price>before);
  assert.equal(x.$Book.length,items.length);assert.ok(w.packet().$float>0);
  assert.doesNotThrow(()=>JSON.stringify(w.packet()));
});
// Feed only the recorded aggregate offers and cargo to the production expressions.
// These are reconstructed tick fixtures, never live reads of a game or player save.
function observeTape(tape,opening=false){
  const w=makeWorld(tape,false,111,c=>{if(opening)c.player.age=0}),x=w.x;
  const initial=w.book().map(s=>s.$active?s.$price:0),windows=[];
  const companies=tape.firms.flatMap(f=>w.book().filter(s=>s.$kind===1&&s.$code.startsWith(f.code)).map(s=>({f,s,i:0})));
  const steps=Math.floor(tape.end*tape.step/60);
  let moves=0,up=0,down=0,printed=new Set();
  for(let minute=1;minute<=steps;minute++){
    for(const item of companies){
      const {s,f}=item;
      while(f.tape[item.i+1]&&f.tape[item.i+1][0]*tape.step<=minute*60)item.i++;
      const [_,ask,total]=f.tape[item.i];
      s.$sites.forEach((site,j)=>{
        site.sellprice[f.product]=ask;
        site.cargo[f.product].count=Math.floor(total/f.sites.length)+(f.sites.indexOf(site.idcode)<total%f.sites.length?1:0);
      });
    }
    const old=w.book().map(s=>s.$price);
    w.step();
    if(opening){
      const weight=Math.max(0,Math.min(1,(45-minute)/30));
      assert.ok(Math.abs(x.$Discovery-weight)<1e-6);
      if([1,5,10,15,30,44,45,46,52].includes(minute)){
        for(const kind of [1,4]){
          const pool=w.book().filter(s=>s.$kind===kind&&s.$active&&initial[s.$id-1]);
          const returns=pool.map(s=>{
            // At a size of 2000 the per-side 0.05% fee is an exact number
            // of cents. Equal weight the individual unlevered returns.
            const start=initial[s.$id-1],end=s.$price;
            return {pct:(end-start)*100/start,cost:(start+end)*0.05/start};
          });
          const mean=f=>returns.reduce((a,b)=>a+f(b),0)/returns.length;
          windows.push({minute,kind,count:pool.length,up:returns.filter(r=>r.pct>0).length,down:returns.filter(r=>r.pct<0).length,
            long:mean(r=>r.pct-r.cost),short:mean(r=>-r.pct-r.cost)});
        }
      }
    }
    for(const {s} of companies){
      const change=s.$price-old[s.$id-1];
      if(change){
        assert.ok(s.$active);assert.ok(Math.abs(change)<=old[s.$id-1]*0.03+1);
        printed.add(s.$code);moves++;
        if(change>0)up++;else down++;
      }
    }
  }
  return {w,moves,up,down,printed,steps,windows};
}
const historicalRuns=replay.map(tape=>observeTape(tape));
for(const tape of replay)test(tape.id+' new-universe discovery has no profitable blind 5/10 minute basket in either direction',()=>{
  const {w,windows}=observeTape(tape,true);
  for(const r of windows){
    assert.ok(r.count>20&&Number.isFinite(r.long)&&Number.isFinite(r.short));
    if(r.minute>10)continue;
    if(r.minute>=5)assert.ok(r.up>=r.count*0.2&&r.down>=r.count*0.2);
    assert.ok(r.long<0&&r.short<0,JSON.stringify(r));
    if(r.minute===5)console.log('Discovery',tape.id,r.kind===1?'stock':'future',r.up,'up',r.down,'down /',r.count,
      'net long',r.long.toFixed(3)+'%','net short',r.short.toFixed(3)+'%');
  }
  if(tape.id==='8L'){
    assert.equal(w.x.$Discovery,0);
    assert.ok(w.book().some(s=>s.$kind===4&&s.$unitFactor!==1));
    const futures=w.book().filter(s=>s.$kind===4&&s.$active);
    const quotes=()=>futures.map(s=>[s.$price,s.$unitFactor]);
    const before=quotes();w.step();assert.deepEqual(quotes(),before);
  }
});
test('opening normalization preserves local price discovery, real damage and a continuous handoff at 45 game minutes',()=>{
  const w=makeWorld(replay[0],false,111,c=>{c.player.age=0});
  const f=w.book().find(s=>s.$kind===4&&s.$valid&&s.$lastDen>=3);
  const suppliers=w.book().filter(s=>s.$kind===1&&s.$ware===f.$ware&&s.$ok);
  const still=w.book().filter(s=>s.$kind===4&&s.$valid&&s.$id!==f.$id);
  const untouched=still.map(s=>s.$price);
  const quote=f.$price;
  for(const s of suppliers)for(const station of s.$sites)station.sellprice[f.$ware.id]=Math.round(station.sellprice[f.$ware.id]*1.06);
  w.step();assert.ok(f.$price>quote&&f.$price<f.$lastRaw);
  assert.deepEqual(still.map(s=>s.$price),untouched);
  const hit=suppliers.find(s=>s.$active);
  for(const station of hit.$sites){station.hullpercentage=50;station.lastattacktime=w.player.age}
  w.step();assert.ok(hit.$drivers.$attack<0&&hit.$delta<0);
  const converted=f.$price;w.player.age=44*60;w.runCue('Clock');
  assert.ok(w.x.$Discovery>0);assert.equal(f.$price,converted);
  w.step();assert.equal(w.x.$Discovery,0);assert.equal(f.$price,converted);
  const factor=f.$unitFactor;
  for(const s of suppliers)for(const station of s.$sites)station.sellprice[f.$ware.id]=Math.round(station.sellprice[f.$ware.id]*0.95);
  w.step();
  // Even after discovery a single commodity repricing is subject to breadth.
  assert.ok(f.$unitFactor>factor);
  assert.equal(f.$price,Math.round(f.$lastRaw*f.$unitFactor));
  assert.ok(f.$price<converted&&f.$price>Math.round(f.$lastRaw*factor));
});
for(const [i,sample] of historicalRuns.entries()){
  const {w,moves,up,down,printed,steps}=sample;
  test('observed '+replay[i].id+' offers + cargo, '+steps+' minutes, '+printed.size+' issuers changed, '+up+' up / '+down+' down',()=>{
    assert.ok(up>0&&down>0&&moves===up+down);
    assert.equal(w.x.$Stocks.length,replay[i].firms.length+[2,3,3][i]+3);
    assert.ok(w.book().some(s=>s.$kind===2&&s.$tape.some(p=>p.$c!==s.$price)));
    assert.ok(w.book().some(s=>s.$kind===3&&s.$tape.some(p=>p.$c!==s.$price)));
    assert.ok(w.book().some(s=>s.$kind===4&&s.$tape.some(p=>p.$c!==s.$price)));
    const snapshot=JSON.stringify(w.packet());
    assert.ok(!snapshot.includes('originalproduct')&&!snapshot.includes('trueowner')&&!snapshot.includes('buildprocessors'));
  });
}
test('frozen orders, insufficient extra cash at a short fill and a missed offer on re-open',()=>{
  const w=benchmark(),s=w.book()[0];
  const lock=7250*10900/8+charge(s,7250,10900);
  w.x.$Cash=lock;
  w.trade('limitshort',{$qty:7250,$lev:100,$limit:10900});
  assert.equal(w.x.$Frozen,lock);
  externalPrint(s,11000);w.step();
  assert.equal(w.x.$Orders,0);assert.equal(w.x.$Holding,0);assert.equal(w.x.$Cash,lock);
  w.step(44);assert.equal(s.$active,false);
  w.trade('bid',{$qty:51,$limit:s.$price});
  assert.equal(s.$order,1);assert.ok(w.x.$Frozen>0);
  w.trade('buy');assert.equal(s.$qty,0);w.step(14);assert.equal(s.$qty,0);
  w.step();assert.equal(s.$qty,51);assert.equal(w.x.$Frozen,0);
});
test('expiry cancels a remaining limit and waits for a valid future fixing',()=>{
  const w=benchmark(),f=w.book()[17];w.cmd('select',18);
  w.trade('long',{$qty:9,$lev:10});w.trade('short',{$qty:4,$lev:40});
  w.trade('limitlong',{$qty:2,$lev:2,$limit:1000});
  const reserve=w.x.$Frozen;assert.ok(reserve>0);
  f.$expiry=2;
  const suppliers=w.world.sites.filter(s=>s.originalproduct===w.ware.hullparts);
  for(const p of suppliers)p.sellprice.hullparts=0;
  w.step(2);assert.equal(f.$valid,false);assert.equal(w.x.$Holding,1);assert.equal(w.x.$Positions[0].$qty,5);assert.equal(w.x.$Frozen,reserve);
  for(const p of suppliers)p.sellprice.hullparts=20000;
  w.step(1);assert.equal(f.$valid,true);
  assert.equal(w.x.$Holding,0);assert.equal(w.x.$Frozen,0);assert.equal(w.x.$Orders,0);
  assert.equal(w.x.$Cash,10000000-2*9*10);
});
test('new issuer crosses threshold, obtains stable id, no artificial price move at pool change',()=>{
  const w=benchmark(),s=w.book()[0],n=w.book().length;
  const f=w.faction.holyorder;
  const sites=s.$sites.map((p,i)=>({...p,trueowner:f,idcode:'ADD-'+i,sector:w.world.sectors.find(v=>v.owner===f)}));
  for(const p of sites.slice(0,2))w.world.sites.push(p);
  w.step(15);assert.equal(w.book().length,n);
  w.world.sites.push(sites[2]);w.step(15);
  assert.equal(w.book().length,n+6);
  const issuer=w.book().find(s=>s.$code==='HOP-11');
  assert.equal(issuer.$lastN,1);assert.equal(issuer.$branches.length,2);assert.notEqual(issuer.$price,10000);assert.equal(issuer.$delta,0);
  const debut=issuer.$price;
  w.cmd('fav',issuer.$id);w.step(15);
  assert.equal(issuer.$price,debut);assert.ok(issuer.$fav);assert.equal(w.book()[issuer.$id-1],issuer);assert.equal(w.book().length,n+6);
});
test('partial closes allocate both fees, and an already settled ticket cannot be sold twice',()=>{
  const w=benchmark();w.trade('buy',{$qty:7});
  w.trade('reduce',{$ticket:1,$qty:3});assert.match(w.x.$Message,/-0\.30/);
  assert.equal(w.x.$Positions[0].$paid,20);
  w.trade('close',{$ticket:1});assert.match(w.x.$Message,/-0\.40/);
  const cash=w.x.$Cash;w.trade('close',{$ticket:1});
  assert.equal(w.x.$Cash,cash);assert.equal(cash,10000000-70);
});
test('crossing 32-bit amounts, one million units and strict fee ceiling',()=>{
  const w=benchmark(),s=w.book()[0];w.x.$Cash=62000000000;s.$price=49993;
  w.trade('long',{$qty:1000000,$lev:79});const p=w.x.$Positions[0];
  assert.equal(p.$basis,49993000000);assert.equal(p.$margin,Math.ceil(p.$basis/79));
  assert.equal(p.$paid,charge(s,1000000,49993));
  w.trade('increase',{$ticket:p.$ticket,$qty:1});assert.equal(p.$qty,1000000);
  s.$price=49997;w.trade('reduce',{$qty:678903,$ticket:p.$ticket});
  w.trade('close',{$ticket:p.$ticket});
  assert.equal(w.x.$Cash,62000000000+4000000-charge(s,1000000,49993)-charge(s,678903,49997,1000000)-charge(s,321097,49997,1678903));
});
test('OHLC extrema and independent 3/6/15/30 minute histories exceed MACD warm-up and remain bounded',()=>{
  const w=benchmark(),x=w.x,s=w.book()[0];
  for(const [m,price] of [[1,10901],[2,9901],[3,10201],[4,10015],[5,10099]]){
    x.$Minute=m;externalPrint(s,price);w.runCue('PriceBook');
  }
  assert.deepEqual(s.$periods[0].$history[0],{$t:0,$o:10000,$h:10901,$l:9901,$c:10099});
  assert.equal(s.$bars.length,2);
  for(let k=1;k<=105;k++){
    x.$Minute=k*30;externalPrint(s,10000+k);w.runCue('PriceBook');
  }
  w.runCue('Snapshot');
  assert.equal(s.$tape.length,90);
  for(const [i,source] of [s.$bars,...s.$periods.map(p=>p.$history)].entries()){
    assert.equal(source.length,[64,54,44,96][i]);assert.equal(source.at(-1).$c,10105);
    assert.ok(source.every((v,j)=>!j||v.$t>source[j-1].$t));
  }
  assert.equal(w.packet().$items.filter(item=>item.$periods).length,1);
});
observationTests(test,readFileSync(target,'utf8'));
console.log(count+' MD fixture scenarios passed, '+cache.size+' expression forms parsed. No X4 runtime involved.');
if(process.argv.includes('--fixture')){
  const w=priorAccount();
  w.execute('buy');w.execute('short');
  // Keep one bid resting across the simulated news and the first two fund rebalances.
  w.trade('bid',{$qty:10,$limit:8000});w.execute('loan20');
  for(let j=0;j<20;j++){
    w.book()[0].$sites[0].cargo.hullparts.count=400+j*3;
    w.world.yards[0].builds.inprogress=j%2===0?[{isshipbuild:true,iscancelled:false,faction:w.faction.argon}]:[];
    w.step();
  }
  const out=new URL('../local/lua/',import.meta.url);
  mkdirSync(out,{recursive:true});
  const lua=v=>Array.isArray(v)?'{'+v.map(lua).join(',')+'}':typeof v==='object'&&v!=null?'{'+Object.entries(v).map(([k,x])=>'['+JSON.stringify(k)+']='+lua(x)).join(',')+'}':JSON.stringify(v);
  writeFileSync(new URL('first-quote.lua',out),'return '+lua(priorAccount().packet())+'\n');
  assert.equal(w.packet().$orders,1,'UI replay needs an unfilled bid to test cancellation');
  assert.equal(w.packet().$holding,2,'UI replay needs a spot and a short position');
  writeFileSync(new URL('packet.lua',out),'return '+lua(w.packet())+'\n');
  const emit=(file,w)=>writeFileSync(new URL(file+'.lua',out),'return '+lua(w.packet())+'\n');
  emit('observation',observationExample(makeWorld));
  emit('statement',reportExample(makeWorld));
  emit('distribution',distributionExample(makeWorld));
  emit('supply',supplyExample(makeWorld));
  emit('forecast',forecastExample(makeWorld));
  const trial=makeWorld(null,false,111,c=>{
    const a=plant(c);
    for(const site of c.world.sites)
      if(site!==a&&site.trueowner===a.trueowner&&site.originalproduct===a.originalproduct)site.isknown=false;
  });
  trial.step();trial.cmd('open');emit('shadow',trial);
  const factory=makeWorld(null,false,111,c=>plant(c));
  factory.step();factory.cmd('scope',1);emit('production',factory);
  const position=picture();
  emit('empty-account',makeWorld());
  const top=makeWorld();
  moveMoney(top,'deposit',10000000);
  Object.assign(top.x.$Access,{$tier:8,$xp:24000});
  top.cmd('open');
  top.trade('limitshort',{$lev:1000,$qty:100,$limit:top.book()[0].$price+1000,$trigger:1});
  emit('max-rank',top);
  Object.assign(top.x.$Access,{$tier:1,$xp:0});top.cmd('open');emit('paused-order',top);
  const machine=makeWorld(null,false,111,machineFixture);
  machine.world.machine.yard.cargo.ore.count=100;machine.step(4);
  machine.cmd('select',machine.book().find(s=>s.$code==='XEN-S').$id);
  emit('xenon',machine);
  emit('position',position);
  position.request('increase',{$ticket:1,$qty:1000,$lev:100});
  emit('pending-add',position);
  position.request('confirm');
  emit('added',position);
  position.trade('long',{$qty:48,$lev:12});
  emit('two',position);
  const full=priorAccount(replay[0]);
  const b=full.book()[0];
  // Only the UI stress test perturbs stock to fill the shortest chart.
  for(let j=0;j<92;j++){
    b.$sites[0].cargo.hullparts.count=Math.round(3800+400*Math.sin(j*0.24)+75*Math.cos(j*1.5));
    full.step();
  }
  full.trade('long',{$qty:311,$lev:20});full.trade('buy',{$qty:9});full.trade('limitshort',{$qty:33,$lev:75,$limit:b.$price+100});
  emit('full',full);
  const historic=historicalRuns[2].w;
  moveMoney(historic,'deposit',10000000);
  historic.x.$Access.$tier=5;historic.x.$Access.$xp=2160;historic.cmd('open');
  historic.cmd('select',5);historic.trade('long',{$lev:100,$qty:1000});
  emit('historic',historic);
}
if(process.argv.includes('--flow')){
  const {runFlow,runLargeWire}=await import('./test-flow.mjs');
  const prefix=process.argv[process.argv.indexOf('--flow')+1];
  runLargeWire(makeWorld(),prefix);
  runFlow(makeWorld(),prefix);
}

// End-to-end public observations, information asymmetry and simulated trades.
// No game files, external data or actual accounts are opened by this test.
import assert from 'node:assert/strict';
import {inputs} from './lab-inputs.mjs';
import {createSandbox} from './md-sandbox.mjs';
import {cases} from '../lab/presets.mjs';
import {scenarioLab} from '../lab/model.mjs';
import {wire} from '../lab/news.mjs';
const b=inputs(),lab=scenarioLab(createSandbox,b);
const region=(f,code)=>f.regs.find(r=>r.cc===code);
const stock=(f,code)=>f.prices.find(p=>p.origin===code);
const effect=(f,code)=>stock(f,code).px/stock(f,code).base-1;
const play=(c,end=18)=>{
  const frames=[];lab.run(c,f=>frames.push(f),end);
  assert.equal(frames.length,end+8);
  return frames;
};
const byTime=(a,t)=>a[t+7];
let weights=0,steps=0;
function checkTape(f,previous){
  steps++;
  assert.equal(f.prices.length,220);
  assert.equal(new Set(f.prices.map(p=>p.code)).size,220);
  assert.deepEqual([1,2,3,4].map(t=>f.prices.filter(p=>p.type===t).length),[139,23,17,41]);
  for(const p of f.prices){
    assert.ok(p.px>0&&Number.isSafeInteger(p.px),p.code);
    assert.ok(p.base>0&&Number.isSafeInteger(p.base));
    if(p.type!==1)continue;
    assert.ok(p.px>=p.lower&&p.px<=p.upper,JSON.stringify([p.code,p.px,p.lower,p.upper]));
    if(previous)assert.ok(Math.abs(p.px-previous.prices[p.id-1].px)<=previous.prices[p.id-1].px*.03001+1);
    if(p.earnings){
      const v=p.earnings;assert.ok(v.v>0&&v.depth>=1500&&Math.abs(v.premium)<=2450);
      assert.ok(Math.abs(v.expect-v.v*(1+v.premium/10000))<.0001);
    }
  }
  for(const [i,[base,quote]] of [['ARG','TEL'],['PAR','TEL'],['ARG','PAR']].entries()){
    const pair=f.prices[i+14],a=stock(f,base+'-CR'),q=stock(f,quote+'-CR');
    assert.equal(pair.type,3);
    // The reported legs are truncated separately, including in the game.
    assert.ok(pair.px>=Math.floor(10000*a.px/(q.px+1))-1&&pair.px<=Math.ceil(10000*(a.px+1)/q.px)+1);
  }
  if(!previous)return;
  for(const ix of f.prices.filter(p=>p.type===2)){
    const constituents=f.prices.filter(p=>p.type===1&&(p.sites.length||p.network==='haul')&&(p.id!==10||f.minute>=60)&&
      (ix.cc==='XSE'||ix.cc===p.cc)&&(!ix.group||ix.group===p.group));
    let prior=0,diff=0;
    for(const p of constituents){
      const old=previous.prices[p.id-1].px;
      prior+=old*p.shares;diff+=(p.px-old)*p.shares;
    }
    if(!ix.valid||!prior)continue;
    weights++;
    const before=previous.prices[ix.id-1].px;
    const expected=Math.min(1000000,Math.max(1,Math.round(before*(1+diff/prior))));
    assert.equal(ix.px,expected,[ix.code,f.t,ix.px,expected].join(' '));
  }
}
const main=play(cases.siege,28);
const at=t=>byTime(main,t),arg=t=>region(at(t),'ARG');
for(const [i,f] of main.entries())checkTape(f,main[i-1]);
assert.ok(main.filter(f=>f.t<3).every(f=>f.prices.every(p=>p.px===p.base)));
assert.equal(Object.keys(at(0).areas).filter(s=>!s.endsWith('-Y')).length,627+27);
assert.ok(at(2).intel.hp<100);assert.equal(at(2).areas[cases.siege.hq].hp,100);
assert.equal(at(5).areas[cases.siege.hq].hp,at(2).intel.hp);
assert.equal(arg(5).halt,5);assert.equal(arg(10).halt,0);
assert.equal(main.filter(f=>region(f,'ARG').halt>0).length,5);
assert.ok(at(5).prices.filter(p=>p.type===3).every(p=>p.active));
assert.equal(stock(at(5),'ARG-11').active,false);
assert.equal(stock(at(5),'ARG-11').px,stock(at(9),'ARG-11').px);
assert.notEqual(stock(at(5),'ARG-CR').px,stock(at(9),'ARG-CR').px);
assert.equal(stock(at(10),'ARG-11').band,-1);
assert.equal(stock(at(14),'TEL-11').band,1);
assert.ok(arg(12).navy===11&&arg(12).transport===7&&region(at(12),'TER').navy===3);
assert.equal(arg(12).replacement,-1);
assert.equal(arg(12).land,arg(12).baseLand-1);
for(const t of [12,13])assert.equal(stock(at(t),'ARG-11').cc,'ARG');
const moved=stock(at(14),'ARG-11'),first=stock(at(0),'ARG-11');
assert.equal(moved.code,'TER-ARG-11');assert.equal(moved.cc,'TER');assert.equal(moved.id,first.id);
assert.equal(moved.shares,first.shares);assert.equal(moved.ref,first.ref);
assert.equal(moved.lower,first.lower);assert.equal(moved.px,first.lower);
assert.equal(at(14).areas[moved.hq].cc,'ARG');
assert.ok(Object.values(at(8).areas).filter(s=>s.cc==='ARG'&&s.area!==first.where).every(s=>s.hp===100));
const privateNews=wire(b,cases.siege,main.slice(0,10),true);
const publicNews=wire(b,cases.siege,main.slice(0,10),false);
assert.ok(privateNews.some(s=>s.level==='private'));
assert.ok(!publicNews.some(s=>s.level==='private'||s.group==='F-01'||s.group==='F-03'));
const all=wire(b,cases.siege,main,true);
assert.ok(all.every(n=>n.at>=n.origin));
const report=all.filter(s=>s.group==='F-03');
assert.equal(report.filter(s=>s.level==='claim').length,2);
assert.equal(report.filter(s=>s.level==='verified').length,1);
assert.ok(report.find(s=>s.level==='verified').at>report.find(s=>s.level==='claim').at);
assert.ok(all.filter(s=>s.source==='船厂采购处').length<=2);
assert.equal(all.filter(s=>/触发大盘熔断/.test(s.title)).length,1);
assert.ok(all.some(s=>s.source==='上市委员会'));
const id=first.id,order=(t,op,ticket=0,lev=5,qty=100)=>({t,op,ticket,id,lev,qty});
const ops=[order(0,'short'),order(1,'increase',1),order(2,'long',0,100),order(6,'close',1),order(14,'increase',1),order(15,'close',1)];
const trades=lab.practice(cases.siege,main,ops),account=t=>byTime(trades,t);
assert.equal(account(-1).nav,10000000);assert.equal(account(1).positions[0].$qty,200);
assert.match(account(3).last,/保证金强平/);
assert.match(account(6).last,/休市/);assert.equal(account(6).positions.length,1);
assert.equal(account(14).positions[0].$symbol,first.id);
assert.match(account(14).last,/封板/);assert.equal(account(14).float,(first.px-moved.px)*200);
assert.equal(account(15).cash,10293360);assert.equal(account(15).positions.length,0);
assert.equal(account(15).nav,account(28).nav);
assert.throws(()=>lab.practice(cases.siege,main,[order(0,'withdraw')]),/试单类型/);
const triggerOrders=[
  {...order(0,'limitshort'),trigger:-1,limit:15600,autocap:150000},
  {...order(4,'atexit',1),trigger:-1,limit:14400}
];
const result=lab.practice(cases.siege,main,triggerOrders);
const auto=t=>byTime(result,t);
assert.equal(auto(0).queued.length,1);assert.equal(auto(0).frozen,313560);assert.equal(auto(0).nav,10000000);
assert.equal(auto(2).positions.length,0);assert.equal(auto(3).positions[0].$entry,15362);
assert.equal(auto(3).positions[0].$autoCap,150000);assert.equal(auto(3).frozen,0);
assert.equal(auto(9).positions.length,1);assert.match(auto(10).last,/到价平仓/);
assert.equal(auto(28).positions.length,0);assert.equal(auto(28).cash,10107937);
const capped=lab.practice(cases.siege,main,[{...order(0,'long',0,20),autocap:100000}]);
assert.deepEqual([0,3,4,7,10].map(t=>byTime(capped,t).positions[0].$autoUsed),[0,47500,93500,93500,100000]);
assert.equal(byTime(capped,14).positions[0].$autoCap,100000);
console.log('OK lab orders · price gap, FX precision, reserve and automatic margin ceiling');
console.log('OK siege · 3-minute lead, 2 claims, 1 audit, 5-minute halt, limits, migration and practice P&L');
for(const name of ['border','upset','shipyard','power','dump','quiet','xenon']){
  const c=cases[name],frames=play(c),end=frames.at(-1),ten=byTime(frames,10);
  for(const [i,f] of frames.entries())checkTape(f,frames[i-1]);
  if(c.kind!=='war')assert.ok(frames.every(f=>f.regs.every(r=>!r.navy&&!r.transport)&&!f.intel.occupied));
  switch(name){
    case 'border':
      assert.ok(frames.every(f=>!region(f,'ARG').halt));
      assert.ok(Math.abs(effect(end,'ARG-IX'))<.01);
      assert.ok(region(byTime(frames,3),'ARG').prior>.5);break;
    case 'upset':
      assert.equal(region(end,'TER').navy,17);assert.equal(region(end,'ARG').navy,1);
      assert.equal(stock(end,'ARG-11').cc,'ARG');
      assert.ok(effect(end,'TER-CR')<effect(at(18),'TER-CR'));
      assert.ok(effect(end,'ARG-CR')>effect(at(18),'ARG-CR'));break;
    case 'shipyard': {
      const y=ten.areas['ARG-Y'],h=y.lines.find(v=>v[0]==='hullparts'),q=stock(ten,'ARG-11').yard;
      assert.equal(y.queue,27);assert.ok(h[1]<h[2]*.2&&h[3]>0&&h[7]===0);
      assert.equal(q.$requested,h[3]);assert.equal(q.$stored,h[1]);assert.equal(q.$received,0);
      assert.ok(y.lines.some(v=>v[7]>0));assert.ok(region(end,'ARG').made>0);
      assert.ok(effect(end,'ARG-11')>0);assert.equal(effect(end,'TER-CR'),0);break;
    }
    case 'power':
      assert.ok(effect(end,'ARG-07')>0&&effect(end,'ARG-11')<0);
      assert.ok(region(ten,'ARG').running<region(ten,'ARG').baseRunning);
      assert.ok(region(ten,'ARG').workers<region(ten,'ARG').baseWorkers);break;
    case 'dump':
      assert.ok(stock(ten,'ARG-11').stock>stock(frames[0],'ARG-11').stock);
      assert.ok(ten.areas[first.hq].lines[0][7]>0&&effect(end,'ARG-11')<0);break;
    case 'xenon':
      assert.ok(end.contest);assert.equal(stock(end,'ARG-11').cc,'ARG');
      for(const code of ['XEN-07','XEN-K','XEN-S','XEN-IX','XEN-CR']){
        assert.ok(frames.some(f=>stock(f,code).active),code);
        assert.ok(frames.some(f=>effect(f,code)!==0),code);
      }
      assert.ok(region(end,'ARG').navy>0&&region(end,'ARG').transport>0);
      assert.ok(!wire(b,c,frames,true).some(n=>n.source.startsWith('XEN 作战')));break;
    case 'quiet':
      assert.ok(frames.every(f=>f.prices.every(p=>p.px===p.base)));
      assert.ok(frames.every(f=>f.regs.every(r=>!r.halt)));break;
  }
  console.log('OK '+name+' · ARG-IX '+(100*effect(end,'ARG-IX')).toFixed(2)+'% vs control');
}
const buildUp=play({...cases.siege,warning:true},4);
const afterWarning=region(byTime(buildUp,3),'ARG');
assert.ok(afterWarning.prior>.65&&afterWarning.surprise<arg(3).surprise);
const tape=play({...cases.quiet,background:'tape'},6);
assert.ok(tape.every(f=>f.prices.every(p=>p.px===p.base)));
assert.ok(tape.some(f=>f.prices.some(p=>p.px!==tape[0].prices[p.id-1].px)));
console.log('Scenario lab OK · '+steps+' frames, '+weights+' cap-weighted index returns, 8 presets, warning and history controls.');

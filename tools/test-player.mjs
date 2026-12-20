// End-to-end, using the native Helper in test-native-ui.mjs. Player actions
// enter through Lua button handlers. No game process, save or wallet is opened.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createSandbox} from './md-sandbox.mjs';
import {machineFixture} from './machine-fixture.mjs';
import {runDeskSession} from './test-flow.mjs';

export function runPlayer(native,prefix){
  const xml=readFileSync('extension/x4m_exchange/md/x4m_exchange.xml','utf8');
  const {makeWorld}=createSandbox(xml,assert,{zeroEqualsNull:true});
  const w=makeWorld(null,false,111,machineFixture),x=w.x,records=[];
  const start=w.player.money;
  const script=native+'\n'+readFileSync(new URL('test-player.lua',import.meta.url),'utf8');
  let previousCash=0,previousDebt=0,previousCommand='',previousWallet=start;
  const advance=(action,n)=>{
    assert.ok(Number.isInteger(n)&&n>0&&n<=720);
    const yard=w.world.machine.yard;
    if(action==='shortage')yard.cargo.ore.count=100;
    else if(action==='resupply')yard.cargo.ore.count=980;
    else if(action==='delay'){
      w.player.age+=60*n;w.runCue('Clock');return;
    }else assert.equal(action,'tick');
    w.step(n);
  };
  const observe=(request,s)=>{
    const cmd=request.$cmd||request.action;
    if(cmd==='leave'){assert.equal(s,undefined);return}
    assert.ok(s&&s.$rev===x.$Revision,cmd);
    const key=cmd==='confirm'?previousCommand:cmd;
    const principal=s.$bank.$principal;
    const wallet=w.player.money;
    if(wallet!==previousWallet){
      assert.ok(cmd==='confirm'&&['withdraw','deposit'].includes(key),'wallet touched by '+key);
      assert.equal(s.$cash-previousCash,previousWallet-wallet,'one-sided transfer');
    }
    if(cmd==='loan'){
      assert.equal(request.$symbol,undefined);
      assert.ok(Number.isInteger(request.$loanhi)&&Number.isInteger(request.$loanlo));
      if(s.$pending==='loan')assert.equal(s.$amount,(request.$loanhi*10000+request.$loanlo)*100);
    }
    if(s.$pending){
      assert.equal(s.$cash,previousCash,cmd+' changed cash during review');
      assert.equal(s.$debt,previousDebt,cmd+' changed debt during review');
    }
    if(cmd==='confirm'&&key==='loan'&&s.$debt>previousDebt){
      assert.equal(s.$cash-previousCash,principal);
      assert.equal(s.$debt,principal+Math.ceil(principal*s.$bank.$bp/10000));
    }
    const cash=s.$cash;
    for(const k of ['$nav','$cash','$invested','$float','$frozen','$locked','$debt']){
      assert.ok(Number.isSafeInteger(s[k]),cmd+' invalid '+k);
      if(!['$nav','$float'].includes(k))assert.ok(s[k]>=0,cmd+' negative '+k);
    }
    assert.equal(s.$nav,cash+s.$invested+s.$float+s.$locked+s.$frozen-s.$debt,'NAV '+cmd);
    assert.equal(s.$holding,s.$positions.length);
    assert.equal(s.$orders,s.$items.filter(p=>p.$order).length);
    assert.ok(s.$access.$xp>=(records.at(-1)?.xp??0));
    assert.equal(s.$maxlev,Math.min(s.$access.$owned,s.$access.$cap));
    assert.ok(s.$wallet.$available>=0&&s.$wallet.$available<=cash);
    assert.equal(wallet,start+w.world.transfers.reduce((a,v)=>a+v,0));
    records.push({minute:s.$minute,cmd,op:key,code:s.$items[s.$selected-1].$code,rev:s.$rev,
      cash,nav:s.$nav,debt:s.$debt,wallet,available:s.$wallet.$available,exposure:s.$invested,
      pnl:s.$float,reserved:s.$locked+s.$frozen,holdings:s.$holding,orders:s.$orders,
      xp:s.$access.$xp,level:s.$access.$tier,net:s.$access.$net,maxlev:s.$maxlev,
      score:s.$bank.$score,limit:s.$bank.$limit,pending:s.$pending,message:s.$message});
    previousWallet=wallet;previousCash=cash;previousDebt=s.$debt;previousCommand=s.$pending||'';
  };
  let events;
  try{events=runDeskSession(w,prefix,script,advance,observe)}
  catch(e){
    console.error('Last player states:',records.slice(-3).map(r=>[r.minute,r.cmd,r.op,r.code,r.cash,r.debt,r.message]));
    throw e;
  }
  assert.equal(x.$Visible,false);assert.equal(x.$Positions.length,0);
  assert.equal(x.$Debt,0);assert.equal(x.$Cash,0);assert.equal(x.$Reserved,0);
  assert.ok(records.some(r=>r.cmd==='confirm'&&r.op==='loan'&&r.cash===117823200&&r.debt===5100000));
  assert.ok(records.some(r=>r.score<100),'missing delinquency path');
  for(const code of ['XEN-07','XEN-S','XEN-K','XEN-IX','XEN-CR','XCF-11']){
    assert.ok(records.some(r=>r.code===code&&r.holdings>0),'untraded '+code);
  }
  mkdirSync('local/live-tests',{recursive:true});
  writeFileSync('local/live-tests/player-session.json',JSON.stringify(records,null,2));
  console.log('X4 player walk passed · '+events+' native menu events, '+records.length+' checked snapshots, '+x.$Minute+' game minutes, '+w.world.transfers.length+' confirmed mock wallet transfers.');
}

// Exercise the real MD event and trading actions without running X4.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createSandbox} from './md-sandbox.mjs';
const source=readFileSync(new URL('../extension/x4m_exchange/md/x4m_exchange.xml',import.meta.url),'utf8');
const {makeWorld}=createSandbox(source,assert);
const w=makeWorld(),x=w.x,symbol=2;
assert.equal(x.$Cash,0);
// Only a confirmed native deposit funds this fixture. No web command may
// change the wallet or add to that one transfer.
w.request('deposit',{$amount:10000000});
w.request('confirm',{$confirmop:'deposit',$confirmamount:10000000});
const native=w.packet();
const item=w.book()[symbol-1];
assert.ok(item.$active);
let r=0;
const send=(cmd,extras={})=>{
  const args={$channel:42,$receipt:++r,$cmd:cmd,$rev:x.$Revision,$price:item.$price,$symbol:symbol,$qty:10,
    $lev:5,$limit:0,$trigger:0,$amount:0,$ticket:0,$autocap:0,...extras};
  w.runCue('WebInput',{param3:args});
  return w.player.entity.$X4M_Live;
};
const state=()=>JSON.stringify([x.$Cash,x.$Positions,x.$Debt,x.$Wallet,x.$Bank,x.$Pending,x.$Qty,x.$Lev,
  x.$Ticket,x.$Limit,x.$Trigger,x.$AutoBudget,x.$Revision,x.$Pick,x.$Reserved,x.$Fills,item.$order,w.player.money]);
function deny(cmd,attrs){
  const prior=state();
  const res=send(cmd,attrs);
  assert.ok(!res?.$applied,cmd);
  assert.equal(state(),prior,'invalid command modified book: '+cmd);
}
const original=state();
deny('buy');
let quote=send('connect');
assert.equal(quote.$selected,symbol);
assert.equal(state(),original);
assert.equal(native.$selected,1);
assert.equal(quote.$rev,native.$rev);
assert.equal(quote.$maxlev,5);
assert.equal(quote.$rank.$tier,1);assert.equal(quote.$rank.$next,10);
assert.ok(!('$access' in quote));
for(const op of ['license','levcap','long','short','limitlong','limitshort'])deny(op,{$lev:op.startsWith('limit')?1000:6,$value:10});
assert.equal(quote.$items[1].$price,native.$items[1].$price);
assert.ok(quote.$items[1].$bars.length>0);
assert.ok(!['$wallet','$bank','$founder','$message','$due','$apply','$pending'].some(k=>k in quote));
send('received');assert.equal(w.player.entity.$X4M_Live,undefined);
for(const op of ['confirm','deposit','withdraw','loan','loan20','loan50','repay','issue','subscribe','unsubscribe','open','leave','scope','select','colors','fav','add','execute','reload'])
  deny(op,{$confirmop:'withdraw',$confirmamount:1000,$amount:1000});
for(const attr of [{$qty:0},{$qty:1.2},{$qty:1000001},{$price:0},{$rev:0},{$lev:101},{$ticket:1},{$trigger:1},{$amount:88},
  {$limit:1},{$autocap:1},{$symbol:-1},{$symbol:1.5},{$symbol:90000},{$receipt:0},{$channel:2},{$channel:0}])deny('buy',attr);
deny('limitshort',{$limit:0});deny('autofund',{$ticket:1});deny('fund',{$amount:1});
deny('close',{$ticket:0});deny('atexit',{$ticket:1,$limit:100});
w.request('deposit',{$amount:10000});
assert.equal(x.$Pending,'deposit');
deny('buy');deny('confirm',{$confirmop:'deposit',$confirmamount:10000});
assert.equal(send('sync').$busy,true);
assert.equal(x.$Pending,'deposit');
w.cmd('dismiss');
const selected=x.$Pick,qty=x.$Qty,lev=x.$Lev;
const ok=(op,args)=>{
  const rev=x.$Revision;
  const p=send(op,args);
  assert.ok(p.$applied,op+': '+p.$answer);
  assert.equal(p.$receipt,r);
  assert.equal(p.$rev,rev+1);
  assert.equal(x.$Pick,selected);
  assert.equal(x.$Qty,qty);assert.equal(x.$Lev,lev);
  if(x.$Visible){
    const local=w.packet();
    assert.equal(local.$cash,p.$cash);
    assert.equal(local.$nav,p.$nav);
    assert.equal(local.$selected,selected);
    assert.equal(local.$rev,p.$rev);
  }
  return p;
};
ok('buy');deny('buy',{$receipt:r});deny('sell',{$rev:x.$Revision-1});ok('sell');
for(const [order,dir,trigger] of [['bid',1,1],['limitlong',2,1],['limitshort',-2,-1]]){
  ok(order,{$limit:item.$price,$trigger:trigger});assert.equal(item.$order,dir);ok('cancel');assert.equal(item.$order,0);
}
ok('buy');ok('ask',{$limit:item.$price+10,$trigger:1});assert.equal(item.$order,-1);ok('cancel');ok('sell');
w.cmd('leave');
assert.equal(w.packet(),undefined);
for(const op of ['long','short']){
  const p=ok(op,{$lev:5,$autocap:200000}).$positions[0];
  assert.equal(p.$side,op==='long'?1:-1);
  const key={$ticket:p.$ticket};
  ok('increase',key);ok('reduce',key);ok('guard',key);ok('fund',{...key,$amount:1000});
  ok('autofund',{...key,$autocap:250000});
  ok('atexit',{...key,$limit:item.$price+40,$trigger:1});
  assert.equal(p.$exitWhen,1);ok('noexit',key);ok('stopfund',key);
  ok('close',key);
  assert.equal(x.$Positions.length,0);
  assert.equal(w.packet(),undefined);
}
w.step();quote=send('sync');assert.equal(quote.$minute,1);
assert.equal(quote.$cash,x.$Cash);
send('disconnect');assert.equal(w.player.entity.$X4M_Live,undefined);
deny('connect');deny('buy');
w.cmd('open');send('connect',{$channel:77});send('received',{$channel:77});
deny('buy');deny('buy',{$channel:77,$receipt:0});
send('sync',{$channel:77});
assert.equal(w.player.entity.$X4M_Live.$channel,77);
const saved=state();
w.runCue('WebReload',{});
assert.equal(w.world.webResets,1);
assert.equal(state(),saved);
assert.equal(w.player.entity.$X4M_Live,undefined);
deny('buy',{$channel:77});
assert.equal(send('sync',{$channel:77}),undefined);
assert.deepEqual(w.world.transfers,[-10000000]);
assert.equal(w.player.money,1015000000);
console.log('Live MD passed · 18 market operations, 19 forbidden commands, stale quotes, duplicate receipts, native preview, disconnected game and session changes. No wallet access.');

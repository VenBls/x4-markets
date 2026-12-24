// Run through the MD preview/confirm path, with fresh test capital in cents.
import {mirror} from './save-mirror.mjs';
import assert from 'node:assert/strict';
const [prefix,strategy='basket',seed='111',offset='0',delay='0',duration='1']=process.argv.slice(2);
const single=/^(long|short):([A-Z0-9-]+)$/.exec(strategy);
assert.ok(Number.isInteger(+duration)&&+duration>=1&&+duration<=(single?.[2]==='XSE-ALL'?1440:single?120:59));
// Optional single-symbol probe, e.g. long:XCF-41 111 0 0 60.
assert.ok(single||['basket','basketOnce','index','flat'].includes(strategy));
const {world:w,step,end}=mirror(prefix,'hold',+seed,+delay);
const x=w.x,start=10000000;
w.cmd('open');
w.request('deposit',{$amount:start});
w.request('confirm',{$confirmop:'deposit',$confirmamount:start});
assert.equal(x.$Cash,start);
function order(side){
  const legs=w.book().filter(s=>s.$active&&(single?s.$code===single[2]:strategy==='index'?s.$code==='XSE-ALL':s.$kind===4));
  assert.ok(legs.length,'No executable quote');
  const target=Math.floor(x.$Cash*4/legs.length);
  const initial=x.$Cash;
  let gross=0;
  for(const s of legs){
    const qty=Math.floor(target/s.$price);
    if(!qty)continue;
    w.cmd('select',s.$id);
    w.trade(side,{$qty:qty,$lev:5});
    assert.ok(x.$Positions.some(p=>p.$symbol===s.$id),x.$Message);
    gross+=qty*s.$price;
  }
  return {minute:x.$Minute,side,initial,gross,orders:x.$Positions.length};
}
function close(entry){
  entry.remaining??=x.$Positions.length;
  for(const p of x.$Positions.slice()){
    if(!w.book()[p.$symbol-1].$active)continue;
    w.cmd('select',p.$symbol);
    w.trade('close',{$ticket:p.$ticket});
  }
  if(x.$Positions.length)return false;
  assert.equal(x.$Clearing.$arrears+x.$Clearing.$unpaid,0);
  console.log(JSON.stringify({...entry,exit:x.$Minute,cash:x.$Cash,
    withdrawable:x.$Wallet.$available,pct:+((x.$Cash/entry.initial-1)*100).toFixed(3)}));
  return true;
}
let entry;
if(single){
  assert.ok(Number.isInteger(+offset)&&+offset>=0&&+offset+(+duration)<=end);
  w.cmd('leave');
  for(let i=0;i<+offset;i++)step();
  w.cmd('open');entry=order(single[1]);w.cmd('leave');
  for(let i=0;i<+duration;i++)step();
  w.cmd('open');if(close(entry))entry=null;
}else for(let m=0;m<=end;m++){
  if(m)step();
  const short=m>=60+(+offset)&&(m-(+offset))%60===0&&m+(+duration)<=end;
  if(m===0||short||entry&&m>=(entry.side==='short'?entry.minute+(+duration):60)){
    w.cmd('open');
    if(m===0){
      if(strategy==='flat'){
        close(order('long'));close(order('short'));
        assert.ok(x.$Cash<start);
        break;
      }
      if(strategy==='basketOnce'||strategy==='basket'&&+offset===0)entry=order('long');
    }else{
      if(entry&&close(entry))entry=null;
      if(strategy==='basketOnce'&&!entry)break;
      if(short&&!entry)entry=order('short');
    }
    w.cmd('leave');
  }
}
assert.ok(!entry,'Position still open at last observation');
w.cmd('open');
const amount=x.$Cash;
assert.equal(x.$Wallet.$available,amount);
w.request('withdraw',{$amount:amount});
w.request('confirm',{$confirmop:'withdraw',$confirmamount:amount});
w.request('confirm',{$confirmop:'withdraw',$confirmamount:amount});
assert.deepEqual(w.world.transfers,[-start,amount]);
assert.equal(x.$Cash,0);

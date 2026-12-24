// No engine or saves. Exercise the actual script, two possible null semantics.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createSandbox} from './md-sandbox.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const xml=read('extension/x4m_exchange/md/x4m_exchange.xml');
const tape=JSON.parse(read('evidence/desk-replay.json')).tapes[0];
for(const zeroEqualsNull of [false,true]){
 const {makeWorld,resumeWorld}=createSandbox(xml,assert,{zeroEqualsNull});
 const fresh=()=>{
  const w=makeWorld(null,false,111),s=w.book()[0];
  w.request('deposit',{$amount:50000000});
  w.request('confirm',{$confirmop:'deposit',$confirmamount:50000000});
  assert.equal(w.x.$Cash,50000000);
  s.$price=10000;s.$spreadBP=4;s.$bookDepth=1000;
  return w;
 };
 // Price 100 Cr. Each bp costs exactly 1 cent per unit.
 const cumulative=n=>9*n+2*Math.max(0,n-100)+6*Math.max(0,n-500)+12*Math.max(0,n-1000);
 for(const mode of ['buy','long','short']){
  let w=fresh(),s=w.book()[0];
  w.trade(mode,{$qty:1200,$lev:5});
  assert.equal(w.x.$Positions[0].$paid,cumulative(1200));
  w.trade('close',{$ticket:1});
  assert.equal(w.x.$Cash,50000000-cumulative(2400));
  w=fresh();s=w.book()[0];
  w.trade(mode,{$qty:100,$lev:5});
  w.trade('increase',{$ticket:1,$qty:400});
  w=resumeWorld(w);w.cmd('open');s=w.book()[0];
  assert.equal(s.$swept,500);
  w.trade('increase',{$ticket:1,$qty:700});
  assert.equal(w.x.$Positions[0].$paid,cumulative(1200));
  if(mode==='buy'){
   w.trade('sell',{$qty:300});w.trade('sell',{$qty:900});
  }else{
   w.trade('reduce',{$ticket:1,$qty:300});w.trade('close',{$ticket:1});
  }
  assert.equal(s.$swept,2400);
  assert.equal(w.x.$Cash,50000000-cumulative(2400));
  assert.equal(w.packet().$items[0].$swept,2400);
  w.step();w.cmd('open');assert.equal(w.packet().$items[0].$swept,0);
 }
 {
  const w=fresh(),s=w.book()[0],x=w.x;
  w.trade('limitlong',{$qty:1200,$lev:5,$limit:10000,$trigger:1});
  assert.equal(s.$locked,2400000+cumulative(1200));assert.equal(s.$swept,undefined);
  w.trade('cancel');assert.equal(x.$Cash,50000000);
  w.trade('buy',{$qty:1000000});assert.equal(s.$swept,undefined);
  w.trade('long',{$qty:500,$lev:5});w.trade('short',{$qty:700,$lev:5});
  assert.equal(x.$Positions.length,1);assert.equal(x.$Positions[0].$qty,200);
  assert.equal(x.$Cash,50000000-cumulative(1200)-400000);
 }
 {
  const w=fresh(),s=w.book().find(u=>u.$kind===4&&u.$active);
  assert.ok(s);w.cmd('select',s.$id);s.$expiry=w.x.$Minute+1;
  w.step();w.cmd('open');assert.equal(s.$expiring,false);
  s.$spreadBP=10;w.trade('long',{$qty:10,$lev:5});
  assert.equal(s.$swept,10);assert.ok(w.x.$Positions[0].$paid>=Math.ceil(s.$price/100)+Math.ceil(s.$price/200));
 }
 function economy(factor){
  const w=makeWorld(tape,false,111,c=>c.player.age=7200);
  const idx=w.book()[13],opening=idx.$price;
  for(const a of w.world.sites){
   const k=a.originalproduct.id;a.sellprice[k]=Math.round(a.sellprice[k]*factor);
   a.cargo[k].count=Math.round(a.cargo[k].count*(2-factor));
  }
  w.step();const first=idx.$price/opening-1;
  w.step(15);
  return [first,idx.$price/opening-1];
 }
 const down=economy(.94),up=economy(1.06),flat=economy(1);
 assert.ok(Math.abs(down[0])<.002&&Math.abs(up[0])<.002);
 assert.ok(down[1]<flat[1]-.005&&up[1]>flat[1]+.005);
 console.log('Depth, risk spread, netting, partial sales, expiry and macro response OK', {zeroEqualsNull,down,up,flat});
}

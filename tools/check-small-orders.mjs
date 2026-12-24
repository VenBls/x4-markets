// Replay selected recorded fills in isolated MD accounts at the recorded quote.
// One live slot per account, underlying identifiers only affect which depth was
// used this minute. No Markov forecasts, no live money, no artificial price path.
import {createSandbox} from './md-sandbox.mjs';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const vm=createSandbox(readFileSync('extension/x4m_exchange/md/x4m_exchange.xml','utf8'),assert);
export function account(kind,initial){
 const w=vm.makeWorld(null,false,111),x=w.x;
 w.request('deposit',{$amount:initial});
 w.request('confirm',{$confirmop:'deposit',$confirmamount:initial});
 const s=w.book().find(q=>q.$kind===kind&&q.$active);
 assert.ok(s);
 w.cmd('select',s.$id);
 let last=-1;
 return (m,i,r,side,n,exit,due,cash)=>{
   x.$Minute=m;
   if(i!==last){s.$swept=0;last=i}
   Object.assign(s,{$price:r[0],$valid:true,$active:true,$band:r[2],$bookDepth:r[3],$spreadBP:r[4]});
   if(!exit)s.$expiry=r[5];
   if(due)w.runCue('SettlePortfolio');
   else if(exit)w.trade('close',{$ticket:x.$Positions[0].$ticket});
   else w.trade(side===1?'long':'short',{$qty:n,$lev:2});
   assert.equal(x.$Positions.length,exit?0:1);
   assert.equal(x.$Cash+(exit?0:x.$Positions[0].$margin),cash,`MD mismatch at minute ${m} / instrument ${i}`);
   assert.equal(x.$Clearing.$arrears+x.$Clearing.$unpaid,0);
   assert.deepEqual(w.world.transfers,[-initial]);
 };
}

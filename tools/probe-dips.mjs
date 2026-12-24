// A forward-only test using the real order preview, confirmation and clearing.
import {mirror} from './save-mirror.mjs';
import assert from 'node:assert/strict';
const [prefix,seed='111',minDrop='0',exposure='4']=process.argv.slice(2);
assert.ok(+exposure>0&&+exposure<=4);
assert.ok(+minDrop>=0&&+minDrop<1);
const {world:w,step,end}=mirror(prefix,'hold',+seed);
const x=w.x,initial=10000000;
w.cmd('open');
w.request('deposit',{$amount:initial});
w.request('confirm',{$confirmop:'deposit',$confirmamount:initial});
w.cmd('leave');
let entry,peak=initial,maxDrawdown=0,previous=[],skipped=0;
const results=[];
for(let m=1;m<=end;m++){
  step();
  if(entry&&m>=entry.minute+5){
    const pos=x.$Positions[0];
    if(pos&&w.book()[pos.$symbol-1].$active){
      w.cmd('open');w.cmd('select',pos.$symbol);w.trade('close',{$ticket:pos.$ticket});w.cmd('leave');
    }
    if(x.$Positions.length===0){
      results.push({...entry,exit:m,net:x.$Cash-entry.cash,fees:x.$Clearing.$fees-entry.before});
      entry=null;
    }
  }
  if(!entry&&m%5===0&&m<=end-10){
    let target,drop=-Number(minDrop);
    for(const s of w.book()){
      if(s.$kind!==1||!s.$active||s.$band!==0||!previous[s.$id]||m-x.$Regions[s.$venue-1].$session>=40)continue;
      const move=s.$price/previous[s.$id]-1;
      if(move<drop){drop=move;target=s}
    }
    if(target){
      const qty=Math.floor(+exposure*Math.min(initial,x.$Cash)/target.$price),cash=x.$Cash,before=x.$Clearing.$fees;
      if(qty>0){
        w.cmd('open');w.cmd('select',target.$id);w.trade('long',{$qty:qty,$lev:5});w.cmd('leave');
        if(x.$Positions.length)entry={minute:m,code:target.$code,cash,qty,drop,before};
        else skipped++;
      }
    }
  }
  previous=[null,...w.book().map(s=>s.$active?s.$price:0)];
  peak=Math.max(peak,x.$NAV);maxDrawdown=Math.max(maxDrawdown,1-x.$NAV/peak);
}
assert.equal(x.$Positions.length,0);
assert.equal(x.$Clearing.$arrears+x.$Clearing.$unpaid,0);
assert.equal(initial+results.reduce((sum,t)=>sum+t.net,0),x.$Cash);
assert.deepEqual(w.world.transfers,[-initial]);
console.log(JSON.stringify({prefix,seed:+seed,minDrop:+minDrop,exposure:+exposure,initial,cash:x.$Cash,wins:results.filter(t=>t.net>0).length,count:results.length,
  maxDrawdown,skipped,results}));

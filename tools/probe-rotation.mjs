// Real pre-trade preview, exposure, fees, expiry and settlement on the historical feed.
import {mirror} from './save-mirror.mjs';
import assert from 'node:assert/strict';
const [prefix,mode='index',seed='111']=process.argv.slice(2);
const [kind,period,side]=({index:[2,60,'short'],winner:[1,60,'short'],future:[4,30,'long']})[mode];
const {world:w,step,end}=mirror(prefix,'hold',+seed);
const x=w.x,initial=10000000;
w.cmd('open');
w.request('deposit',{$amount:initial});w.request('confirm',{$confirmop:'deposit',$confirmamount:initial});w.cmd('leave');
let open=null,prev=[],peak=initial,dd=0,rejected=0;
const trades=[];
for(let m=0;m<=end;m++){
  if(m)step();
  if(open){
    const p=x.$Positions[0];
    if(p&&m>=open.minute+period&&w.book()[p.$symbol-1].$active){
      w.cmd('open');w.cmd('select',p.$symbol);w.trade('close',{$ticket:p.$ticket});w.cmd('leave');
    }
    if(!x.$Positions.length){
      trades.push({...open,exit:m,profit:x.$Cash-open.cash,fees:x.$Clearing.$fees-open.before});
      open=null;
    }
  }
  if(m%period===0){
    if(!open&&m&&m+period<=end){
      let best=0,s;
      for(const q of w.book()){
        if(q.$kind!==kind||!q.$active||!prev[q.$id]||q.$band)continue;
        const signal=(q.$price/prev[q.$id]-1)*(side==='short'?1:-1);
        if(signal>best){best=signal;s=q}
      }
      if(s){
        const qty=Math.min(1000000,Math.floor(4*Math.min(initial,x.$Cash)/s.$price));
        if(qty>0){
          const entry={minute:m,code:s.$code,qty,signal:best,cash:x.$Cash,before:x.$Clearing.$fees};
          w.cmd('open');w.cmd('select',s.$id);w.trade(side,{$qty:qty,$lev:5});w.cmd('leave');
          if(x.$Positions.length)open=entry;else rejected++;
        }
      }
    }
    prev=[0,...w.book().map(s=>s.$active?s.$price:0)];
  }
  peak=Math.max(peak,x.$NAV);dd=Math.max(dd,1-x.$NAV/peak);
}
assert.deepEqual(w.world.transfers,[-initial]);
assert.equal(x.$Clearing.$arrears+x.$Clearing.$unpaid,0);
assert.equal(initial+trades.reduce((a,b)=>a+b.profit,0),open?.cash??x.$Cash);
console.log(JSON.stringify({mode,initial,nav:x.$NAV,open,rejected,drawdown:dd,count:trades.length,wins:trades.filter(t=>t.profit>0).length,trades}));

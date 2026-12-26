// Reuse the actual 2.01 object graph, including closed sessions and positions.
// The minute-by-minute oracle is kept by the test only, never by the game.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {createSandbox} from './md-sandbox.mjs';
const file='extension/x4m_exchange/md/x4m_exchange.xml';
const old=createSandbox(execFileSync('git',['show','4270fbdfff31ed0e224f9107a98cae768878256e:'+file],{encoding:'utf8'}),assert);
const current=createSandbox(readFileSync(file,'utf8'),assert);
const tape=JSON.parse(readFileSync('evidence/desk-replay.json','utf8')).tapes[0];
const start=()=>{
  const w=old.makeWorld(tape);
  w.request('deposit',{$amount:10000000});
  w.request('confirm',{$confirmop:'deposit',$confirmamount:10000000});
  w.trade('buy',{$qty:3});
  w.cmd('leave');
  w.step(120);
  return w;
};
const state=w=>[w.player.money,w.x.$Cash,w.x.$Debt,w.x.$NAV,w.x.$Positions,w.book().map(s=>[s.$price,s.$ma5,s.$ma20,s.$qty])];
const series=s=>[s.$tape,s.$bars,...[6,15,30].map(n=>s.$periods?.find(h=>h.$minutes===n)?.$history??[])];
const control=start(),source=start();
const original=structuredClone(source.book().map(series));
let w=current.resumeWorld(source);
w.runCue('WebReload');w.cmd('open');
assert.deepEqual(w.book().map(series),original);
w.cmd('leave');
const duration=process.argv.includes('--long')?3000:180;
const prints=w.book().map(()=>[]);
for(let i=1;i<=duration;i++){
  w.step();
  if(i<=120){
    control.step();
    assert.deepEqual(state(w),state(control));
  }
  w.book().forEach((s,j)=>{
    if(s.$active)prints[j].push([w.x.$Minute,s.$price]);
  });
  if(i===Math.floor(duration/2)){
    w=current.resumeWorld(w);w.runCue('WebReload');
  }
  if(i%600===0)console.log('Elapsed game minutes',i);
}
const caps=[90,64,54,44,96];
const peak=caps.map(()=>0);
for(const [j,s] of w.book().entries()){
  for(const [k,rows] of series(s).entries()){
    const expected=original[j][k],size=[1,3,6,15,30][k];
    for(const [time,close] of prints[j]){
      const bucket=time-time%size,prev=expected.at(-1);
      if(k===0)expected.push({$t:time,$c:close});
      else if(prev?.$t!==bucket)expected.push({$t:bucket,$o:close,$h:close,$l:close,$c:close});
      else {prev.$h=Math.max(prev.$h,close);prev.$l=Math.min(prev.$l,close);prev.$c=close}
    }
    assert.deepEqual(rows,expected.slice(-caps[k]),s.$code+' series '+size);
    peak[k]=Math.max(peak[k],rows.length);
  }
}
if(duration>=3000)assert.deepEqual(peak,caps);
console.log('Chart history OK',tape.id,w.book().length,'symbols',duration,'minutes. Max lengths',peak);

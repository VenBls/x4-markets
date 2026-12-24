// Attribute the largest drift in the screen. Debug fields exist only inside
// this offline interpreter. Match every print against the unmodified replay.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mirror} from './save-mirror.mjs';
const [prefix,market,code='HAT-CR']=process.argv.slice(2);
const source=readFileSync('extension/x4m_exchange/md/x4m_exchange.xml','utf8');
const marker='<set_value name="$R.$strength" exact=';
assert.equal(source.split(marker).length,2);
const xml=source.replace(marker,()=>'<set_value name="$R.$debugFX" exact="[$R.$driver * 0.22 / $R.$weight,$Weights.$industry * $R.$economyMove,$Weights.$supply * $R.$funding,$SecurityBP,$PolicyBP,$R.$policyBP,$Drift]"/>'+marker);
const {world:w,step,end}=mirror(prefix,'hold',111,0,xml);
const instrument=w.book().find(s=>s.$code===code);
const area=w.x.$Regions[instrument.$country-1],base=area.$strength;
const sums=Array(7).fill(0),prints=[instrument.$price];
let count=0,product=1;
for(let i=1;i<=end;i++){
 area.$debugFX=null;step();prints.push(instrument.$price);
 if(area.$debugFX){
   const a=area.$debugFX;count++;
   for(let j=0;j<6;j++)sums[j]+=a[j];
   sums[6]+=a[6]*10000;product*=1+a[6];
 }
}
const [head,...quotes]=readFileSync(market,'utf8').trim().split(/\r?\n/).map(JSON.parse);
const i=head.assets.findIndex(a=>a[0]===code);
assert.deepEqual(prints,quotes.map(r=>r[i][0]));
const fields=['enterprise','industry','funding','security','policy','intervention','cappedTotal'];
console.log(JSON.stringify({code,count,start:prints[0],end:prints.at(-1),base,final:area.$strength,compounded:product-1,basisPoints:Object.fromEntries(fields.map((key,j)=>[key,+sums[j].toFixed(4)]))},null,2));

// Rebase a terminal window without using the first future record as a baseline.
// Usage: node tools/save-window.mjs input-prefix output-prefix 1440
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const [src,out,length='1440',option,lag='0']=process.argv.slice(2);
const dynamic=option==='--commission';
assert.ok(!option || option==='--include-unlabelled'||dynamic);
assert.ok(src && out && resolve(src)!==resolve(out));
const read=k=>JSON.parse(readFileSync(src+'-'+k+'.json','utf8'));
const meta=read('snapshot'), rows=read('candidates');
assert.ok(Number.isSafeInteger(+lag)&&+lag>=0);
meta.time-=60*Number(lag);
const minutes=Number(length),start=meta.time-minutes*60;
assert.ok(Number.isSafeInteger(minutes)&&minutes>=2&&start>=0);
// A fixed cohort requires production evidence at t0. A dynamic cohort
// can join later but never before its first output in the available history.
if(option)for(const r of read('unlabelled')){
  const first=r.cargoHistory.find(p=>p.kind==='produce' && p.time>=r.spawnTime);
  if(!first || first.time>meta.time || !dynamic&&first.time>start)continue;
  rows.push({...r,inferred:true,firstOutput:first.time});
}
function windowFor(history,key,endKey){
  const points=[];
  for(const p of history??[]){
    points.push([p.time,p[key]]);
    if(p.t2!=null)points.push([p.t2,p[endKey]]);
  }
  points.sort((a,b)=>a[0]-b[0]);
  const i=points.findLastIndex(([t])=>t<=start);
  if(i<0&&!dynamic)return [];
  return points.slice(Math.max(0,i)).filter(([t])=>t<=meta.time).map(([t,v])=>({
    time:Math.max(0,t-start),[key]:v??0
  }));
}
const selected=[];
for(const {code,owner,product,modules,productionStates,askHistory,cargoHistory,inferred,firstOutput} of rows){
  const ask=windowFor(askHistory,'priceRaw','price2Raw');
  const cargo=windowFor(cargoHistory,'v','v2');
  if(!(modules>0 && ask.length && cargo.length))continue;
  if(!dynamic && !(ask[0].priceRaw>0))continue;
  const ready=Math.max(0,(firstOutput??start)-start,cargo[0].time,ask[0].time);
  let t=ready;
  if(!(ask.findLast(a=>a.time<=ready)?.priceRaw>0))t=ask.find(a=>a.time>ready&&a.priceRaw>0)?.time;
  if(t==null)continue;
  selected.push({code,owner,product,modules,productionStates,askHistory:ask,cargoHistory:cargo,
    inferred:!!inferred,admit:Math.ceil(t/60)});
}
assert.ok(selected.length>0);
const summary={version:meta.version,build:meta.build,time:minutes*60,start,end:meta.time,
  candidates:rows.length,included:selected.length,includeUnlabelled:!!option,dynamic,
  pending:selected.filter(s=>s.admit>0).length};
for(const k of ['askHistory','cargoHistory']){
  const lists=selected.map(s=>s[k]);
  summary[k]={updates:lists.reduce((a,l)=>a+l.length-1,0),updatedSites:lists.filter(l=>l.length>1).length,
    perHour:Array.from({length:Math.ceil(minutes/60)},()=>0)};
  for(const list of lists)for(const p of list.slice(1))
    summary[k].perHour[Math.ceil(p.time/3600)-1]++;
}
writeFileSync(out+'-snapshot.json',JSON.stringify(summary,null,2));
writeFileSync(out+'-candidates.json',JSON.stringify(selected));
console.log(out,summary.included,summary.askHistory.updates,summary.cargoHistory.updates);

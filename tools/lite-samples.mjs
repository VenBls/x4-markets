// Read-only input. Only grouped prices, inventories and public station codes leave this tool.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const dll=fileURLToPath(new URL('./X4Research/bin/Release/net8.0/X4Research.dll',import.meta.url));
const destination=new URL('../evidence/lite-8.json',import.meta.url);
const matched=JSON.parse(readFileSync(new URL('../evidence/comparison-8.json',import.meta.url),'utf8'));
const file=process.argv[2];
if(!file)throw Error('Usage: node tools/lite-samples.mjs <8.00 late snapshot> [--check]');
const read=(op)=>JSON.parse(execFileSync('dotnet',[dll,op,file],{encoding:'utf8',maxBuffer:64*1024*1024}));
const summary=read('snapshot');
assert.deepEqual([summary.version,summary.build,summary.time],[matched.version,matched.build,matched.end]);
const stations=read('candidates');
const owners=['argon','teladi','paranid'], products=['hullparts','energycells','medicalsupplies'];
const step=60;
function series(history,price){
  // Do not divide compressed intervals across periods, or use future observations.
  const points=[];
  for(const event of history??[]){
    const p=price?event.priceRaw:event.v,q=price?event.price2Raw:event.v2;
    if(Number.isFinite(p))points.push([event.time,p]);
    if(event.t2!=null&&Number.isFinite(q))points.push([event.t2,q]);
  }
  points.sort((a,b)=>a[0]-b[0]);
  assert.equal(points[0]?.[0],0);
  let i=0;
  return Array.from({length:Math.floor(summary.time/step)+1},(_,t)=>{
    while(i+1<points.length&&points[i+1][0]<=t*step)i++;
    const v=points[i][1];
    assert.ok(price?v>0:v>=0);
    return v;
  });
}
const groups=[];
const pairs=owners.flatMap(owner=>products.map(product=>[owner,product]));
pairs.push(['argon','microchips']); // New listing, outside the original nine constituents.
for(const [owner,product] of pairs){
  const sources=stations.filter(s=>s.owner===owner&&s.product===product);
  assert.ok(sources.length>=3);
  const observed=sources.map(s=>[series(s.askHistory,true),series(s.cargoHistory,false)]);
  const sums=observed[0][0].map((_,i)=>[
    Math.round(observed.reduce((a,pair)=>a+pair[0][i],0)/sources.length),
    observed.reduce((a,pair)=>a+pair[1][i],0)
  ]);
  const sites=sources.map(s=>s.code).sort();
  groups.push({owner,product,sites,samples:sums});
}
const data={version:summary.version,build:summary.build,modified:summary.modified,time:summary.time,step,fields:['meanSellPriceCt','totalStored'],groups};
const codes=groups.flatMap(x=>x.sites);
assert.equal(new Set(codes).size,codes.length);
assert.ok(codes.every(s=>/^[A-Z]{3}-[0-9]{3}$/.test(s)));
const output=JSON.stringify(data,null,2).replace(/\[\s+(\d+),\s+(\d+)\s+\]/g,'[$1, $2]')+'\n';
if(process.argv.includes('--check')){
  assert.equal(readFileSync(destination,'utf8').replaceAll('\r\n','\n')===output,true);
}else writeFileSync(destination,output);
console.log(codes.length,'sites,',groups.length,'groups,',groups[0].samples.length,'samples per group.');

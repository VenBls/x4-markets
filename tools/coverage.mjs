// Compare independent worlds. Do not combine time series or serialize ship, profile, or save paths.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const dll=fileURLToPath(new URL('./X4Research/bin/Release/net8.0/X4Research.dll',import.meta.url));
const target=new URL('../evidence/market-coverage-9.json',import.meta.url);
const companyFile=new URL('../evidence/listing-stats-9.json',import.meta.url);
const marketData=[];
const input=process.argv.slice(2).filter(arg=>arg!=='--check');
if(input.length!==2)throw Error('Usage: node tools/coverage.mjs <9.00 A> <9.00 B> [--check]');
const worlds=input.map((file,i)=>{
  const run=op=>JSON.parse(execFileSync('dotnet',[dll,op,file],{encoding:'utf8',maxBuffer:64*1024*1024}));
  const summary=run('snapshot');
  const {time,version,build,modified,candidatesWithPrimaryAsk}=summary;
  const info=JSON.parse(readFileSync(new URL(i?'../evidence/independent-9.json':'../evidence/stations-9.json',import.meta.url),'utf8'));
  const prev=info.summary??info;
  assert.deepEqual([version,build,time],[prev.version,prev.build,prev.time]);
  const all=run('candidates');
  const rows=all.filter(s=>s.ask?.priceRaw>0&&s.ask.amount>0&&s.stored>=0);
  assert.equal(rows.length,candidatesWithPrimaryAsk);
  const counts={};
  for(const {owner,product} of rows){
    counts[owner]??={};
    counts[owner][product]=(counts[owner][product]??0)+1;
  }
  const owners=Object.keys(counts).sort().map(owner=>{
    const products=Object.entries(counts[owner]).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));
    return {owner,qualified:products.reduce((n,p)=>n+p[1],0),poolsAtLeastThree:products.filter(([,n])=>n>=3).length,products:Object.fromEntries(products)};
  });
  const listings=[];
  for(const f of owners)for(const [product,n] of Object.entries(f.products)){
    if(n<3 || f.owner==='xenon')continue;
    const sites=rows.filter(s=>s.owner===f.owner&&s.product===product)
      .sort((a,b)=>b.modules-a.modules||(a.code<b.code?-1:a.code>b.code?1:0));
    const sectorCount=new Set(sites.map(s=>s.sector).filter(Boolean)).size;
    const production=sites.flatMap(s=>s.productionStates);
    const total=key=>sites.reduce((v,s)=>v+key(s),0);
    listings.push({owner:f.owner,product,n,sectorCount,hq:sites[0].code,
      meanAsk:Math.round(total(s=>s.ask.priceRaw)/n),stock:total(s=>s.stored),
      modules:production.length,operating:production.filter(v=>v==='producing').length,
      waiting:production.filter(v=>v==='waitingforresources').length});
  }
  marketData.push({version,time,listings});
  return {version,build,modified,time,qualified:rows.length,ownerCount:owners.length,owners,
    poolsAtLeastThree:owners.reduce((n,o)=>n+o.poolsAtLeastThree,0),
    ownersWithThreePools:owners.filter(o=>o.poolsAtLeastThree>=3).length};
});
const result=JSON.stringify({worlds},null,2)+'\n';
if(process.argv.includes('--check'))assert.equal(readFileSync(target,'utf8').replaceAll('\r\n','\n')===result,true);
else writeFileSync(target,result);
const stats=JSON.stringify(marketData,null,2)+'\n';
if(process.argv.includes('--check'))assert.equal(readFileSync(companyFile,'utf8').replaceAll('\r\n','\n')===stats,true);
else writeFileSync(companyFile,stats);
for(const {time,qualified,owners,poolsAtLeastThree,ownersWithThreePools} of worlds){
  console.log({time,qualified,poolsAtLeastThree,ownersWithThreePools});
  console.log(owners.map(o=>o.owner+' '+o.poolsAtLeastThree).join(' / '));
}

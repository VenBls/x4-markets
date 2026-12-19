// Local development only. Group observed quotes and cargo endpoints, never write game data.
import {readFileSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import U from '../universe/model.js';
const root=new URL('../',import.meta.url);
const read=n=>JSON.parse(readFileSync(new URL('evidence/'+n+'.json',root),'utf8'));
const cat=read('products-9'),sample9=read('listing-stats-9'),sample8=read('lite-8');
const files=process.argv.slice(2).filter(x=>x!=='--check');
if(files.length!==3)throw Error('node tools/desk-samples.mjs <9.00 A> <9.00 B> <8.00 late> [--check]');
const dll=fileURLToPath(new URL('tools/X4Research/bin/Release/net8.0/X4Research.dll',root));
const step=3;
// Last known value at the sample boundary. No interpolation through compressed history.
function points(history,key,key2) {
  const a=[];
  for(const h of history||[]){
    if(Number.isFinite(h[key]))a.push([h.time,h[key]]);
    if(h.t2!=null&&Number.isFinite(h[key2]))a.push([h.t2,h[key2]]);
  }
  a.sort((a,b)=>a[0]-b[0]);
  assert.equal(a[0]?.[0],0,'Missing initial observation');
  let i=0;
  return t=>{
    while(i+1<a.length&&a[i+1][0]<=t)i++;
    return a[i][1];
  };
}
const tapes=files.map((file,j)=>{
  const get=op=>JSON.parse(execFileSync('dotnet',[dll,op,file],{encoding:'utf8',maxBuffer:64*1024*1024}));
  const {time,version,build}=get('snapshot'),ref=j===2?sample8:sample9[j];
  assert.deepEqual([time,version,build],[ref.time,ref.version,ref.build??611726]);
  const end=Math.floor(time/step);
  const candidates=get('candidates').filter(s=>s.owner!=='xenon'&&s.ask?.priceRaw>0&&s.ask.amount>0&&s.stored>=0);
  const groups=Object.values(Object.groupBy(candidates,s=>s.owner+'/'+s.product)).filter(g=>g.length>=3);
  const listings=groups.map(g=>{
    g.sort((a,b)=>b.modules-a.modules||a.code.localeCompare(b.code,'en'));
    const {owner,product}=g[0],n=g.length;
    const f={owner,product,n,hq:g[0].code,sectorCount:new Set(g.map(x=>x.sector).filter(Boolean)).size};
    if(j!==2){
      const record=ref.listings.find(x=>x.owner===owner&&x.product===product);
      for(const key of Object.keys(f))assert.equal(f[key],record[key],key);
    }
    const stations=g.map(s=>({ask:points(s.askHistory,'priceRaw','price2Raw'),stock:points(s.cargoHistory,'v','v2')}));
    const tape=[];
    for(let i=0;i<=end;i++){
      let ask=0,stock=0,count=0;
      for(const s of stations){
        const a=s.ask(i*step),b=s.stock(i*step);
        assert.ok(a>0&&b>=0);
        if(i&&(a!==s.a||b!==s.b))count++;
        s.a=a;s.b=b;ask+=a;stock+=b;
      }
      if(!i||count)tape.push([i,Math.round(ask/n),stock,count]);
    }
    if(j===2){
      const earlier=sample8.groups.find(s=>s.owner===owner&&s.product===product);
      if(earlier){
        assert.deepEqual(earlier.sites,g.map(s=>s.code).sort());
        for(const [i,pair] of earlier.samples.entries()){
          const point=tape.findLast(p=>p[0]*step<=i*sample8.step);
          assert.deepEqual(point.slice(1,3),pair);
        }
      }
    }
    return {...f,sites:g.map(s=>s.code),tape};
  });
  const firms=U.firms({listings},cat).map(f=>{
    const {code,title,owner,product,industry,house,sites,hq,sectorCount,tape}=f;
    assert.ok(industry&&title&&house&&f.production);
    return {code,title,owner,product,good:U.names[product],industry,house,sites,hq,sectorCount,tape};
  });
  firms.sort((a,b)=>a.code.localeCompare(b.code,'en'));
  const ids=firms.flatMap(s=>s.sites);
  assert.equal(ids.length,new Set(ids).size);
  assert.ok(ids.every(x=>/^[A-Z]{3}-[0-9]{3}$/.test(x)));
  assert.deepEqual([firms.length,ids.length],[[134,627],[119,586],[116,553]][j]);
  console.log(version, 'firms',firms.length,'stations',ids.length,'ticks',end,'group observations',firms.reduce((n,f)=>n+f.tape.length,0));
  return {id:['9A','9B','8L'][j],version,build,time,step,end,firms};
});
const data=JSON.stringify({fields:['tick','meanAskCt','totalStored','stationsChanged'],tapes})+'\n';
const target=new URL('evidence/desk-replay.json',root);
if(process.argv.includes('--check'))assert.ok(readFileSync(target,'utf8').replaceAll('\r\n','\n')===data);
else writeFileSync(target,data);

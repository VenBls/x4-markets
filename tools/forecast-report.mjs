import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {rates,replay,metrics,validate} from './forecast.mjs';

// This archive has only one run, no trustworthy per-method module counts,
// and no external counterparty labels. Reconstruct the original two short
// windows for diagnostic comparisons only, never for coefficient selection.
export function archive(){
  const traces=JSON.parse(readFileSync(new URL('../evidence/traces-8.json',import.meta.url)));
  const eligible=[],excluded={};
  for(const t of traces){
    const windows=[900,1800].map(from=>{
      const log=t.cargoHistory.filter(x=>x.time<=from+900);
      return replay(log,from,from+900,log.at(-1)?.endValue);
    });
    const error=windows.find(w=>w.reason)?.reason;
    if(error){excluded[error]=(excluded[error]??0)+1;continue}
    if(!t.activity||windows.some((w,i)=>w.produced!==t.activity[i?'second':'first'].produced||
       w.out!==t.activity[i?'second':'first'].tradeOut))throw Error('Archive disagreement');
    eligible.push(windows);
  }
  const check=(k,target)=>metrics(eligible.map(([a,b])=>[a[k]/4,b[target]/4]));
  return {source:'traces-8.json',scope:'selected short windows, all trade out, diagnostic only',
    sites:traces.length,matched:eligible.length,excluded,seconds:[900,900],p:check('p','p'),
    y:check('y','y'),q:check('q','q'),directP:check('p','q'),decision:'insufficient history'};
}

// Explicit synthetic tapes. Each 20 minute interval is fixed before rolling
// the forecast origin. A sibling branch stays in its parent's holdout group.
export function scenarios(){
  const records=[];
  for(const [run,branch,seed] of [['S1','a',1],['S1','b',2],['S2','a',3],['S3','a',4]]){
    const stamp={run,branch,version:900,build:611726};
    const sites=[];
    for(const product of ['hullparts','energycells']){
      const solar=product==='energycells',batch=solar?175:294;
      for(let i=0;i<6;i++){
        const modules=1+i%3,method=solar?'solar':'default',cycle=solar?60:900;
        const id=product+i,price=solar?16:195,cost=solar?10:192,cap=batch*modules*3600/cycle;
        const intervals=Array.from({length:18},(_,j)=>{
          const stopped=i===2&&j>=10,loss=i===4&&j>=12&&seed>=3;
          const k=(7*j+seed+3*i)%11;
          const produced=stopped||loss?0:Math.floor(cap*(0.42+0.04*k)/3);
          const external=stopped||loss?(j===12?batch:0):Math.floor(produced*(0.56+k/10));
          const fulfilled=Math.min(batch,external);
          return {start:j*1200,end:(j+1)*1200,published:(j+1)*1200,continuous:true,
            moduleSeconds:modules*1200,produced,external,priced:external,value:external*price,
            fulfilled,g:3*Math.min(produced,external)*(price-cost)-500,risk:loss?'damage':stopped?'stopped':'normal'};
        });
        sites.push({id,product,method,modules,cycle,region:'core',owner:'ARG',capacity:cap,
          ask:price,catalog:price,materialCost:solar?0:cost,unitCost:cost,expenses:500,
          free:batch,ownUse:0,space:cap,deliveryRate:cap,materialRate:cap,due:3*batch,intervals});
      }
    }
    for(const split of [12,15]){
      const at=split*1200;
      const cut={...stamp,at,horizon:3600,revision:1,sites:sites.map((s,i)=>{
        const intervals=s.intervals.slice(i%6===5?split-1:0,split);
        return {...s,published:at,intervals,stoppedThrough:i%6===2?at+3600:null};
      })};
      const target={...stamp,at:at+3600,sites:[]};
      for(const [i,s] of sites.entries()){
        if(i===3&&seed===1&&split===15)continue;
        const {id,owner,product,region,method}=s;
        const next=s.intervals.slice(split,split+3);
        const total=k=>next.reduce((n,r)=>n+r[k],0);
        const produced=total('produced'),external=total('external');
        const g=rates(produced,external,3600).q*(s.ask-s.unitCost)-s.expenses;
        target.sites.push({id,product,owner:i===6&&seed===3&&split===15?'TEL':owner,region,method,
          continuous:true,risk:next[0].risk,produced,external,fulfilled:total('fulfilled'),g});
      }
      records.push({cut,target});
    }
  }
  return records;
}

export function report(records=scenarios(),synthetic=true){
  const groups=validate(records);
  const grid=[];
  for(const minutes of [40,80,120,240]){
    for(const alpha of [0,0.25,0.5,0.75,1])for(const beta of [0,0.25,0.5,0.75,1]){
      const results=validate(records,{minutes,alpha,beta});
      for(const r of results)grid.push([r.run,r.product,minutes,alpha,beta,r.scores.p.candidate.n,
        r.scores.p.candidate.wape,r.scores.q.candidate.wape,r.scores.q.baseline.wape,r.scores.q.directP.wape]);
    }
  }
  // Fit only on the other campaigns. All branches of the held-out run
  // are removed together. Compare the chosen configuration on its own
  // common cases, with its own coverage, never select on held-out errors.
  const folds=groups.map(({run,product})=>{
    const training=[...new Set(groups.filter(g=>g.product===product&&g.run!==run).map(g=>g.run))];
    let best=null;
    for(const row of grid.filter(r=>r[0]===run&&r[1]===product)){
      const [, ,minutes,alpha,beta,n,,q,baseline,directP]=row;
      const scores=grid.filter(r=>r[0]!==run&&r[1]===product&&r[2]===minutes&&r[3]===alpha&&r[4]===beta);
      if(!scores.length||scores.some(r=>r[7]===null))continue;
      const loss=scores.reduce((total,r)=>total+r[7],0)/scores.length;
      if(!best||loss<best.trainWAPE)best={minutes,alpha,beta,trainWAPE:loss,n,q,baseline,directP};
    }
    return {run,product,training,best};
  });
  return {folds,source:synthetic?'synthetic':'provided',schema:1,policy:'fixed weights, no deployment',groups,
    gridFields:['run','product','minutes','alpha','beta','n','pWAPE','qWAPE','qBaseline','qDirectP'],grid};
}

export function summary(){
  const {source,schema,policy,groups,grid,folds}=report();
  // Keep only the default comparison in git. The CLI can emit the full grid.
  return JSON.parse(JSON.stringify({schema,archive:archive(),source,policy,gridRows:grid.length,folds,groups},
    (_,v)=>typeof v==='number'?Number(v.toFixed(5)):v));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const file=process.argv[2];
  const result=file&&file!=='--grid'?report(JSON.parse(readFileSync(file,'utf8')),false):
    file==='--grid'?report():summary();
  process.stdout.write(JSON.stringify(result,null,2)+'\n');
}

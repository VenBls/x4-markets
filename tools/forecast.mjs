// M5. Rates per game hour, money in Cr, times in game seconds.
// This research code has no player account, order submission or price hook.
const ok=n=>Number.isFinite(n)&&n>=0;
const units=n=>Number.isSafeInteger(n)&&n>=0;
const sum=a=>a.reduce((n,v)=>n+v,0);
const median=a=>{
  if(!a.length)return null;
  const b=[...a].sort((x,y)=>x-y);
  return (b[(b.length-1)>>1]+b[b.length>>1])/2;
};
export const windowSeconds=cycle=>Math.max(4800,4*cycle);
export function rates(produced,sent,seconds){
  if(!ok(seconds)||!seconds||!units(produced)||!units(sent))return null;
  return {p:3600*produced/seconds,y:3600*sent/seconds,q:3600*Math.min(produced,sent)/seconds};
}

// Snapshot at "to" must be a newly captured history, not a later snapshot
// truncated after learning which stations survived. Ranges are (from,to].
export function replay(log,from,to,closing,prior){
  if(!ok(from)||!ok(to)||to<=from)return {reason:'time'};
  if(!Array.isArray(log)||!log.length||!units(closing))return {reason:'missing'};
  const init=log[0];
  if(init.kind!=='init'||init.time!==0||init.endTime!==0||!units(init.v)||init.v!==init.endValue)return {reason:'init'};
  if(prior&&prior.some((r,i)=>['kind','time','endTime','v','endValue'].some(k=>r[k]!==log[i]?.[k])))return {reason:'prefix'};
  if(prior&&log[prior.length]?.time<=from)return {reason:'backfill'};
  let at=0,balance=init.v,opening=balance,produced=0,out=0;
  for(const r of log.slice(1)){
    if(!ok(r.time)||!ok(r.endTime)||r.time<=at||r.endTime<r.time)return {reason:'time'};
    if(r.time>to)return {reason:'future'};
    if(r.endTime>to||r.time<=from&&r.endTime>from)return {reason:'straddle'};
    if(!units(r.v)||!units(r.endValue))return {reason:'quantity'};
    if(r.kind==='produce'&&r.v>=balance&&r.endValue>=r.v){
      if(r.time>from)produced+=r.endValue-balance;
    }else if(r.kind==='trade'&&r.time===r.endTime&&r.v===r.endValue&&r.v<=balance){
      if(r.time>from)out+=balance-r.v;
    }else return {reason:'ambiguous'};
    at=r.endTime;
    balance=r.endValue;
    if(at<=from)opening=balance;
  }
  if(balance!==closing)return {reason:'stock'};
  return {opening,closing,produced,out,...rates(produced,out,to-from)};
}

export function pair(before,after){
  for(const k of ['run','branch','version','build'])if(before[k]==null||before[k]!==after[k])throw Error('Different '+k);
  if(!(before.time<after.time))throw Error('Time reversal');
  const rows=[];
  for(const s of before.sites){
    let reason;
    const matches=after.sites.filter(v=>v.id===s.id);
    if(!matches.length)reason='lost';
    else if(!s.id||matches.length!==1||before.sites.filter(v=>v.id===s.id).length!==1)reason='duplicate';
    else if(['owner','product','region','method'].some(k=>s[k]!==matches[0][k]))reason='boundary';
    const a=replay(s.log,0,before.time,s.stock);
    const b=reason?{reason}:replay(matches[0].log,before.time,after.time,matches[0].stock,s.log);
    rows.push({id:s.id,a,b});
  }
  return rows;
}

// The caller supplies only data released at this cut. A missing metric never
// becomes a zero. Historical module exposure is measured in module-seconds.
export function predict(cut,{alpha=0.5,beta=0.75,minutes=80}={}){
  if(!ok(minutes)||!minutes||![alpha,beta].every(x=>ok(x)&&x<=1)||!ok(cut.at)||!ok(cut.horizon)||!cut.horizon)throw Error('Invalid forecast parameters');
  const h=cut.horizon/3600;
  const rows=cut.sites.filter(s=>ok(s.published)&&s.published<=cut.at).map(s=>{
    if(s.intervals)s={...s,history:history(s.intervals,cut.at,Math.max(minutes*60,4*s.cycle))};
    const valid=s.method&&s.method!=='unknown'&&ok(s.cycle)&&s.cycle>0&&s.history&&s.history.end===cut.at&&s.history.seconds>=Math.max(minutes*60,4*s.cycle)
      &&s.history.continuous&&s.history.end>=s.history.seconds;
    const r=valid?rates(s.history.produced,s.history.external,s.history.seconds):null;
    const n=r&&ok(s.history.moduleSeconds)?s.history.moduleSeconds/s.history.seconds:null;
    return {s,r,n};
  });
  if(new Set(rows.map(({s})=>s.id)).size!==rows.length)throw Error('Duplicate site');
  return rows.map(({s,r,n})=>{
    const group=rows.filter(t=>s.method&&t.s.method===s.method&&s.product===t.s.product&&t.s!==s&&t.r&&t.n>0);
    const local=group.filter(t=>s.region&&s.region===t.s.region);
    const peers=local.length?local:group;
    const peer=k=>peers.length&&s.modules>0?median(peers.map(t=>t.r[k]/t.n))*s.modules:null;
    const cap=s.stoppedThrough>=cut.at+cut.horizon?0:ok(s.capacity)?s.capacity:null;
    const limits=[cap,s.materialRate,ok(s.space)&&r?s.space/h+r.y:null];
    const bound=limits.filter(ok);
    const result={run:cut.run,branch:cut.branch,at:cut.at,horizon:cut.horizon,revision:cut.revision,
      id:s.id,product:s.product,owner:s.owner,method:s.method,region:s.region,alpha,beta,n,
      seconds:s.history?.seconds??null,peers:peers.length,peerP:peer('p'),peerQ:peer('q'),limits,status:r?'scenario':'cold',
      supply:ok(s.allocation)?s.allocation:null,capacity:bound.length?Math.min(...bound):null};
    if(!r)return result;
    const pRaw=result.peerP===null?r.p:alpha*r.p+(1-alpha)*result.peerP;
    const p=Math.min(pRaw,...bound);
    const core=Math.min(p,result.peerQ===null?r.q:beta*r.q+(1-beta)*result.peerQ);
    // Baseline overlaps are not assumed. Inputs here are in pieces for the
    // entire horizon. Known orders must already be net of reserved supplies.
    const extra=ok(s.overlap)&&ok(result.supply)?Math.max(0,result.supply-s.overlap)/h:0;
    const free=ok(s.free)&&ok(s.ownUse)?Math.max(0,s.free+p*h-s.ownUse)/h:null;
    const delivery=ok(s.deliveryRate)?s.deliveryRate:Infinity;
    const q=Math.min(core+extra,free??Infinity,delivery,p);
    const clearance=free===null?null:Math.max(0,Math.min(free,delivery)-q);
    const prices=[['fills',s.history.priced>0&&s.history.priced<=s.history.external?s.history.value/s.history.priced:null],
      ['ask',s.free>0?s.ask:null],['peer',median(peers.filter(t=>t.s.free>0&&t.s.ask>0).map(t=>t.s.ask))],
      ['catalog',s.catalog]];
    const [basis,price]=prices.find(([,v])=>ok(v)&&v>0)??[null,null];
    const profit=(volume,sale,cost,expenses)=>[volume,sale,cost,expenses].every(ok)?volume*(sale-cost)-expenses:null;
    const margin=profit(q,price,s.materialCost,0);
    const g=profit(q,price,s.unitCost,s.expenses);
    const booked=ok(s.due)?s.due:null;
    const fulfilled=booked!=null&&free!=null&&ok(s.deliveryRate)?Math.min(booked,free*h,s.deliveryRate*h):null;
    const hist=s.history;
    return {...result,base:r,pRaw,p,core,extra,q,clearance,basis,price,margin,g,fulfilled,
      priorG:Number.isFinite(hist.g)?hist.g:null,priorFulfilled:ok(hist.fulfilledRate)&&booked!=null?Math.min(booked,hist.fulfilledRate*h):null};
  });
}

export function metrics(pairs,signed=false){
  if(!pairs.length)return {n:0};
  const errors=pairs.map(([pred,actual])=>pred-actual),abs=errors.map(Math.abs);
  const total=sum(pairs.map(([,a])=>a)),zeros=pairs.filter(([,a])=>a===0);
  const common={n:pairs.length,mae:sum(abs)/abs.length,median:median(abs),bias:sum(errors)/errors.length};
  if(signed)return {...common,direction:pairs.filter(([p,a])=>Math.sign(p)===Math.sign(a)).length/pairs.length};
  return {...common,wape:total?100*sum(abs)/total:null,biasPct:total?100*sum(errors)/total:null,
    zeros:zeros.length,zeroHits:zeros.filter(([p])=>p===0).length,falseUnits:sum(zeros.map(([p])=>p))};
}

// One set of complete cases per target across all competing predictions.
// P, Y and Q errors in pieces, fulfilment in pieces, contribution in Cr/h.
export function compare(rows){
  const byTarget={};
  for(const key of ['p','y','q','fulfilled','g']){
    const pairs={baseline:[],candidate:[]};
    if(key==='q')pairs.directP=[];
    const excluded={};
    for(const {view:v,actual:a,reason} of rows){
      const hours=v.horizon/3600;
      const scale=['p','y','q'].includes(key)?hours:1;
      const base=key==='g'?v.priorG:key==='fulfilled'?v.priorFulfilled:v.base?.[key];
      const value=key==='y'?v.q:v[key];
      const why=reason??(!Number.isFinite(a?.[key])?'target':!Number.isFinite(base)||!Number.isFinite(value)?v.status==='cold'?'cold':'inputs':null);
      if(why){excluded[why]=(excluded[why]??0)+1;continue}
      const actual=a[key]*scale;
      pairs.baseline.push([base*scale,actual]);
      pairs.candidate.push([value*scale,actual]);
      if(key==='q')pairs.directP.push([v.p*scale,actual]);
    }
    const scores=Object.fromEntries(Object.entries(pairs).map(([k,list])=>[k,metrics(list,key==='g')]));
    const loss=key==='g'?'mae':'wape';
    const improved=scores.candidate[loss]!=null&&scores.candidate[loss]<scores.baseline[loss]
      &&(!scores.directP||scores.candidate[loss]<scores.directP[loss]);
    byTarget[key]={...scores,coverage:rows.length?pairs.baseline.length/rows.length:null,excluded,improved};
  }
  return byTarget;
}

// Whole intervals only. The last disclosure available at the cut wins.
export function history(intervals,at,width){
  let end=at;
  const used=[];
  const past=intervals.filter(r=>ok(r.end)&&ok(r.published)&&r.end<=at&&r.published<=at).sort((a,b)=>b.end-a.end||b.published-a.published);
  for(const row of past){
    if(row.end>end){
      if(row.start<end)return null; // An overlapping, compressed interval.
      continue;
    }
    if(!ok(row.start)||row.start>=row.end||row.end!==end||!row.continuous)break;
    used.push(row);end=row.start;
    if(at-end>=width)break;
  }
  if(!used.length)return null;
  const total=k=>used.every(r=>ok(r[k]))?sum(used.map(r=>r[k])):null;
  return {end:at,seconds:at-end,continuous:true,produced:total('produced'),external:total('external'),
    moduleSeconds:total('moduleSeconds'),priced:total('priced'),value:total('value'),
    g:used.every(r=>Number.isFinite(r.g))?sum(used.map(r=>r.g*(r.end-r.start)))/(at-end):null,
    fulfilledRate:total('fulfilled')===null?null:total('fulfilled')*3600/(at-end)};
}

// Each record contains a frozen forecast cut and its later scoring snapshot.
// Candidate weights are fixed in advance. Grid diagnostics on held-out runs
// must not tune those weights or promote a strategy.
export function validate(records,params={}){
  const grouped=new Map(),seen=new Set();
  for(const {cut,target} of records){
    if(!cut.run||!cut.branch||!cut.version||!cut.build||!cut.revision||
       ['run','version','branch','build'].some(k=>target[k]!==cut[k])||
       target.at!==cut.at+cut.horizon)throw Error('Incompatible forecast window');
    const key=JSON.stringify([cut.run,cut.branch,cut.at,cut.horizon]);
    if(seen.has(key))throw Error('Duplicate cut');
    seen.add(key);
    const known=predict(cut,params);
    if(known.some(v=>!v.id||!v.product))throw Error('Missing site identity');
    for(const view of known){
      const matches=target.sites.filter(t=>t.id===view.id),actual=matches[0];
      const reason=!actual?'lost':matches.length>1?'duplicate':
        ['method','product','owner','region'].some(k=>view[k]!==actual[k])?'boundary':
        !actual.continuous?'gap':null;
      const r=actual&&rates(actual.produced,actual.external,cut.horizon);
      // Never select a company using information from the target period.
      const id=JSON.stringify([cut.run,view.product]);
      if(!grouped.has(id))grouped.set(id,[]);
      grouped.get(id).push({view,actual:{...r,fulfilled:actual?.fulfilled,g:actual?.g},reason,
        risk:actual?.risk??'unknown'});
    }
  }
  return [...grouped.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([key,rows])=>{
    const [run,product]=JSON.parse(key);
    const scores=compare(rows),failures=[];
    const risks={};
    for(const risk of new Set(rows.map(r=>r.risk))){
      const subset=rows.filter(r=>r.risk===risk),test=compare(subset);
      risks[risk]={count:subset.length,qMAE:test.q.candidate.mae,baseMAE:test.q.baseline.mae};
      if(test.q.candidate.mae>test.q.baseline.mae)failures.push(risk);
    }
    return {run,product,cuts:new Set(rows.map(r=>r.view.branch+'@'+r.view.at)).size,
      count:rows.length,scores,risks,failures,decision:'baseline'};
  });
}

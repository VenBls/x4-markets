// One ordered M1 trial per input. Ignore all other X4 diagnostics; never copy
// raw log lines, object names, paths or arbitrary field values into the report.
import {createReadStream,readFileSync} from 'node:fs';
import {createInterface} from 'node:readline';
import {pathToFileURL} from 'node:url';

const sites=['hull','energy','yard'];
const sources=['station','galaxy'];
const kinds=['start','complete','cancel'];
const sides=['in','out'];
const classes=['external','sameOwner','free','exchange','mission','unknown'];
const records=new Set(['BEGIN','SKIP','LINE','STOCK','GAP','INPUT','OFFER','LEG','TRADE','LIFETIME','CYCLE','BUILD','LOAD','END']);
const zeroes=keys=>Object.fromEntries(keys.map(k=>[k,0]));
const count=s=>/^\d+$/.test(s)&&Number.isSafeInteger(+s)?+s:null;
const flag=s=>s==='true'||s==='1';
const knownFalse=s=>s==='false'||s==='0';
const check=(ok,why)=>{if(!ok)throw Error(why)};
function time(s){
  check(/^\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(s)&&Number.isFinite(+s),'Invalid game time');
  return +s;
}

function listener(){
  return {
    orders:new Map(),
    result:{
      notices:zeroes(kinds),repeats:0,unlinked:0,resets:0,lossNotices:0,
      in:0,out:0,units:zeroes(classes),priceCoverage:{priced:0,eligible:0},
      byRangeActorSide:{},physicalCoverage:null,
      inventory:{signed:null,absolute:null,differences:[]}
    }
  };
}

// Replay each listener independently under the cumulative-quantity hypothesis.
// The second listener can corroborate a reading, never supply a second sale.
function trade({orders,result:r},v){
  check(kinds.includes(v.kind),'Invalid trade stage');
  r.notices[v.kind]++;
  if(v.kind==='start')return;
  const id=count(v.order),raw=count(v.raw);
  if(!id||!sides.includes(v.side)||raw===null||(!knownFalse(v.conflict)&&!flag(v.conflict))){
    r.unlinked++;return;
  }
  if(count(v.lost)>0)r.lossNotices++;
  const prev=orders.get(id);
  const order=prev??{high:0,side:v.side,cancelled:false,broken:false};
  orders.set(id,order);
  if(order.broken||flag(v.conflict)||order.side!==v.side||raw<order.high||(order.cancelled&&raw>order.high)){
    if(!order.broken)r.resets++;
    order.broken=true;
    r.unlinked++;return;
  }
  const delta=raw-order.high;
  if(prev&&!delta&&(v.kind!=='cancel'||order.cancelled))r.repeats++;
  if(v.kind==='cancel')order.cancelled=true;
  order.high=raw;
  if(!delta)return;
  const category=classes.includes(v.class)?v.class:'unknown';
  r[v.side]+=delta;
  check(Number.isSafeInteger(r.in+r.out),'Quantity exceeds exact integer range');
  r.units[category]+=delta;
  if(category==='external'){
    r.priceCoverage.eligible+=delta;
    if(count(v.unitCt)>0)r.priceCoverage.priced+=delta;
  }
  const range=['local','remote'].includes(v.range)?v.range:'unknown';
  const actor=['npc','player'].includes(v.actor)?v.actor:'unknown';
  const key=[range,actor,v.side].join('/');
  r.byRangeActorSide[key]=(r.byRangeActorSide[key]??0)+delta;
}

// Optional independently checked quantities for the same trial. Unmapped
// deliveries (order:null) are part of the denominator. Never fit a reference
// to a matching quantity, stock difference, timestamp or other listener.
function references(rows){
  check(Array.isArray(rows),'Expected a reference array');
  const refs=new Map();
  for(const v of rows){
    check(v&&sites.includes(v.site)&&sides.includes(v.side)&&Number.isSafeInteger(v.quantity)&&v.quantity>0&&
      (v.order===null||Number.isSafeInteger(v.order)&&v.order>0),'Invalid reference');
    if(!refs.has(v.site))refs.set(v.site,{total:0,orders:new Map()});
    const r=refs.get(v.site);
    r.total+=v.quantity;
    check(Number.isSafeInteger(r.total)&&!r.orders.has(v.order),'Reference overflow or duplicate order');
    if(v.order!==null)r.orders.set(v.order,v);
  }
  return refs;
}

function compare(a,b,ref){
  const both={matchedOrders:0,matchedUnits:0,stationOnly:0,galaxyOnly:0,disputed:0};
  for(const key of new Set([...a.orders.keys(),...b.orders.keys()])){
    const x=a.orders.get(key),y=b.orders.get(key);
    if(x?.broken||y?.broken||x&&y&&(x.side!==y.side||x.high!==y.high))both.disputed++;
    else if(!x)both.galaxyOnly++;
    else if(!y)both.stationOnly++;
    else if(x.high){both.matchedOrders++;both.matchedUnits+=x.high}
  }
  if(ref)for(const {orders,result} of [a,b]){
    let matched=0;
    for(const [key,v] of ref.orders){
      const o=orders.get(key);
      if(o&&!o.broken&&o.side===v.side&&o.high===v.quantity)matched+=v.quantity;
    }
    result.physicalCoverage={matched,reference:ref.total};
  }
  return both;
}

function trial(site,begin){
  const station=listener(),galaxy=listener(),feeds={station,galaxy};
  const sample={checkpoints:0,active:0,offline:0,unavailable:0,quoted:0,
    quoteMissing:{noPositiveAsk:0,restricted:0,unavailable:0},stored:0,targets:0,
    production:0,modules:0,running:0,waiting:0,full:0,paused:0,coveredSec:0,reconciledSec:0};
  const cycles={started:0,paired:0,unpaired:0,cancelled:0,maxPairsPerModule:0};
  const jobs={peakConcurrent:0,started:0,finished:0,cancelled:0};
  const legs=[1,2].map(()=>zeroes(['order','offer','gone','unknown']));
  const open=new Map(),pairs=new Map(),tasks=new Set();
  let last=begin,seq=0,lostRecords=0,loads=0,previous=null,end=false,expired=0;
  const slots=new Set();
  let pendingSeq=0,missingLegs=0,orphanLegs=0;
  function stock(v,t){
    tasks.clear();
    sample.checkpoints++;
    if(v.type==='GAP'){
      sample[v.status==='offline'?'offline':'unavailable']++;
      open.clear();previous=null;return;
    }
    sample.active++;
    const ask=count(v.askCt);
    if(ask>0)sample.quoted++;
    else sample.quoteMissing[ask===null?'unavailable':flag(v.restricted)?'restricted':'noPositiveAsk']++;
    sample.targets+=Number(count(v.target)>0);
    const n=count(v.stock);
    if(n!==null)sample.stored++;
    if(v.modules!=='-'){
      const modules=count(v.modules),run=count(v.run),wait=count(v.wait),full=count(v.full),paused=count(v.paused);
      check([modules,run,wait,full,paused].every(k=>k!==null)&&run+wait+full+paused<=modules,'Invalid module counts');
      sample.production++;
      sample.modules+=modules;sample.running+=run;sample.waiting+=wait;sample.full+=full;sample.paused+=paused;
    }
    const point={t,n};
    const dt=previous?t-previous.t:0;
    const covered=dt>0&&dt<=65;
    if(dt>65||v.modules==='-')open.clear();
    if(covered)sample.coveredSec+=dt;
    if(covered&&previous.n!==null&&n!==null)sample.reconciledSec+=dt;
    for(const name of sources){
      const r=feeds[name].result;
      point[name]={in:r.in,out:r.out};
      if(!covered||previous.n===null||n===null)continue;
      const received=r.in-previous[name].in,sent=r.out-previous[name].out;
      const residual=n-previous.n-received+sent;
      const m=r.inventory;
      m.signed=(m.signed??0)+residual;
      m.absolute=(m.absolute??0)+Math.abs(residual);
      check(Number.isSafeInteger(m.absolute),'Stock difference exceeds exact integer range');
      if(residual)m.differences.push({from:previous.t,to:t,before:previous.n,after:n,received,sent,residual});
    }
    previous=point;
  }
  function record(v,t){
    check(!end,'Records after site END');
    if(v.type==='LEG'){
      const next=count(v.seq),slot=count(v.slot),leg=legs[slot-1];
      check(leg&&Object.hasOwn(leg,v.typeName),'Invalid trade slot');
      check(next>seq&&next>=pendingSeq,'Invalid trade slot sequence');
      if(next!==pendingSeq){
        orphanLegs+=slots.size;slots.clear();pendingSeq=next;
      }
      check(!slots.has(slot),'Repeated trade slot');
      slots.add(slot);
      leg[v.typeName]++;
      return;
    }
    last=t;
    if(v.type==='STOCK'||v.type==='GAP')stock(v,t);
    else if(v.type==='TRADE'||v.type==='LOAD'||v.type==='END'){
      const next=count(v.seq);
      const expected=seq+Number(v.type==='TRADE');
      check(next!==null&&next>=expected&&next>=pendingSeq,'Invalid or replayed sequence; separate save branches');
      lostRecords+=next-expected;seq=next;
      // Two diagnostic LEG lines belong to one TRADE. Preserve an incomplete
      // trace as a diagnostic; never turn an orphaned slot into a delivery.
      const linked=v.type==='TRADE'&&pendingSeq===next;
      if(!linked)orphanLegs+=slots.size;
      if(v.type==='TRADE')missingLegs+=2-(linked?slots.size:0);
      slots.clear();pendingSeq=0;
      if(v.type==='TRADE'){
        check(sources.includes(v.source),'Invalid listener');
        trade(feeds[v.source],v);
      }else if(v.type==='LOAD'){
        loads++;previous=null;open.clear();
      }else end=true;
    }else if(v.type==='LIFETIME'&&knownFalse(v.valid))expired++;
    else if(v.type==='CYCLE'){
      check(['start','finish','cancel'].includes(v.kind),'Invalid cycle stage');
      const id=count(v.module);
      if(!id)cycles.unpaired++;
      else if(v.kind==='start'){
        if(open.has(id))cycles.unpaired++;
        else {open.set(id,t);cycles.started++}
      }else if(v.kind==='cancel'){
        open.delete(id);cycles.cancelled++;
      }else if(v.kind==='finish'){
        if(open.has(id)&&open.get(id)<t){
          cycles.paired++;
          pairs.set(id,(pairs.get(id)??0)+1);
          cycles.maxPairsPerModule=Math.max(cycles.maxPairsPerModule,pairs.get(id));
          open.delete(id);
        }else cycles.unpaired++;
      }
    }else if(v.type==='BUILD'){
      if(v.phase==='start')jobs.started++;
      else if(v.phase==='finish')jobs.finished++;
      else if(v.phase==='cancel')jobs.cancelled++;
      else if(count(v.job)&&knownFalse(v.cancelled)){
        tasks.add(count(v.job));
        jobs.peakConcurrent=Math.max(jobs.peakConcurrent,tasks.size);
      }
    }
  }
  function finish(ref){
    return {site,ware:site==='energy'?'energycells':'hullparts',status:end?'ended':'incomplete',
      elapsedSec:last-begin,loads,lostRecords:lostRecords+Math.max(0,pendingSeq-seq),
      missingLegs,orphanLegs:orphanLegs+slots.size,expired,legs,sample,...(site==='yard'?{jobs}:{cycles}),
      agreement:compare(station,galaxy,ref),station:station.result,galaxy:galaxy.result};
  }
  return {record,finish};
}

export async function observationReport(lines,reference=[]){
  const refs=references(reference),runs=new Map(),skips=new Set();
  const marker='X4M|M1|';
  let header,last;
  for await(const line of lines){
    const at=line.indexOf(marker);
    if(at<0)continue;
    const [type,...fields]=line.slice(at+marker.length).trim().split('|');
    check(records.has(type),'Unrecognised M1 record');
    const v=Object.create(null);
    for(const field of fields){
      const at=field.indexOf('='),name=field.slice(0,at);
      check(at>0&&!Object.hasOwn(v,name),'Malformed or repeated M1 field');
      v[name]=field.slice(at+1);
    }
    if(type==='BEGIN'){
      check(!header&&v.schema==='1','Expected a single schema 1 trial');
      last=time(v.t);
      header={schema:1,probe:count(v.probe),version:count(v.version),build:count(v.build),start:last};
      continue;
    }
    check(header&&sites.includes(v.site),'Missing BEGIN or invalid site');
    if(type==='SKIP'){
      check(!runs.has(v.site)&&!skips.has(v.site),'Conflicting site status');
      skips.add(v.site);continue;
    }
    check(!skips.has(v.site),'Records for a skipped site');
    if(type!=='LEG'){
      const t=time(v.t);
      check(t>=last,'Game clock went backwards; separate save branches');
      last=t;
    }
    if(!runs.has(v.site))runs.set(v.site,trial(v.site,header.start));
    runs.get(v.site).record({...v,typeName:v.type,type},last);
  }
  check(header,'No M1 trial found');
  return {...header,quantityBasis:'cumulative (provisional)',cashCt:null,cashReason:'payments unverified',
    sites:sites.map(site=>runs.get(site)?.finish(refs.get(site))??{site,status:skips.has(site)?'skipped':'missing'})};
}

// Open only after validation of the reference. An unconsumed readline
// interface could otherwise emit a second error containing a private path.
async function* logLines(file){
  const input=file==='-'?process.stdin:createReadStream(file);
  try{yield* createInterface({input,crlfDelay:Infinity})}
  finally{if(file!=='-')input.destroy()}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [file,ref]=process.argv.slice(2);
  try{
    check(file,'Usage: node tools/observation-report.mjs <log | -> [independent-reference.json]');
    const report=await observationReport(logLines(file),ref?JSON.parse(readFileSync(ref,'utf8').replace(/^\uFEFF/,'')):[]);
    console.log(JSON.stringify(report,null,2));
  }catch(e){
    // The report may be shared. Do not echo the source JSON or local path.
    console.error(e.code||e instanceof SyntaxError?'Unable to read log or reference':e.message);
    process.exitCode=1;
  }
}

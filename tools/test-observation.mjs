// Exercise the probe XML, its two independent listeners and the log reader.
// The game clock, callbacks, endpoints and reference quantities are synthetic.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createSandbox} from './md-sandbox.mjs';
import {observationReport} from './observation-report.mjs';

const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const exchange=read('extension/x4m_exchange/md/x4m_exchange.xml');
const probe=read('probe/x4m_observe/md/x4m_observe.xml');
const reference=[
  {site:'hull',order:1,side:'out',quantity:100},
  {site:'hull',order:8,side:'out',quantity:13},
  {site:'hull',order:9,side:'in',quantity:7}
];

function prepare(zeroEqualsNull,hidden=false,source=probe){
  const w=createSandbox(exchange,assert,{zeroEqualsNull}).makeWorld();
  const p=createSandbox(source,assert,{zeroEqualsNull}).resumeWorld(w);
  const hull=w.book()[0].$sites[0],energy=w.book()[1].$sites[0],yard=w.world.yards[0];
  const {hullparts}=w.ware;
  Object.assign(w.player,{gameversion:900,gamebuild:0,sector:hull.sector});
  for(const s of w.world.sites){
    s.attention='insector';s.isplayerowned=false;s.hasownaccount=false;
    s.resources.primary={list:[]};
    if(hidden)s.isknown=false;
  }
  if(hidden){hull.isknown=true;hull.coverowner=w.faction.teladi}
  hull.sellOffers=[{ware:hullparts,amount:30,offeramount:80,unitprice:19539,hasdynamicprice:true}];
  hull.reservations={hullparts:{buy:0,sell:50}};
  for(const id of ['graphene','refinedmetals']){
    const ware=w.ware[id]={id};
    hull.productions[0].resources[id]={primary:true};
    hull.resources.primary.list.push(ware);
    hull.cargo[id]={count:200,target:500};hull.buyprice[id]=10000;
  }
  Object.assign(yard,{buyprice:{hullparts:19000},sellprice:{hullparts:0},buildresources:{},neededbuildresources:{}});
  yard.cargo.hullparts={count:100,target:300};
  yard.istraderestricted.hullparts=false;
  for(const id of ['private-job-1','private-job-2']){
    yard.builds.queued.push({id,exists:true,isshipbuild:true,iscancelled:false});
    yard.buildresources[id]={hullparts:{count:160}};
    yard.neededbuildresources[id]={hullparts:{count:60}};
  }
  const out=w.world.probe={log:[],sites:[]};
  p.runCue('ObserveOnce');
  return {w,p,hull,energy,yard,...out};
}

function simulate(zeroEqualsNull){
  const {w,p,hull,energy,yard,log,sites}=prepare(zeroEqualsNull);
  const scope=station=>sites.find(s=>s.$Site===station);
  assert.equal(sites.length,3);
  for(const s of [hull,energy,yard])assert.ok(scope(s));
  const npc=w.world.yards[1],player={id:'private-player',isplayerowned:true,trueowner:w.faction.player,isknown:true};
  const {hullparts,energycells}=w.ware;
  const at=t=>w.player.age=1000+t;
  const sampled=()=>{for(const s of sites)p.runCue('Recheck',{},s)};
  const make=(seller,buyer,options={})=>w.tradeOrder(seller,buyer,hullparts,{unitprice:19539,...options});
  function transfer(s,order,raw,kind='completed',offer){
    order.transferredamount=raw;
    const event=offer?{param:offer,param2:order}:{param:order};
    const fired=p.emit('event_trade_'+kind,event,scope(s));
    assert.deepEqual(fired,kind==='started'?['Started']:kind==='cancelled'?['Cancelled','CancelledGalaxy']:['ByStation','ByGalaxy']);
    if(kind!=='started')w.emit('event_trade_'+kind,event);
  }
  const q=make(hull,npc);
  const offer={...q,isorder:false,isoffer:true,buyer:null,amount:99,transferredamount:777,unitprice:99999};
  at(10);transfer(hull,q,0,'started',offer);
  at(15);transfer(hull,q,30,'completed',offer);transfer(hull,q,30,'completed',offer);
  at(20);transfer(hull,q,80);transfer(hull,q,100);transfer(hull,q,100,'completed',{exists:false});
  hull.cargo.hullparts.count-=100;
  assert.equal(w.x.$Finance.$bySite[hull.id].$pending.$sent,100);
  at(25);transfer(hull,make(player,hull,{unitprice:0}),12);
  transfer(hull,make(hull,npc,{buyfree:true}),5);
  transfer(hull,make(hull,npc,{iswareexchange:true}),5);
  const partial=make(hull,npc,{destroyedamount:2});
  transfer(hull,partial,7);transfer(hull,partial,9,'cancelled');transfer(hull,partial,9,'cancelled');
  transfer(hull,offer,777,'cancelled');
  hull.cargo.hullparts.count+=12-5-5-9;
  at(30);transfer(yard,make(npc,yard),20);
  yard.cargo.hullparts.count+=20;
  const [job,other]=yard.builds.queued;
  yard.builds.inprogress=[yard.builds.queued.shift()];
  p.emit('event_build_started',{object:yard,param3:job},scope(yard));
  at(60);hull.sellprice.hullparts=0;hull.productions[0].iswaitingforresources=true;
  sampled();
  at(70);w.player.sector=w.world.sectors[1];hull.attention='ingalaxy';
  other.iscancelled=true;yard.builds.queued=[];
  p.emit('event_build_cancelled',{object:yard,param:other},scope(yard));
  transfer(hull,make(hull,player),8);transfer(hull,make(npc,hull,{unitprice:0}),3);
  // Force different losses on the two paths. The log reader must never add
  // their totals, or use whichever path happens to match the stock change.
  at(80);
  const outgoing=make(hull,npc,{transferredamount:13});
  p.runCue('ByGalaxy',{param:outgoing},scope(hull));
  w.emit('event_trade_completed',{param:outgoing});
  p.runCue('ByStation',{param:make(player,hull,{transferredamount:7})},scope(hull));
  hull.cargo.hullparts.count+=3-8-13+7;
  q.exists=false;
  hull.sellprice.hullparts=20000;hull.productions[0].iswaitingforresources=false;
  at(120);sampled();
  for(const s of sites)for(const cursor of s.$Watch.$orders)cursor.$ref.exists=false;
  at(125);for(const s of sites)p.emit('event_game_loaded',{},s);
  at(180);energy.coverowner=w.faction.teladi;
  const before=log.length;
  p.emit('event_trade_completed',{param:w.tradeOrder(energy,player,energycells,{transferredamount:123456})},scope(energy));
  assert.equal(log.length,before);
  sampled();delete energy.coverowner;
  at(210);yard.builds.inprogress=[];
  p.emit('event_build_finished',{object:yard,param3:job},scope(yard));
  at(240);yard.isoperational=false;sampled();yard.isoperational=true;
  for(let t=300;t<=4800;t+=60){
    at(t);
    for(const [s,period] of [[hull,900],[energy,60]]){
      if(t<360)continue;
      const phase=(t-360)%(period+60);
      if(phase===0||phase===period){
        const e={object:s,param:s.productions[0],param2:s.originalproduct,param3:false};
        p.emit('event_object_production_'+(phase?'finished':'started'),e,scope(s));
      }
    }
    sampled();
  }
  at(4805);for(const s of sites)p.runCue('Finish',{},s);
  assert.deepEqual(p.emit('event_trade_completed',{param:make(hull,player)},scope(hull)),[]);
  assert.deepEqual(w.world.transfers,[]);
  assert.ok(log.every(s=>s.startsWith('X4M|M1|')&&!s.match(/private-|argon-|teladi-|station-|\[object|123456/)));
  assert.ok(log.some(s=>s.includes('available=30|total=80|dynamic=true')));
  assert.ok(log.some(s=>s.includes('remaining=160|missing=60|stock=100')));
  assert.ok(log.some(s=>s.includes('slot=2|type=order|raw=30')));
  return {log,flow:w.x.$Finance.$bySite[hull.id].$pending};
}

let sample;
for(const mode of [false,true]){
  const {log,flow}=simulate(mode);
  const output=await observationReport(log,reference);
  if(sample)assert.deepEqual(output,sample);
  sample=output;
  const [h,e,y]=output.sites;
  assert.equal(output.probe,101);
  assert.equal(output.cashCt,null);
  assert.ok(output.sites.every(s=>s.status==='ended'&&s.elapsedSec===4805&&s.loads===1&&!s.lostRecords&&!s.missingLegs&&!s.orphanLegs));
  assert.equal(h.cycles.maxPairsPerModule,4);
  assert.equal(h.sample.active,82);assert.equal(h.sample.quoted,81);
  assert.equal(h.sample.quoteMissing.noPositiveAsk,1);assert.equal(h.sample.production,82);
  assert.equal(h.sample.waiting,1);assert.equal(h.sample.running,81);
  assert.equal(h.sample.reconciledSec,4745);
  assert.equal(e.sample.unavailable,1);assert.equal(y.sample.offline,1);
  assert.deepEqual(y.jobs,{peakConcurrent:2,started:1,finished:1,cancelled:1});
  assert.equal(y.galaxy.inventory.signed,0);
  assert.equal(y.galaxy.physicalCoverage,null);
  assert.equal(h.expired,9);
  assert.deepEqual(h.agreement,{matchedOrders:7,matchedUnits:142,stationOnly:1,galaxyOnly:1,disputed:0});
  for(const [name,received,sent,priced,eligible,matched,difference] of [
    ['station',22,127,124,139,107,-13],['galaxy',15,140,130,145,113,7]
  ]){
    const r=h[name];
    assert.deepEqual([r.in,r.out,r.units.free,r.units.exchange,r.repeats,r.unlinked],[received,sent,5,5,3,1]);
    assert.deepEqual(r.priceCoverage,{priced,eligible});
    assert.deepEqual(r.physicalCoverage,{matched,reference:120});
    assert.deepEqual(r.inventory.differences,[{from:1060,to:1120,before:393,after:382,
      received:received-12,sent:sent-119,residual:difference}]);
    assert.equal(r.byRangeActorSide['remote/player/out'],8);
  }
  assert.deepEqual([flow.$sent,flow.$received,flow.$priced,flow.$eligible,flow.$duplicates,flow.$unlinked],[140,15,130,145,3,1]);
  assert.equal((await observationReport(log)).sites[0].galaxy.physicalCoverage,null);
  assert.ok((await observationReport(prepare(mode,true).log)).sites.every(s=>s.status==='skipped'));
  const targeted=prepare(mode,false,probe
    .replace(`name="$HullCode" exact="''"`,`name="$HullCode" exact="'private-missing'"`)
    .replace(`name="$EnergyCode" exact="''"`,`name="$EnergyCode" exact="'argon-energycells-2'"`));
  assert.equal((await observationReport(targeted.log)).sites[0].status,'skipped');
  const target=targeted.sites.find(s=>s.$Key==='energy');
  assert.equal(target.$Site.idcode,'argon-energycells-2');
  const order=targeted.w.tradeOrder(target.$Site,targeted.yard,target.$Product,{transferredamount:20});
  const deliver=()=>targeted.p.emit('event_trade_completed',{param:order},target);
  deliver();
  target.$Site.isknown=false;targeted.w.player.age+=60;
  targeted.p.runCue('Recheck',{},target);
  target.$Site.isknown=true;order.transferredamount=70;deliver();
  const masked=(await observationReport(targeted.log)).sites[1];
  assert.deepEqual([masked.sample.unavailable,masked.station.out,masked.galaxy.unlinked],[1,20,1]);
  assert.ok(targeted.log.every(line=>!line.includes('private-')&&!line.includes('argon-')));
  const partial=prepare(mode);
  const instance=partial.sites.find(s=>s.$Key==='hull');
  const site=partial.hull;
  const event={object:site,param:site.productions[0],param2:site.originalproduct,param3:false};
  partial.p.emit('event_object_production_started',event,instance);
  partial.w.player.age+=60;
  delete site.productions;delete site.resources.primary;delete site.sellprice.hullparts;delete site.cargo.hullparts;
  partial.p.runCue('Recheck',{},instance);
  partial.w.player.age+=60;
  partial.p.emit('event_object_production_finished',event,instance);
  const unavailable=(await observationReport(partial.log)).sites[0];
  assert.deepEqual([unavailable.sample.active,unavailable.sample.production,unavailable.sample.stored,
    unavailable.sample.quoteMissing.unavailable,unavailable.sample.reconciledSec,unavailable.cycles.unpaired],[2,1,1,1,0,1]);
  const withoutTrade=log.filter(line=>!line.startsWith('X4M|M1|TRADE|site=hull|')||!line.includes('|seq=1|'));
  const missed=(await observationReport(withoutTrade)).sites[0];
  assert.deepEqual([missed.lostRecords,missed.orphanLegs,missed.missingLegs],[1,2,0]);
  const withoutSlot=log.filter(line=>!line.includes('|LEG|site=hull|seq=1|slot=2|'));
  const leg=(await observationReport(withoutSlot,reference)).sites[0];
  assert.deepEqual([leg.lostRecords,leg.orphanLegs,leg.missingLegs],[0,0,1]);
  assert.deepEqual(leg.station,h.station);
  if(!mode){
    const cli=fileURLToPath(new URL('observation-report.mjs',import.meta.url));
    const run=spawnSync(process.execPath,[cli,'-'],{
      encoding:'utf8',input:['ignored','X4M|READY|private-player',...log.map(l=>'[debug] '+l)].join('\r\n')
    });
    assert.equal(run.status,0,run.stderr);
    assert.deepEqual(JSON.parse(run.stdout),await observationReport(log));
    for(const args of [[],['private-reference-missing.json'],[fileURLToPath(new URL('../evidence/catalog-9.json',import.meta.url))]]){
      const bad=spawnSync(process.execPath,[cli,'private-input-missing.log',...args],{encoding:'utf8'});
      assert.equal(bad.status,1);
      assert.equal(bad.stdout,'');
      assert.match(bad.stderr.trim(),/^(Unable to read log or reference|Expected a reference array)$/);
    }
  }
}

// No closing stock measurement, a dropped log record and a reset cursor.
const lines=['BEGIN|schema=1|t=0','STOCK|site=hull|t=0|stock=0|modules=1|run=1|wait=0|paused=0|full=0',
  ...[30,10,50].map((q,i)=>`TRADE|site=hull|source=station|kind=complete|side=in|order=1|conflict=0|t=1|seq=${i*2+1}|raw=${q}`),
  'STOCK|site=hull|t=300|stock=0|modules=1|run=1|wait=0|paused=0|full=0'].map(s=>'X4M|M1|'+s);
const ref=[{site:'hull',order:1,side:'in',quantity:30},{site:'hull',order:null,side:'in',quantity:5}];
const short=(await observationReport(lines,ref)).sites[0];
assert.deepEqual([short.status,short.lostRecords,short.station.in,short.station.resets,short.station.unlinked],['incomplete',2,30,1,2]);
assert.deepEqual(short.station.physicalCoverage,{matched:0,reference:35});
assert.equal(short.station.inventory.signed,null);
assert.equal(short.sample.stored,2);
assert.equal(short.sample.coveredSec,0);
await assert.rejects(observationReport([...lines,...lines]),/single schema/);
await assert.rejects(observationReport([...lines,lines[1]]),/backwards/);
await assert.rejects(observationReport([...lines.slice(0,3),lines[2]]),/sequence/);
await assert.rejects(observationReport(lines,[ref[0],ref[0]]),/duplicate/);
await assert.rejects(observationReport([lines[0],lines[1]+'|stock=4']),/repeated/);
const leg='X4M|M1|LEG|site=hull|seq=1|slot=2|type=order|raw=777';
await assert.rejects(observationReport([lines[0],leg,leg]),/Repeated trade slot/);
const tail=(await observationReport([lines[0],leg])).sites[0];
assert.deepEqual([tail.status,tail.orphanLegs,tail.lostRecords,tail.station.in],['incomplete',1,1,0]);
const unknown=await observationReport([lines[0],lines[1],lines[2]+'|actor=private|class=private|range=private|unitCt=500|extra=private']);
assert.equal(unknown.sites[0].station.units.unknown,30);
assert.equal(unknown.sites[0].station.priceCoverage.priced,0);
assert.ok(!JSON.stringify(unknown).includes('private'));
await assert.rejects(observationReport([]),/No M1/);
const evidence={evidence:'synthetic',independentControls:reference,...sample};
if(process.argv.includes('--check'))assert.deepEqual(evidence,JSON.parse(read('evidence/observation-m1.json')));
if(process.argv.includes('--report'))console.log(JSON.stringify(evidence,null,2));
else console.log('M1 synthetic probe OK: both null modes, 3 sites, 4 hull cycles, 142 units in common. Station 107/120, galaxy 113/120 against controls; residuals -13/+7, cash unknown.');

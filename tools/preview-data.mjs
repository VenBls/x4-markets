// Rebuild the read-only demonstration from the published, local evidence. No game files or web calls.
import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const get = name => JSON.parse(readFileSync(new URL('../evidence/' + name + '.json', import.meta.url), 'utf8'));
const stationData = get('stations-9');
const model = get('valuation-9');
const catalogue = get('catalog-9');
const orderData = get('orders-9');
const old = get('comparison-8');
const traces = get('traces-8');
const h = old.hullParts;
const fx = old.relativeBasket;
const close = (a, b) => assert.ok(Number.isFinite(a) && Number.isFinite(b) && Math.abs(a-b) <= 0.00000051, a+' ≠ '+b);
const median = arr => { arr.sort((a,b)=>a-b); return (arr[(arr.length-1)>>1]+arr[arr.length>>1])/2; };
const sum = (xs,f) => xs.reduce((total,x)=>total+f(x),0);
const A = h.activityComparison;
const code = s => assert.match(s,/^[A-Z]{3}-[0-9]{3}$/);
const id = s => assert.match(s,/^[a-zA-Z0-9_]+$/);
assert.equal(stationData.summary.version,900);
assert.equal(model.version,stationData.summary.version);
assert.equal(model.build,stationData.summary.build);
assert.equal(model.time,stationData.summary.time);
assert.equal(model.selected.length,stationData.examples.length);
assert.equal(model.uniqueCandidates,sum(Object.values(model.counts),x=>x));
assert.equal(model.uniqueCandidates,stationData.summary.candidates);
close(model.time-model.split,model.windowSeconds);
close(model.split-model.left,model.windowSeconds);
assert.ok(model.hypotheticalShares>0);
assert.equal(old.version,800);
assert.equal(A.matched,A.stations.length);
assert.equal(h.pairedAsks,h.prices.length);
assert.equal(h.validFlowCount,h.flows.length);
assert.equal(new Set(h.prices.map(q=>q.code)).size,h.prices.length);
assert.equal(new Set(A.stations.map(q=>q.code)).size,A.stations.length);
for(const row of h.flows) {
  const {opening,produced,tradeOut,closing}=row.flow;
  assert.equal(opening+produced-tradeOut,closing);
}
const readings = stationData.examples.map(({primary:s,version,time,storage,offers})=>{
  code(s.code); id(s.sector); id(s.product); id(s.owner);
  assert.equal(version,900);
  assert.equal(time,stationData.summary.time);
  assert.equal(s.cargoHistory.at(-1).endValue,s.stored);
  const separateAsk=s.askHistory.at(-1).endPriceRaw==null;
  if(!separateAsk)assert.equal(s.askHistory.at(-1).endPriceRaw,s.ask.priceRaw);
  assert.equal(s.ask.ware,s.product);
  assert.equal(s.ask.side,'sell');
  const points = (rows,price) => rows.flatMap(o=>{
    const p=[[o.time,price?o.priceRaw:o.v,o.kind]];
    if(o.t2!=null&&(!price||o.price2Raw!=null)) p.push([o.t2,price?o.price2Raw:o.v2,o.kind+'-end']);
    return p;
  });
  const cargo=points(s.cargoHistory,false);
  const asks=points(s.askHistory,true);
  if(separateAsk)asks.push([time,s.ask.priceRaw,'snapshot']);
  for(const pts of [cargo,asks]){
    assert.equal(pts[0][0],0);
    assert.ok(pts.every(([t,v],i)=>t<=time && (i===0||t>=pts[i-1][0])&&Number.isFinite(v)));
  }
  const v=model.selected.find(x=>x.code===s.code);
  assert.equal(v.owner,s.owner);
  assert.equal(v.product,s.product);
  assert.equal(v.unit.ware,s.product);
  for(const p of v.parts){
    id(p.definition.ware); id(p.definition.macro); id(p.definition.source);
    assert.ok(p.definition.isModule&&p.count>0&&p.definition.cr>0);
    assert.equal(p.subtotalCr,p.definition.cr*p.count);
  }
  assert.equal(sum(v.parts,p=>p.subtotalCr),v.structureCr);
  const bounds=[model.left,model.split,model.time];
  const crosses = s.cargoHistory.some(x=>bounds.some(t=>x.time<=t&&x.endTime>t));
  if(crosses){
    assert.equal(v.status,'compressedAcrossBoundary');
    assert.equal(v.secondPerShareCr,undefined);
    assert.equal(v.firstPerShareCr,undefined);
  } else {
    assert.equal(v.status,'observed');
    for(const [i,key] of ['first','second'].entries()){
      const diffs=cargo.slice(1).map(([t,x,k],index)=>[t,x-cargo[index][1],k])
        .filter(([t])=>t>bounds[i]&&t<=bounds[i+1]);
      assert.ok(diffs.every(([,q,k])=>k==='trade'?q<=0:k.startsWith('produce')&&q>=0));
      const produced=sum(diffs,([,q])=>Math.max(q,0));
      const tradeOut=sum(diffs,([,q])=>Math.max(-q,0));
      const minVolume=Math.min(produced,tradeOut);
      assert.deepEqual(v.activity[key],{produced,tradeOut,minVolume});
      assert.equal(v[key+'ActivityCr'],minVolume*v.unit.cr);
      close(v[key+'PerShareCr'],(v.structureCr+minVolume*v.unit.cr)/model.hypotheticalShares);
    }
  }
  let batch;
  if(s.code==='KGW-441'){
    assert.equal(version,Number(catalogue.version));
    assert.equal(s.product,'hullparts');
    assert.equal(v.parts.find(x=>x.definition.macro==='prod_gen_hullparts_macro').count,s.modules);
    const recipe=catalogue.hullparts.recipe.find(r=>r.method==='default');
    const inputs=Object.entries(recipe.inputs).map(([ware,qty])=>{
      id(ware);
      const bids=offers.filter(x=>x.ware===ware&&x.side==='buy'&&x.priceRaw>0&&x.amount>0);
      assert.equal(bids.length,1);
      assert.ok(storage[ware]>=0&&qty>0);
      return {ware,qty,stored:storage[ware],price:bids[0].priceRaw,batches:Math.floor(storage[ware]/qty)};
    });
    const buy=sum(inputs,x=>x.qty*x.price);
    const sell=s.ask.priceRaw*recipe.amount;
    const full=Math.min(...inputs.map(x=>x.batches));
    assert.deepEqual([buy,sell,sell-buy,full],[5676760,5744466,67706,22]);
    batch={inputs,buy,sell,full,output:recipe.amount,seconds:recipe.seconds};
  }
  return {code:s.code,sector:s.sector,owner:s.owner,product:s.product,modules:s.modules,states:s.productionStates,
    stored:s.stored,offered:s.ask.amount,cargo,asks,valuation:v,batch};
});
assert.equal(new Set(readings.map(r=>r.code)).size,readings.length);
assert.equal(orderData.version,model.version);
assert.equal(orderData.time,model.time);
assert.equal(orderData.build,model.build);
assert.equal(orderData.active,stationData.summary.tradeInProgress);
const {examples:cases,...orderSummary}=orderData;
const orders=cases.map(({primary:s,active})=>{
  code(s.code); id(s.owner); id(s.product);
  assert.equal(active.length,1);
  const o=active[0];
  assert.equal(o.ware,s.product);
  assert.equal(o.side,'sell');
  assert.equal(o.amount+o.transferred,o.desired);
  assert.ok(o.amount>0&&o.transferred>0&&o.priceRaw>0);
  for(const flag of ['fixedprice','sellerwaresremoved','sellermoneyvirtual','buyermoneyvirtual']){
    assert.ok(o.flags.split('|').includes(flag));
  }
  const history=s.cargoHistory;
  const i=history.findLastIndex(x=>x.kind==='trade');
  assert.ok(i>0);
  assert.equal(history[i-1].endValue-history[i].endValue,o.desired);
  assert.equal(history.at(-1).endValue,s.stored);
  assert.equal(s.ask.ware,o.ware);
  return {code:s.code,product:s.product,owner:s.owner,unit:o.priceRaw,ask:s.ask.priceRaw,desired:o.desired,
    delivered:o.transferred,left:o.amount,before:history[i-1].endValue,after:history[i].endValue,t:history[i].time,
    history:history.map(r=>[r.time,r.endTime,r.kind,r.endValue])};
});
for(const p of h.prices)code(p.code);
const records=traces.filter(t=>t.activity).map(t=>{
  code(t.code); id(t.owner);
  const r=A.stations.find(r=>r.code===t.code);
  assert.equal(t.version,old.version);
  assert.equal(t.start,old.start);
  assert.equal(t.end,old.end);
  assert.deepEqual(r,t.activity);
  const xs=t.cargoHistory;
  const events=[];
  let prev=xs[0].endValue;
  for(const x of xs.slice(1)){
    if(x.time>900&&x.time<=2700) {
      // These selected records have already passed time, sign and balance checks in X4Research.
      events.push([x.time,x.endTime,x.kind,x.endValue-prev,x.endValue]);
    }
    prev=x.endValue;
  }
  for(const [i,b] of [r.first,r.second].entries()){
    const period=events.filter(([t])=>t>900*(i+1)&&t<=900*(i+2));
    assert.equal(sum(period.filter(e=>e[2]==='produce'),e=>e[3]),b.produced);
    assert.equal(sum(period.filter(e=>e[2]==='trade'),e=>-e[3]),b.tradeOut);
    assert.equal(b.minVolume,Math.min(b.produced,b.tradeOut));
  }
  if(r.first.minVolume) close(r.relative,100*r.second.minVolume/r.first.minVolume);
  else assert.equal(r.relative,undefined);
  return {...r,events,sector:t.sector};
});
assert.equal(records.length,A.matched);
assert.equal(sum(records,r=>r.first.minVolume),A.firstMinVolume);
assert.equal(sum(records,r=>r.second.minVolume),A.secondMinVolume);
close(A.relative,100*A.secondMinVolume/A.firstMinVolume);
close(h.equalWeightAskIndex,100*sum(h.prices,q=>q.end/q.start)/h.prices.length);
function basket(data){
  assert.equal(data.items.length,4);
  for(const item of data.items){
    id(item.ware);
    for(const q of item.quotes)code(q.code);
    assert.ok(item.pairs>=3);
    assert.equal(item.pairs,item.quotes.length);
    assert.equal(median(item.quotes.map(q=>q.start)),item.startMedianRaw);
    assert.equal(median(item.quotes.map(q=>q.end)),item.endMedianRaw);
  }
  const cost=100*sum(data.items,i=>i.endMedianRaw/i.startMedianRaw)/data.items.length;
  close(data.costIndex,cost);
  return cost;
}
close(fx.argonOverTeladi,basket(fx.argon)/basket(fx.teladi));
assert.deepEqual(fx.argon.items.map(x=>x.ware),fx.teladi.items.map(x=>x.ware));
const {left,split,hypotheticalShares,counts,uniqueCandidates,changedActivity}=model;
const payload={time:stationData.summary.time,start:old.start,end:old.end,readings,records,orders,orderSummary,
  model:{left,split,hypotheticalShares,counts,uniqueCandidates,changedActivity},
  matched:h.matched,flowCount:h.validFlowCount,prices:h.prices,askIndex:h.equalWeightAskIndex,
  activity:{index:A.relative,start:A.firstMinVolume,end:A.secondMinVolume},fx};
const json=JSON.stringify(payload).replaceAll('<','\\u003c');
const dest=new URL('../preview/data.js',import.meta.url);
const output='// Generated by tools/preview-data.mjs from evidence/\nwindow.X4M_DATA = '+json+';\n';
if(process.argv.includes('--check')){
  assert.equal(readFileSync(dest,'utf8').replaceAll('\r\n','\n')===output,true,'Regenerate the preview with node tools/preview-data.mjs');
}else writeFileSync(dest,output);
console.log('Verified '+readings.length+' valuations, '+orders.length+' partial orders, '+records.length+' operating traces, '+h.prices.length+' quote pairs and two baskets.');

// A01-A05: exercise the shipped MD, not a second implementation of its math.
// Cr amounts below are integer ct. Ratios tolerate 1e-6 unless noted.
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createSandbox} from './md-sandbox.mjs';
import {plant,queues,recipes,recipeFor,line} from './production-fixtures.mjs';
const xml=readFileSync(new URL('../extension/x4m_exchange/md/x4m_exchange.xml',import.meta.url),'utf8');
// Source archives can still run A01-A05 without the M1 development commit.
let previous;
try{
  previous=execFileSync('git',['show','60d4332:extension/x4m_exchange/md/x4m_exchange.xml'],
    {cwd:new URL('..',import.meta.url),encoding:'utf8',stdio:['ignore','pipe','pipe']});
}catch{console.log('No 60d4332 available, skipping the separate M1 load comparison.')}
const near=(v,expected,tolerance=1e-6)=>assert.ok(Math.abs(v-expected)<tolerance,v+' vs '+expected);
assert.equal(recipes.length,63);
assert.equal(new Set(recipes.map(r=>r.id)).size,53);
assert.ok(recipes.every(r=>r.version===900&&r.seconds>0&&r.batchOut>0&&Array.isArray(r.effects)));
for(const zeroEqualsNull of [false,true]){
  const {makeWorld,resumeWorld}=createSandbox(xml,assert,{zeroEqualsNull});
  if(previous){
    const prior=createSandbox(previous,assert,{zeroEqualsNull}).makeWorld(null,false,111,c=>plant(c));
    const key=prior.x.$Finance.$sites[0].$key;
    const cash=prior.x.$Cash;
    const w=resumeWorld(prior);
    w.cmd('scope',1);
    assert.equal(w.packet().$survey.$observation.$plan,undefined);
    w.step();w.cmd('scope',1);
    assert.equal(w.x.$Finance.$sites[0].$key,key);
    const o=w.packet().$survey.$observation;
    assert.equal(o.$plan.$base,4704);
    assert.equal(o.$plan.$estimated,undefined);
    assert.equal(o.$assets.$proxyCt,6106655300);
    assert.equal(w.x.$Cash,cash);
    w.step();w.cmd('scope',1);
    near(w.packet().$survey.$observation.$plan.$estimated,78.4);
  }
  function start(indices,prepare=()=>{}){
    let site;
    const w=makeWorld(null,false,111,c=>{site=plant(c,indices);prepare(c,site)});
    const node=()=>w.x.$Finance.$bySite[site.id];
    const plan=()=>node().$last.$plan;
    const view=()=>{w.cmd('scope',1);return w.packet().$survey.$observation};
    return {w,site,node,plan,view};
  }
  {
    const {w,site,node,plan,view}=start();
    const r=plan().$routes[0];
    assert.equal(r.$batchCt,5676760);
    assert.equal(r.$spreadCt,67706);
    assert.equal(r.$batches,22);
    assert.equal(plan().$bottleneck,'energycells');
    near(plan().$hours,1832/1280);
    near(r.$inputs[2].$ct/r.$batchCt,0.8611,0.00005);
    near(r.$batchCt/r.$out/100,193.08707483);
    assert.equal(plan().$base,4704);
    assert.equal(plan().$estimated,undefined);
    assert.equal(node().$assets.$inventoryCt,402974800);
    assert.equal(view().$assets.$proxyCt,6106655300);
    assert.equal(view().$plan.$routes[0].$batches,22);
    site.productions[0].ispaused=true;
    w.step();
    near(plan().$utilization,0.75);near(plan().$estimated,58.8);
    assert.equal(view().$plan.$routes[0].$busy,180);
    assert.equal(w.packet().$observation.$capacity,4704);
    const ref=node().$opening;
    resumeWorld(w).step();
    assert.equal(node().$opening,ref);
    w.player.age+=200;w.step();
    assert.equal(plan().$estimated,undefined);
    site.buyprice.graphene=0;w.step();
    assert.equal(plan().$routes[0].$inputs[1].$source,'catalog');
    w.ware.graphene.averageprice=0;w.step();
    assert.equal(plan().$routes[0].$batchCt,undefined);
    assert.equal(node().$assets.$missing,1);
    site.isknown=false;
    assert.equal(w.packet().$observation.$capacity,4704); // frozen snapshot
    w.cmd('scope',1);assert.equal(w.packet().$observation.$capacity,0);
    assert.ok(!w.packet().$survey.$observation?.$assets?.$proxyCt);
  }
  {
    const {w,site,plan,node}=start([0]);
    const event={object:site,param:site.productions[0],param2:w.ware.hullparts,param3:false};
    function cycle(duration){
      w.emit('event_object_production_started',event);
      w.player.age+=duration;
      w.emit('event_object_production_finished',event);
      w.step();
    }
    cycle(60);
    assert.equal(node().$lines[0].$why,'cycle');
    assert.equal(plan().$cycleConflict,true);
    assert.deepEqual(plan().$routes,[]);
    cycle(900);
    assert.equal(plan().$base,1176);
    assert.equal(plan().$estimated,undefined); // gap remains uncovered
    site.productions[0].products.list.push(w.ware.claytronics);
    w.step();assert.equal(plan().$unknown,1);
  }
  for(const [i,{queue}] of queues.entries()){
    const {w,site,plan,node}=start([i]);
    let p=plan();
    if(i===3){
      const e=w.x.$Finance.$control;
      e.productions=[line(w.ware,3)];
      e.sector.sunlight=2;e.workforce.bonus=0.43;
      w.step(2);
      p=w.x.$Finance.$bySite[e.id].$last.$plan;
      assert.equal(p.$hours,undefined);
      assert.equal(p.$routes[0].$batchCt,0);
      assert.equal(p.$estimated,175);
      assert.equal(p.$routes[0].$sunlight,2);
      e.sector.sunlight=0.5;e.workforce.bonus=0;
      w.step();assert.equal(w.x.$Finance.$bySite[e.id].$last.$plan.$base,10500);
    }
    const r=p.$routes[0],main=recipeFor(queue.at(-1));
    assert.equal(r.$single,[1176,1176,2400,10500][i]);
    assert.equal(r.$out,main.batchOut);
    assert.equal(r.$work,+main.effects.find(e=>e.type==='work').product);
    assert.equal(r.$cycle,queue.reduce((n,q)=>n+recipeFor(q).seconds,0));
    assert.equal(r.$rate,3600*r.$out/r.$cycle);
    assert.deepEqual(Object.fromEntries(r.$inputs.map(m=>[m.$name,m.$n])),main.inputs);
    for(const m of r.$inputs)assert.equal(m.$queue,queue.reduce((n,q)=>n+recipeFor(q).inputs[m.$name],0));
    if(i===2){
      site.cargo.energycells.count=15500;site.cargo.scrapmetal.count=375;
      w.step();assert.equal(plan().$routes[0].$batches,1);
      assert.equal(plan().$routes[0].$covered,60);
      assert.equal(plan().$estimated,20);
    }
    if(i!==3){
      site.productions[0].resources.energycells.primary=false;
      w.step();assert.equal(plan().$unknown,1);
      assert.equal(node().$lines[0].$why,'signature');
      assert.deepEqual(plan().$routes,[]);
    }
  }
  {
    const {site,w,plan}=start([1,0]);
    site.cargo.teladianium.count=9999;
    site.cargo.energycells.count=240;
    w.step();
    assert.deepEqual(plan().$routes.map(r=>r.$batches),[2,1]);
    near(plan().$hours,240/640);
    site.productions.reverse();w.step();
    assert.deepEqual(plan().$routes.map(r=>r.$batches),[2,1]);
    site.cargo.energycells.count=0;w.step();assert.equal(plan().$hours,0);
    assert.deepEqual(plan().$routes.map(r=>r.$batches),[0,0]);
    site.productions[1].macro.id='third_party';w.step();
    assert.equal(plan().$unknown,1);assert.equal(plan().$routes.length,1);
    assert.equal(plan().$routes[0].$batches,undefined);
    assert.equal(plan().$hours,undefined);
    w.player.gameversion=901;w.step();assert.equal(plan().$unknown,2);
  }
  {
    const {site,w,node}=start([0],(_,s)=>{s.cargo.list=[];s.value=8888888888;s.buildstorage={value:123,builds:{inprogress:[]}}});
    const assets=()=>node().$assets;
    assert.equal(assets().$proxyCt,5703680500);
    site.cargo.list=[w.ware.hullparts];w.step();
    assert.equal(assets().$proxyCt,5703680500);
    assert.equal(assets().$deviationCt,256840100);
    site.buildresourcevalue+=100000;w.step();
    assert.equal(assets().$changeCt,100000);
    site.hullpercentage=50;w.step();assert.equal(assets().$changeCt,0);
    site.buildresourcevalue-=400000;w.step();assert.equal(assets().$changeCt,-400000);
    site.hullpercentage=100;site.buildresourcevalue+=400000;w.step();
    assert.equal(assets().$changeCt,400000);
    const oldLine=node().$lines[0].$key;
    site.productions=[];site.buildresourcevalue-=100000;w.step();
    assert.equal(assets().$removed,1);assert.equal(assets().$changeCt,-100000);
    w.step();assert.equal(assets().$removed,0);assert.equal(assets().$changeCt,0);
    site.productions=[line(w.ware,0)];site.buildresourcevalue+=100000;w.step();
    assert.notEqual(node().$lines[0].$key,oldLine);
    assert.equal(assets().$added,1);assert.equal(assets().$changeCt,100000);
    const id=node().$key;
    const replacement={...site,id:site.id+'-new',productions:[line(w.ware,0)]};
    for(let i=0;i<2;i++)w.emit('event_object_destroyed',{object:site,param2:w.killmethod.hitbybullet});
    site.exists=site.isoperational=false;
    w.world.sites.push(replacement);w.runCue('Targets');w.step(2);
    const closed=w.x.$Finance.$closed.filter(n=>n.$key===id);
    assert.equal(closed.length,1);assert.equal(closed[0].$last.$retiredCt,5703780500);
    const next=w.x.$Finance.$bySite[replacement.id];
    assert.notEqual(next.$key,id);assert.equal(next.$opening.$source,'firstCompleteSnapshot');
    delete replacement.buildresourcevalue;w.step();
    assert.equal(next.$assets.$source,'value');assert.equal(next.$assets.$proxyCt,undefined);
    replacement.cargo.hullparts.count=Number.MAX_SAFE_INTEGER;w.step();
    assert.equal(next.$assets.$missing,1);
  }
  console.log('X4 9.00 M2 A01-A05 OK. KGW-441: 22 batches, 56767.60 Cr, 4704/h. zeroEqualsNull =',zeroEqualsNull);
}

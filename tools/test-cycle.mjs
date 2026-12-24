import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createSandbox} from './md-sandbox.mjs';
const data=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const tape=JSON.parse(data('evidence/desk-replay.json')).tapes[0];
const md=data('extension/x4m_exchange/md/x4m_exchange.xml');
for(const zeroEqualsNull of [false,true]){
  const {makeWorld,resumeWorld}=createSandbox(md,assert,{zeroEqualsNull});
  // Hold the commodity average fixed. One repricing and a consensus
  // repricing are different signals. A stale quote cannot create more P/L.
  function breadth(all){
    const sim=makeWorld(tape,false,129,c=>c.player.age=7200);
    const f=sim.book().find(q=>q.$kind===4&&q.$active&&q.$lastDen>=8&&q.$price>5000);
    const firms=sim.book().filter(s=>s.$kind===1&&s.$ware===f.$ware);
    const sites=firms.flatMap(s=>s.$quoters),k=f.$ware.id,base=f.$price;
    const change=Math.floor(base*.02);
    assert.equal(sites.length,f.$lastDen);
    if(all)for(const s of sites)s.sellprice[k]+=change;
    else sites[0].sellprice[k]+=change*sites.length;
    sim.step();
    const jump=f.$price-base,raw=f.$lastRaw;
    const resumed=resumeWorld(sim);resumed.step(2);
    const marked=resumed.book()[f.$id-1];
    assert.equal(marked.$price,base+jump);
    // Deliberately unwind in different batches. A chain of variable pass-
    // through multipliers used to manufacture a return on this closed path.
    const live=resumed.book().filter(s=>s.$kind===1&&s.$ware?.id===k).flatMap(s=>s.$quoters);
    if(all){
      live.forEach((s,i)=>{if(i%2)s.sellprice[k]-=change});
      resumed.step();
      live.forEach((s,i)=>{if(!(i%2))s.sellprice[k]-=change});
    }else live[0].sellprice[k]-=change*live.length;
    resumed.step();
    assert.equal(marked.$price,base);
    return {jump,raw};
  }
  const isolated=breadth(false),consensus=breadth(true);
  assert.equal(consensus.raw,isolated.raw);
  assert.ok(consensus.jump>isolated.jump&&isolated.jump>0);
  console.log('Equal raw ask, single vs. broad change (ct)',isolated,consensus);
  // Same economy, same supply shock, with and without a mass replenishment.
  // A damaged supplier must still reprice and a withdrawn quote cannot reprice
  // an existing contract just by changing the set of contributors.
  let w=makeWorld(tape,false,129,c=>c.player.age=7200);
  const quotes=w.book().filter(s=>s.$kind===4&&s.$active);
  assert.ok(quotes.length>20);
  const before=quotes.map(q=>q.$price);
  const index=w.book()[13].$price;
  const original=w.world.sites.map(s=>[s,s.originalproduct.id,s.sellprice[s.originalproduct.id],s.cargo[s.originalproduct.id].count]);
  for(const [s,k,p,n] of original){
    s.sellprice[k]=Math.round(p*.94);
    s.cargo[k].count=Math.round(n*1.4);
  }
  w.step();
  const mean=quotes.reduce((sum,q,i)=>sum+q.$price/before[i]-1,0)/quotes.length;
  assert.ok(Math.abs(mean)<0.002,mean);
  assert.ok(Math.abs(w.book()[13].$price/index-1)<.002);
  for(const [s,k,p,n] of original){
    s.sellprice[k]=p;
    s.cargo[k].count=n;
  }
  w=resumeWorld(w);w.runCue('WebReload');w.step();
  for(const [i,q] of quotes.entries())assert.ok(Math.abs(q.$price-before[i])<=1,q.$code);
  const q=quotes.find(q=>q.$lastDen>=8&&w.book().some(v=>v.$kind===1&&v.$ware===q.$ware&&v.$sites.length>=4&&v.$active));
  const supplier=w.book().find(v=>v.$kind===1&&v.$ware===q.$ware&&v.$sites.length>=4&&v.$active);
  const [a,b]=supplier.$sites,k=q.$ware.id,px=q.$price,p=a.sellprice[k];
  delete a.sellprice[k];w.step();assert.equal(q.$price,px);
  const count=q.$lastDen;
  a.sellprice[k]=p*2;delete b.sellprice[k];w.step();
  assert.equal(q.$lastDen,count);assert.equal(q.$price,px);
  const prior=supplier.$price;
  for(const s of supplier.$sites){s.hullpercentage=50;s.lastattacktime=w.player.age}
  w.step();assert.ok(supplier.$drivers.$attack<0&&supplier.$price<prior);
}
console.log('Cycle tests passed: synchronized supply, reversal, reload, replacement, physical damage in both null modes.');

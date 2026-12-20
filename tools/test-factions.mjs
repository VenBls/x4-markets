import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {createSandbox} from './md-sandbox.mjs';
import {machineFixture} from './machine-fixture.mjs';
const md=readFileSync(new URL('../extension/x4m_exchange/md/x4m_exchange.xml',import.meta.url),'utf8');
const {makeWorld}=createSandbox(md,assert);
const other={BOR:'boron',FRF:'freesplit',VIG:'loanshark',PIO:'pioneers',SCA:'scaleplate',ZYA:'split',TER:'terran',HAT:'hatikvah',RIP:'scavenger',ALI:'alliance',MIN:'ministry',FAF:'fallensplit',YAK:'yaki',KHK:'khaak',BUC:'buccaneers',TRI:'trinity',CUB:'court',HOF:'holyorderfanatic'};
const dormant=['court','trinity','holyorderfanatic'];
function extend(ctx,includeProduction=false) {
  for(const id of Object.values(other)){
    const f=ctx.faction[id]={id,name:id,knownname:'Official '+id,description:'Test lore '+id,relationto:{},ishostileto:{},mood:{aggression:'normal'},isactive:!dormant.includes(id)};
    for(const a of ctx.lookup.faction.list)if(a.relationto){
      a.relationto[id]=f.relationto[a.id]=0;
      a.ishostileto[id]=f.ishostileto[a.id]=false;
    }
    f.ishostileto[id]=false;f.relationto[id]=0;
    ctx.lookup.faction.list.push(f);
    ctx.world.sectors.push({...ctx.world.sectors[0],owner:f,id:'sec-'+id,name:id});
  }
  if(includeProduction) {
    const f=ctx.faction.scavenger;
    const sector=ctx.world.sectors.find(v=>v.owner===f);
    for(let j=0;j<3;j++)ctx.world.sites.push({...ctx.world.sites[j],trueowner:f,sector,idcode:'rip-'+j});
  }
}
const normal=makeWorld();
assert.ok(!normal.x.$Codes.includes('RIP'));
const all=makeWorld(null,false,111,w=>extend(w,true));
const profile=code=>all.x.$Regions[all.x.$Codes.indexOf(code)];
assert.equal(all.x.$Codes.length,21);
for(const [code,id] of Object.entries(other)){
  if(dormant.includes(id)){assert.ok(!profile(code));continue}
  const region=profile(code);
  assert.equal(region.$f.id,id);
  const packet=all.packet().$regions.find(v=>v.$code===code);
  assert.equal(packet.$lore,'Test lore '+id);assert.equal(packet.$official,'Official '+id);
  assert.ok(packet.$lens.$note.length>10);
}
assert.ok(profile('RIP').$indexid&&profile('RIP').$currency&&profile('RIP').$issuers);
assert.deepEqual(all.book().filter(s=>s.$code.startsWith('RIP-')).map(s=>s.$kind).sort(),[1,1,1,2,3]);
assert.ok(!profile('KHK').$issuers&&!profile('KHK').$indexid&&!profile('KHK').$currency);
assert.ok(!all.book().some(s=>s.$code.startsWith('KHK-')));
const before=all.book().map(s=>s.$code);
all.faction.trinity.isactive=true;
all.faction.argon.ishostileto.trinity=true;all.faction.argon.relationto.trinity=-1;
all.runCue('Targets');all.step();all.runCue('Targets');
assert.deepEqual(all.book().slice(0,before.length).map(s=>s.$code),before);
assert.equal(all.x.$Codes.filter(v=>v==='TRI').length,1);
assert.equal(profile('ARG').$outbreak,0);
assert.equal(profile('ARG').$rel,0);assert.equal(profile('ARG').$surprise,0);
for(const id of dormant)all.faction[id].isactive=true;
all.runCue('Targets');
assert.equal(all.x.$Codes.length,24);
assert.equal(new Set(all.x.$Codes).size,24);
for(const r of all.x.$Regions){
  assert.ok(r.$lens.$note);
  for(const field of ['$arms','$routes','$industry','$supply','$alarm'])assert.ok(r.$lens[field]>0&&r.$lens[field]<=1.5);
}
console.log('Roster OK: 21 active incl. SCA, 3 plot factions, real listings only, no pseudo-declaration on enrolment.');
// Install into an existing book with a real position. The new regions can never
// replace an old index or reset a ledger, even with a previous hostile attitude.
const prior=makeWorld();
prior.request('deposit',{$amount:10000000});prior.request('confirm',{$confirmop:'deposit',$confirmamount:10000000});assert.equal(prior.x.$Cash,10000000);prior.trade('buy',{$qty:2});prior.trade('long',{$qty:4,$lev:2});
const saved=prior.x,$before=prior.book().map(s=>s.$id+':'+s.$code),owned=saved.$Positions[0],cash=saved.$Cash;
delete saved.$FactionModel;
for(const a of saved.$Regions)delete a.$lens;
extend(prior,true);prior.cmd('open');prior.cmd('open');
assert.equal(saved.$FactionModel,118);assert.ok(saved.$Codes.includes('RIP'));
assert.deepEqual(prior.book().slice(0,$before.length).map(s=>s.$id+':'+s.$code),$before);
assert.equal(saved.$Positions[0],owned);assert.ok(owned);assert.equal(prior.book()[0].$qty,2);assert.equal(saved.$Cash,cash);
console.log('Migration OK: old quote IDs, positions and cash preserved.');
// One identical world, only the sensitivity table is swapped. Run the real
// price actions, not a parallel copy of the pricing formulas.
function outcome(code,kind){
  const w=makeWorld(null,false,13,c=>{c.Exchange.$NewsLag=0});
  const r=w.x.$Regions[0];r.$lens=profile(code).$lens;
  const stock=w.book()[1],fx=w.book()[r.$currency-1],index=w.book()[r.$indexid-1];
  const base=[stock,fx,index].map(v=>v.$price);
  if(kind==='war') {
    w.faction.argon.ishostileto.teladi=w.faction.teladi.ishostileto.argon=true;
    w.faction.argon.relationto.teladi=w.faction.teladi.relationto.argon=-1;
  }else if(kind==='trade') w.faction.argon.relationto.teladi=0.25;
  else if(kind==='loss') w.world.yards[0].isoperational=false;
  w.step();
  const [equity,forex,basket]=[stock,fx,index].map((v,i)=>Number((100*(v.$price/base[i]-1)).toFixed(3)));
  return {equity,forex,basket,pulse:stock.$drivers.$war+0,panic:r.$panic,sector:stock.$sector,code:stock.$code};
}
for(const shock of ['still','war','trade','loss']){
  const result=Object.fromEntries(['TEL','ARG','ZYA'].map(name=>[name,outcome(name,shock)]));
  const {TEL:t,ARG:a,ZYA:z}=result;
  console.log(shock,"[equity,FX,index %] TEL/ARG/ZYA",Object.values(result).map(v=>[v.equity,v.forex,v.basket]));
  assert.equal(t.panic,z.panic);assert.equal(a.panic,z.panic);
  if(shock==='still'){assert.deepEqual(t,z);assert.equal(t.equity,0);assert.equal(t.forex,0)}
  if(shock==='war'){assert.ok(t.pulse<a.pulse&&a.pulse<z.pulse);assert.ok(t.equity<a.equity&&a.equity<z.equity);assert.ok(t.forex<a.forex&&a.forex<z.forex);assert.ok(t.basket<a.basket&&a.basket<z.basket)}
  if(shock==='trade'){assert.ok(t.forex>z.forex&&t.equity>z.equity)}
  if(shock==='loss')assert.ok(z.forex<a.forex&&a.forex<t.forex&&t.forex<0);
}
const w=makeWorld(null,false,111,machineFixture),hq=w.book()[0].$hq;
const map=()=>w.player.entity.$X4M_HQ;
assert.equal(map(),hq);assert.equal(w.packet().$mapcode,hq.idcode);
hq.isknown=false;w.cmd('open');assert.ok(!map()&&!w.packet().$mapcode);assert.equal(w.packet().$mapstate,'unknown');
hq.isknown=true;hq.isoperational=false;w.cmd('open');assert.ok(!map());assert.equal(w.packet().$mapstate,'pending');
hq.isoperational=true;
w.cmd('select',11);assert.ok(!map()&&!w.packet().$mapstate);
w.cmd('select',w.book().find(v=>v.$code==='XEN-S').$id);
assert.equal(w.packet().$mapstate,'network');assert.ok(!map());
w.cmd('select',1);assert.equal(map(),hq);w.cmd('leave');assert.ok(!map());
console.log('HQ OK: live discovered site only. Cleared on unknown, loss, network, index and close.');

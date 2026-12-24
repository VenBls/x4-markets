// Exercise the distributed MD, including event groups, the real settlement path and loading mid-review.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createSandbox} from './md-sandbox.mjs';
const xml=readFileSync(new URL('../extension/x4m_exchange/md/x4m_exchange.xml',import.meta.url),'utf8');
for(const zeroEqualsNull of [false,true]){
  const {makeWorld,resumeWorld}=createSandbox(xml,assert,{zeroEqualsNull});
  const make=()=>makeWorld(null,false,111,c=>c.player.age=3600);
  const news=(w,e)=>w.x.$History.filter(n=>n.$id===1&&n.$event===e);
  function destroy(w,a){
    w.emit('event_object_destroyed',{object:a,param2:'hitbybullet'});
    a.exists=false;a.isoperational=false;
  }
  function restore(w,ref,n){
    const a={...ref,id:'reconstruction'+n,idcode:'R-'+n,exists:true,isoperational:true,iswreck:false};
    w.world.sites.push(a);return a;
  }
  function portfolio(w){
    w.request('deposit',{$amount:10000000});
    w.request('confirm',{$confirmop:'deposit',$confirmamount:10000000});
    w.trade('buy',{$qty:10});
    w.trade('short',{$qty:7,$lev:2});
    w.trade('bid',{$qty:5,$limit:1000});
    assert.equal(w.x.$Positions.length,2);
    assert.ok(w.book()[0].$locked>0);
  }
  {
    const w=make(),s=w.book()[0],station=s.$sites[0];
    station.originalproduct=null;
    const dummy=restore(w,station,20);dummy.productions=[];
    const mix=restore(w,station,21),power=w.book()[1].$sites[0];
    mix.productions=[...station.productions,...power.productions];
    mix.sellprice={...station.sellprice,...power.sellprice};
    mix.cargo={...station.cargo,...power.cargo,list:[w.ware.hullparts,w.ware.energycells]};
    mix.istraderestricted={hullparts:false,energycells:false};
    w.step(15);
    assert.equal(s.$inferred,2);assert.equal(s.$lastN,4);
    assert.ok(!s.$sites.includes(dummy)&&s.$sites.includes(mix)&&w.book()[1].$sites.includes(mix));
    assert.equal(s.$sameQuotes,false);assert.equal(news(w,'commission').length,1);
    const sale=w.tradeOrder(station,w.world.yards[1],w.ware.hullparts,{transferredamount:120,unitprice:18000});
    w.step(14);w.emit('event_trade_completed',{param:sale});w.step();
    assert.equal(news(w,'delivery').length,1);
    w.step(15);assert.equal(news(w,'commission').length,1);
  }
  {
    const w=make(),s=w.book()[0],sites=[...s.$sites];
    sites[1].hullpercentage=30;destroy(w,sites[0]);
    w.step(15);assert.equal(s.$hq,sites[2]);assert.ok(s.$impairment>0);
    assert.equal(news(w,'move_hq').length,1);assert.equal(news(w,'plant_loss').length,1);
    const discount=s.$impairment;
    w.step(16);assert.equal(s.$impairment,discount);
    restore(w,sites[0],1);w.step(14);assert.equal(s.$impairment,0);
  }
  {
    const w=make(),s=w.book()[0];portfolio(w);
    for(const a of s.$sites){
      w.emit('event_object_destroyed',{object:a,param2:'removed'});
      a.isoperational=false;
    }
    w.step(150);assert.equal(s.$goneAt,undefined);assert.ok(!s.$retired&&!s.$active);
    assert.equal(w.x.$Positions.length,2);assert.equal(s.$locked,0);
  }
  {
    const w=make(),s=w.book()[0],sites=[...s.$sites];portfolio(w);
    for(const a of sites)destroy(w,a);
    w.step(15);assert.equal(s.$goneAt,15);assert.equal(news(w,'restructure').length,1);
    w.step(11);restore(w,sites[0],1);w.step(4);assert.equal(s.$goneAt,undefined);
    assert.ok(!s.$active);w.step(2);assert.ok(s.$active&&!s.$retired);
    assert.equal(w.x.$Positions.length,2);assert.equal(news(w,'resume').length,1);
  }
  for(const side of ['short','long']){
    let w=make(),s=w.book()[0],a=s.$hq;
    portfolio(w);
    if(side==='long'){
      w.trade('close',{$ticket:w.x.$Positions[1].$ticket});
      w.trade('long',{$qty:7,$lev:2});
    }
    const wallet=w.player.money;
    for(const q of s.$sites)destroy(w,q);
    w.step(134);assert.equal(s.$goneAt,15);assert.ok(!s.$retired);
    assert.equal(w.x.$Positions.length,2);assert.equal(s.$locked,0);
    const cash=w.x.$Cash,[spot,contract]=w.x.$Positions;
    w=resumeWorld(w);w.step();s=w.book()[0];
    assert.ok(s.$retired&&!s.$active);assert.equal(news(w,'delist').length,1);
    assert.equal(w.x.$Positions.length,0);assert.equal(s.$qty,0);
    assert.equal(s.$price,Math.max(1,Math.trunc(s.$reviewPrice*.05)));
    const net=spot.$qty*s.$price+contract.$margin+(contract.$risk??0)+contract.$side*(contract.$qty*s.$price-contract.$basis)
      -Math.ceil(spot.$qty*s.$price/1000)-Math.ceil(contract.$qty*s.$price/1000);
    assert.equal(w.x.$Cash-w.x.$Clearing.$arrears+w.x.$Clearing.$unpaid,cash+net);
    assert.equal(w.player.money,wallet);
    const paid=w.x.$Cash;
    w=resumeWorld(w);w.step(3);
    assert.equal(w.x.$Cash,paid);assert.equal(news(w,'delist').length,1);
    for(let k=0;k<3;k++)restore(w,a,k);
    w.step(40);assert.ok(s.$retired&&!s.$active);
    w.step(3);assert.ok(!s.$retired&&s.$active);assert.equal(w.x.$Positions.length,0);
    assert.equal(w.x.$Cash,paid);assert.ok(s.$price>s.$reviewPrice*.7);
    assert.equal(s.$ref,s.$reviewPrice);assert.equal(w.world.transfers.length,1);
    assert.equal(s.$sum20,s.$tape.reduce((total,node)=>total+node.$c,0));
    assert.equal(news(w,'resume').length,1);
  }

  console.log('Continuity: inferred plants, real deliveries, HQ, recovery, liquidation, relisting and wallet passed.',{zeroEqualsNull});
}

// Exercise the shipped MD with bounded synthetic world inputs, never X4 process memory.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {createSandbox} from './md-sandbox.mjs';
const source=readFileSync(new URL('../extension/x4m_exchange/md/x4m_exchange.xml',import.meta.url),'utf8');
const {makeWorld}=createSandbox(source,assert);
const make=setup=>makeWorld(null,false,800,setup);
const flag=w=>w.x.$Regions[0], publicSeats=w=>w.x.$League.filter(v=>v.$home===1&&v.$publicDesk);
const desk=(w,n)=>w.x.$League.find(v=>v.$home===1&&v.$role===n);
const player=w=>w.x.$League.find(v=>v.$role===0);
const report=w=>{w.runCue('PublicReport');w.cmd('open')};
const push=(w,name,object,param=null)=>w.runCue(name,{object,param});
const worker=(name,skill)=>({name,combinedskill:skill,exists:true});
function ship(w,role,id,size='m'){
  const v={id,idcode:id,primarypurpose:role,class:size,value:7500000,isknown:true,trueowner:w.faction.argon,sector:w.world.sectors[0],
    isoperational:true,docked:false,lastattacktime:-1,isclass:Object.fromEntries(['s','m','l','xl'].map(k=>['ship_'+k,k===size]))};
  w.world.ships.push(v);return v;
}
function launch(w,id,size='s',yard=w.world.yards[0],cancel=false) {
  const obj=ship(w,'fight',id,size);
  const evt={object:yard,param3:{isshipbuild:true,iscancelled:cancel,buildobject:obj}};
  w.runCue('Commission',evt);return evt;
}
function audit(w){
  const rows=w.x.$League;
  assert.equal(new Set(rows.map(q=>q.$home+'/'+q.$role)).size,rows.length);
  for(const q of rows){
    for(const k of ['$nav','$cash','$size','$net','$float','$qty'])assert.ok(Number.isSafeInteger(q[k]),k+' '+q[k]);
    if(q.$role===0)continue;
    assert.equal(q.$nav,q.$cash+q.$size);
    assert.ok(q.$cash>=0&&q.$qty>=0&&q.$qty<=1e8);
    assert.equal(q.$float,q.$size-q.$basis);
    const r=w.x.$Regions[q.$home-1].$desks[q.$role-1];
    assert.ok(r.$basis>=0&&r.$capital>=0);
    assert.ok(Number.isFinite(q.$pct)&&Math.abs(q.$reading)<=1);
    assert.equal(q.$net,r.$closed+q.$float);
    if(!(q.$exposure??q.$qty))assert.equal(q.$basis,0);
    if(!q.$publicDesk)assert.equal(q.$nav,r.$capital+q.$net);
  }
  for(const r of w.x.$Regions){
    assert.ok(Number.isSafeInteger(r.$budget)&&r.$budget>=0&&r.$budget<=120000000000000);
    assert.ok(r.$budget<=Math.trunc(1.2*r.$backing));
    assert.ok(r.$fxReserve>=0&&r.$deployable>=0&&r.$deployed>=0);
    assert.ok(Math.abs(r.$opinion)<=1);
  }
  for(const i of w.x.$Stocks){
    const s=w.book()[i-1];assert.ok(Math.abs(s.$drivers.$funds??0)<=24);
  }
}
{
  const w=make(c=>{
    const r=c.faction.argon;r.hasownaccount=false;
    Object.defineProperty(r,'money',{get(){throw Error('read synthetic unlimited balance')}});
    c.world.sites[0].tradenpc=worker('Trader Chao',95);
    c.world.sites[2].engineer=worker('Engineer Chao',11);
    c.world.sites[5].defencenpc=worker('Defence Chao',58);
    ship(c,'trade','van').pilot=worker('Haulier Chao',19);
    ship(c,'mine','drill').pilot=worker('Miner Chao',82);
    const police=ship(c,'fight','police','s');police.pilot=worker('Patrol Chao',75);police.job='argon_police_patrol_s';
  });
  assert.equal(w.x.$League.length,34);audit(w);
  assert.equal(desk(w,8).$patrol,true);
  assert.deepEqual([4,5,6,7,8].map(k=>desk(w,k).$operator),['Trader Chao','Engineer Chao','Haulier Chao','Miner Chao','Patrol Chao']);
  assert.ok(desk(w,4).$skill>desk(w,5).$skill);
  const seats=flag(w).$desks.slice(),old=w.x.$League;
  w.world.sites[0].tradenpc.exists=false;
  w.world.ships[2].isknown=false;
  w.cmd('open');w.cmd('open');w.step(9);assert.equal(w.x.$League,old);
  w.step();assert.notEqual(w.x.$League,old);assert.equal(w.packet().$published,10);
  assert.equal(desk(w,4).$expert,false);assert.notEqual(desk(w,8).$operator,'Patrol Chao');
  assert.equal(flag(w).$desks[3],seats[3]);
  assert.ok(!JSON.stringify(w.packet().$league).includes('isoperational'));
  console.log('Profiles OK: five jobs, roles, live skill, no fake faction money, stable seat after a missing character.');
}
{
  const fleet=(price,hull,stock)=>make(c=>{
    const ship1=ship(c,'fight','destroyer','xl');
    ship1.value=price;ship1.macro={ware:{averageprice:hull}};
    ship(c,'trade','freighter').value=190000000;
    const other=ship(c,'trade','foreign');other.trueowner=c.faction.teladi;other.value=40000000000;
    const wreck=ship(c,'mine','wreck');wreck.isoperational=false;wreck.value=20000000000;
    c.world.sites[0].cargo.hullparts.count=stock;
    c.world.sites[0].engineer=worker('Engineering Computer',99);
    c.world.sites[1].defencenpc=worker('Defence Computer',99);
  });
  const a=fleet(4500000000,2200000000,750),base=flag(a);
  const loaded=fleet(7900000000,2200000000,750),valuable=fleet(4500000000,5600000000,750);
  const full=fleet(4500000000,2200000000,1000000);
  assert.equal(base.$fleetCt,4690000000);assert.equal(base.$hullsCt,2390000000);
  assert.equal(base.$milCt,4500000000);
  assert.ok(desk(a,9).$id!==desk(a,10).$id&&base.$armsShare>flag(make()).$armsShare);
  assert.ok(desk(a,9).$size>0&&desk(a,10).$size>0);
  assert.equal(base.$pricedHulls,1);assert.equal(base.$fleetSample,2);
  assert.equal(desk(a,5).$expert,false);assert.equal(desk(a,8).$expert,false);
  assert.equal(flag(full).$storesCt-base.$storesCt,20000*(1000000-750));
  assert.ok(flag(full).$budget>base.$budget&&flag(loaded).$budget>flag(valuable).$budget&&flag(valuable).$budget>base.$budget);
  assert.ok(Math.abs((flag(loaded).$budget-base.$budget)/(flag(valuable).$budget-base.$budget)-65/35)<1e-6);
  assert.deepEqual(publicSeats(a).slice(0,3).map(q=>q.$budget),[.22,.16,.32].map(n=>Math.trunc(n*base.$budget)));
  assert.equal(publicSeats(a).reduce((n,q)=>n+q.$budget,0),base.$budget);
  assert.equal(desk(a,11).$budget,Math.trunc(.025*base.$wealth));
  assert.ok(desk(a,11).$employer>0&&desk(a,11).$inside);
  assert.equal(new Set(a.x.$League.filter(q=>q.$role).map(q=>q.$key)).size,a.x.$League.length-1);
  const original=base.$storesCt;
  a.runCue('Targets');assert.equal(base.$fleetCt,4690000000);assert.equal(base.$storesCt,original);
  a.world.ships[0].isoperational=false;a.runCue('Targets');report(a);audit(a);
  assert.equal(base.$fleetCt,190000000);assert.equal(base.$hullsCt,190000000);
  assert.equal(a.packet().$regions[0].$macro.$fleet,190000000);
  console.log('Fleet census OK: installed value, hull price, fallback, stock, ownership, wrecks and computer posts.');
}
{
  // Upgrade an old private book with a realised loss. Only the contribution
  // changes, subsequent censuses and operator changes must not refill losses.
  const w=make(),r=flag(w),seat=r.$desks[3];
  const after=seat.$capital;
  delete seat.$funded121;
  seat.$capital=28000000;seat.$high=28000000;seat.$cash=27000000;seat.$closed=-1000000;
  seat.$basis=0;seat.$qty=0;seat.$value=0;seat.$trades=9;
  delete r.$storesCt;delete r.$hullsCt;delete r.$fleetCt;
  w.step(10);audit(w);assert.equal(r.$desks[3],seat);
  assert.equal(seat.$funded121,true);assert.ok(seat.$capital>=after*.95);
  assert.ok(seat.$closed<=-1000000&&seat.$trades>=9&&desk(w,4).$net<=-1000000);
  const funded=seat.$capital;
  w.world.sites[0].cargo.hullparts.count=9000000;
  w.step(20);audit(w);assert.equal(seat.$capital,funded);
  console.log('Legacy top-up OK: one contribution, losses and trading history retained.');
}
{
  const tapes=JSON.parse(readFileSync(new URL('../evidence/desk-replay.json',import.meta.url),'utf8')).tapes;
  for(const tape of tapes){
    const w=makeWorld(tape);audit(w);
    w.request('deposit',{$amount:10000000});w.request('confirm',{$confirmop:'deposit',$confirmamount:10000000});w.step(10);
    const me=player(w),all=w.x.$League,people=all.filter(q=>!q.$publicDesk);
    assert.equal(me.$nav,10000000);assert.equal(me.$net,0);
    const place=rows=>1+rows.filter(q=>q.$nav>me.$nav).length;
    const maxCr=role=>Math.floor(Math.max(...all.filter(q=>q.$role===role).map(q=>q.$nav))/100);
    assert.ok(place(people)>people.length*.6&&place(people)<people.length);
    assert.ok(maxCr(11)>70000000&&maxCr(11)>maxCr(4)&&maxCr(4)>20000000&&maxCr(3)>100000000);
    assert.ok(Math.max(...all.filter(q=>q.$publicDesk).map(q=>q.$size))>1000000000);
    console.log(tape.id+' 100k Cr after 10 mins · all '+place(all)+'/'+all.length+' · personal '+place(people)+'/'+people.length+' · top founder '+maxCr(11)+' Cr · top central bank '+maxCr(3)+' Cr');
  }
}
{
  const empty=make(c=>Object.assign(c.faction.argon,{hasownaccount:true,money:0}));
  const rich=make(c=>Object.assign(c.faction.argon,{hasownaccount:true,money:999999999999}));
  const baseline=make();
  assert.equal(flag(empty).$budget,Math.trunc(flag(baseline).$budget*.8));
  assert.equal(flag(rich).$budget,Math.trunc(flag(baseline).$budget*1.2));
  const before=flag(rich).$budget;
  for(const site of rich.world.sites)if(site.trueowner===rich.faction.argon)site.isoperational=false;
  rich.step(20);audit(rich);assert.equal(flag(rich).$budget,0);
  assert.equal(flag(rich).$deployable,0);
  assert.ok(publicSeats(rich).every(v=>v.$budget===0&&v.$move<=0));
  rich.step(70);audit(rich);
  assert.ok(publicSeats(rich).every(v=>!v.$size||!rich.book()[v.$id-1].$valid));
  console.log('Treasury collapse OK: '+before/100+' Cr to zero, no cash support after the industrial base is gone.');
}
{
  const w=make(),p=w.player;
  const transfer=(cmd,ct)=>{
    w.request(cmd,{$amount:ct});w.request('confirm',{$confirmop:cmd,$confirmamount:ct});
  };
  const money=p.money;transfer('deposit',10000000);w.step(10);audit(w);
  assert.equal(player(w).$net,0);assert.equal(player(w).$pct,0);
  transfer('withdraw',6000000);w.step(10);assert.equal(player(w).$net,0);assert.equal(player(w).$pct,0);
  assert.equal(p.money,money-4000000);
  w.trade('short',{$qty:5,$lev:2});w.step(10);assert.equal(player(w).$qty,-5);
  assert.ok(player(w).$net<0);assert.equal(player(w).$size,5*w.book()[0].$price);
  assert.equal(p.money,money-4000000);
  console.log('Ranking OK: one player row, deposits and withdrawals neutral, short exposure and fees visible.');
}

{
  const w=make(c=>{
    c.world.sites[0].value=170000000000;
    c.world.sites[0].workforce.amount=4321;
  });
  const m=w.packet().$regions[0].$macro;
  assert.equal(m.$workers,4321);assert.ok(m.$fixed>=170000000000);
  assert.ok(m.$strongholds>=1&&m.$big>0);
  const r=flag(w),start=r.$armsShare;
  const domestic=w.book()[desk(w,11).$employer-1];
  const prior=desk(w,11).$reading;
  domestic.$running=0;report(w);
  assert.ok(!desk(w,11).$inside||desk(w,11).$reading<prior);
  for(let i=0;i<25;i++){
    const hull=ship(w,i%2?'trade':'mine','civil'+i);
    w.runCue('Commission',{object:w.world.yards[0],param3:{isshipbuild:true,iscancelled:false,buildobject:hull}});
  }
  report(w);
  assert.ok(r.$armsShare<start&&r.$comBuilt===25&&r.$defBuilt===0);
  assert.equal(publicSeats(w).reduce((sum,q)=>sum+q.$budget,0),r.$budget+r.$liquidity);
  console.log('Mandates OK: station capital, workforce, issuer output, logistics deliveries and budget reconciliation.');
}
{
  const w=make(),r=flag(w),yard=w.world.yards[0],start=r.$armsShare;
  const first=launch(w,'S-0');
  w.runCue('Commission',first);
  for(let i=1;i<100;i++)launch(w,'S-'+i);
  launch(w,'aborted','s',yard,true);
  w.step(9);assert.ok(!r.$lastShips);
  w.step();assert.equal(r.$lastShips.$s,100);assert.equal(r.$defBuilt,100);assert.ok(r.$armsShare>start);
  assert.equal(r.$deliveries,0,'small hulls must not distort capital replacement costs');
  const stories=w.x.$History.filter(n=>n.$key?.includes('-BUILD-'));
  assert.equal(stories[0].$event,'deliveries');
  assert.equal(stories.length,1);assert.ok(stories[0].$text.includes('S 100'));
  assert.ok(w.book()[0].$drivers.$launch>w.book()[2].$drivers.$launch);
  const pulse=w.book()[0].$drivers.$launch;
  w.step();assert.equal(w.book()[0].$drivers.$launch,0);
  for(const size of ['m','l','xl']) launch(w,size,size);
  w.step(9);assert.deepEqual([r.$lastShips.$s,r.$lastShips.$m,r.$lastShips.$l,r.$lastShips.$xl],[0,1,1,1]);
  console.log('Yard OK: 100 S deliveries, one bulletin, no cancellation or duplicate. Supplier impulse '+pulse+' bp.');
}
{
  const w=make(c=>{ship(c,'mine','Miner-1');ship(c,'trade','Freight-2')});
  const [miner,trader]=w.world.ships,r=flag(w);
  miner.lastattacktime=w.player.age;
  for(let i=0;i<20;i++)push(w,'LaneAttack',miner);
  push(w,'Distress',miner);push(w,'Abandon',miner);
  miner.trueowner=w.faction.teladi;push(w,'Ownership',miner,w.faction.teladi);
  trader.trueowner=w.faction.teladi;push(w,'Ownership',trader,w.faction.teladi);
  assert.equal(r.$incident.$n,1);assert.equal(r.$incident.$severity,4);
  w.step(2);assert.ok(!w.x.$History.some(n=>n.$source==='航路通报'));
  w.step();
  const news=w.x.$History.filter(n=>n.$source==='航路通报');
  assert.equal(news[0].$event,'lane');
  assert.equal(news.length,1);assert.match(news[0].$text,/矿船 1 艘.*Miner-1.*疑似被劫/);
  assert.equal(news[0].$category,2);
  assert.ok(w.book()[1].$drivers.$lanes<0);
  const impact=r.$laneRisk;w.step();assert.ok(r.$laneRisk<impact);
  assert.equal(w.book()[1].$drivers.$lanes+0,0);
  assert.equal(w.x.$Hulls[miner.id].$region,2);
  assert.equal(r.$tradeCount,0);assert.equal(w.x.$Regions[1].$tradeCount,2);
  console.log('Route OK: 20 hits on one ship, distress, abandonment and seizure merged. A sale without a hit is excluded.');
}
{
  const w=make(),r=flag(w);
  assert.equal(w.packet().$regions[0].$positive,false);
  w.faction.argon.relationto.teladi=.17;
  report(w);
  assert.equal(flag(w).$friend,2);
  assert.equal(w.packet().$regions[0].$positive,true);
  w.faction.argon.relationto.teladi=0;report(w);
  assert.equal(w.packet().$regions[0].$positive,false);
  const hostility=(value)=>{
    w.faction.argon.ishostileto.teladi=w.faction.teladi.ishostileto.argon=value;
    w.faction.argon.relationto.teladi=w.faction.teladi.relationto.argon=value?-1:0;
    w.step();
  };
  hostility(true);
  const news=()=>w.x.$History.filter(n=>n.$key?.startsWith('INT-DIP-'));
  assert.equal(news().length,1);assert.equal(news()[0].$other,2);assert.equal(news()[0].$id,11);
  assert.ok(r.$rivals.includes(2));w.step(10);assert.notEqual(r.$friend,2);
  hostility(false);assert.equal(news().length,2);
  assert.deepEqual(news().map(n=>n.$event),['conflict','truce']);
  assert.match(news()[1].$text,/解除敌对/);assert.ok(!r.$rivals.includes(2));
  console.log('Diplomacy OK: both markets linked to one report per bilateral change.');
}
{
  for(const sustain of [false,true]){
    const w=make(),r=flag(w);
    for(const s of w.world.sites.filter(s=>s.trueowner===w.faction.argon))s.sector.iscontested=true;
    w.step(10);assert.equal(r.$proposal,10);assert.equal(r.$liquidity,0);
    const rumour=w.x.$History.find(n=>n.$key?.startsWith('INT-EASE-'));
    assert.ok(rumour&&rumour.$category===2);
    assert.ok(desk(w,6).$reading<desk(w,7).$reading);
    if(!sustain)for(const a of w.world.sites)a.sector.iscontested=false;
    w.step(10);
    const follow=w.x.$History.filter(n=>n.$key===rumour.$key);
    assert.equal(follow.length,2);assert.equal(follow[1].$category,5);
    assert.equal(rumour.$event,'easing');assert.equal(follow[1].$reviewOf,rumour.$minute);
    assert.equal(follow[1].$event,sustain?'easing':'unconfirmed');
    assert.equal(r.$liquidity>0,sustain);
    if(sustain){
      assert.equal(r.$liquidity,Math.trunc(.05*r.$budget));
      assert.ok(r.$dilution>=10);w.step(1);assert.equal(r.$dilution,0);assert.ok(r.$policyBP<0);
      assert.ok(r.$fxnote.includes('干预与增发 '+Math.trunc(r.$policyBP)));
      w.step(29);assert.equal(r.$liquidity,0);assert.equal(r.$issueUntil,0);assert.equal(r.$proposal,-1);
    }else assert.match(follow[1].$text,/未获证实/);
    audit(w);
  }
  console.log('Policy OK: divergent views, confirmation vs denial, bounded balance-sheet expansion, dilution and unwind.');
}

{
  const w=make(c=>{
    for(let i=0;i<15;i++)ship(c,i%2?'trade':'mine','freight'+i);
    c.faction.argon.hasownaccount=true;c.faction.argon.money=2500000000;
  });
  const wallet=w.player.money,baseline=w.x.$Cash;
  let trades=0,peak=0,impacts=0,abroad=0,news=0,pulses=0,minFloat=0,maxFloat=0;
  for(let t=1;t<=720;t++){
    const sector=w.world.sectors[0],yard=w.world.yards[0];
    sector.iscontested=t%110>=69&&t%110<=93;
    w.faction.argon.ishostileto.teladi=w.faction.teladi.ishostileto.argon=t%190>=135;
    w.faction.argon.relationto.teladi=w.faction.teladi.relationto.argon=t%190>=135?-1:t%190>=95?-.12:.12;
    const site=w.world.sites[0];
    site.cargo.hullparts.count=470+Math.floor(360*Math.sin(t*.12));
    site.sellprice.hullparts=20000+Math.floor(2500*Math.sin(t*.033));
    site.hullpercentage=(t%130>85?57:100);
    yard.hullpercentage=t%110>=69?51:100;
    if(t%23===0)push(w,'LaneAttack',w.world.ships[t%14]);
    if(t%30===0)for(let j=0;j<14;j++)launch(w,'s-'+t+'-'+j);
    w.step();
    const r=flag(w);
    for(const s of w.book().filter(s=>s.$kind===1)){
      const bp=s.$drivers.$funds||0;peak=Math.max(peak,Math.abs(bp));if(Math.abs(bp)>0)impacts++;
    }
    if(t%10===0){
      audit(w);
      trades+=w.x.$League.filter(q=>q.$move).length;
      abroad+=w.x.$League.filter(q=>q.$late).length;
      for(const n of w.x.$History.filter(n=>n.$minute===t&&n.$key.startsWith('TAPE-'))){
        const trader=w.x.$League.find(q=>q.$key===n.$seat);
        assert.ok(trader&&trader.$role>=4&&trader.$move!==0);
        assert.equal(n.$event,trader.$move>0?'accumulation':'reduction');
        assert.equal(n.$id,trader.$id);
        assert.match(n.$text,/「(仓位不菲特|车间股东会|一路长虹货运|矿里有股|护航值班室|国防采购局|保供储备局|首席创始人)」/);
        news++;
      }
      if(r.$fxFlow)pulses++;
      for(const desk of w.x.$League){minFloat=Math.min(minFloat,desk.$float);maxFloat=Math.max(maxFloat,desk.$float)}
    }
  }
  assert.equal(w.x.$Cash,baseline);assert.equal(w.player.money,wallet);
  assert.ok(impacts&&trades&&peak<=24&&pulses&&minFloat<0&&maxFloat>0&&news>0&&abroad>0);
  assert.ok(w.x.$History.length<=90&&w.x.$League.length===34);
  console.log('12 game hours OK',JSON.stringify({trades,impacts,peak,abroad,news,pulses,minFloat,maxFloat}));
}

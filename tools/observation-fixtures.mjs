// M1 / schema 1. Synthetic station, production and trade callbacks only.
// Each check runs the extension's actions, with exact quantities and integer ct.
import assert from 'node:assert/strict';
import {createSandbox} from './md-sandbox.mjs';

const firm=w=>w.x.$Finance.$firms[1];
const station=(w,i=0)=>w.book()[0].$sites[i];
const record=(w,site)=>w.x.$Finance.$bySite[site.id];
const notify=(w,order,amount,cancel=false)=>{
  order.transferredamount=amount;
  assert.deepEqual(w.emit(cancel?'event_trade_cancelled':'event_trade_completed',{param:order}),
    [cancel?'FinanceCancel':'Delivery']);
};
const web=(w,cmd)=>w.runCue('WebInput',{param3:{$channel:61,$symbol:1,$cmd:cmd}});

export function observationExample(makeWorld){
  const w=makeWorld(),a=station(w);
  a.sellprice.hullparts=0;
  a.productions[0].iswaitingforresources=true;
  const order=w.tradeOrder(a,w.world.yards[1],w.ware.hullparts,{unitprice:19539});
  notify(w,order,30);notify(w,order,30);
  notify(w,w.tradeOrder(a,w.world.yards[1],w.ware.hullparts),20);
  a.cargo.hullparts.count-=50;
  w.step();w.cmd('scope',1);
  return w;
}

export function observationTests(test,xml){
  for(const zeroEqualsNull of [false,true]){
    const {makeWorld,resumeWorld}=createSandbox(xml,assert,{zeroEqualsNull});
    const check=(name,fn)=>test(name+(zeroEqualsNull?' (zero = null)':' (strict)'),fn);

    check('O01 / R4: lost ask preserves modules, measured zeros and independent samples',()=>{
      const w=makeWorld(null,false,111,c=>{
        for(const s of c.world.sites)if(s.cargo.hullparts)s.cargo.hullparts.target=1000;
      });
      const a=station(w,1),s=w.book()[0],obs=w.x.$Finance;
      assert.equal(obs.$schema,1);
      assert.equal(obs.$firms[2].$active.length,1);
      assert.equal(obs.$control.originalproduct,w.ware.energycells);
      assert.equal(record(w,a).$last.$coveredSec,0);
      w.step();
      assert.equal(firm(w).$quoted.length,3);
      const modules=firm(w).$modules;
      a.sellprice.hullparts=0;
      w.step();
      assert.deepEqual(firm(w).$modules,modules);
      assert.deepEqual([firm(w).$active.length,firm(w).$quoted.length,firm(w).$stored.length,firm(w).$health.length],[3,2,3,3]);
      assert.equal(record(w,a).$last.$quoteMissing,'noPositiveAsk');
      assert.equal(record(w,a).$last.$coveredSec,60);
      assert.equal(firm(w).$same.$modules,true);
      assert.equal(firm(w).$same.$quoted,false);
      assert.equal(record(w,a).$last.$bidMissing,'unavailable');
      assert.equal(record(w,a).$last.$askFreeMissing,'noPositiveOffer');
      assert.equal(record(w,a).$last.$bidOpenMissing,'noPositiveOffer');
      const view=w.packet().$observation;
      assert.deepEqual([view.$sites,view.$quoted,view.$modules,view.$stock,view.$covered],[3,2,3,1500,180]);
      assert.equal(s.$modules,3); // RC1 counts operating modules even without asks.
      a.sellprice.hullparts=20000;w.step();
      assert.equal(firm(w).$quoted.length,3);
      assert.equal(record(w,a).$buckets[0].$running,180);
      a.sellprice.hullparts=0;a.cargo.hullparts.count=0;delete a.cargo.hullparts.target;
      w.step();
      assert.equal(record(w,a).$last.$stock,0);
      assert.ok(!('$target' in record(w,a).$last));
      assert.equal(firm(w).$targets.length,2);
      delete a.cargo.hullparts.count;w.step();
      assert.ok(!('$stock' in record(w,a).$last));
      assert.equal(firm(w).$stored.length,2);
      a.cargo.hullparts.count=0;a.sellprice.hullparts=20000;
      station(w,2).sellprice.hullparts=0;
      a.productions[0]={...a.productions[0]};
      a.sellOffers=[{ware:w.ware.hullparts,amount:30,offeramount:80,unitprice:21000}];
      a.buyOffers=[{ware:w.ware.hullparts,amount:16,offeramount:18,unitprice:17500}];
      a.reservations={hullparts:{sell:50,buy:2}};
      w.step();
      assert.equal(firm(w).$quoted.length,2);
      assert.equal(firm(w).$modules.length,3);
      assert.deepEqual([firm(w).$same.$quoted,firm(w).$same.$modules,firm(w).$same.$members],[false,false,true]);
      assert.equal(record(w,a).$last.$seconds.$running,0);
      const x=record(w,a).$last;
      assert.deepEqual([x.$stock,x.$askCt,x.$askFree,x.$bidOpen,x.$inReserved,x.$outReserved],[0,20000,30,16,2,50]);
      assert.deepEqual(firm(w).$offered,[record(w,a).$key]);
      a.sellprice.hullparts=0;a.istraderestricted.hullparts=true;
      w.step();
      assert.equal(record(w,a).$last.$quoteMissing,'restricted');
      assert.equal(w.packet().$observation.$restricted,1);
    });

    check('O01: unavailable fields, absent targets and measured zeros remain distinct',()=>{
      const w=makeWorld(),s=station(w,1),node=record(w,s),lines=s.productions;
      const cycle={object:s,param:lines[0],param2:w.ware.hullparts,param3:false};
      w.emit('event_object_production_started',cycle);
      delete s.sellprice.hullparts;delete s.productions;delete s.cargo.hullparts;delete s.hullpercentage;
      w.runCue('Targets');w.step();
      for(const k of ['quote','production','stock','target','health'])assert.equal(node.$last['$'+k+'Missing'],'unavailable');
      assert.deepEqual([firm(w).$active.length,firm(w).$production.length,firm(w).$stored.length,firm(w).$health.length],[3,2,2,2]);
      assert.equal(w.packet().$observation.$unreadable,1);
      w.cmd('scope',1);w.cmd('place',2);
      const survey=w.packet().$survey;
      assert.equal(survey.$code,s.idcode);
      assert.equal(survey.$health,undefined);
      assert.equal(survey.$rows.find(v=>v.$id==='hullparts').$count,null);
      s.sellprice.hullparts=20000;s.cargo.hullparts={count:0,target:0};s.hullpercentage=0;
      w.step();
      assert.equal(node.$last.$stock,0);
      assert.equal(node.$last.$hull,0);
      assert.equal(node.$last.$targetMissing,'noTarget');
      assert.equal(node.$last.$residual,undefined);
      assert.equal(firm(w).$production.length,2);
      s.productions=lines;w.step();
      assert.equal(node.$last.$seconds.$running,0);
      w.emit('event_object_production_finished',cycle);w.step();
      assert.equal(node.$last.$flow.$unpaired,1);
      assert.equal(node.$last.$residual,0);
      assert.equal(node.$last.$seconds.$running,60);
    });

    check('O02: priority, outage across a census, recovery, confirmed loss and reused station code',()=>{
      const w=makeWorld(),a=station(w,1),m=a.productions[0],node=record(w,a);
      const key=node.$key,obs=w.x.$Finance;
      Object.assign(m,{ispaused:true,ispausedmanually:true,iswaitingforresources:true,iswaitingforstorage:true});
      w.step();
      assert.equal(node.$last.$seconds.$paused,60);
      assert.equal(node.$lines[0].$flags.$waiting,true);
      assert.equal(node.$lines[0].$flags.$manual,true);
      m.ispaused=m.ispausedmanually=false;w.step();
      assert.equal(node.$last.$seconds.$waiting,60);
      m.iswaitingforresources=false;w.step();
      assert.equal(node.$last.$seconds.$full,60);
      a.isoperational=false;w.step();
      assert.equal(node.$last.$reason,'offline');
      assert.equal(firm(w).$active.length,2);
      a.exists=false;w.runCue('Targets');w.step();
      assert.equal(node.$last.$reason,'missing');
      assert.equal(firm(w).$members.length,3);
      const b=node.$buckets[0];
      assert.deepEqual([b.$moduleSec,b.$paused,b.$waiting,b.$full,b.$running,b.$missingSec],[180,60,60,60,0,120]);
      a.exists=a.isoperational=true;m.iswaitingforstorage=false;
      w.runCue('Targets');w.step();
      assert.equal(record(w,a).$key,key);
      assert.equal(node.$last.$reason,'recovered');
      assert.equal(node.$last.$coveredSec,0);
      w.emit('event_object_destroyed',{object:a,param2:w.killmethod.removed});
      assert.ok(!node.$destroyedAt);
      const event={object:a,param2:w.killmethod.hitbybullet};
      w.emit('event_object_destroyed',event);w.emit('event_object_destroyed',event);
      a.exists=a.isoperational=false;w.step();
      assert.deepEqual([firm(w).$members.length,obs.$closed.length,obs.$closed[0].$key],[2,1,key]);
      assert.equal(obs.$closed[0].$last.$reason,'destroyed');
      const rebuilt={...a,id:'new-component',isoperational:true,exists:true,productions:[{...m}]};
      w.world.sites.push(rebuilt);w.runCue('Targets');w.step();
      assert.notEqual(record(w,rebuilt).$key,key);
      assert.equal(record(w,rebuilt).$last.$coveredSec,0);
      assert.equal(firm(w).$members.length,3);
      assert.equal(obs.$closed.length,1);
      assert.ok(!w.x.$FinanceWatch.has(a)&&w.x.$FinanceWatch.has(rebuilt));
    });

    check('O02: owner changes close the old interval; a venue change leaves physical identity intact',()=>{
      const w=makeWorld(),a=station(w),other=station(w,1),node=record(w,a);
      const before=node.$key;
      const old=w.tradeOrder(a,w.world.yards[1],w.ware.hullparts,{unitprice:20300});
      notify(w,old,20);
      a.trueowner=w.faction.teladi;
      notify(w,old,25);w.step();
      assert.equal(node.$last.$reason,'boundary');
      assert.equal(node.$last.$flow.$sent,20);
      assert.equal(node.$last.$flow.$unlinked,1);
      assert.equal(node.$last.$owner,w.faction.argon);
      assert.equal(node.$owner,w.faction.teladi);
      assert.equal(node.$last.$coveredSec,0);
      assert.equal(firm(w).$memberVersion,2);
      assert.equal(w.packet().$observation.$sent,0);
      const open=w.tradeOrder(other,w.world.yards[1],w.ware.hullparts);
      notify(w,open,5);
      other.trueowner=w.faction.teladi;
      w.step();
      assert.equal(record(w,other).$last.$reason,'boundary');
      assert.equal(record(w,other).$last.$flow.$sent,5);
      const departed=record(w,other).$buckets.length;
      notify(w,open,25);
      w.step();
      assert.equal(w.book()[0].$venue,2);
      assert.equal(record(w,a).$key,before);
      assert.equal(node.$last.$coveredSec,60);
      assert.equal(firm(w).$members.length,2);
      assert.equal(record(w,other).$last.$reason,'departed');
      assert.equal(record(w,other).$buckets.length,departed);
      assert.equal(w.x.$Finance.$closed.length,0);
      other.trueowner=w.faction.argon;w.step();
      assert.equal(record(w,other).$last.$coveredSec,0);
      assert.equal(firm(w).$members.length,3);
      notify(w,open,30);w.step();
      assert.equal(record(w,other).$last.$flow.$unlinked,1);
      assert.equal(record(w,other).$last.$flow.$sent,0);
    });

    check('O02: an owner change and return between samples still ends the old observation',()=>{
      const w=makeWorld(),a=station(w),node=record(w,a),key=node.$key;
      const order=w.tradeOrder(a,w.world.yards[1],w.ware.hullparts);
      const cycle={object:a,param:a.productions[0],param2:w.ware.hullparts,param3:false};
      notify(w,order,10);
      w.emit('event_object_production_started',cycle);
      const change=owner=>{
        const previous=a.trueowner;
        a.trueowner=owner;
        assert.deepEqual(w.emit('event_object_changed_true_owner',{object:a,param:owner,param2:previous}),['FinanceOwner']);
      };
      w.player.age+=5;change(w.faction.teladi);
      w.player.age+=5;change(w.faction.argon);
      w.emit('event_object_production_finished',cycle);
      notify(w,order,35);
      w.player.age+=50;w.runCue('Clock');
      assert.deepEqual([node.$key,node.$last.$reason,node.$last.$ownerChangedAt,node.$last.$coveredSec],
        [key,'boundary',1005,0]);
      assert.deepEqual([node.$last.$flow.$sent,node.$last.$flow.$unlinked,node.$last.$flow.$finishes],[10,1,0]);
      assert.equal(firm(w).$memberVersion,2);
      assert.equal(w.packet().$observation.$sent,0);
      notify(w,order,45);
      notify(w,w.tradeOrder(a,w.world.yards[1],w.ware.hullparts),5);
      w.step();
      assert.deepEqual([node.$last.$flow.$sent,node.$last.$flow.$unlinked,node.$last.$coveredSec],[5,1,60]);
    });

    check('O02: a split moves the same site once and does not reassign a prior delivery',()=>{
      const w=makeWorld(),s=station(w,1),node=record(w,s),key=node.$key,home=w.x.$Regions[0];
      const q=w.tradeOrder(s,w.world.yards[1],w.ware.hullparts);
      notify(w,q,23);
      // Recreate the thin-board census with only one qualified primary ware.
      delete home.$thinSet;home.$issuers=1;
      for(const a of w.world.sites)if(a.trueowner===w.faction.argon&&a.originalproduct&&a.originalproduct!==w.ware.hullparts){
        a.sellprice[a.originalproduct.id]=0;
      }
      w.runCue('Targets');w.step();
      const branches=w.book()[0].$branches;
      assert.equal(branches.length,2);
      const cohorts=[1,...branches].map(id=>w.x.$Finance.$firms[id]);
      assert.equal(new Set(cohorts.flatMap(f=>f.$members)).size,3);
      assert.ok(cohorts.every(f=>f.$members.length===1));
      assert.deepEqual([node.$key,node.$last.$issuer,node.$issuer,node.$last.$reason],[key,1,branches[0],'boundary']);
      assert.equal(node.$buckets.at(-1).$issuer,1);
      assert.equal(node.$buckets.at(-1).$sent,23);
      w.cmd('select',node.$issuer);w.cmd('scope',1);
      assert.equal(w.packet().$observation.$sent,0);
      assert.equal(w.packet().$survey.$observation,undefined);
      notify(w,q,30);w.step();
      assert.equal(w.packet().$survey.$observation.$sent,7);
      assert.equal(node.$buckets.at(-1).$issuer,node.$issuer);
      assert.equal(node.$buckets.at(-1).$sent,7);
    });

    check('O02: production pairs are signals, not output quantities',()=>{
      const w=makeWorld(),a=station(w);
      const event={object:a,param:a.productions[0],param2:w.ware.hullparts,param3:false};
      const finish='event_object_production_finished';
      w.emit('event_object_production_started',event);
      w.emit('event_object_production_started',event);
      w.emit(finish,event); // Same instant cannot prove an entire cycle.
      w.player.age+=1;
      assert.deepEqual(w.emit(finish,{...event,param3:true}),[]);
      w.emit(finish,{...event,param2:w.ware.energycells});
      w.emit('event_object_production_cancelled',{...event,param2:false,param3:[w.ware.energycells]});
      w.emit(finish,event);w.emit(finish,event);
      w.emit('event_object_production_started',event);
      w.emit('event_object_production_cancelled',{...event,param2:false,param3:[event.param2]});
      w.emit(finish,event);w.step();
      const f=record(w,a).$last.$flow;
      assert.deepEqual([f.$starts,f.$finishes,f.$unpaired,f.$received,f.$sent],[2,1,3,0,0]);
      assert.ok(!('$produced' in f));
    });

    check('O03: order in either slot, expired offer, 30/30/80/100 and repeated completion',()=>{
      const w=makeWorld(),a=station(w),node=record(w,a);
      const q=w.tradeOrder(a,w.world.yards[1],w.ware.hullparts,{unitprice:19539});
      const offer={...q,isorder:false,isoffer:true,transferredamount:900,unitprice:99999};
      for(const n of [30,30,80,100]){
        q.transferredamount=n;
        assert.deepEqual(w.emit('event_trade_completed',{param:offer,param2:q}),['Delivery']);
      }
      notify(w,q,100);
      w.emit('event_trade_completed',{param:{exists:false},param2:q});
      a.cargo.hullparts.count-=100;
      w.step();
      assert.deepEqual(w.x.$Finance.$events.map(v=>v.$delta),[30,0,50,20,0,0]);
      assert.equal(w.x.$Finance.$events[0].$unitCt,19539);
      const f=node.$last.$flow;
      assert.deepEqual([f.$sent,f.$duplicates,f.$priced,f.$eligible,node.$last.$residual],[100,3,100,100,0]);
      notify(w,q,100);notify(w,q,40);notify(w,q,110);
      notify(w,{...q},40);
      w.step();
      const after=node.$last.$flow;
      assert.deepEqual([after.$sent,after.$duplicates,after.$unlinked],[40,1,2]);
      assert.equal(node.$buckets[0].$sent,140);
      assert.equal(w.world.transfers.length,0);
      q.exists=false;
      w.emit('event_trade_completed',{param:q});
      w.emit('event_trade_completed',{param:offer,param2:{...q,exists:true,ware:w.ware.hullparts,buyer:a}});
      w.emit('event_trade_completed',{param:{...q,exists:true,transferredamount:-2}});
      w.step();
      assert.equal(node.$last.$flow.$unlinked,3);
      assert.equal(node.$last.$flow.$sent,0);
    });

    check('O04: independent simultaneous orders, cancellation, flags, internal legs and weak identity',()=>{
      const w=makeWorld(),a=station(w),b=station(w,1),p=w.world.yards[1];
      const sell=(opts={})=>w.tradeOrder(a,p,w.ware.hullparts,{unitprice:19539,...opts});
      notify(w,sell(),25);notify(w,sell(),25);
      const part=sell({destroyedamount:17});
      notify(w,part,7);notify(w,part,9,true);notify(w,part,9,true);
      notify(w,sell({unitprice:0}),11);
      notify(w,sell({buyfree:true}),1);
      notify(w,sell({sellfree:true}),2);
      notify(w,sell({iswareexchange:true}),4);
      notify(w,sell({iscrewexchange:true}),8);
      notify(w,sell({ismission:true}),16);
      const missing=sell();delete missing.sellfree;notify(w,missing,32);
      notify(w,sell({buyer:b}),64);
      notify(w,sell({isorder:false,isoffer:true}),1000,true);
      w.emit('event_trade_completed',{param:sell(),param2:sell()});
      w.step();
      const f=record(w,a).$last.$flow;
      assert.deepEqual([f.$sent,f.$received,f.$eligible,f.$priced,f.$free,f.$exchange,f.$mission,f.$unknown,f.$internal],
        [197,0,70,59,3,12,16,32,64]);
      assert.deepEqual([f.$cancelled,f.$duplicates,f.$unlinked],[1,1,2]);
      assert.equal(record(w,b).$last.$flow.$received,64);
      assert.equal(w.packet().$observation.$eligible,70);
      assert.equal(w.packet().$observation.$priced,59);
      assert.equal(w.x.$Cash,0);
    });

    check('O04: full cursor table never evicts a live order to credit a new callback',()=>{
      const w=makeWorld(),a=station(w),node=record(w,a);
      const make=()=>w.tradeOrder(a,w.world.yards[1],w.ware.hullparts);
      const first=make();notify(w,first,0);
      assert.equal(w.x.$Finance.$events.at(-1).$reason,'noTransfer');
      notify(w,first,1);
      for(let i=1;i<64;i++)notify(w,make(),1);
      notify(w,make(),999);
      assert.equal(w.x.$Finance.$events.at(-1).$reason,'cursorLimit');
      notify(w,first,1);w.step();
      const f=node.$last.$flow;
      assert.deepEqual([node.$orders.length,f.$sent,f.$duplicates,f.$unlinked],[64,64,1,1]);
      first.exists=false;w.step();
      assert.equal(node.$orders.length,63);
      notify(w,make(),2);w.step();
      assert.equal(node.$last.$flow.$sent,2);
    });

    check('O05: queued delivery and cursor survive a cloned load, UI reads, pause and a five-minute jump',()=>{
      let w=makeWorld(),a=station(w),order=w.tradeOrder(a,w.world.yards[1],w.ware.hullparts);
      notify(w,order,30);
      // Clone the whole graph together; the interpreter RNG is the only function.
      const {world,lookup,faction,ware,moodlevel,purpose,killmethod,player,Exchange}=w;
      const save=structuredClone({world:{...world,draw:null},lookup,faction,ware,moodlevel,purpose,killmethod,player,Exchange,order});
      save.world.draw=world.draw;
      w=resumeWorld(save);a=station(w);order=save.order;
      w.runCue('WebReload');notify(w,order,30);w.step();
      const obs=w.x.$Finance,node=record(w,a),snapshot=structuredClone(obs);
      assert.equal(node.$last.$flow.$sent,30);
      w.runCue('Clock');web(w,'connect');
      for(let n=0;n<3;n++){w.cmd('open');w.cmd('scope',1);web(w,'sync')}
      assert.deepEqual(obs,snapshot);
      assert.equal(w.x.$Minute,1);
      notify(w,order,80);
      w.player.age+=300;w.runCue('Clock');
      const coarse=node.$buckets.at(-1);
      assert.deepEqual([obs.$gap,coarse.$sent,coarse.$moduleSec,coarse.$missingSec],[true,50,0,300]);
      assert.equal(node.$buckets.length,2);
      assert.equal(w.packet().$observation.$covered,0);
      notify(w,order,100);w.step();
      assert.equal(node.$buckets.reduce((n,b)=>n+b.$sent,0),100);
      assert.equal(node.$last.$coveredSec,60);
      for(let n=0;n<80;n++)notify(w,order,100);
      assert.equal(obs.$events.length,64);
      order.exists=false;w.step();
      assert.equal(node.$orders.length,0);
      w.step(121);
      assert.equal(node.$buckets.length,24);
      assert.ok(node.$buckets.every(b=>b.$end-b.$start<=300));
    });

    check('O05: disabling observation and unsupported schemas stop sampling and publication',()=>{
      for(const mode of ['off','newer','parameters']){
        const w=makeWorld(),a=station(w),obs=w.x.$Finance;
        if(mode==='off')w.x.$FinanceOff=true;
        else if(mode==='parameters')obs.$parameterVersion=2;
        else obs.$schema=2;
        const before=structuredClone(obs);
        notify(w,w.tradeOrder(a,w.world.yards[1],w.ware.hullparts),7);
        w.emit('event_object_destroyed',{object:a,param2:w.killmethod.hitbybullet});
        w.emit('event_object_changed_true_owner',{object:a,param:w.faction.teladi,param2:w.faction.argon});
        w.emit('event_object_production_started',{object:a,param:a.productions[0],param2:w.ware.hullparts});
        w.step(2);w.cmd('scope',1);
        assert.deepEqual(obs,before);
        assert.equal(w.packet().$observation,undefined);
        assert.equal(w.packet().$survey.$observation,undefined);
        assert.equal(w.x.$Minute,2);
        if(mode==='off'){
          w.x.$FinanceOff=false;w.step();
          assert.equal(obs.$gap,true);
          assert.equal(record(w,a).$last.$coveredSec,0);
          assert.equal(record(w,a).$last.$flow.$sent,0);
        }
      }
    });

    check('O05: a counter that advanced while disabled is a new baseline, never a delivery',()=>{
      const w=makeWorld(),a=station(w),node=record(w,a);
      const order=w.tradeOrder(a,w.world.yards[1],w.ware.hullparts);
      notify(w,order,30);w.step();
      w.x.$FinanceOff=true;w.step();
      notify(w,order,70);
      w.step();w.x.$FinanceOff=false;
      // The next sample has not yet established an endpoint. A menu read
      // or replayed callback cannot bridge the missing period.
      w.cmd('scope',1);notify(w,order,80);
      assert.equal(w.packet().$observation,undefined);
      assert.equal(w.packet().$survey.$observation,undefined);
      assert.equal(node.$pending.$sent,0);
      w.step();
      assert.deepEqual([node.$last.$reason,node.$last.$flow.$sent,node.$last.$coveredSec],['gap',0,0]);
      assert.equal(node.$orders[0].$high,80);
      notify(w,order,80);notify(w,order,100);w.step();
      assert.deepEqual([node.$last.$flow.$sent,node.$last.$flow.$duplicates],[20,1]);
      assert.equal(node.$buckets.reduce((sum,b)=>sum+b.$sent,0),50);
    });

    check('O05: bounded site and destruction histories, missing members do not become losses',()=>{
      const w=makeWorld(),a=station(w),obs=w.x.$Finance;
      for(let i=0;i<65;i++)w.world.sites.push({...a,id:'extra-'+i,productions:[{...a.productions[0]}]});
      w.runCue('Targets');w.step();
      assert.equal(obs.$sites.length,64);
      assert.equal(obs.$omitted,5);
      assert.equal(w.x.$FinanceWatch.size,64);
      const removed=obs.$sites.slice(-25).map(n=>n.$ref);
      for(const s of removed){
        w.emit('event_object_destroyed',{object:s,param2:w.killmethod.hitbybullet});
        s.exists=s.isoperational=false;
      }
      w.runCue('Targets');w.step(2);
      assert.equal(obs.$closed.length,24);
      assert.equal(obs.$sites.length,44);
      assert.equal(obs.$omitted,0);
      assert.ok(removed.every(s=>!record(w,s)&&!w.x.$FinanceWatch.has(s)));
      const control=obs.$control;
      control.isoperational=false;w.runCue('Targets');w.step();
      assert.equal(obs.$control,control);
      assert.equal(obs.$firms[2].$active.length,0);
      assert.equal(record(w,control).$last.$reason,'offline');
      control.iswreck=true;w.step(2);
      assert.notEqual(obs.$control,control);
      assert.equal(obs.$firms[2].$active.length,1);
    });

    check('O06: synthetic near/remote, visible/hidden, player/NPC and both directions',()=>{
      const w=makeWorld(),a=station(w),hidden=station(w,1),masked=station(w,2);
      const other=w.faction.teladi;
      w.player.sector=a.sector;
      hidden.isknown=false;masked.coverowner=other;
      const cargo=a.cargo.hullparts;
      for(const local of [true,false])for(const known of [true,false]){
        const priorKnown=a.isknown;
        a.sector=local?w.player.sector:w.world.sectors[1];a.isknown=known;
        for(const site of [a,hidden,masked]){
          for(const owner of [w.faction.player,other]){
            const ship={trueowner:owner,id:'test-ship',isknown:true};
            notify(w,w.tradeOrder(site,ship,w.ware.hullparts,{unitprice:20200}),8);
            notify(w,w.tradeOrder(ship,site,w.ware.hullparts),3);
            site.cargo.hullparts.count-=5;
          }
        }
        w.step();w.cmd('scope',1);web(w,'connect');
        const packet=w.packet(),o=packet.$observation,live=w.player.entity.$X4M_Live;
        assert.equal(record(w,a).$last.$residual,0);
        assert.equal(packet.$survey.$count,Number(known));
        assert.deepEqual([o.$sites,o.$sent,o.$received,o.$priced,o.$eligible],known?[1,16,6,16,22]:[0,0,0,0,0]);
        if(known){
          assert.equal(o.$stock,cargo.count);
          // Never publish a difference against an undiscovered prior endpoint.
          assert.equal(packet.$survey.$observation.$residual,priorKnown?0:undefined);
          assert.equal(packet.$survey.$observation.$covered,priorKnown?60:0);
          assert.equal(o.$covered,priorKnown?60:0);
        }else assert.ok(!packet.$mapcode&&!w.player.entity.$X4M_HQ&&!w.player.entity.$X4M_Area);
        assert.ok(!('$cash' in o)&&!('$amountCt' in o)&&!('$observation' in live));
        assert.ok(Object.values(o).every(v=>typeof v==='number'||typeof v==='boolean'));
        for(const site of known?[masked,hidden]:[masked,hidden,a]){
          assert.ok(!JSON.stringify([packet,live]).includes(site.idcode));
        }
      }
      assert.deepEqual(w.world.transfers,[]);
      a.isknown=true;
      for(const ship of [{isknown:false},{isknown:true,coverowner:w.faction.argon}]){
        notify(w,w.tradeOrder(a,{id:'unidentified',trueowner:other,...ship},w.ware.hullparts,{unitprice:5500}),3);
      }
      w.step();w.cmd('scope',1);
      assert.deepEqual([w.packet().$observation.$unknown,w.packet().$observation.$priced],[6,0]);
      assert.ok(w.player.entity.$X4M_Area);
      w.cmd('open');
      assert.ok(!w.player.entity.$X4M_Area);
      a.isknown=true;a.coverowner=other;a.trueowner={...w.faction.paranid,name:'Hidden ownership'};
      w.step();w.cmd('scope',1);web(w,'sync');
      assert.equal(w.packet().$observation.$sites,0);
      assert.equal(w.packet().$items[0].$ownerName,'待核实');
      assert.equal(w.packet().$items[0].$proposed,0);
      assert.equal(w.packet().$survey.$count,0);
      assert.ok(!w.player.entity.$X4M_HQ&&!w.player.entity.$X4M_Area);
      for(const feed of [w.packet().$news,w.player.entity.$X4M_Live]){
        assert.ok(!JSON.stringify(feed).includes('Hidden ownership'));
      }
      const view=observationExample(makeWorld).packet();
      assert.equal(view.$observation.$priced,30);
      assert.equal(view.$survey.$observation.$residual,0);
    });
  }
}

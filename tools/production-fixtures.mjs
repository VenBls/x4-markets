// X4 9.00. Module signatures from the installed base queues. Cargo, bid and
// reference prices follow finance-model §8.1/8.2, not a live reading.
import {readFileSync} from 'node:fs';
export const evidence=name=>JSON.parse(readFileSync(new URL('../evidence/'+name+'.json',import.meta.url)));
export const recipes=evidence('products-9').filter(r=>!r.isShip);
export const queues=evidence('queues-9');
export const recipeFor=q=>recipes.find(r=>r.id===q.ware&&r.method===q.method);
export function line(ware,index) {
  const {macro,queue}=queues[index];
  const products={list:[]},resources={list:[]};
  for(const q of queue){
    products.list.push(ware[q.ware]);products[q.ware]={exists:true};
    for(const id of Object.keys(recipeFor(q).inputs)){
      if(!resources[id])resources.list.push(ware[id]);
      resources[id]={primary:true};
    }
  }
  return {macro:{id:macro},products,resources,exists:true,isproducing:true,ispaused:false,
    ispausedmanually:false,iswaitingforresources:false,iswaitingforstorage:false};
}
export function plant(c,indices=[0,0,0,0]){
  c.player.gameversion=900;
  const {ware}=c;
  const prices={hullparts:209,energycells:16,graphene:166,refinedmetals:148,foodrations:21,medicalsupplies:66,
    teladianium:200,scrapmetal:100,claytronics:2000};
  for(const [id,cr] of Object.entries(prices)){
    ware[id]??={id,name:id};
    ware[id].averageprice=100*cr;
  }
  const a=c.world.sites.find(s=>s.trueowner===c.faction.argon&&s.originalproduct===ware.hullparts);
  a.buildresourcevalue=5703680500;
  a.cargo={list:[]};
  for(const [id,count] of Object.entries({hullparts:12289,energycells:1832,graphene:1394,refinedmetals:6562,
      foodrations:4757,medicalsupplies:1963,teladianium:0,scrapmetal:0})){
    a.cargo[id]={count,target:0};
    if(count)a.cargo.list.push(ware[id]);
  }
  a.buyprice={energycells:1884,graphene:15938,refinedmetals:17459,teladianium:0,scrapmetal:0};
  a.sellprice.hullparts=19539;
  a.productions=indices.map(i=>line(ware,i));
  return a;
}

// Synthetic M3 hour. Price changes after delivery must not reprice old fills.
export function reportExample(makeWorld){
  const w=makeWorld(null,false,111,c=>plant(c)),[a,b]=w.book()[0].$sites;
  const good=w.ware.hullparts,yard=w.world.yards[1];
  const fill=(from,to,qty,price)=>{
    const param=w.tradeOrder(from,to,good,{unitprice:price,transferredamount:qty});
    w.emit('event_trade_completed',{param});
    return param;
  };
  const order=fill(a,yard,294,19539);
  w.emit('event_trade_completed',{param:order});
  fill(a,b,100,1500);
  fill(a,yard,10,0);
  fill(yard,a,3,1000);
  a.cargo.hullparts.count-=401;b.cargo.hullparts.count+=100;
  a.sellprice.hullparts=20000;
  good.averageprice=22500;
  w.step(60);w.cmd('scope',1);
  return w;
}

// M4 synthetic backlog. An inbound reservation is deliberately NOT an ETA.
export function yardFixture(c){
  const a=plant(c,[0,1]),good=c.ware.hullparts;
  const y=c.world.yards.find(v=>v.trueowner===c.faction.argon);
  const job={id:'job1',exists:true,isshipbuild:true,iscancelled:false,faction:c.faction.argon};
  y.builds={inprogress:[job],queued:[job]};
  y.buildresources={job1:{hullparts:{count:80000},energycells:{count:0}}};
  y.neededbuildresources={job1:{hullparts:{count:60000}}};
  y.cargo={list:[good],hullparts:{count:20000,target:90000},energycells:{count:0,target:0}};
  y.reservations={hullparts:{buy:8000}};
  y.buyOffers=[{ware:good,amount:70000,unitprice:22000,cantradewith:{[a.id]:true}}];
  a.cargo.hullparts.count=40000;
  a.reservations={hullparts:{sell:5000}};
  a.sellOffers=[{ware:good,amount:35000,unitprice:19539,cantradewith:{[y.id]:true}}];
  a.gatedistance={[y.id]:0};
  return {a,y,job,good};
}
export function supplyExample(makeWorld){
  const w=makeWorld(null,false,111,yardFixture);
  w.step();w.cmd('scope',2);
  return w;
}

// Controlled M5 walk. No extrapolation from the trade offer: five paired
// cycles and separate priced external sales, with physical cargo updates.
export function forecastExample(makeWorld,disabled=false){
  const w=makeWorld(null,false,111,c=>{
    const {a}=yardFixture(c);
    a.productions=[line(c.ware,0)];
    a.cargo.hullparts.free=20000;
    if(disabled)c.Exchange.$FinanceOff=true;
  });
  const a=w.book()[0].$sites[0],good=w.ware.hullparts;
  const event={object:a,param:a.productions[0],param2:good,param3:false};
  for(let i=0;i<5;i++){
    w.emit('event_object_production_started',event);
    w.step(14);
    w.player.age+=60;
    w.emit('event_object_production_finished',event);
    a.cargo.hullparts.count+=294;
    const param=w.tradeOrder(a,w.world.yards[1],good,{unitprice:i===0?16000:18000,transferredamount:200});
    w.emit('event_trade_completed',{param});
    a.cargo.hullparts.count-=200;
    w.runCue('Clock');
  }
  w.step(5);w.cmd('scope',1);
  return w;
}

// Four hourly reports with actual order prices and observed material quotes.
// One sale and one matched production completion per hour, no simulated cash.
export function distributionExample(makeWorld){
  const w=makeWorld(null,false,111,c=>{
    const a=plant(c);
    for(const site of c.world.sites)
      if(site!==a&&site.trueowner===a.trueowner&&site.originalproduct===a.originalproduct)site.isknown=false;
  });
  const a=w.book()[0].$sites[0],good=w.ware.hullparts;
  w.request('deposit',{$amount:10000000});
  w.request('confirm',{$confirmop:'deposit',$confirmamount:10000000});
  w.trade('buy',{$qty:10});
  for(let i=0;i<4;i++){
    const event={object:a,param:a.productions[0],param2:good,param3:false};
    w.emit('event_object_production_started',event);
    w.step(14);
    w.player.age+=60;
    w.emit('event_object_production_finished',event);
    a.cargo.hullparts.count+=294;
    w.runCue('Clock');
    const param=w.tradeOrder(a,w.world.yards[1],good,{unitprice:25000,transferredamount:294});
    w.emit('event_trade_completed',{param});
    w.emit('event_trade_completed',{param});
    a.cargo.hullparts.count-=294;
    w.step(45);
  }
  w.cmd('open');
  return w;
}

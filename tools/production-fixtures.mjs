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

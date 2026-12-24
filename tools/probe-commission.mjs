// Sensitivity check. Inject one new, unlabelled plant only after the first
// observed production and a positive quote. Never modify the game or the save.
import {readFileSync} from 'node:fs';
import {mirror} from './save-mirror.mjs';
import assert from 'node:assert/strict';
const [, ,prefix,source,code]=process.argv;
const input=JSON.parse(readFileSync(source,'utf8')).find(a=>a.code===code);
assert.ok(input);
const {owner,product:k,spawnTime,cargoHistory,askHistory}=input;
function points(history,key,key2){
  return history.flatMap(p=>p.t2!=null?[[p.time,p[key]],[p.t2,p[key2]]]:[[p.time,p[key]]])
    .sort((a,b)=>a[0]-b[0]).filter(([t])=>t>=spawnTime);
}
const cargo=points(cargoHistory,'v','v2'), ask=points(askHistory,'priceRaw','price2Raw');
const produced=cargoHistory.find(p=>p.time>=spawnTime&&p.kind==='produce');
assert.ok(produced&&ask.length);
const {world:w,step,end,start}=mirror(prefix,'hold',111);
assert.ok(spawnTime>start&&!w.world.sites.some(s=>s.idcode===code));
const firm=w.book().find(s=>s.$sites?.some(a=>a.trueowner.id===owner&&a.originalproduct?.id===k));
assert.ok(firm);
const ref=firm.$sites[0], from=Math.ceil((produced.time-start)/60);
const result={code,owner,product:k,spawnTime,produced,from,issuer:firm.$code,timeline:[]};
let site;
for(let m=1;m<=Math.min(end,from+65);m++){
  const time=start+m*60, price=ask.findLast(p=>p[0]<=time)?.[1]??0;
  if(!site&&m>=from&&price>0){
    site={...ref,id:code,idcode:code,name:code,originalproduct:null,sellprice:{},cargo:{list:[ref.originalproduct],[k]:{target:0}},
      productions:input.productionStates.map(state=>({...ref.productions[0],
        isproducing:state==='producing',iswaitingforresources:state==='waitingforresources'}))};
    w.world.sites.push(site);
  }
  if(site){
    if(price>0)site.sellprice[k]=price;else delete site.sellprice[k];
    site.cargo[k].count=cargo.findLast(p=>p[0]<=time)?.[1]??0;
  }
  step();
  if(m>=from-1)result.timeline.push({m,included:firm.$sites.includes(site),
    n:firm.$lastN,price:firm.$price,same:firm.$sameQuotes,stock:firm.$stock,inventory:firm.$drivers.$inventory});
}
assert.ok(result.timeline.some(p=>p.included));
console.log(JSON.stringify(result,null,2));

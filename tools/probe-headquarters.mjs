// Controlled shocks against the same save window. These are not historical events.
import {mirror} from './save-mirror.mjs';
import assert from 'node:assert/strict';
const [, ,prefix,code='ARG-11']=process.argv;
const results={};
for(const scenario of ['control','damage','loss','wipeout','border','expansion']){
  const {world:w,step,end}=mirror(prefix,'hold',111);
  assert.ok(end>=32);
  const s=w.book().find(x=>x.$code===code);
  assert.ok(s?.$hq&&s.$sites.length>=3&&s.$active);
  const h=s.$hq, sites=s.$sites.slice(),p=s.$price;
  const row=()=>({m:w.x.$Minute,code:s.$code,hq:s.$hq?.idcode,owner:s.$hq?.trueowner.id,
    sites:s.$lastN,stress:s.$stress,quoted:s.$ok,active:s.$active,
    price:s.$price,change:+(100*(s.$price/p-1)).toFixed(4)});
  const report=results[scenario]=[row()];
  for(let i=1;i<=32;i++){
    if(i===5){
      if(scenario==='damage'){h.hullpercentage=25;h.lastattacktime=w.player.age}
      if(scenario==='loss'||scenario==='wipeout'){
        for(const a of scenario==='loss'?[h]:sites){
          w.runCue('FinanceDestroyed',{object:a,param2:'hitbybullet'});
          a.exists=false;a.isoperational=false;a.iswreck=true;
        }
      }
      if(scenario==='border')h.sector={...h.sector,owner:w.faction.teladi,iscontested:true};
      if(scenario==='expansion'){
        const ref=sites.at(-1);
        w.world.sites.push({...ref,id:'fixture',idcode:'fixture',name:'fixture',
          sellprice:{...ref.sellprice},cargo:{...ref.cargo}});
      }
    }
    if(i===9&&scenario==='border')h.sector.iscontested=false;
    step();
    if([4,5,8,11,14,15,16,30,32].includes(i))report.push(row());
  }
}
console.log(JSON.stringify(results,null,2));

// Fixed-time executable quotes for independent small, unlevered strategy screens.
// No simulated trades are fed into the world. Cross-check selected runs in MD.
import {mirror} from './save-mirror.mjs';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const [prefix,out,source='extension/x4m_exchange/md/x4m_exchange.xml',seed='111']=process.argv.slice(2);
const xml=readFileSync(source,'utf8');
const {world:w,step,end,sites,version,start}=mirror(prefix,'hold',+seed,0,xml);
const elapsed=performance.now(),rows=[];
for(let m=0;m<=end;m++){
 if(m)step();
 rows.push(w.book().map(s=>[s.$price,+!!s.$active,s.$band||0,s.$bookDepth||0,s.$spreadBP||0,s.$kind===4?s.$expiry:0,+!!s.$valid]));
 if(m%360===0||m===end)console.log(m,Math.round((performance.now()-elapsed)/1000));
}
const assets=w.book().map(s=>[s.$code,s.$kind,s.$ware?.id]);
const hash=x=>createHash('sha256').update(x).digest('hex');
const header={version,start,end,sites,seed:+seed,xml:hash(xml),input:hash(readFileSync(prefix+'-candidates.json')),assets};
writeFileSync(out,JSON.stringify(header)+'\n'+rows.map(r=>JSON.stringify(r)).join('\n')+'\n');

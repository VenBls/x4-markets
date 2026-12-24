import {copyFileSync,mkdirSync,mkdtempSync,readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve,join} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import assert from 'node:assert/strict';
const [source,duration='2880',seed='111']=process.argv.slice(2);
if(!source||!Number.isSafeInteger(+duration)||+duration<1||!Number.isSafeInteger(+seed))
  throw Error('node tools/run-mirrors.mjs <save.xml.gz> [minutes] [seed]');
const root=fileURLToPath(new URL('../',import.meta.url));
const local=join(root,'local');
mkdirSync(local,{recursive:true});
const dir=mkdtempSync(join(local,'mirror-')),prefix=join(dir,'sample');
console.log(dir);
copyFileSync(resolve(source),prefix+'.xml.gz');
async function run(tool,...args){
  const {stdout}=await promisify(execFile)(process.execPath,[join(root,'tools',tool+'.mjs'),...args],{windowsHide:true});
  return stdout.trim();
}
const start=performance.now();
await run('save-mirror','extract',prefix+'.xml.gz',prefix);
const meta=JSON.parse(readFileSync(prefix+'-snapshot.json','utf8'));
const results={historyMinutes:Math.floor(meta.time/60),requestedMinutes:+duration,seed:+seed};
if(+duration<results.historyMinutes)console.log('Only the observed segment will be replayed.');
try{
  results.embedded=await run('save-tape',prefix+'.xml.gz',prefix+'-tape.json');
}catch(err){
  if(!err.stderr?.includes('Missing name="X4M_Exchange"'))throw err;
  results.embedded=null;
}
const paths=await Promise.all(['hold','cycle','stagger'].map(async mode=>{
  const out=prefix+'-'+mode+'.jsonl';
  const progress=await run('save-mirror',mode,prefix,out,duration,seed);
  const [h,...rows]=readFileSync(out,'utf8').trim().split('\n').map(JSON.parse);
  const i=h.assets.findIndex(([code])=>code==='XSE-ALL');
  assert.ok(i>=0&&rows.length===+duration+1);
  const values=rows.map(r=>r[i][0]);
  return {mode,sites:h.sites,assets:h.assets.length,first:values[0],last:values.at(-1),
    low:Math.min(...values),high:Math.max(...values),progress,observed:values.slice(0,h.end+1)};
}));
for(const p of paths)assert.deepEqual(p.observed,paths[0].observed);
results.paths=paths.map(({observed,...p})=>p);
results.seconds=(performance.now()-start)/1000;
writeFileSync(join(dir,'summary.json'),JSON.stringify(results,null,2));
console.table(results.paths.map(({progress,...p})=>p));
console.log('Elapsed seconds',results.seconds);

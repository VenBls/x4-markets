import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const mod='extension/x4m_exchange/';
const read=file=>readFileSync(file,'utf8');
const ui=read(mod+'ui/locale.lua');
const md=read(mod+'md/x4m_exchange.xml');
const dictionary=part=>{
  const entries=new Map();
  for(const [,key,value] of part.matchAll(/^  \[("(?:[^"\\\n]|\\.)*")\]=("(?:[^"\\\n]|\\.)*"),$/gm)){
    const z=JSON.parse(key),e=JSON.parse(value);
    assert.ok(!entries.has(z),'duplicate '+z);
    const fmt=s=>s.replaceAll('%%','').match(/%[+0-9.]*[dfs]/g)||[];
    assert.deepEqual(fmt(e),fmt(z),'placeholder mismatch '+z+' -> '+e);
    entries.set(z,e);
  }
  return entries;
};
const [data,labels]=ui.split('local labels={').map(dictionary);
const han=/[\u3400-\u9fff]/;
for(const [q,z] of md.matchAll(/'([^'\n]*)'/g))if(han.test(z)) assert.ok(data.has(z),'missing MD text '+q);
for(const name of process.argv.includes('--game-only')?['market']:['market','live']){
  const body=read(mod+'ui/'+name+'.lua');
  for(const a of body.matchAll(/"((?:[^"\\\n]|\\.)*)"/g)){
    if(!han.test(a[1])||['X族','X组'].includes(a[1]))continue;
    assert.equal(body.slice(a.index-2,a.index),'L(','not localised: '+a[1]);
    assert.ok(labels.has(a[1])||data.has(a[1]),'missing label '+a[1]);
  }
}
const mock=read('tools/test-menu.lua').split('-- Optional plain layout trace')[0];
const exe=resolve(process.argv[2]||'local/lua','node_modules/fengari-node-cli/src/lua-cli.js');
const run=chunk=>{
  const result=spawnSync(process.execPath,[exe,'-'],{input:chunk,encoding:'utf8',maxBuffer:512*1024});
  if(result.stdout)process.stdout.write(result.stdout);
  if(result.stderr)process.stderr.write(result.stderr);
  assert.equal(result.status,0);assert.ok(result.stdout.includes('OK'));
};
const samples=[...data].filter(([k])=>k.includes('%s')&&!k.includes('%s%s')).map(([k,v])=>{
  let j=0;
  const subst=str=>str.replaceAll('%s',()=>String(++j)).replaceAll('%%','%');
  const src=subst(k);j=0;
  return 'check('+JSON.stringify(src)+','+JSON.stringify(subst(v))+')';
}).join('\n');
for(const lang of [86,44]){
  const test=read('tools/test-locale.lua').replace('-- Apply format cases',lang===44?samples:'');
  run([mock,'local language='+lang,test].join('\n'));
}
console.log('Locale coverage',data.size,'market strings +',labels.size,'UI strings.');

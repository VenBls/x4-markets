import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {Script} from 'node:vm';
import U from '../universe/model.js';
const base=new URL('../universe/',import.meta.url);
const read=n=>readFileSync(new URL(n,base),'utf8').replaceAll('\r\n','\n');
const worlds=JSON.parse(read('../evidence/listing-stats-9.json')),catalog=JSON.parse(read('../evidence/products-9.json'));
const defaults=JSON.parse(read('../evidence/factions-9.json'));
const footprints=['a','b'].map(tag=>JSON.parse(read('../evidence/footprint-9'+tag+'.json')));
const universe=worlds.map(w=>U.firms(w,catalog));
assert.deepEqual(universe.map(a=>a.length),[134,119]);
assert.equal(universe[0].filter(s=>universe[1].some(x=>x.code===s.code)).length,97);
for(const [i,a] of universe.entries()){
  assert.equal(worlds[i].time,footprints[i].time);
  assert.equal(worlds[i].version,footprints[i].version);
  const map=U.regions(a,defaults,footprints[i]);
  assert.equal(map.length,13);
  assert.equal(footprints[i].byFaction.find(o=>o.id==='xenon').building,i===0?56:45);
  for(const r of map){
    assert.ok(r.cfg&&r.live&&r.plants>=3&&r.sectorShare<=1&&r.sectorShare>0);
    assert.ok(Math.abs(r.members.reduce((n,f)=>n+f.weight,0)-1)<1e-8);
    assert.ok(r.sensitivity.every(k=>Number.isFinite(k)));
  }
  assert.equal(new Set(a.map(v=>v.code)).size,a.length);
  assert.equal(new Set(a.map(v=>v.hq)).size,a.length);
  assert.equal(new Set(a.map(v=>v.owner)).size,13);
  for(const f of a){
    assert.ok(f.production&&f.title&&f.industry&&f.n>=3&&f.code&&!f.code.endsWith('-00'));
    assert.ok(f.modules>=f.operating+f.waiting&&f.hq.match(/^[A-Z]{3}-[0-9]{3}$/));
    for(const s of Object.values(U.scenario)){
      const r=U.stress(f,s,true,false),bad=U.stress(f,s,true,true);
      assert.ok(Number.isFinite(r.value)&&Math.abs(r.value)<=3&&bad.value<=0);
    }
  }
}
const f=universe[0].find(q=>q.title==='星环船材');
const values=[U.stress(f,U.scenario['边境冲突']),U.stress(f,[80,-15,-35,20,100,0],true),U.stress(f,[80,-15,-35,20,100,0],true,true)];
assert.ok(values[0].value>0&&values[1].value<0&&values[2].value<values[1].value);
console.log('Same issuer, different local risks:',values.map(s=>s.value.toFixed(2)));
const items={'/*CSS*/':read('style.css'),'__DATA__':JSON.stringify({worlds,catalog,defaults,footprints}).replaceAll('<','\\u003c'),'/*MODEL*/':read('model.js'),'/*VIEW*/':read('view.js')};
let html=read('page.html');
for(const [k,v] of Object.entries(items)){
  if(['/*MODEL*/','/*VIEW*/'].includes(k))new Script(v);
  assert.equal(html.split(k).length,2);
  html=html.replace(k,()=>v);
}
if(process.argv.includes('--check'))assert.equal(read('index.html')===html,true);
else writeFileSync(new URL('index.html',base),html);
console.log('Candidate lists and offline screen validated.');

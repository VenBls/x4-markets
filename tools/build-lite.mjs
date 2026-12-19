import {readFileSync,writeFileSync} from 'node:fs';
import {Script} from 'node:vm';
import assert from 'node:assert/strict';
const base=new URL('../lite/',import.meta.url);
const read=name=>readFileSync(new URL(name,base),'utf8').replaceAll('\r\n','\n');
const data=JSON.parse(read('../evidence/lite-8.json'));
const files={'/*__CSS__*/':read('style.css'),'__OBSERVATIONS__':JSON.stringify(data).replaceAll('<','\\u003c'),'/*__ENGINE__*/':read('engine.js'),'/*__VIEW__*/':read('view.js')};
let html=read('page.html');
for(const [key,value] of Object.entries(files)){
  if(key.includes('ENGINE')||key.includes('VIEW'))new Script(value,{filename:key});
  assert.equal(html.split(key).length,2);
  assert.doesNotMatch(value,/<\/script/i);
  html=html.replace(key,()=>value);
}
assert.doesNotMatch(html,/<(?:script|link|img)\b[^>]+(?:href|src)=/i);
if(process.argv.includes('--check'))assert.equal(read('index.html')===html,true);
else writeFileSync(new URL('index.html',base),html);
console.log('Self-contained replay —',Buffer.byteLength(html),'bytes.');

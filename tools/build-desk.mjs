import {readFileSync,writeFileSync} from 'node:fs';
import {Script} from 'node:vm';
import assert from 'node:assert/strict';
const base=new URL('../desk/',import.meta.url);
const read=n=>readFileSync(new URL(n,base),'utf8').replaceAll('\r\n','\n');
const json=JSON.parse(read('../evidence/desk-replay.json'));
let html=read('page.html');
for(const key of ['CSS','MARKET','ACCOUNT','ICONS','CHART','VIEW','TAPE']){
  const spot=key==='TAPE'?'__TAPE__':'/*'+key+'*/';
  const value=key==='TAPE'?JSON.stringify(json).replaceAll('<','\\u003c'):read(key==='CSS'?'style.css':key.toLowerCase()+'.js');
  if(!['CSS','TAPE'].includes(key))new Script(value,{filename:key});
  assert.equal(html.split(spot).length,2);
  assert.doesNotMatch(value,/<\/script/i);
  html=html.replace(spot,()=>value);
}
assert.doesNotMatch(html,/<(?:script|link|img)\b[^>]+(?:href|src)=/i);
for(const [name,document] of [['index.html',html],['add-position.html',html.replace('<body>','<body data-practice="add">')]]){
  if(process.argv.includes('--check'))assert.ok(read(name)===document,'Run node tools/build-desk.mjs');
  else writeFileSync(new URL(name,base),document);
}
console.log('Self-contained trading terminal:',Buffer.byteLength(html),'bytes.');

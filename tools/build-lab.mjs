// Build a local, single-file HTML simulator. No server, CDN or game required.
import {readFileSync,writeFileSync} from 'node:fs';
import {inputs} from './lab-inputs.mjs';
const load=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
const flat=name=>load(name).replace(/^export /gm,'');
const full=inputs();
const {md,firstPrice,...data}=full;
const json=b=>JSON.stringify(b).replaceAll('<','\\u003c');
const worker=['"use strict";',flat('tools/md-sandbox.mjs'),flat('lab/model.mjs'),
 'const simulate=scenarioLab(createSandbox,'+json(full)+');',
 'let frames=[],scenario;',
 'onmessage=e=>{try{if(e.data.orders){postMessage({account:simulate.practice(scenario,frames,e.data.orders)});return}',
 'scenario=e.data;frames=[];simulate.run(scenario,frame=>{frames.push(frame);postMessage(frame)},28);postMessage({done:true})',
 '}catch(err){postMessage({error:err.message})}};'].join('\n');
const bundle=['"use strict";','const b='+json(data)+';',flat('lab/presets.mjs'),flat('lab/news.mjs'),load('lab/app.js')].join('\n');
if(/<\/script/i.test(worker+bundle))throw Error('Unexpected script terminator');
const content=load('lab/page.html').replace('/*CSS*/',()=>load('lab/style.css')).replace('/*WORKER*/',()=>worker).replace('/*BUNDLE*/',()=>bundle);
const target=new URL('../lab/index.html',import.meta.url);
if(process.argv.includes('--check')){
  if(readFileSync(target,'utf8')!==content)throw Error('Lab output is stale. Run node tools/build-lab.mjs');
}else writeFileSync(target,content);
console.log('Offline scenario lab',full.hash,Buffer.byteLength(content),'bytes');

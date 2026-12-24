import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createSandbox} from './md-sandbox.mjs';
import {plant} from './production-fixtures.mjs';
const file='extension/x4m_exchange/md/x4m_exchange.xml';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const xml=read(file), tapes=JSON.parse(read('evidence/desk-replay.json')).tapes;
const legacy=()=>execFileSync('git',['show','5212a0f:'+file],{encoding:'utf8',cwd:new URL('../',import.meta.url)});
function fixture(c) {
  const a=plant(c);
  for(const s of c.world.sites)if(s!==a&&s.trueowner===a.trueowner&&s.originalproduct===a.originalproduct)s.isknown=false;
}
function deposit(w,n=10000000){
  w.request('deposit',{$amount:n});
  w.request('confirm',{$confirmop:'deposit',$confirmamount:n});
}
// Optional S04 benchmark, NOT X4 frame times. One process, same fixture and input.
import {serialize} from 'node:v8';
function bytes(x){
  const seen=new WeakMap();
  function copy(o){
    if(typeof o==='function')return;
    if(!o||typeof o!=='object')return o;
    if(seen.has(o))return seen.get(o);
    const y=Array.isArray(o)?[]:{};
    seen.set(o,y);
    for(const [k,v] of Object.entries(o))y[k]=copy(v);
    return y;
  }
  return serialize(copy(x)).length;
}
function measure(fn){const start=performance.now();fn();return +(performance.now()-start).toFixed(3)}
function stats(values){
  values.sort((a,b)=>a-b);
  return [.5,.95,1].map(p=>values[Math.ceil(values.length*p)-1]);
}
for(const [version,source] of [['1.21',legacy()],['2.00 RC5',xml]]){
  for(const tape of [null,tapes[0]]){
    const {makeWorld,resumeWorld}=createSandbox(source,assert);
    let w=makeWorld(tape,false,111,tape?c=>c.player.age=0:fixture);
    deposit(w);
    w.step(5);
    const start=bytes(w.x),tick=[],menu=[],jumps=[];
    for(let i=0;i<120;i++){
      tick.push(measure(()=>w.step()));
      menu.push(measure(()=>w.cmd('open')));
      if(i%30===29){w=resumeWorld(w);w.runCue('WebReload')}
    }
    const end=bytes(w.x);
    for(let i=0;i<3;i++){
      const time=w.x.$Minute;
      w.player.age+=3600;
      jumps.push([measure(()=>w.runCue('Clock')),w.x.$Minute-time]);
    }
    console.log(JSON.stringify({version,group:tape?.id??'plant',tick:stats(tick),menu:stats(menu),start,end,jumps,after:bytes(w.x)}));
  }
}

// Optional long replay. No X4 process, files from a game profile or external service.
import assert from 'node:assert/strict';
import {inputs} from './lab-inputs.mjs';
import {createSandbox} from './md-sandbox.mjs';
import {cases} from '../lab/presets.mjs';
import {scenarioLab} from '../lab/model.mjs';

const lab=scenarioLab(createSandbox,inputs());
const tickers=['ARG-11','ARG-07','ARG-IX','ARG-CR','TEL-11','XEN-S','XEN-K','XEN-CR'];
let checks=0,runs=0;
for(const [background,seed] of [['flat',111],['flat',347],['tape',111],['tape',91]]){
  const summary={};
  for(const [name,config] of Object.entries(cases)){
    let halted=0,at18;
    lab.run({...config,background,seed},frame=>{
      if(frame.regs.find(r=>r.cc==='ARG').halt>0)halted++;
      for(const p of frame.prices){
        checks++;
        const id=[background,seed,name,frame.t,p.code].join('/');
        assert.ok(Number.isFinite(p.px)&&p.px>0&&Number.isFinite(p.base)&&p.base>0,id+' invalid print');
        if(p.type===1&&p.valid)assert.ok(p.px>=p.lower&&p.px<=p.upper,id+' outside stock band');
        if(name==='quiet')assert.equal(p.px,p.base,id+' inactive control diverged');
      }
      if(frame.t===18)at18=Object.fromEntries(tickers.map(code=>{
        const item=frame.prices.find(p=>p.origin===code);
        return [code,Number(((item.px/item.base-1)*100).toFixed(2))];
      }));
    },60);
    assert.ok(at18);summary[name]={...at18,halted};runs++;
  }
  if(background==='flat'&&seed===111){
    console.table(summary);
    assert.ok(Math.abs(summary.border['ARG-IX'])<1&&summary.border.halted===0);
    assert.ok(summary.siege['ARG-IX']< -7&&summary.siege['TEL-11']>0&&summary.siege.halted===5);
    assert.ok(summary.power['ARG-07']>0&&summary.power['ARG-11']<0);
    assert.ok(summary.xenon['XEN-S']<0&&summary.xenon['XEN-K']>0);
  }
  console.log(background,seed,runs,'runs',checks,'price checks');
}

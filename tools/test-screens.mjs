// UI interaction tests for the two self-contained, local-only pages.
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const {JSDOM,VirtualConsole}=createRequire(resolve(process.argv[2]||'local/dom','package.json'))('jsdom');
const errors=[];
function screen(name){
  const vc=new VirtualConsole().on('jsdomError',e=>errors.push(e.message));
  const source=readFileSync(new URL('../'+name+'/index.html',import.meta.url),'utf8');
  const {window:w}=new JSDOM(source,{runScripts:'dangerously',virtualConsole:vc,beforeParse(w){w.HTMLElement.prototype.scrollIntoView=function(){}}});
  const q=s=>w.document.querySelector(s),many=s=>Array.from(w.document.querySelectorAll(s));
  function click(selector){
    const b=q(selector);assert.ok(b,selector);assert.ok(!b.disabled,selector+' disabled');b.click();
  }
  function set(selector,value,event='change'){
    const b=q(selector);b.value=value;b.dispatchEvent(new w.Event(event,{bubbles:true}));
  }
  return {w,q,many,click,set};
}
{
  const {w,q,many,click,set}=screen('lite');
  const act=(kind,v)=>click('[data-act="'+kind+'"]'+(v!=null?'[data-value="'+v+'"]':''));
  const panel=n=>act('tab',n);
  assert.equal(many('.ticker').length,10);
  click('#send');assert.match(q('#panel').textContent,/107.79/);
  panel(2);act('schedule');act('step');
  assert.match(q('#panel').textContent,/110.27/);assert.match(q('#panel').textContent,/107.68/);
  assert.match(q('#balance').textContent,/237.20/);
  panel(6);assert.equal(many('#panel tbody tr').length,9);
  panel(0);act('sellAll');act('palette');assert.ok(w.document.body.classList.contains('green'));
  panel(4);act('subscribe');panel(3);act('loan',20000);act('repay');
  act('pick',17);assert.equal(many('.ticker').length,3);assert.match(q('#asset').textContent,/期货/);
  assert.ok(q('[data-value="buy"]').disabled);act('lev',2);click('#send');act('jump');
  panel(1);assert.match(q('#panel').textContent,/到期/);
  assert.match(q('#panel').textContent,/配售/);
  panel(4);act('issue');act('jump');assert.match(q('#panel').textContent,/80%/);
  for(const j of [0,9,13,10,14,15,16,17,18,19]){
    act('pick',j);act('chart',1);assert.ok(q('#chart svg'));assert.doesNotMatch(q('#asset').innerHTML,/NaN|undefined/);
    act('chart',0);
  }
  panel(2);set('#situation','war');set('#region','1');act('schedule');act('step');
  assert.match(q('#panel').textContent,/TEL 边境开战/);
  act('jump');act('jump');assert.ok(q('#step').disabled);
  w.close();
}
{
  const {w,q,many,click,set}=screen('universe');
  assert.equal(many('.company').length,134);
  assert.match(q('#selected').textContent,/星环船材/);
  assert.match(q('#selected .big').textContent,/0.94/);
  click('[data-mode="Xenon 压境"]');
  assert.equal(q('#zone').value,'argon');
  assert.match(q('#selected .big').textContent,/-0.79/);
  click('#compare');
  assert.equal(q('#matrix').hidden,false);assert.equal(q('#directory').hidden,true);
  assert.match(q('#xenon').textContent,/在建舰船 56/);assert.equal(many('#regions tr').length,13);
  assert.match(q('[data-region="argon"]').closest('tr').querySelector('.current').textContent,/-1.01/);
  assert.match(q('[data-region="teladi"]').closest('tr').querySelector('.current').textContent,/\+0.11/);
  click('[data-rank="building"]');assert.match(q('#regions tr').textContent,/7 \/ [01]/);
  click('[data-region="teladi"]');assert.equal(q('#matrix').hidden,true);
  set('#search','泰会赚船材','input');assert.match(q('#selected .big').textContent,/0.94/);
  set('#zone','teladi');assert.match(q('#selected .big').textContent,/-0.79/);
  set('#nation','');set('#search','星环船材','input');set('#search','','input');
  click('[data-mode="边境冲突"]');
  set('[data-index="4"]','100','input');
  assert.match(q('#selected .big').textContent,/-1.54/);
  click('#damage');assert.match(q('#selected .big').textContent,/-3.00/);
  click('[data-mode="清空假设"]');
  set('#nation','teladi');assert.equal(many('.company').length,26);
  set('#search','泰会赚船材','input');assert.equal(many('.company').length,1);
  assert.match(q('#selected').textContent,/T 材料/);
  set('#nation','');set('#search','','input');
  set('#universe','1');assert.equal(many('.company').length,119);
  assert.match(q('#xenon').textContent,/在建舰船 45/);assert.doesNotMatch(q('#matrix').textContent,/NaN|undefined/);
  click('#color');assert.ok(w.document.body.classList.contains('green'));
  set('#industry','军工防务');assert.ok(many('.company').length>0);
  click('#sort');click('[data-mode="能源短缺"]');assert.doesNotMatch(q('#selected').innerHTML,/NaN|undefined/);
  set('#search','NoSuchIssuer','input');assert.equal(many('.company').length,0);
  w.close();
}
assert.deepEqual(errors,[]);
console.log('Replay and company research screens passed.');

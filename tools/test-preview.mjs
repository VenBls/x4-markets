// Optional regression checks. Run on the local source with jsdom 26 installed in a test prefix.
// There is no browser process, network access, or game connection in this script.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
const require=createRequire(resolve(process.argv[2]??'.','package.json'));
const {JSDOM,VirtualConsole}=require('jsdom');
const source=name=>readFileSync(new URL('../preview/'+name,import.meta.url),'utf8');
const errors=[];
const vc=new VirtualConsole().on('jsdomError',e=>errors.push(e.message));
const dom=new JSDOM(source('index.html'),{runScripts:'outside-only',virtualConsole:vc});
const {window:w}=dom;
const doc=w.document;
const style=doc.createElement('style');
style.textContent=source('market.css');
doc.head.append(style);
assert.ok(style.sheet?.cssRules.length>20);
let width=720,draw;
Object.defineProperty(w.HTMLElement.prototype,'clientWidth',{get:()=>width});
Object.defineProperty(w.HTMLElement.prototype,'clientHeight',{get:()=>200});
w.ResizeObserver=class {constructor(fn){draw=fn;} observe(){}};
w.scrollTo=()=>{};
for(const script of doc.scripts)w.eval(source(script.getAttribute('src')));
const one=s=>doc.querySelector(s);
const all=s=>Array.from(doc.querySelectorAll(s));
const txt=s=>one(s)?.textContent;
let clicks=0;
function click(key,value){
  const b=one('button[data-'+key+'="'+value+'"]');
  assert.ok(b,key+' '+value+' unavailable');
  b.click(); clicks++;
  assert.deepEqual(errors,[]);
  assert.equal(all('nav [aria-pressed="true"]').length,1);
  assert.doesNotMatch(one('main').innerHTML,/\b(NaN|undefined|Infinity|null)\b/);
}
const d=w.X4M_DATA;
assert.equal(all('nav button').length,6);
assert.equal(txt('.detail .mono'),'DCR-141');
assert.equal(txt('.detail .big'),'267.80250');
for(const shares of [1e4,1e5,1e6]){
  click('shares',shares);
  for(const [i,s] of d.readings.entries()){
    click('station',i);
    assert.equal(txt('.detail .mono'),s.code);
    const v=s.valuation;
    const expected=v.activity ? ((v.structureCr+v.secondActivityCr)/shares).toLocaleString('zh-CN',{minimumFractionDigits:5,maximumFractionDigits:5}):'—';
    assert.equal(txt('.detail .big'),expected);
    assert.equal(all('tbody tr').length,v.parts.length);
    if(!v.activity)assert.match(txt('.reason'),/横跨/);
  }
}
click('link','station');
assert.ok(one('button[data-series="cargo"][aria-pressed="true"]'));
for(const [i,s] of d.readings.entries()){
  click('station',i);
  for(const k of ['cargo','asks']){
    click('series',k);
    assert.equal(txt('.detail .mono'),s.code);
    assert.equal(all('details tbody tr').length,s[k].length);
    if(s.batch){
      assert.match(txt('main'),/677\.06 Cr/);
      assert.match(txt('main'),/22 批/);
    }
    for(width of [270,410,710]){
      draw();
      assert.equal(all('#plot circle').length,s[k].length);
      const ticks=all('#plot text').slice(0,5).map(x=>x.textContent);
      assert.equal(new Set(ticks).size,5);
      for(const mark of all('#plot circle')){
        const x=Number(mark.getAttribute('cx')),y=Number(mark.getAttribute('cy'));
        assert.ok(x>=0&&x<=width&&y>=0&&y<=200);
      }
    }
    if(s[k].length===1)assert.match(txt('.note'),/只有初值/);
    if(s[k].at(-1)[2]==='snapshot')assert.match(txt('tbody tr:last-child'),/当前卖单快照/);
  }
}
click('link','value');
assert.equal(txt('.detail .mono'),d.readings.at(-1).code);
click('view','order');
for(const [i,s] of d.orders.entries()){
  click('order',i);
  assert.equal(txt('.detail .mono'),s.code);
  assert.equal(all('tbody tr').length,s.history.length);
  assert.equal(txt('.gold'),(-s.desired).toLocaleString('zh-CN'));
  assert.equal(txt('.detail .big'),s.desired.toLocaleString('zh-CN'));
  assert.match(txt('main'),/虚拟资金标记/);
}
click('view','activity');
for(const [i,s] of d.records.entries()){
  click('record',i);
  assert.equal(txt('.detail .mono'),s.code);
  assert.equal(all('tbody tr').length,s.events.length);
  if(s.relative==null)assert.match(txt('.reason'),/前期为零/);
  if(s.code==='BZL-099')assert.match(txt('.reason'),/低基数/);
}
click('view','industry');
for(const [key,count] of [['ask',d.prices.length],['flow',d.records.length]]){
  click('index',key);
  assert.equal(all('tbody tr').length,count);
  const contribution=all('tbody tr td:last-child').reduce((n,el)=>n+Number(el.textContent.replaceAll(',','')),0);
  assert.ok(Math.abs(contribution+100-(key==='ask'?d.askIndex:d.activity.index))<=count*.005);
}
for(const [i,s] of d.records.entries()){
  click('jump',i);
  assert.equal(txt('.detail .mono'),s.code);
  click('view','industry');
}
click('view','relative');
const rate=Number(txt('.big'));
assert.equal(rate,d.fx.argonOverTeladi);
for(const pair of [['argon','teladi'],['teladi','argon']]){
  const [left,right]=pair;
  for(const [i,g] of d.fx[left].items.entries()){
    click('item',i);
    const lengths=all('.duo tbody').map(t=>t.rows.length);
    assert.deepEqual(lengths,[g.pairs,d.fx[right].items[i].pairs]);
  }
  click('flip','1');
  if(left==='argon')assert.ok(Math.abs(Number(txt('.big'))*rate-1)<.000002);
}
assert.equal(Number(txt('.big')),rate);
click('view','station');
assert.ok(one('#plot svg'));
click('view','value');
assert.deepEqual(errors,[]);
dom.window.close();
console.log('Passed '+clicks+' actions, 6 views, all selectable records, chart coordinates at 3 widths, zero and missing data, index and reciprocal checks.');

// Browser regression tests for private file:// fixtures. No user profile or running game.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
const {chromium}=createRequire(resolve(process.argv[2]||'local/desk-browser','package.json'))('playwright-core');
const browser=await chromium.launch({channel:'chrome',headless:true});
const errors=[];
try{
  const page=await browser.newPage({viewport:{width:1440,height:900},locale:'zh-CN'});
  page.setDefaultTimeout(3800);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',e=>{if(e.type()==='error')errors.push(e.text())});
  page.on('request',req=>{if(!req.url().startsWith('file:'))errors.push('External request '+req.url())});
  const $=sel=>page.locator(sel),click=sel=>$(sel).first().click(),value=sel=>$(sel).innerText();
  const act=(k,v)=>click('[data-a="'+k+'"]'+(v===undefined?'':'[data-v="'+v+'"]'));
  const select=(k,v)=>$('#'+k).selectOption(v);
  const tick=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
  const open=async name=>{await page.goto(new URL('../desk/'+name+'.html',import.meta.url).href);await tick()};
  const checkRows=async(n,prefix)=>{
    assert.equal(await $('.ticker').count(),n);
    if(prefix)assert.ok(await $('.ticker').evaluateAll((els,p)=>els.every(el=>el.dataset.id.startsWith(p)),prefix));
  };
  await open('index');await click('#play');
  assert.equal(await value('#asset-count'),'134');assert.equal(await value('#clock-label'),'已暂停');
  await select('faction','ARG');assert.equal(await value('#asset-count'),'16');await checkRows(10,'ARG-');
  await click('#next-page');await checkRows(6,'ARG-');await click('#prev-page');await checkRows(10,'ARG-');
  await select('industry','电子科技');await checkRows(3,'ARG-');
  await $('#search').fill('微芯片');await checkRows(1,'ARG-17');
  await $('#search').press('Enter');assert.match(await value('#quote'),/晨星微芯片/);
  await act('star','ARG-17');await act('clear-all');await act('favorites');await checkRows(1,'ARG-17');
  await act('clear-all');await select('per','200');await checkRows(134);
  await act('sort','price');assert.equal(await $('.ticker .last').first().innerText(),String(Math.max(...(await $('.ticker .last').allInnerTexts()).map(Number)).toFixed(2)));
  await act('clear-all');await select('per','10');
  await $('#search').fill('KGW-441');await checkRows(1,'ARG-11');await act('select','ARG-11');await act('clear-search');
  await act('mode','k');await act('span','5');await act('zoom','1');await act('zoom','-1');
  await act('expand');await tick();assert.ok((await $('#series').boundingBox()).width>1300);await page.keyboard.press('Escape');
  await act('macd');await act('ma');await act('ma');await act('macd');await act('mode','line');await tick();
  await $('#plot').hover({position:{x:223,y:94}});assert.match(await $('#cursor').textContent(),/商品卖价/);
  await act('pct','25');assert.equal(await $('#qty').inputValue(),'209');
  await act('fixed-qty','1000');await $('[data-step-picker]').selectOption('10');
  await act('qty','1');assert.equal(await $('#qty').inputValue(),'1010');
  await $('#qty').fill('110');await act('qty','-1');assert.equal(await $('#qty').inputValue(),'100');
  await click('#trade');await click('#confirm');await click('#next');
  assert.equal(await value('#float'),'-5.00');assert.match(await value('#table'),/-5.00/);
  await act('manage','add');assert.equal(await $('.manage-tabs button').count(),2);await click('#confirm');
  assert.match(await value('#local'),/200 股/);assert.equal(await value('#float'),'-5.00');
  await act('manage','reduce');await click('#confirm');await act('manage','close');await click('#confirm');
  assert.equal(await value('#float'),'0.00');
  await act('type','limit');await $('#limit').fill('95');await click('#trade');await click('#confirm');assert.match(await value('#table'),/撤单/);
  await act('cancel');assert.equal(await $('[data-a=cancel]').count(),0);
  await act('type','market');await act('product','margin');await act('lev','100');await act('side','down');
  assert.match(await value('#issue'),/强平/);await click('#trade');await click('#confirm');await click('#next');
  assert.equal(await value('#float'),'+1.00');await act('side','up');await click('#trade');await click('#confirm');
  await act('manage','add');assert.equal(await $('#dialog .sources button').count(),2);await act('choose-position');await click('#confirm');
  assert.equal(await $('tbody tr').count(),2);assert.match(await value('#table'),/200/);
  await act('balance');assert.match(await value('#dialog'),/累计盈亏/);await act('dismiss');
  for(const [kind,n] of [['index',14],['fx',13],['future',41],['stock',134]]){
    await act('kind',kind);assert.equal(await value('#asset-count'),String(n));assert.ok(!(await $('#series').innerHTML()).includes('NaN'));
  }
  await act('settings');await act('color','reverse');assert.ok(await $('body').evaluate(el=>el.classList.contains('reverse')));await act('color','normal');
  await act('source','9B');assert.equal(await value('#asset-count'),'119');await act('settings');await act('source','8L');assert.equal(await value('#asset-count'),'116');
  await select('speed','10');const last=await value('#elapsed');await page.waitForFunction(last=>document.querySelector('#elapsed').innerText!==last,last);
  await act('settings');const stopped=await value('#elapsed');await page.waitForTimeout(625);
  assert.equal(await value('#elapsed'),stopped);await act('source','9A');await click('#play');
  await act('tab','positions');assert.equal(await $('tbody tr').count(),2);
  await open('add-position');
  assert.equal(await value('#float'),'+440.00');assert.match(await value('#table'),/40.95%/);
  for(const [width,height] of [[1920,1080],[1536,864],[1440,900],[1366,768],[1280,720],[1024,768],[960,720],[390,844],[360,750]]){
    await page.setViewportSize({width,height});await tick();
    if(width<901){await act('mobile','deal');await $('.manage').scrollIntoViewIfNeeded()}
    const visible=await page.evaluate(()=>{
      const area=document.querySelector('.right').getBoundingClientRect();
      return ['.top','footer','#terminal','.manage','#trade','.local-info','.rows','.tools','.quote'].map(sel=>{
        const el=document.querySelector(sel),r=el.getBoundingClientRect();
        return {sel,over:el.scrollWidth-el.clientWidth,delta:el.scrollHeight-el.clientHeight,hidden:r.height===0,cropped:r.bottom>area.bottom+1||r.top<area.top-1};
      });
    });
    for(const item of visible){
      assert.ok(item.over<=1,JSON.stringify({width,item}));
      if(item.sel==='.rows'&&width>=1024)assert.ok(item.delta<=1,JSON.stringify({width,item}));
      if(item.sel==='.manage'||item.sel==='.local-info'||(width>=1024&&item.sel==='#trade'))assert.ok(!item.hidden&&!item.cropped,JSON.stringify({width,item}));
    }
  }
  await act('manage','add');assert.match(await value('#adjust-detail'),/107.67/);
  await $('#adjust-amount').fill('-1');assert.ok(await $('#confirm').isDisabled());
  await $('#dialog-body [data-step-picker]').selectOption('10');
  assert.equal(await $('#quantity-tools [data-step-picker]').inputValue(),'10');
  await click('.size-tools [data-a="adjust-qty"][data-v="1000"]');await act('adjust-step','-1');
  assert.equal(await $('#adjust-amount').inputValue(),'990');await act('adjust-step','1');await click('#confirm');
  assert.equal(await value('#float'),'+440.00');assert.match(await value('#local'),/2,000 股/);
  await act('manage','fund');assert.match(await value('#adjust-detail'),/106.61/);await click('#confirm');
  await act('manage','reduce');await click('#confirm');assert.equal(await value('#float'),'+220.00');
  await act('manage','close');await click('#confirm');assert.equal(await value('#equity'),'100,008.88');
  assert.deepEqual(errors,[]);
  console.log('Browser passed: both files, 9 widths, ARG paging, search, charts, timer, orders and 100x position changes.');
}finally{await browser.close()}

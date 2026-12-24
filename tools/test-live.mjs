// End-to-end test. A separate .NET fixture connects both ends of a private test
// pipe and shares the production server implementation. The production listener
// rejects this fixture as it only accepts the X4 process. No game is launched.
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {fixture,engine} from './live-fixture.mjs';

const executable=resolve('tools/LiveTests/bin/Release/net8.0-windows/X4Markets.LiveTests.exe');
const w=fixture(),wallet=w.player.money,dir='local/live-tests/';
mkdirSync(dir,{recursive:true});
const run=(args=[])=>spawn(executable,args,{windowsHide:true,stdio:['pipe','pipe','inherit']});
const host=run();
const exited=new Promise(resolve=>host.on('exit',resolve));
const script=engine(process.argv[2]||'local/lua',w,buf=>{
  host.stdin.write(buf.toString('base64')+'\n');
},process.argv[4]);
const write=line=>host.stdin.write(line+'\n');
const tokens=[];
let origin,readKey,port,ready=false,err=null,stalled=false,pulse,web,mcp,auth;
const issues=[];
const assertOK=()=>{if(err)throw err;if(host.exitCode!==null)throw Error('Host has exited');if(issues.length)throw Error(issues.join('\n'))};
const until=async(fn,label,timeout=12000)=>{
  const end=Date.now()+timeout;
  while(Date.now()<end){
    assertOK();const result=await fn();
    if(result)return result;
    await wait(40);
  }
  throw Error('Timed out: '+label);
};
createInterface({input:host.stdout}).on('line',line=>{
  const [kind,value,key]=line.split(' ');
  if(kind==='SERVER'){port=value;origin='http://127.0.0.1:'+port;readKey=key}
  else if(kind==='READY')ready=true;
  else if(kind==='WINDOW')tokens.push(value);
  else if(kind==='PIPE')script.lines.push(value);
});
async function req(path,token=readKey,body,expected=200,source=origin){
  const headers={};
  if(token)headers.Authorization='Bearer '+token;
  if(body){headers['Content-Type']='application/json';headers.Origin=source}
  const result=await fetch(origin+path,{headers,method:body?'POST':'GET',body:body&&JSON.stringify(body)});
  const data=await result.json();
  assert.equal(result.status,expected,path+' HTTP '+result.status+' '+String(data.error||''));
  return data;
}
const state=async()=>(await req('/api/v1/status','')).status;
const at=value=>until(async()=>(await state()).state===value,'state '+value);
const snapshot=()=>req('/api/v1/snapshot');
const key=()=>w.x.$Pick;
const appWindow=()=>until(()=>tokens.shift(),'browser authorisation');
async function realtime(){
  await until(()=>ready,'test host started');
  await at('offline');
  await req('/api/v1/snapshot',readKey,undefined,503);
  write('RUNNING');await at('waiting');
  assert.equal(tokens.length,0);
  const start=performance.now();
  script.pulse(1000);
  pulse=setInterval(()=>{
    if(!stalled&&!err){
      try{script.pulse(1000+(performance.now()-start)/1000)}
      catch(e){err=e}
    }
  },25);
  script.open();
  const code=await appWindow();
  await at('running');
  const b=await snapshot();
  assert.equal(Math.fround(script.requests[0].$channel),script.requests[0].$channel);
  assert.equal(b.session,(await state()).session);
  assert.equal(b.rev,w.x.$Revision);assert.equal(b.account.nav,w.x.$NAV);
  assert.equal(b.items.length,w.book().length);assert.equal(b.items.length,198);
  assert.equal(b.selected,key());assert.equal(b.positions[0].ticket,1);
  assert.ok(!JSON.stringify(b).includes('PRIVATE-TRANSFER-MESSAGE'));
  assert.ok(!b.wallet&&!b.bank&&!b.channel);
  assert.ok(b.news.some(n=>n.id===0&&n.text.includes('历史')));
  assert.deepEqual(b.channels.map(c=>c.id),Array.from({length:11},(_,i)=>i));
  assert.deepEqual(b.channels.map(c=>c.name),["星闻总汇","实锤财经","各执一舰","舱位告急","钱包有话说","谣言粉碎舰","星门联播","造舰有财","舰闻前线","道听途赚","股海名舰"]);
  for(const {id,hint} of b.channels){
    assert.ok(hint);
    const stories=await req('/api/v1/news?feed='+id+'&limit=90');
    assert.equal(stories.feed,id);assert.deepEqual(stories.channels,b.channels);
    const expected=b.news.filter(n=>!id||(id===9?n.rumour:id===2?n.category===2&&!n.rumour:
      n.category===id||n.beat===id||id===4&&n.personal));
    assert.deepEqual(stories.news,expected.reverse());
  }
  const rumour=await req('/api/v1/news?feed=9&id='+b.selected+'&related=1&limit=1');
  assert.equal(rumour.news[0].source,'商会传闻');
  assert.equal(rumour.news[0].status,'rumour');
  await req('/api/v1/news?feed=11',readKey,undefined,400);
  await req('/api/v1/news?feed=-1',readKey,undefined,400);
  await req('/api/v1/news?feed=7','',undefined,403);
  const xen=b.items.filter(s=>s.code.startsWith('XEN-'));
  assert.deepEqual(xen.map(s=>s.code),['XEN-07','XEN-K','XEN-S','XEN-IX','XEN-CR']);
  assert.ok(xen.every(s=>s.open&&s.valid));
  const [,builder,haul,index,xenFx]=xen;
  for(const [s,reason] of [[builder,'直接'],[haul,'下游'],[index,'成分股'],[xenFx,'本币']]){
    const related=await req('/api/v1/news?id='+s.id+'&related=1');
    const row=related.news.find(n=>n.text.includes('XEN-K 自动造舰'));
    assert.equal(row?.links?.['s'+s.id],reason,s.code);
    const view=row.effects['s'+s.id];
    assert.ok([-1,0,1].includes(view.side)&&view.why.length);
    if(s===builder)assert.equal(view.side,row.event==='network_up'?1:-1);
    if(s===xenFx)assert.equal(view.side,0);
    assert.ok(related.news.every(n=>n.id>0&&n.category!==4&&!n.personal));
  }
  assert.ok(!(await req('/api/v1/news?id='+haul.id)).news.some(n=>n.id===builder.id));
  await req('/api/v1/news?related=1',readKey,undefined,400);
  await req('/api/v1/news?related=2&id=1',readKey,undefined,400);
  await req('/api/v1/portfolio','',undefined,403);
  await req('/session',code,{},403,'http://another.invalid');
  auth=(await req('/session',code,{})).token;
  await req('/session',code,{},401);
  await req('/trade/review',readKey,{op:'buy'},403);
  await req('/trade/confirm',readKey,{id:'a'},403);
  for(const op of ['deposit','withdraw','confirm','loan','issue','repay','subscribe','open','fav','guard;withdraw','levcap','license','rank']){
    await req('/trade/review',auth,{op,symbol:key(),price:w.book()[key()-1].$price,rev:b.rev},403);
  }
  const order={op:'buy',symbol:key(),rev:b.rev,price:w.book()[key()-1].$price,qty:1};
  await req('/trade/review',auth,{...order,confirmop:'withdraw'},400);
  await req('/trade/review',auth,{...order,qty:-1},400);
  await req('/trade/review',auth,{...order,qty:1.25},400);
  await req('/trade/review',auth,{...order,lev:101},400);
  await req('/trade/review',auth,{...order,price:1},409);
  await req('/trade/review',auth,order,403,'https://other.invalid');
  const pending=await req('/trade/review',auth,order);
  const response=await req('/trade/confirm',auth,{id:pending.id});
  assert.equal(response.applied,true);assert.equal(w.x.$Positions.length,2);
  await req('/trade/confirm',auth,{id:pending.id},409);
  assert.equal(w.x.$Positions.length,2);
  const view=await req('/api/v1/portfolio');
  assert.equal(view.account.maxlev,100);assert.equal(view.account.rank.tier,5);
  assert.equal(view.account.rank.name,'基金经理');assert.equal(view.account.rank.next,200);
  assert.ok(!('bank' in view.account)&&!('access'in view.account)&&!('credit'in view.account.rank));
  assert.equal(view.account.cash,w.x.$Cash);assert.equal(view.positions.length,2);
  assert.equal(view.symbols[0].id,key());
  const rev=w.x.$Revision;
  const id=b.items.find(s=>s.id!==key()&&s.kind===1&&s.valid&&s.open).id;
  const other=await req('/api/v1/instruments/'+id);
  assert.equal(other.item.id,id);assert.equal(other.rev,rev);
  assert.equal(key(),b.selected);
  assert.equal(other.item.tape.length,w.book()[id-1].$tape.length);
  const quotes=await req('/api/v1/quotes?kind=1&region=ARG&limit=4');
  assert.equal(quotes.items.length,4);
  assert.ok(quotes.items.every(s=>s.kind===1&&s.region===1&&s.regionCode==='ARG'&&s.priceScale===100&&s.priceValue===s.price/100));
  const fx=(await req('/api/v1/quotes?kind=3&limit=3')).items;
  assert.ok(fx.length&&fx.every(s=>s.priceScale===10000&&s.priceValue===s.price/10000));
  assert.ok(Math.abs(other.quote.changePct-100*other.item.delta/(other.item.price-other.item.delta))<0.000051);
  await req('/api/v1/bars/'+id+'?minutes=2',readKey,undefined,400);
  await req('/api/v1/instruments/88888',readKey,undefined,404);
  for(const span of [1,3,6,15,30]){
    const result=await req('/api/v1/bars/'+id+'?minutes='+span);
    assert.ok(result.bars.length>0);
    assert.equal(result.bars.at(-1).c,w.book()[id-1].$price);
  }
  script.seta(true);await at('seta');
  script.paused(true);await at('paused');
  assert.equal((await state()).canTrade,false);
  await req('/trade/review',auth,order,409);
  assert.equal((await snapshot()).rev,rev);
  script.paused(false);script.seta(false);await at('running');
  script.run('desk.reviewSent=true');
  await until(async()=>(await state()).busy,'native confirmation in flight');
  await req('/trade/review',auth,{...order,rev},409);
  script.run('desk.reviewSent=false;desk.data.pending=nil');
  await until(async()=>(await state()).canTrade,'no native review');
  const blocked=await req('/trade/review',auth,{...order,rev});
  w.request('deposit',{$amount:200000});script.changed();
  await until(async()=>(await state()).busy,'native review pending');
  await req('/trade/confirm',auth,{id:blocked.id},409);
  assert.equal(w.x.$Pending,'deposit');assert.equal(w.player.money,wallet);
  w.cmd('dismiss');script.changed();
  await until(async()=>(await state()).rev===w.x.$Revision,'dismissed');
  // Simulate fields that X4 omitted at the MD-to-Lua boundary in 1.12.
  // Do not mutate the underlying positions or the book that recovers later.
  script.run(`
    realRead=GetNPCBlackboard
    function GetNPCBlackboard(...)
      local payload=realRead(...)
      local leg=payload["$items"][${key()}]
      leg["$price"]=nil
      if leg["$tape"] and leg["$tape"][1] then leg["$tape"][1]["$c"]=nil end
      return payload
    end`);
  w.cmd('open');script.changed();
  await until(async()=>(await state()).rev===w.x.$Revision,'incomplete print');
  const pausedQuote=await req('/api/v1/instruments/'+key());
  assert.ok(pausedQuote.quote.unpriced&&!pausedQuote.quote.valid&&!pausedQuote.quote.open);
  assert.equal(pausedQuote.quote.priceValue,null);assert.equal(pausedQuote.quote.changePct,null);
  assert.ok(pausedQuote.item.tape.every(t=>t.c>0));
  assert.equal(pausedQuote.item.tape.length,w.book()[key()-1].$tape.length-1);
  assert.equal((await req('/api/v1/instruments/'+id)).item.price,w.book()[id-1].$price);
  await req('/trade/review',auth,{...order,rev:w.x.$Revision,price:0},400);
  script.run('GetNPCBlackboard=realRead;realRead=nil');
  w.cmd('open');script.changed();
  await until(async()=>(await state()).rev===w.x.$Revision,'quotes restored');
  assert.equal((await req('/api/v1/instruments/'+key())).item.price,w.book()[key()-1].$price);
  const ch=script.requests[0].$channel;
  const before=script.requests.length;
  script.lines.push('ORDER|'+ch+'|1|deposit|5|1|2|1|2|0|0|0|3|0|1001000',
    'ORDER|'+ch+'|1|buy|6|'+w.x.$Revision+'|2|1|2|0|0|0|0|0|1');
  await until(()=>!script.lines.length,'malformed or expired packet');
  assert.ok(!script.requests.slice(before).some(ev=>['buy','deposit'].includes(ev.$cmd)));
  console.log('Live server passed · real Windows message pipe, 198 listings, related news, original Lua + MD, two client views, loan/wallet isolation, replay and pause locks.');
}
async function analyze(){
  mcp=run(['mcp',port]);
  const replies=new Map();
  const post=data=>mcp.stdin.write(JSON.stringify(data)+'\n');
  createInterface({input:mcp.stdout}).on('line',str=>{
    try{const msg=JSON.parse(str);replies.set(msg.id,msg)}catch(e){err=e}
  });
  let index=0;
  const rpc=(method,params={})=>{
    const id=++index;post({jsonrpc:'2.0',id,method,params});
    return until(()=>replies.get(id),method);
  };
  const hello=await rpc('initialize',{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'test',version:'1'}});
  assert.equal(hello.result.serverInfo.name,'x4-markets');
  post({jsonrpc:'2.0',method:'notifications/initialized'});
  const tools=(await rpc('tools/list')).result.tools;
  const {session}=await state();
  assert.equal(tools.length,7);
  for(const t of tools){
    assert.equal(t.annotations.readOnlyHint,true);
    const args=t.name==='get_bars'||t.name==='get_instrument'?{id:key()}:t.name==='list_quotes'?{q:'ARG',limit:2}:{};
    const result=await rpc('tools/call',{name:t.name,arguments:args});
    assert.equal(result.result.isError,false,t.name);
    const data=JSON.parse(result.result.content[0].text);
    if(t.name==='game_status')assert.equal(data.status.state,'running');
    else {assert.equal(data.rev,w.x.$Revision);assert.equal(data.session,session)}
    if(t.name==='get_portfolio'){
      assert.equal(data.positions.length,w.x.$Positions.length);
      assert.equal(data.account.maxlev,100);assert.equal(data.account.rank.tier,5);
    }
  }
  assert.ok((await rpc('tools/call',{name:'place_order',arguments:{}})).error);
  const ship=w.book().find(s=>s.$code==='XEN-IX');
  const linked=await rpc('tools/call',{name:'get_news',arguments:{id:ship.$id,related:1,limit:90}});
  assert.ok(JSON.parse(linked.result.content[0].text).news.some(n=>n.links?.['s'+ship.$id]==='成分股'));
  const filtered=await rpc('tools/call',{name:'get_news',arguments:{feed:7,limit:90}});
  const topic=JSON.parse(filtered.result.content[0].text);
  assert.equal(topic.channels[7].name,'造舰有财');
  assert.ok(topic.news.every(n=>n.beat===7));
  assert.ok((await rpc('tools/call',{name:'get_news',arguments:{feed:11}})).error);
  assert.ok((await rpc('tools/call',{name:'get_bars',arguments:{id:3,url:'ignored'}})).error);
  assert.ok((await rpc('tools/call',{name:'game_status',arguments:{op:'sell'}})).error);
  assert.ok((await rpc('tools/call',{name:'get_bars',arguments:{id:'not-a-number'}})).error);
  mcp.stdin.end();console.log('MCP stdio passed · initialization, all 7 read tools, unlisted routes and malformed arguments rejected.');
}
async function website(browserPrefix){
  const {chromium}=createRequire(resolve(browserPrefix,'package.json'))('playwright-core');
  web=await chromium.launch({channel:'chrome',headless:true});
  const page=await web.newPage({viewport:{width:1536,height:930},locale:'zh-CN'});
  page.setDefaultTimeout(6500);
  page.on('pageerror',e=>issues.push(e.message));
  page.on('console',m=>{if(m.type()==='error'&&!/Failed to load resource.*(403|409|503)/.test(m.text()))issues.push(m.text().slice(0,240))});
  page.on('request',req=>{if(!req.url().startsWith(origin+'/'))issues.push('Unexpected browser network request')});
  const click=sel=>page.locator(sel).first().click();
  const text=sel=>page.locator(sel).first().innerText();
  const shot=label=>page.screenshot({path:dir+label+'.png'});
  const selectTab=k=>click('#tabs [data-tab="'+k+'"]');
  const checkAmount=async()=>until(async()=>(await text('#cash')).replaceAll(',','')===(w.x.$Cash/100).toFixed(2),'browser cash equals MD');
  const confirm=async(sel)=>{
    const before=w.x.$Revision;
    await click(sel);
    await page.waitForSelector('#confirm');
    await click('#confirm');
    await until(()=>w.x.$Revision>before,'web '+sel+' revision');
    await page.waitForSelector('#modal',{state:'hidden'});
    await checkAmount();
    await until(async()=>!((await text('#footStatus')).includes('等待')),'web receipt');
    await click('#toast button');
    assertOK();
  };
  try{
    await page.goto(origin+'/');
    await page.getByText('请从游戏中打开交易台').waitFor();
    assert.ok((await text('#assistantState')).includes('已连接'));
    assert.equal(await text('#gameState'),'已检测');
    assert.equal(await text('#accessState'),'未授权');
    await click('#lobby [data-act="help"]');
    assert.ok((await text('#modal')).includes('主菜单 → 设置 → 扩展'));
    await click('[data-act="back"]');
    await shot('unpaired');
    script.open();
    const pair=await appWindow();
    await req('/trade/review',auth,{},403);
    await page.goto(origin+'/#pair='+pair);
    await page.waitForSelector('#desk');
    assert.equal(page.url(),origin+'/');
    await checkAmount();
    await page.waitForFunction(()=>document.querySelector('#ohlc').textContent.length>6);
    await wait(300);await shot('full');
    await click('[data-period="3"]');await click('#periods [data-period="6"]');
    await page.hover('canvas',{position:{x:126,y:80}});
    assert.ok((await text('#ohlc')).includes('开'));
    await click('#leadNews');
    assert.ok((await text('#history')).includes('直接'));
    assert.doesNotMatch(await text('#history'),/历史快讯缺少标的编号|XEN-K 自动造舰/);
    assert.equal(await text('[data-channel="9"]'),'道听途赚');
    assert.equal(await text('[data-channel="10"]'),'股海名舰');
    await click('[data-channel="2"]');assert.doesNotMatch(await text('#history'),/商会传闻/);
    await click('[data-channel="9"]');assert.ok((await text('#history')).includes('商会传闻'));
    assert.ok(await page.locator('#history .story .impact').count());
    assert.equal(await text('#history .story .status'),'传闻');
    await shot('news');
    await click('#history [data-scope="all"]');
    assert.equal(await page.locator('#history .story .impact').count(),0);
    assert.ok((await text('#history')).includes('历史快讯缺少标的编号'));
    await click('#facts [data-tab="4"]');
    const profile=await text('#history');
    for(const label of ['上市地','主营','属地与站主','报价依据','上游原料','下游客户'])assert.ok(profile.includes(label),label);
    assert.doesNotMatch(profile,/undefined|NaN/);
    await shot('company');
    await selectTab(0);
    await click('#next');assert.ok((await text('#pages')).startsWith('2 /'));
    await click('#prev');await page.selectOption('#region','1');
    assert.equal(await page.locator('#list .asset').count()>0,true);
    await page.fill('#search','ARG');await page.fill('#search','');
    await page.selectOption('#region','');
    const original=w.x.$Pick;
    await page.fill('#search','XEN');
    assert.equal(await page.locator('#list .asset').count(),3);
    const haul=w.book().find(s=>s.$code==='XEN-S');
    await click('#list [data-symbol="'+haul.$id+'"]');
    await page.waitForFunction(()=>document.querySelector('#ohlc').textContent.length>6);
    await wait(180);
    await click('#leadNews');
    assert.match(await text('#history'),/下游/);assert.match(await text('#history'),/XEN-K 自动造舰/);
    await shot('related-xen');
    await selectTab(4);await until(async()=>(await text('#history')).includes('矿石 820/1000'),'machine network');
    assert.doesNotMatch(await text('#history'),/undefined|NaN|工厂报价/);
    await shot('xen-profile');
    await selectTab(0);
    await page.fill('#search','');
    const next=w.book().find(s=>s.$kind===1&&s.$active&&s.$id!==original&&s.$valid);
    await page.fill('#search',next.$code);
    await click('[data-symbol="'+next.$id+'"]');
    await page.waitForFunction(()=>document.querySelector('#ohlc').textContent.length>6);
    assert.equal(w.x.$Pick,original);
    await selectTab(4);
    await until(async()=>(await text('#history')).includes('上游原料'),'second company profile');
    assert.ok((await text('#history')).includes(next.$code));
    await selectTab(0);
    await page.fill('#search','');
    await click('[data-position="1"]');
    await click('[data-period="1"]');
    await click('[data-contract="1"]');await click('[data-side="-1"]');await click('[data-lev="20"]');
    assert.equal(await page.getAttribute('#leverage','max'),'100');
    assert.match(await text('#leverageNote'),/Lv.5 基金经理/);
    assert.equal(await page.locator('[data-lev="1000"]').isVisible(),false);
    for(const n of [10,100,1000]){
      await click('#quantityTools [data-size="'+n+'"]');
      assert.equal(await page.inputValue('#quantity'),String(n));
    }
    await page.selectOption('#quantityStep','10');
    await click('[data-step="1"]');assert.equal(await page.inputValue('#quantity'),'1010');
    await click('[data-step="-1"]');assert.equal(await page.inputValue('#quantity'),'1000');
    await page.fill('#quantity','7');await click('[data-step="1"]');assert.equal(await page.inputValue('#quantity'),'17');
    await shot('quick-order');
    await page.fill('#quantity','12');await page.selectOption('#method','down');
    await page.fill('#price','21.23');await page.check('#auto');await page.fill('#cap','300');
    await confirm('#submit');
    const leg=w.book()[original-1];assert.equal(leg.$order,-2);assert.equal(leg.$orderlev,20);
    assert.equal(leg.$trigger,-1);assert.equal(leg.$size,12);assert.equal(leg.$ordercap,30000);
    await selectTab(1);await confirm('[data-cancel]');
    assert.equal(leg.$order,0);
    await page.selectOption('#method','market');await confirm('#submit');
    // The initial 100 long units must be offset before any short opens.
    assert.equal(w.x.$Positions.find(q=>q.$ticket===1).$qty,88);
    await page.fill('#quantity','100');await confirm('#submit');
    assert.ok(!w.x.$Positions.some(q=>q.$ticket===1));
    const p=w.x.$Positions.at(-1);
    assert.equal(p.$qty,12);assert.equal(p.$side,-1);assert.equal(p.$autoCap,30000);
    await page.fill('#quantity','12');
    await selectTab(0);await click('[data-position="'+p.$ticket+'"]');
    await click('[data-manage="increase"]');
    assert.equal(await page.inputValue('#adjustStep'),'10');
    await click('[data-input="adjust"][data-size="100"]');await click('[data-input="adjust"][data-step="-1"]');
    assert.equal(await page.inputValue('#adjust'),'90');assert.equal(await page.inputValue('#quantity'),'12');
    await page.selectOption('#adjustStep','1');assert.equal(await page.inputValue('#quantityStep'),'1');
    await page.fill('#adjust','1');await click('[data-input="adjust"][data-step="1"]');await confirm('[data-policy="increase"]');
    assert.equal(p.$qty,14);
    await click('[data-manage="reduce"]');await click('[data-input="adjust"][data-size="10"]');
    await confirm('[data-policy="reduce"]');assert.equal(p.$qty,4);
    await click('[data-manage="policy"]');await page.fill('#autoLimit','450');await confirm('[data-policy="autofund"]');
    assert.equal(p.$autoCap,45000);
    await click('[data-manage="policy"]');await page.fill('#exitPrice','88.80');await confirm('[data-policy="atexit"]');
    assert.equal(p.$exitPrice,8880);assert.equal(p.$exitWhen,1);
    await click('[data-manage="fund"]');await page.fill('#adjust','123.45');await confirm('[data-policy="fund"]');
    assert.equal(p.$extra,12345);
    await confirm('[data-manage="close"]');
    assert.ok(!w.x.$Positions.includes(p));
    // Simulate a low-rank account, then a max-rank account. Only the MD sets permissions.
    Object.assign(w.x.$Access,{$tier:1,$xp:0});w.cmd('open');script.changed();
    await until(async()=>await page.getAttribute('#leverage','max')==='5','ceiling lowered');
    assert.ok(await page.locator('[data-lev="10"]').isHidden());
    assert.equal(await page.inputValue('#leverage'),'5');
    Object.assign(w.x.$Access,{$tier:8,$xp:24000});w.cmd('open');script.changed();
    await until(async()=>await page.getAttribute('#leverage','max')==='1000','ceiling raised');
    await click('[data-lev="1000"]');await click('#quantityTools [data-size="100"]');
    await page.uncheck('#auto');assert.match(await text('#risk'),/0\.075%/);
    await confirm('#submit');const high=w.x.$Positions.at(-1);assert.equal(high.$lev,1000);
    await selectTab(0);await click('[data-position="'+high.$ticket+'"]');
    Object.assign(w.x.$Access,{$tier:5,$xp:2160});w.cmd('open');script.changed();
    await until(async()=>await page.locator('[data-manage="increase"]').isDisabled(),'over-limit additions blocked');
    assert.ok(await page.locator('[data-manage="close"]').isEnabled());
    await confirm('[data-manage="close"]');assert.ok(!w.x.$Positions.includes(high));
    await click('[data-contract="0"]');await click('[data-side="1"]');
    await click('#sellSide');await click('[data-size="100"]');assert.equal(await page.inputValue('#quantity'),'100');
    await click('#buySide');
    await page.fill('#quantity','15');await click('#submit');await page.waitForSelector('#confirm');
    const count=w.x.$Positions.length;
    w.step();script.changed();
    await page.waitForSelector('#modal',{state:'hidden'});assert.equal(w.x.$Positions.length,count);
    await click('#toast button');
    script.paused(true);await page.getByText('游戏暂停',{exact:true}).waitFor();
    assert.ok(await page.locator('#submit').isDisabled());
    await shot('paused');script.paused(false);
    await page.getByText('游戏运行中',{exact:true}).waitFor();
    await click('[data-type="3"]');await click('#list .asset');
    await until(async()=>/\.\d{4}/.test(await text('.latest strong')),'four decimals on forex');
    assert.equal(await text('#quantityTools [data-size="100"]'),'100手');
    await click('[data-type="4"]');await click('#list .asset');
    assert.ok(await page.locator('[data-contract="0"]').isDisabled());
    await click('[data-type="1"]');await click('[data-position="'+w.x.$Positions.find(q=>q.$side===0).$ticket+'"]');
    await click('[data-act="api"]');assert.ok((await text('#modal')).includes('--mcp'));
    await click('[data-act="back"]');await click('[data-act="colors"]');await click('#toast button');
    for(const [width,height] of [[1920,1080],[1366,768],[1270,720],[1024,768],[840,850],[620,720],[390,844]]){
      await page.setViewportSize({width,height});await wait(100);
      const views=width<=960?['list','chart','trade','ledger']:['wide'];
      for(const view of views){
        if(view!=='wide')await click('[data-screen="'+view+'"]');
        const over=await page.evaluate(()=>[...document.querySelectorAll('header,main,.market,.chart,.order,.ledger,.ticker,.number,.metrics')].filter(el=>
          el.clientWidth&&el.scrollWidth>el.clientWidth+2).map(el=>el.id||el.className||el.tagName));
        assert.deepEqual(over,[],width+' '+view+' overflow '+over);
        if([1920,1366,1024,390].includes(width))await shot('view-'+width+'-'+view);
      }
    }
    await page.reload();await page.waitForSelector('#desk');await checkAmount();
    script.open();const replacement=await appWindow();await page.waitForSelector('#lobby');
    assert.equal(await page.locator('#list .asset').count(),0);
    await page.goto(origin+'/#pair='+replacement);await page.waitForSelector('#desk');
    await checkAmount();assert.equal(page.url(),origin+'/');
    assertOK();
    console.log('Live Chrome passed · scoped authorization, search, charts, orders, edits, collateral, exit, invalidation, pause, reset and 7 additional viewports.');
  }catch(e){
    await shot('failed');
    console.error((await page.locator('body').innerText()).slice(-550));assertOK();throw e;
  }
}
async function disconnect(){
  stalled=true;await at('stale');
  await req('/api/v1/snapshot',readKey,undefined,503);
  stalled=false;await at('running');
  w.runCue('WebReload',{});
  script.run('signals.X4M_Live_End("X4M_Live_End",0);assert(not desk.live.active)');
  await at('waiting');
  await req('/api/v1/snapshot',readKey,undefined,503);
  const page=web?.contexts()[0].pages()[0];
  if(page){
    await page.waitForSelector('#guardHint');
    assert.equal(await page.locator('#gameState').textContent(),'已检测');
    assert.equal(await page.locator('#accessState').textContent(),'未授权');
    assert.equal(await page.locator('#list .asset').count(),0);
    await page.setViewportSize({width:1366,height:768});
    await page.screenshot({path:dir+'waiting.png'});
    await page.setViewportSize({width:390,height:844});
    assert.ok(await page.evaluate(()=>document.querySelector('#lobby').scrollWidth<=innerWidth));
    await page.screenshot({path:dir+'waiting-mobile.png'});
  }
  write('EXIT');await at('offline');
  if(page){
    await page.waitForSelector('#guardHint',{state:'hidden'});
    assert.equal(await page.locator('#gameState').textContent(),'未启动');
  }
  assert.equal(w.player.money,wallet);assert.deepEqual(w.world.transfers,[-10000000]);
  assertOK();
  console.log('Disconnected safely · stale heartbeat, save reload, game exit, no access to cached data and no wallet changes.');
}
try{
  await realtime();
  await analyze();
  if(process.argv[3]&&process.argv[3]!=='-')await website(process.argv[3]);
  await disconnect();
} catch(e){
  if(err)throw err;
  throw e;
}finally{
  clearInterval(pulse);
  if(mcp&&!mcp.stdin.writableEnded)mcp.stdin.end();
  if(web)await web.close();
  if(host.exitCode===null)host.stdin.end('QUIT\n');
  const result=await exited;
  script.dispose();
  if(result!==0)console.error('Live test process exit code',result);
}

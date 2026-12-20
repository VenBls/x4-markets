'use strict';
const $=s=>document.getElementById(s), $$=s=>Array.from(document.querySelectorAll(s));
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const html=(id,code)=>{const node=$(id);if(node.innerHTML!==code)node.innerHTML=code};
function text(id,value){$(id).textContent=value}
const on=(id,fn)=>$(id).addEventListener('click',fn);
const choose=(id,fn)=>$(id).addEventListener('change',fn);
const param=(id,data,v)=>{html(id,data.map(([n,title])=>'<option value="'+esc(n)+'">'+esc(title)+'</option>').join(''));if(v!=null)$(id).value=v};
const show=(id,ok)=>$(id).hidden=!ok;
const num=(n,d=0)=>Number.isFinite(n)?n.toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d}):'—';
const cash=n=>num(n/100,2),time=n=>'T'+(n<0?'−':'+')+String(Math.abs(n)).padStart(2,'0');
const pct=(n,d=2)=>Number.isFinite(n)?((n>0?'+':'')+num(n,d)+'%'):'—',ratio=n=>n>=0?num(n*100,0)+'%':'—';
const tone=v=>v>.0005?'up':v<-.0005?'down':'soft',ink=v=>'<span class="'+tone(v)+'">'+pct(v)+'</span>';
const bound=(n,min,max)=>Math.max(min,Math.min(n,max));
const region=cc=>b.countries.find(z=>z.code===cc),good=id=>b.materials[id]?.name||id||'—';
const find=(obj,id)=>typeof id==='number'?obj?.prices[id-1]:obj?.prices.find(p=>p.origin===id||p.code===id);
const type=['','股票','指数','外汇','期货'];
const effect=p=>100*(p.px/p.base-1);
const tick=p=>100*((p.px/(p.px-p.change||p.px))-1);
const day=p=>100*(p.px/(p.ref||find(frames[0],p.id)?.px||p.px)-1);
const quote=(p,n=p.px)=>p.type===3?num(n/10000,4):cash(n);
const tv=p=>p.type===2?'点':p.type===3?(p.code.endsWith('-CR')?'Cr / 单位':'比价'):'Cr';
const status=p=>p.band>0?'涨停':p.band<0?'跌停':!p.valid?(p.id===10?'待上市':'暂停'):p.active?'交易中':reg(p.cc)?.halt?'熔断':'休市';
const market=p=>region(p.cc)?.venue||({2:'星海指数中心',3:'星际汇市',4:'星海期货所'}[p.type]||p.cc);
const drivers={bid:'产品报价',inventory:'库存变化',fleet:'造舰需求',run:'开工变化',construction:'建站需求',front:'战区暴露',diplomacy:'外交与贸易',energy:'用电成本',competition:'玩家竞争',operations:'用工仓储',attack:'舰队与受袭',flag:'属地变化',hq:'总部受损',input:'上游原料',clients:'下游订单',mood:'市场广度',peers:'同业相对价',war:'战事预期差',yard:'船厂缺料',freight:'运输战损',news:'消息溢价',value:'价值资金',trend:'趋势资金',maker:'做市缓冲',fair:'估值距离'};
let draft,scenario,frames=[],at=-7,desired=12,focus=1,worker,renderPending=false,pending=false,playing=false,timer,mode='line',baseLine=true,fairLine=true,avg=false;
Object.assign(drivers,{network:'运营规模',territory:'XEN 扩张',supply:'矿硅补给'});
let tab='board',kind='focus',country='',page=1,sort='focus',asc=false,topic='related',siteKey='',completed=false,alertHandle,drawnWire='';
// The worker replays all actions against the recorded public timeline with
// the same MD account logic as the game. Seeking never duplicates an action.
let tickets=[],statements=[],waiting=false,quantity=100,leverage=5,requestedAt=null,qtyStep=1;
let trialMode=0,trialTarget='',trialCap=0;
const fresh=()=>({cash:1e7,nav:1e7,float:0,open:0,positions:[],fills:[],queued:[],credit:5e6,grade:'AAA',frozen:0,last:''});
const statement=()=>statements[at+7]||fresh();
const signedMoney=v=>'<span class="'+tone(v)+'">'+(v>0?'+':'')+cash(v)+'</span>';
const sideName=s=>s===0?'现货':s>0?'多':'空';
function resetPractice(){trialMode=0;trialTarget='';trialCap=0;tickets=[];statements=[];waiting=false;requestedAt=null}
function receive(result){
  statements=result;waiting=false;
  const state=statements[requestedAt+7];
  if(state&&state.last)note(state.last,3500);
  requestedAt=null;refresh();
}
const pxFactor=p=>p.type===3?10000:100;
const rounded=(n,scale)=>Math.round(n*scale);
const testPrice=(n,p)=>Number.isFinite(+n)&&n>0&&rounded(n,pxFactor(p))>=1&&rounded(n,pxFactor(p))<=1e7&&Math.abs(rounded(n,pxFactor(p))-n*pxFactor(p))<.000001;
const capLabel=(n)=>n>0?'追保上限 '+cash(n)+' Cr':'不自动追保';
function submitMove(action,ticket,stock){
  if(waiting||!completed)return;
  pause();
  if(action==='reset'){
    resetPractice();refresh();note('本次试单已清空');return;
  }
  if(action==='undo'){
    if(!tickets.length)return;tickets.pop();
  }else{
    const position=ticket?statement().positions.find(p=>p.$ticket===ticket):null;
    if(ticket&&!position)return;
    const id=position?.$symbol||stock||focus,p=find(now(),id);
    const conditional=['bid','ask','limitlong','limitshort'].includes(action);
    const contract=['long','short','limitlong','limitshort'].includes(action);
    const trigger=action==='atexit'?+$('exitDir-'+ticket).value:conditional?trialMode:0;
    const goal=action==='atexit'?$('exitPrice-'+ticket).value:trialTarget;
    if(trigger&&!testPrice(goal,p)){note('请按当前报价精度输入有效的触发价');return}
    const limit=trigger?rounded(goal,pxFactor(p)):0;
    const cap=action==='autofund'?$('extra-'+ticket).value:contract?trialCap:0;
    if(!Number.isFinite(+cap)||cap<0||cap>10000000||Math.abs(rounded(cap,100)-cap*100)>.000001||
        (action==='autofund'&&rounded(cap,100)<=(position.$autoUsed||0))){note('上限须超过已用金额，最多 1,000 万 Cr，保留两位小数');return}
    const autocap=rounded(cap,100);
    if(tickets.length>=150){note('请撤销试单或清空后继续');return}
    const n=+quantity,l=+leverage;
    const useQty=['long','short','buy','increase','reduce','fund','bid','ask','limitlong','limitshort'].includes(action);
    if(useQty&&(!Number.isInteger(n)||n<1||n>1000000)){note('数量必须是 1 到 1,000,000 的整数');return}
    if(!Number.isInteger(l)||l<2||l>100){note('杠杆为 2 到 100 的整数');return}
    if(tickets.some(o=>o.t>at)&&!window.confirm('在较早时刻试单将移除时间轴后面的试单，保留已发生的交易。继续吗？'))return;
    tickets=tickets.filter(o=>o.t<=at);
    tickets.push({t:at,op:action,id,ticket,trigger,limit,autocap,qty:useQty?n:1,lev:l,amount:action==='fund'?n*100:0});
    requestedAt=at;
  }
  if(!tickets.length){resetPractice();refresh();return}
  waiting=true;worker.postMessage({orders:tickets});refresh();
}
function estimate(){
  const p=current(),target=$('estimate');if(!p||!target)return;
  const v=(trialMode?rounded(trialTarget,pxFactor(p)):p.px)*quantity,m=Math.ceil(v/leverage),fee=Math.ceil(v/1000);
  target.textContent=quantity>=1&&quantity<=1e6&&Number.isInteger(+quantity)&&leverage>=2&&leverage<=100&&Number.isInteger(+leverage)?
    (trialMode?'按触发价预估 ':'金额 ')+cash(v)+'　保证金 '+cash(m)+'　开仓费 '+cash(fee)+' Cr'+(p.type===3?'　每手 100 单位':''):'输入整数数量和 2–100 倍杠杆';
}
function protectionCard(pos,a,btn){
  const t=pos.$ticket,spent=pos.$autoUsed||0,cap=pos.$autoCap||0,dir=pos.$exitWhen||pos.$side;
  const exit=pos.$exitWhen?(pos.$exitWhen===1?'涨至 ':'跌至 ')+quote(a,pos.$exitPrice)+' 平仓':'未设到价平仓';
  return '<details class="riskform"><summary>自动管理　'+capLabel(cap)+' · 已追 '+cash(spent)+'　'+exit+'</summary>'+
    '<div class="operations"><label>累计上限 <input id="extra-'+t+'" type="number" min=".01" step=".01" value="'+(cap||Math.min(1e9,spent+1e5))/100+'"/> Cr</label>'+
    btn('autofund','设置追保',t)+btn('stopfund','关闭追保',t,!cap)+'</div>'+
    '<div class="operations"><select aria-label="到价平仓方向" id="exitDir-'+t+'"><option value="1" '+(dir===1?'selected':'')+'>涨至平仓</option><option value="-1" '+(dir===-1?'selected':'')+'>跌至平仓</option></select>'+
    '<input aria-label="平仓价" type="number" id="exitPrice-'+t+'" step="'+1/pxFactor(a)+'" value="'+(pos.$exitPrice||Math.round(a.px*(1+dir*.03)))/pxFactor(a)+'"/>'+
    btn('atexit','设置平仓',t)+btn('noexit','撤销平仓',t,!pos.$exitWhen)+'</div>'+
    '<div class="note">合约权益降到基础保证金的一半时尝试补足。累计上限不因减仓或关闭而重置。止盈损、到价平仓与强平可能抢先触发。</div></details>';
}
function orderSheet(p){
  const s=statement(),busy=waiting||!completed;
  const btn=(op,title,ticket=0,off=false,extra='')=>'<button data-order="'+op+'" data-ticket="'+ticket+'" class="'+extra+'" '+(busy||off?'disabled':'')+'>'+title+'</button>';
  const legs=s.positions.map(pos=>{
    const t=pos.$ticket,a=find(now(),pos.$symbol);
    const halted=!a.active,locked=a.band>0&&pos.$side>=0||a.band<0&&pos.$side<0;
    return '<div class="trialleg"><div class="rowline"><button class="link" data-id="'+a.id+'">#'+t+' '+esc(a.code)+'　'+sideName(pos.$side)+' '+pos.$lev+'×　'+num(pos.$qty)+' '+unit(a)+' ↗</button><b>浮盈 '+signedMoney(pos.$pnl)+'</b></div>'+
    '<div class="detailNote">均价 '+quote(a,pos.$entry)+'　现价 '+quote(a)+'　强平 '+(pos.$side?quote(a,pos.$liq):'—')+'　占用 '+cash(pos.$margin)+' Cr</div>'+
    '<div class="operations">'+btn('increase','补仓',t,halted||locked)+btn('reduce','减仓',t,halted)+
    (pos.$side?btn('fund','追加保证金',t)+btn('guard',pos.$guard?'关闭止盈损':'止盈损',t):'')+btn('close','全部平仓',t,halted,'cut')+'</div>'+(pos.$side?protectionCard(pos,a,btn):'')+'</div>';
  }).join('');
  const parked=s.queued.map(o=>{
    const a=find(now(),o.id),title=({'1':'买入','-1':'卖出','2':'做多','-2':'做空'})[o.dir];
    return '<div class="trialleg rowline"><button data-id="'+o.id+'" class="link">'+esc(a.code)+' ↗</button><span>'+title+' '+num(o.qty)+' '+unit(a)+' · '+o.lev+'×　'+(o.when===1?'≥ ':'≤ ')+quote(a,o.px)+'</span><button data-order="cancel" data-stock="'+o.id+'" '+(busy?'disabled':'')+'>撤单</button></div>';
  }).join('');
  const placed=s.queued.some(o=>o.id===p.id);
  const disabled=trialMode?placed||!p.valid:!p.active;
  const held=s.positions.some(q=>q.$symbol===p.id&&q.$side===0);
  const log=s.fills.slice(-6).reverse().map(tx=>'<div><span>'+time(tx.t)+'</span>　'+esc(tx.$text)+'</div>').join('');
  return '<div class="trialnav rowline"><b>推演账户 · 10 万 Cr</b><div>'+btn('undo','撤销上笔',0,!tickets.length)+btn('reset','清空',0,!tickets.length)+'</div></div>'+
    kpis([['账户净值',cash(s.nav)],['可用 Cr',cash(s.cash)],['持仓浮盈',signedMoney(s.float)],['累计净损益',signedMoney(s.nav-1e7)]])+
    '<div class="ticket"><b>'+esc(p.code)+'　'+quote(p)+'　'+status(p)+'</b>'+
    '<div class="operations"><select id="tradeWhen" aria-label="成交条件"><option value="0" '+(!trialMode?'selected':'')+'>市价成交</option><option value="1" '+(trialMode===1?'selected':'')+'>涨至 ≥</option><option value="-1" '+(trialMode===-1?'selected':'')+'>跌至 ≤</option></select>'+
    (trialMode?'<label>触发价 <input type="number" id="tradeAt" value="'+esc(trialTarget)+'" step="'+1/pxFactor(p)+'"/></label>':'')+
    '<label title="仅供多空合约，0 表示关闭。每笔独立累计。">自动追保上限 <input type="number" min="0" step=".01" id="tradeCap" value="'+esc(trialCap)+'"/> Cr</label></div>'+
    '<div class="operations"><button data-qty-step="-1" aria-label="减少数量">−</button><label>数量 <input aria-label="试单数量" type="number" min="1" max="1000000" step="1" id="tradeQty" value="'+esc(quantity)+'"/> '+unit(p)+'</label><button data-qty-step="1" aria-label="增加数量">+</button>'+
    [10,100,1000].map(n=>'<button data-size="'+n+'">'+n.toLocaleString('en-US')+unit(p)+'</button>').join('')+
    '<select aria-label="数量步长" id="tradeStep">'+[1,10,100,1000].map(n=>'<option value="'+n+'"'+(n===qtyStep?' selected':'')+'>步长 '+n+'</option>').join('')+'</select></div>'+
    '<div class="operations"><label>练习杠杆 <input aria-label="试单杠杆" type="number" min="2" max="100" step="1" id="tradeLev" value="'+esc(leverage)+'"/> ×</label>'+
    (p.type!==4?btn(trialMode?'bid':'buy',trialMode?'条件买入':'现货买入',0,disabled||!trialMode&&p.band>0):'')+
    (trialMode&&held?btn('ask','条件卖出',0,disabled):'')+
    btn(trialMode?'limitlong':'long',trialMode?'条件做多':'做多',0,disabled||!trialMode&&p.band>0,'long')+
    btn(trialMode?'limitshort':'short',trialMode?'条件做空':'做空',0,disabled||!trialMode&&p.band<0,'short')+'</div>'+
    '<div class="note" id="estimate"></div></div>'+
    '<div class="trialmsg">'+esc(busy?(waiting?'正在结算…':'推演完成后可试单…'):s.last||(!p.active?'当前暂停交易，可回到较早时刻开仓。':p.band?'封板方向不能继续开仓，反向交易及平仓仍可进行。':'点击立即模拟成交。播放或拖动时间轴查看仓位变化。'))+'</div>'+
    parked+legs+expl('委托冻结 '+cash(s.frozen)+' Cr　模拟信用 '+s.grade+'　当前授信 '+cash(s.credit)+' Cr。追保上限填 0 表示关闭，仅适用于合约。')+(log?'<div class="triallog">'+log+'</div>':'')+
    expl('仅用于本次推演，刷新或重算将清空试单。条件单从下个有效报价开始检查，每个标的限一张。补仓、减仓使用上方数量，追保将该数字按 Cr 计。止盈损按 +5% / −3% 价格变动触发。每次成交收取 0.1%，熔断及休市期间不能平仓。');
}
function unit(p){return p.type===1?'股':p.type===3?'手':'份'}
on('sheet',e=>{const el=e.target.closest('[data-order]');if(el)submitMove(el.dataset.order,+el.dataset.ticket||0,+el.dataset.stock||0)});
$('sheet').addEventListener('focusin',e=>{if(e.target.matches('input,select,summary'))pause()});
$('sheet').addEventListener('change',e=>{
  if(e.target.id==='tradeStep')qtyStep=+e.target.value;
  if(e.target.id==='tradeWhen'){
    trialMode=+e.target.value;
    const p=current();trialTarget=Math.max(1,Math.round(p.px*(1+.01*trialMode)))/pxFactor(p);
    renderSheet();
  }
});
$('sheet').addEventListener('input',e=>{
  if(e.target.id==='tradeQty')quantity=e.target.value;
  if(e.target.id==='tradeLev')leverage=e.target.value;
  if(e.target.id==='tradeAt')trialTarget=e.target.value;
  if(e.target.id==='tradeCap')trialCap=e.target.value;
  if(e.target.matches('#tradeQty,#tradeLev,#tradeAt'))estimate();
});
$('sheet').addEventListener('click',e=>{
  const el=e.target.closest('[data-size],[data-qty-step]');if(!el)return;
  pause();
  const target=el.dataset.size?+el.dataset.size:(Number(quantity)||0)+Number(el.dataset.qtyStep)*qtyStep;
  $('tradeQty').value=String(Math.min(1000000,Math.max(1,target)));
  $('tradeQty').dispatchEvent(new Event('input',{bubbles:true}));
});
let lastEventT=NaN,justStarted=false;
const now=()=>frames[at+7]||frames.at(-1),reg=cc=>now()?.regs.find(r=>r.cc===cc);
const current=()=>find(now(),focus)||now()?.prices[0];
function note(s,ms=2300){clearTimeout(alertHandle);text('status',s);if(ms)alertHandle=setTimeout(()=>text('status',''),ms)}
function failure(err){pause();show('failure',true);text('failure','推演未完成 · '+err);note('');text('simulate','重新推演')}
function resizeTrack(el){
  el.style.setProperty('--x',((el.value-el.min)/(el.max-el.min)*100)+'%');
  const output=$(el.id+'Value');
  if(output)output.textContent=el.value+output.dataset.unit;
}
function slider(id,arr){
  html(id,arr.map(([key,name,min,max,unit])=>'<label class="range" for="'+key+'">'+name+'<output id="'+key+'Value" data-unit="'+unit+'"></output><input id="'+key+'" min="'+min+'" max="'+max+'" type="range"></label>').join(''));
}
slider('warSlides',[['commit','攻方投入',1,120,' 艘'],['fl','守方货船与矿船损失',0,20,' 艘'],['damage','总部结构损伤',0,98,'%'],['length','交火时长',4,19,' 分钟']]);
slider('econSlides',[['supply','供应冲击',0,100,'%'],['energy','能源紧张',0,100,'%'],['labor','人员缺勤',0,100,'%'],['queue','新增造舰排队',0,36,' 艘'],['divert','转单力度',0,100,'%']]);
slider('generalSlides',[['delay','消息延迟',0,5,' 分钟']]);
param('preset',Object.entries(cases).map(([k,v])=>[k,v.label]));
const countries=b.countries.map(z=>[z.code,z.code+' '+z.name]);
param('a',countries);param('d',countries);param('third',countries);
param('venue',[['','全部市场'],...b.countries.map(c=>[c.code,c.code+' · '+c.name]),['XSE','跨国市场']]);
param('part',Array.from(new Set(b.tape.firms.map(f=>f.product))).map(id=>[id,good(id)]));
const fields=['a','d','third','zone','hq','result','part','af','df','al','dl','commit','fl','damage','length','supply','energy','labor','queue','divert','delay','warning','cease','systemwide'];
function populate(){
  const c=draft,war=c.kind==='war',D=region(c.d);
  if(c.a===c.d)c.a=c.d==='TER'?'ARG':'TER';
  if([c.a,c.d].includes(c.third))c.third=['TEL','PAR','ANT'].find(q=>q!==c.a&&q!==c.d);
  param('zone',D.zones.map(z=>[z.id,z.name+' · '+z.facilities+' 站']));
  const z=D.zones.find(z=>z.id===c.zone)||D.zones[0];
  if(c.zone!==z.id)c.hq=null;
  c.zone=z.id;
  const heads=b.tape.firms.filter(f=>z.heads.includes(f.code));
  param('hq',[...heads.map(f=>[f.hq,f.code+' · '+f.good+' · '+f.hq]),['','不打击指定总部']]);
  if(c.hq!==''&&!heads.some(f=>f.hq===c.hq))c.hq=heads.find(f=>f.product===c.part)?.hq||heads[0]?.hq||'';
  text('zoneStat',z.modules+' 个模块 · '+heads.length+' 家总部'+(z.idx===0&&!['SCA','HAT'].includes(c.d)?' · 有船厂':'')+(z.home?'':' · 模拟外埠'));
  c.af=bound(c.af,1,120);c.df=bound(c.df,1,120);
  c.commit=bound(c.commit,1,c.af);c.al=bound(c.al,0,c.commit);c.dl=bound(c.dl,0,c.df);
  $('commit').max=c.af;$('al').max=c.commit;$('dl').max=c.df;
  for(const key of fields){const el=$(key);if(el.type==='checkbox')el.checked=!!c[key];else el.value=c[key];if(el.type==='range')resizeTrack(el)}
  $('tape').checked=c.background==='tape';
  const machines=c.a==='XEN'||c.d==='XEN';
  $('damage').disabled=!c.hq;$('cease').disabled=c.result==='contest'||machines;
  $('warning').disabled=machines;
  if($('cease').disabled)c.cease=$('cease').checked=false;
  if($('warning').disabled)c.warning=$('warning').checked=false;
  text('aname',c.a);text('dname',c.d);
  text('sidesTitle',war?'交战双方':'受影响市场');text('dlabel',war?'防守方':'目标国家');
  $$('.war').forEach(x=>x.hidden=!war);for(const k of ['alabel','zoneBox','hqBox','zoneStat'])show(k,war);
  $('d').parentElement.style.gridColumn=war?'':'1/-1';
  $('econ').open=!war||$('econ').open;show('econ',c.kind!=='quiet');
  text('assumptions','9A 样本 · 模拟星区部署与战损。种子 '+c.seed+'，同一参数可重现。');
  html('presets',['siege','border','upset'].map(k=>'<button type="button" data-case="'+k+'" class="'+($('preset').value===k?'on':'')+'">'+({siege:'突袭',border:'小战',upset:'反杀'}[k])+'</button>').join(''));
}
function dirty(){
  pause();pending=true;$('controls').classList.add('pending');text('simulate','应用并推演');
}
function changeScenario(key,auto=true){
  $('preset').value=key;draft={...cases[key]};$('econ').open=draft.kind!=='war';
  populate();dirty();if(auto)start();
}
$('config').oninput=e=>{
  const el=e.target,k=el.id;if(k==='preset')return;
  if(k==='tape')draft.background=el.checked?'tape':'flat';
  else if(fields.includes(k)){
    if(el.type==='checkbox')draft[k]=el.checked;
    else if(['range','number'].includes(el.type)){draft[k]=Math.round(+el.value||0);if(el.type==='range')resizeTrack(el)}
    else draft[k]=el.value;
    if(k==='d'||k==='zone'){draft.hq=null;if(k==='d')draft.zone=draft.d+'-0'}
    if(k==='a'&&draft.d===draft.a){draft.d=draft.a==='ARG'?'TER':'ARG';draft.zone=draft.d+'-0';draft.hq=null}
    if(k==='third'&&[draft.a,draft.d].includes(draft.third))note('转单方需与双方不同，已选可用市场');
    if(k==='a'||k==='d'||k==='zone'||k==='hq'||k==='result'||k==='third')populate();
  }
  dirty();
};
$('config').onchange=e=>{if(e.target.id!=='preset'&&e.target.type!=='select-one')populate()};
$('config').onsubmit=e=>{e.preventDefault();start()};
choose('preset',()=>changeScenario($('preset').value));
on('presets',e=>{if(e.target.dataset.case)changeScenario(e.target.dataset.case)});
on('restore',()=>changeScenario($('preset').value));
on('swapSeed',()=>{draft.seed=Math.floor(Math.random()*990000)+1000;populate();dirty();start()});
$('controls').querySelector('.bar').onclick=e=>{if(e.target.id!=='swapSeed'&&innerWidth<=885)$('controls').classList.toggle('opened')};
on('simulate',()=>start());
function start(){
  if(worker)worker.terminate();pause();resetPractice();populate();
  scenario={...draft};frames=[];pending=false;completed=false;siteKey='';lastEventT=NaN;
  $('controls').classList.remove('pending','opened');text('simulate','重新推演');
  at=-7;desired=scenario.kind==='war'?Math.min(26,scenario.length+scenario.delay+2):scenario.delay+7;
  country='';$('venue').value='';$('search').value='';kind='focus';sort='focus';asc=false;page=1;tab='board';topic='related';
  note('正在计算两条市场路径…',0);show('failure',false);
  const url=URL.createObjectURL(new Blob([$('workerProgram').textContent],{type:'text/javascript'}));
  const active=worker=new Worker(url);URL.revokeObjectURL(url);
  active.onerror=e=>failure(e.message);
  active.onmessage=e=>{
    if(active!==worker)return;
    const msg=e.data;if(msg.error){failure(msg.error);return}
    if(msg.account){receive(msg.account);return}
    if(msg.done){completed=true;if(at===desired)note('');refresh();return}
    frames.push(msg);
    if(frames.length===1){
      const target=msg.prices.find(p=>p.hq===scenario.hq&&scenario.kind==='war')||msg.prices.find(p=>p.listed===scenario.d&&p.product===scenario.part);
      focus=target?.id||msg.regs.find(r=>r.cc===scenario.d).index;
    }
    if(at<desired&&msg.t<=desired||frames.length===1){at=Math.min(msg.t,desired);refresh()}
    if(msg.t>=desired)note('');
    if(msg.t<desired)note('正在推演  '+time(msg.t)+' / '+time(desired),0);
  };
  active.postMessage(scenario);
}
function refresh(){if(renderPending)return;renderPending=true;requestAnimationFrame(()=>{renderPending=false;if(now())paint()})}
function pause(){playing=false;clearTimeout(timer);text('play','▶ 播放')}
function go(target){
  desired=bound(target,-7,28);at=Math.min(desired,frames.at(-1)?.t??-7);refresh();
}
function advance(){if(!playing)return;
  if(at===28){pause();return}
  if(at<(frames.at(-1)?.t??-7))go(at+1);
  timer=setTimeout(advance,+$('speed').value);
}
function togglePlay(){if(playing){pause();return}if(at===28)go(-7);playing=true;desired=at;text('play','Ⅱ 暂停');advance()}
on('play',togglePlay);on('back',()=>{pause();go(-7)});on('step',()=>{pause();go(at+1)});on('jump',()=>{pause();go(at+5)});
$('scrub').oninput=()=>{pause();go(+$('scrub').value)};
document.addEventListener('keydown',e=>{
  if(e.target.matches('input,button,select,summary,a')||$('about').open)return;
  if(e.key===' '){e.preventDefault();togglePlay()}
  if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();pause();go(at+(e.key==='ArrowRight'?1:-1))}
});
function selectStock(id){
  const p=find(now(),id);if(!p)return;
  if(focus!==p.id){trialMode=0;trialTarget='';trialCap=0;topic='related';$('dispatch').scrollTop=0}
  focus=p.id;siteKey='';refresh();
}
function changeTab(v){tab=v;siteKey='';renderSheet()}
document.addEventListener('click',e=>{
  const link=e.target.closest('[data-id]');
  if(link){selectStock(+link.dataset.id);if(link.tagName==='TR'&&innerWidth<885)$('chartPanel').scrollIntoView({block:'center'})}
});
document.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.matches('tr[data-id]'))selectStock(+e.target.dataset.id)});
on('tabs',e=>{if(e.target.dataset.view)changeTab(e.target.dataset.view)});
on('mode',e=>{if(e.target.dataset.mode){mode=e.target.dataset.mode;refresh()}});
on('average',()=>{avg=!avg;refresh()});on('lineBase',()=>{baseLine=!baseLine;refresh()});on('lineFair',()=>{fairLine=!fairLine;refresh()});
on('colors',()=>{const green=document.documentElement.classList.toggle('green');text('colors',green?'绿涨红跌':'红涨绿跌');refresh()});
on('channels',e=>{if(e.target.dataset.topic){topic=e.target.dataset.topic;renderNews(true)}});
on('expandCause',()=>{changeTab('cause');$('sheet').parentElement.scrollIntoView({block:'nearest',behavior:'smooth'})});
choose('intel',()=>renderNews(true));
function activate(sel,prop,token){$$(sel+' button').forEach(x=>x.classList.toggle('on',x.dataset[prop]===token))}
function samples(id){return frames.slice(0,at+8).map(fr=>find(fr,id)).filter(Boolean)}
function spark(id){
  const vals=samples(id).map(v=>v.px),lo=Math.min(...vals),hi=Math.max(...vals),color=tone(vals.at(-1)-vals[0]);
  const path=vals.map((v,i)=>(i?'L':'M')+num(i*80/Math.max(1,vals.length-1),1)+' '+num(hi===lo?13:23-(v-lo)*19/(hi-lo),1)).join(' ');
  return '<svg class="'+color+'" viewBox="0 0 80 27" preserveAspectRatio="none" aria-hidden="true"><path d="'+path+' L80 26 L0 26Z" fill="currentColor" opacity=".08"/><path d="'+path+'" fill="none" stroke="currentColor" stroke-width="1.6" vector-effect="non-scaling-stroke" /></svg>';
}
function headline(){
  const c=scenario,f=now(),d=reg(c.d),a=reg(c.a),z=region(c.d).zones.find(z=>z.id===c.zone);
  const story=c.kind==='war'?c.a+' <span class="sceneArrow">→</span> '+c.d+' · '+esc(z.name):c.d+' · '+(c.kind==='quiet'?'无干预对照':good(c.part)+'供需变化');
  html('scene',story);
  const label=c.kind==='quiet'?'基准跟踪':at<0?'事件前':at<c.delay?'等待公开':at<c.delay+c.length?'影响传导':'后续观察';
  text('summaryState',c.label+'  /  '+label+'  ·  '+(c.background==='tape'?'叠加实录':'固定基准'));
  const chips=c.kind==='war'?[['双方已报战损',f.casualties.att+' / '+f.casualties.def+' 艘'],['物流损失',f.casualties.freight+' 艘']]:[['开工模块',d.running+' / '+d.capacity],['船厂排队',d.queued+' 艘']];
  chips.push(['涨停 / 跌停','<span class="up" style="display:inline;font-size:inherit">'+f.prices.filter(p=>p.band>0).length+'</span> / <span class="down" style="display:inline;font-size:inherit">'+f.prices.filter(p=>p.band<0).length+'</span>']);
  html('battle',chips.map(([s,v])=>'<div><span>'+s+'</span><strong>'+v+'</strong></div>').join(''));
  const third=f.prices.find(p=>p.listed===c.third&&p.product===c.part)||find(f,reg(c.third).index);
  const boxes=[[find(f,d.index),d.cc+' 综合指数'],[find(f,d.currency),d.cc+' · '+region(d.cc).currency+'/Cr'],
    [a&&c.kind==='war'?find(f,a.currency):find(f,'XSE-ALL'),a&&c.kind==='war'?a.cc+' · '+region(a.cc).currency+'/Cr':'星海综合'],
    [third,c.third+' · '+(third.firm||'综合指数')]];
  html('summary',boxes.map(([p,n])=>'<button data-id="'+p.id+'" title="相对无干预对照，点击查看 '+esc(p.name)+'" class="'+(p.id===focus?'chosen':'')+'"><small>'+esc(n)+'</small><strong class="'+tone(effect(p))+'">'+pct(effect(p))+'</strong>'+spark(p.id)+'</button>').join(''));
}
function paint(){
  const f=now(),p=current();if(!f||!p)return;headline();const c=scenario;
  html('identity','<h2>'+esc(p.name)+'</h2><span class="code">'+esc(p.code)+'</span><span class="pill '+(!p.active||p.band?'halt':'')+'">'+status(p)+'</span><small class="soft">'+(p.firm?esc(p.firm)+(p.network==='haul'?' · 矿运船队':' · '+p.sites.length+' 基地'):type[p.type])+'</small>');
  html('numbers','<b class="'+tone(day(p))+'">'+quote(p)+'</b><small class="soft">'+tv(p)+'</small><strong class="'+tone(day(p))+'">'+pct(day(p))+'</strong><small class="soft">'+(p.ref?'较前收':'较起点')+'　 相对对照 '+ink(effect(p))+'</small>');
  text('limitCaption',p.type===1?'区间 '+cash(p.lower)+' – '+cash(p.upper):'');
  activate('#mode','mode',mode);
  $('average').classList.toggle('on',avg);$('lineBase').classList.toggle('on',baseLine);$('lineFair').classList.toggle('on',fairLine);show('lineFair',!!p.earnings);
  $('scrub').value=at;resizeTrack($('scrub'));text('time',time(at));$('step').disabled=$('jump').disabled=at===28;
  $('back').disabled=at===-7;
  const r=reg(p.cc);const state=r&&p.type<=2?(r.halt?'熔断剩余 '+r.halt+' 分钟':r.open?'开市中':'休市中'):'连续报价';
  const ev=c.kind==='quiet'?'无干预':at<0?'距事件 '+(-at)+' 分钟':at<c.delay?'距公开 '+(c.delay-at)+' 分钟':'公开后 '+(at-c.delay)+' 分钟';
  text('hint',ev+'　·　'+market(p)+'　'+state+'　·　卡片显示相对对照涨跌');
  const account=statement(),positions=account.positions.filter(o=>o.$symbol===p.id);
  show('riskStrip',!!account.positions.length||!!account.last||!!account.queued.length);
  html('riskStrip',positions.slice(0,2).map(o=>'<span>'+sideName(o.$side)+' '+o.$lev+'×　均价 '+quote(p,o.$entry)+(o.$side?'　强平 '+quote(p,o.$liq):'')+'　浮盈 '+signedMoney(o.$pnl)+'</span>').join('')+
      '<button class="link" id="openTrial">'+account.positions.length+' 笔持仓 · '+account.queued.length+' 笔委托 · 总损益 '+signedMoney(account.nav-1e7)+' ↗</button>');
  on('openTrial',()=>changeTab('trial'));
  drawChart();renderSheet();renderNews();renderCause();lastEventT=at;
}
window.addEventListener('resize',refresh);

function drawChart(){
  const p=current(),c=scenario,nodes=samples(p.id),len=nodes.length;
  const w=Math.max(250,$('chart').clientWidth-16),h=$('chart').clientHeight;
  const last=nodes.at(-1),candle=mode==='candle';
  const x0=10,x1=w-(w<500?68:88),y0=27,y1=h-25,dx=(x1-x0)/Math.max(11,len),x=i=>x0+(i+.55)*dx;
  const candles=nodes.map((v,i)=>({open:i?nodes[i-1].px:v.px,close:v.px}));
  const ma=(i,d)=>i<d-1?null:nodes.slice(i-d+1,i+1).reduce((sum,v)=>sum+v.px,0)/d;
  const vals=nodes.flatMap(v=>[v.px,...(baseLine?[v.base]:[]),...(fairLine&&v.earnings?[v.earnings.v]:[])]);
  const held=statement().positions.filter(o=>o.$symbol===p.id).slice(-2);
  const levels=held.flatMap(pos=>[{price:pos.$entry,name:sideName(pos.$side)+' #'+pos.$ticket,col:'#c5aaff'},
    ...(!pos.$side||Math.abs(pos.$liq/last.px-1)>.22?[]:[{price:pos.$liq,name:'强平 #'+pos.$ticket,col:'#f2b259'}])]);
  for(const q of held)if(q.$exitWhen&&Math.abs(q.$exitPrice/last.px-1)<.25)levels.push({price:q.$exitPrice,name:'平仓 #'+q.$ticket,col:'#83ddce'});
  for(const q of statement().queued)if(q.id===p.id&&Math.abs(q.px/last.px-1)<.25)levels.push({price:q.px,name:q.when===1?'涨至':'跌至',col:'#ffc16e'});
  for(const level of levels)vals.push(level.price);
  let low=Math.min(...vals),high=Math.max(...vals);
  const ext=Math.max((high-low)*.13,last.px*.0035,1);
  low-=ext;high+=ext;const y=v=>y0+(high-v)*(y1-y0)/(high-low);
  const out=[];
  const line=(x,y,x2,y2,color,dash='',thick=1)=>out.push('<path d="M'+x+' '+y+'L'+x2+' '+y2+'" stroke="'+color+'" stroke-width="'+thick+'" '+(dash?'stroke-dasharray="'+dash+'"':'')+' fill="none"/>');
  const rect=(l,t,width,height,color,alpha=1,r=0)=>out.push('<rect x="'+l+'" y="'+t+'" width="'+Math.max(0,width)+'" height="'+Math.max(0,height)+'" fill="'+color+'" opacity="'+alpha+'" rx="'+r+'"/>');
  const label=(xx,yy,s,color='#91a6ba',align='start',size=11)=>out.push('<text x="'+xx+'" y="'+yy+'" font-size="'+size+'" fill="'+color+'" text-anchor="'+align+'">'+esc(s)+'</text>');
  const path=(key,color,dash='',sw=1.4,fill=false)=>{
    let str='';
    nodes.forEach((j,i)=>{if(key(j,i)!=null)str+=(str?' L':'M')+x(i).toFixed(2)+' '+y(key(j,i)).toFixed(2)});
    if(!str)return;
    if(fill)out.push('<path d="'+str+' L'+x(len-1)+' '+y1+' L'+x(0)+' '+y1+'Z" fill="url(#fade)"/>');
    out.push('<path d="'+str+'" stroke="'+color+'" stroke-width="'+sw+'" fill="none" stroke-dasharray="'+dash+'" stroke-linejoin="round" stroke-linecap="round"/>');
  };
  out.push('<defs><linearGradient id="fade" x1="0%" x2="0%" y1="0%" y2="100%"><stop offset="0" stop-color="#35bdf6" stop-opacity=".23"/><stop offset="1" stop-color="#35bdf6" stop-opacity=".005"/></linearGradient></defs>');
  for(let i=0;i<=5;i++){
    const price=high-(high-low)*i/5,yy=y(price);
    line(x0,yy,x1,yy,'#223344');
    if(Math.abs(yy-y(last.px))>15)label(w-5,yy+4,quote(p,price),'#93a9bd','end',w<500?10:12);
  }
  let previous=-100;
  for(let i=0;i<len;i++){
    const xx=x(i),v=nodes[i],r=frames[i].regs.find(u=>u.cc===v.cc);
    if(v.type<=2&&r&&(!r.open||r.halt))rect(xx-dx*.5,y0,dx,y1-y0,r.halt?'#dd7947':'#798aa4',r.halt?.105:.06);
    if(i===len-1||xx-previous>Math.max(54,(x1-x0)/8)&&Math.abs(x(len-1)-xx)>49){
      previous=xx;line(xx,y0,xx,y1,'#1a2c3d');label(Math.max(21,xx),h-7,time(i-7),'#91a9be','middle',11);
    }
  }
  if(c.kind!=='quiet'){
    const markers=c.delay?[[0,'发生','#98afc4'],[c.delay,'公开','#f3be69']]:[[0,'发生并公开','#f3be69']];
    let halt=frames.slice(0,len).find(fr=>fr.regs.some(v=>v.cc===c.d&&v.halt>0));
    if(halt&&halt.t-c.delay>1&&p.cc===c.d&&p.type<=2)markers.push([halt.t,'熔断','#f59775']);
    let markX=-100;for(const [t,s,col]of markers)if(t<=at){
      const xx=x(t+7);
      line(xx,y0-5,xx,y1,col,'3 5');
      if(xx-markX>30){label(xx,15,s,col,'middle',11);markX=xx}
    }
  }
  if(candle){
    for(const [i,q]of candles.entries()){
      const height=Math.abs(y(q.open)-y(q.close));
      rect(x(i)-dx*.30,Math.min(y(q.open),y(q.close)),dx*.60,Math.max(1.6,height),q.close>q.open?'var(--up)':q.close<q.open?'var(--down)':'#8ea1b2',.99,1.1);
    }
  }else path(v=>v.px,'#56caff','',2.55,true);
  if(baseLine)path(v=>v.base,'#a8b5c5','5 5',1.5);
  if(fairLine&&p.earnings)path(v=>v.earnings?.v,'#f3bc6c','',1.65);
  if(avg){path((_,i)=>ma(i,5),'#c6a4ff');path((_,i)=>ma(i,20),'#fda6d2')}
  let prevY=-100;
  for(const a of levels.sort((a,b)=>b.price-a.price)){
    const yy=y(a.price);line(x0,yy,x1,yy,a.col,'3 4');
    if(yy-prevY>16){const info=a.name+' '+quote(p,a.price);rect(x0,yy-9,info.length*7+18,17,'#0c1724',.96,3);label(x0+4,yy+4,info,a.col);prevY=yy}
  }
  const py=y(last.px);line(x(len-1),py,x1+4,py,'#58bceb','3 3');
  rect(x1+4,py-10,w-x1-4,20,'#56caff',1,4);label(w-5,py+4,quote(p,last.px),'#072132','end',w<500?10:12);
  out.push('<circle cx="'+x(len-1)+'" cy="'+py+'" r="3.8" stroke="#0e1d2b" stroke-width="1.7" fill="#5cd7ff"/>');
  html('chart','<svg viewBox="0 0 '+w+' '+h+'" xmlns="http://www.w3.org/2000/svg" font-family="Consolas,Microsoft YaHei UI,monospace">'+out.join('')+'<g id="cursor"></g></svg>');
  show('hoverbox',false);
  const svg=$('chart').firstElementChild;
  svg.onpointermove=e=>{
    const xx=(e.clientX-svg.getBoundingClientRect().left)*w/svg.getBoundingClientRect().width;
    const idx=bound(Math.round((xx-x0)/dx-.55),0,len-1),v=nodes[idx];
    html('cursor','<path stroke="#859eba" stroke-dasharray="3 3" d="M'+x(idx)+' '+y0+'V'+y1+' M'+x0+' '+y(v.px)+'H'+x1+'"/><circle cx="'+x(idx)+'" cy="'+y(v.px)+'" r="4" stroke="#e9f9ff" fill="#3087b0"/>');
    const row=(s,v)=>'<div>'+s+' <b>'+v+'</b></div>';
    let info='<strong>'+time(idx-7)+'　'+esc(v.code)+'</strong>'+row('价格',quote(p,v.px))+row('无干预',quote(p,v.base))+row('相对对照',pct(effect(v)));
    if(v.earnings)info+=row('经营估值',quote(p,v.earnings.v))+row('预期溢价',pct(v.earnings.premium/100));
    if(avg)info+=row('MA5',ma(idx,5)?quote(p,ma(idx,5)):'—')+row('MA20',ma(idx,20)?quote(p,ma(idx,20)):'—');
    if(candle)info+=row('本分钟开盘',quote(p,candles[idx].open));
    html('hoverbox',info);show('hoverbox',true);
    const tt=$('hoverbox');tt.style.top=($('chart').offsetTop+17)+'px';
    tt.style.left=bound(xx>w*.56?x(idx)-tt.offsetWidth-10:x(idx)+26,8,w-tt.offsetWidth)+'px';
  };
  svg.onpointerleave=()=>{html('cursor','');show('hoverbox',false)};
}
const empty=s=>'<div class="empty">'+s+'</div>';
const grid=(headers,rows)=>'<div class="gridscroll"><table><thead><tr>'+headers.map(s=>'<th>'+s+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table></div>';
const row=(vals,id,selected=false)=>'<tr'+(id?' data-id="'+id+'" tabindex="0"':'')+(selected?' class="selected"':'')+'>'+vals.map(s=>'<td>'+s+'</td>').join('')+'</tr>';
const kpis=arr=>'<div class="kpis">'+arr.map(([a,v])=>'<div><span>'+a+'</span><strong>'+v+'</strong></div>').join('')+'</div>';
const expl=s=>'<div class="detailNote">'+s+'</div>';
const summaryLine=(a,n)=>'<div class="rowline"><span>'+a+'</span><b>'+n+'</b></div>';
const taglink=p=>'<button data-id="'+p.id+'"><span class="'+tone(effect(p))+'">'+pct(effect(p))+'</span>'+esc(p.code)+' · '+esc(p.firm||p.name)+'</button>';
const factor=(name,bp,limit=300)=>'<div class="factor"><span>'+name+'</span><div class="bartrack"><i class="'+tone(bp)+'" style="width:'+Math.min(50,Math.abs(bp)*50/limit)+'%;'+(bp<0?'right':'left')+':50%"></i></div><span class="'+tone(bp)+'">'+(bp>0?'+':'')+num(bp)+'</span></div>';
function causes(p){return Object.entries(p.pressure||{}).filter(([k,v])=>drivers[k.slice(1)]&&v&&k!=='$fair').sort((a,b)=>Math.abs(b[1])-Math.abs(a[1]))}
function renderCause(){
  const p=current(),v=p.earnings,r=reg(p.cc),c=scenario,area=now().areas[p.hq];
  let code='';
  if(p.network&&v){
    const xs=causes(p);
    code='<div class="blurb">'+esc(p.why)+'</div><div class="note">'+esc(p.details)+'</div>'+
      xs.slice(0,3).map(([k,n])=>factor(drivers[k.slice(1)],n,Math.max(100,Math.abs(xs[0][1])))).join('')+
      summaryLine('经营估值',cash(v.v))+summaryLine('订单溢价',ink(v.premium/100));
  }else if(p.type===1&&v&&area){
    const reason=p.stress>=2?'总部受重创，正向订单刺激受限。':p.working===0?'全部模块停产，难以承接新增订单。':v.load>.35?'船厂采购缺口扩大，订单能否兑现取决于交付。':p.contested?'总部处于争夺区，上市地暂时保留。':p.transfer?'总部属地已变更，原持仓连续计价。':p.band?'报价触及本时段价格限制。':'观察产能和库存相对基准的变化。';
    const xs=causes(p);
    code='<div class="blurb">'+esc(reason)+'</div>'+summaryLine('总部 '+esc(p.hq),esc(area.area)+' · '+area.hp+'%')+
      summaryLine('开工 / 总模块',p.working+' / '+p.capacity)+
      '<div class="divider"></div><div class="smallrow"><span>本轮影响最大的因素</span><span>基点</span></div>'+
      (xs.length?xs.slice(0,3).map(([k,v])=>factor(drivers[k.slice(1)],v,Math.max(100,Math.abs(xs[0][1])))).join(''):'<div class="note">没有新增冲击，估值与预期继续收敛。</div>')+
      '<div class="note">经营估值 <b class="warn">'+cash(v.v)+'</b>　 溢价 '+ink(v.premium/100)+'</div>';
  }else{
    code='<div class="blurb">'+esc(p.why||'等待市场开盘')+'</div>';
    if(r)code+=summaryLine('控制星区',r.land+' 个')+summaryLine('L / XL 作战舰',r.shipCount+' 艘')+
      summaryLine('即时战局烈度',ratio(r.weight))+summaryLine('供应缓冲',ratio(r.supply));
    if(p.type===3&&r)code+='<div class="note">'+esc(r.fx)+'</div>';
    if(p.type===2)code+='<div class="note">成分股按前一时点价格与模拟股本加权，转板当轮重新衔接。</div>';
  }
  html('attribution',code);
}
function renderNews(reset=false){
  if(!frames.length)return;
  activate('#channels','topic',topic);
  const box=$('dispatch'),oldScroll=box.scrollTop;
  const related=topic==='related';
  const news=wire(b,scenario,frames.slice(0,at+8),$('intel').checked,related?'all':topic)
    .filter(n=>!related||storyMatch(current(),find(now(),n.asset),n,scenario));
  const code=news.map(item=>{
    const p=find(now(),item.asset),rank=item.level==='up'?'wup':item.level==='down'?'wdown':item.level;
    const qualifier={private:'仅自己可见',claim:'单方说法',rumor:'待核实',verified:'已核实',urgent:'快讯'}[item.level]||item.section;
    const tag=related?storyMatch(current(),p,item,scenario)+' · ':'';
    return '<article class="story '+rank+'"><div class="wiretop"><span>'+tag+esc(item.source)+'</span><div class="spacer"></div>'+time(item.at)+' · '+qualifier+'</div><h3>'+esc(item.title)+'</h3><p>'+esc(item.detail)+'</p>'+
      '<div class="rowline"><span>'+item.group+' · 发生 '+time(item.origin)+'</span>'+(p?'<button class="link" data-id="'+p.id+'">'+p.code+' ↗</button>':'')+'</div></article>';
  }).join('')||empty(related?esc(current().code)+' 暂无关联快讯，可切换「全部」。':'该时段暂无此类快讯');
  if(code!==drawnWire){box.innerHTML=code;drawnWire=code}
  box.scrollTop=reset||lastEventT>at?0:oldScroll;
}
const kinds=[['focus','战局关联'],['all','全部'],['1','股票'],['2','指数'],['3','外汇'],['4','期货']];
html('kinds',kinds.map(([id,s])=>'<button data-filter="'+id+'">'+s+'</button>').join(''));
function resetPage(){page=1;renderSheet()}
on('kinds',e=>{if(e.target.dataset.filter){kind=e.target.dataset.filter;sort='focus';resetPage()}});
choose('venue',()=>{country=$('venue').value;if(kind==='focus')kind='all';resetPage()});
$('search').oninput=()=>{if($('search').value&&kind==='focus')kind='all';resetPage()};
on('sheet',e=>{
  if(e.target.dataset.sort){const key=e.target.dataset.sort;asc=sort===key?!asc:false;sort=key;resetPage()}
  if(e.target.dataset.station){siteKey=e.target.dataset.station;renderSheet()}
});
choose('sheet',e=>{if(e.target.id==='facility'){siteKey=e.target.value;renderSheet()}});
on('pages',e=>{if(e.target.dataset.page){page+=+e.target.dataset.page;renderSheet()}});
function marketTable(){
  const data=now(),c=scenario,q=$('search').value.trim().toLowerCase();
  activate('#kinds','filter',kind);
  const featured=[],put=p=>{if(p&&!featured.includes(p))featured.push(p)};
  const group=data.prices;
  const fetch=(cc,id)=>group.find(p=>p.listed===cc&&p.product===id);
  const home=group.find(p=>p.hq===c.hq&&c.kind==='war')||fetch(c.d,c.part);
  put(home);put(fetch(c.third,c.part));put(find(data,c.d+'-IX'));put(find(data,c.d+'-CR'));
  put(find(data,c.a+'-CR'));put(fetch(c.d,'energycells'));put(fetch(c.d,'weaponcomponents'));put(find(data,'XSE-S'+home?.group));
  put(fetch(c.d,c.part));put(group.find(p=>p.type===4&&p.product===c.part));
  for(const v of [c.a,c.third])put(find(data,v+'-IX'));put(find(data,'XSE-ALL'));
  for(const p of group.filter(p=>Math.abs(effect(p))>.01).sort((p,q)=>Math.abs(effect(q))-Math.abs(effect(p))))put(p);
  const venue=region(/^x[族组]$/.test(q)?'XEN':q.replace(/-$/,'').toUpperCase());
  let items=(kind==='focus'?featured:group.filter(p=>kind==='all'||p.type===+kind)).filter(p=>
    (!country||p.cc===country)&&(venue?p.cc===venue.code:!q||[p.code,p.origin,p.name,p.cc,p.firm,p.hq,p.where,good(p.product),market(p),b.materials[p.product]?.analogy,region(p.cc)?.currency].join(' ').toLowerCase().includes(q)));
  const sorter={quote:p=>p.px,daily:day,impact:effect,name:p=>p.code,change:tick}[sort];
  if(sorter)items=items.slice().sort((a,b)=>{const first=sorter(a),second=sorter(b);return (asc?1:-1)*(typeof first==='number'?first-second:first.localeCompare(second))});
  const total=Math.max(1,Math.ceil(items.length/9));page=bound(page,1,total);
  const head=(key,label)=>'<button data-sort="'+key+'">'+label+(sort===key?(asc?' ↑':' ↓'):' ↕')+'</button>';
  const render=items.slice((page-1)*9,page*9).map(p=>row([
    '<b>'+esc(p.name)+'</b><small>'+esc(p.code)+' · '+esc(p.firm||type[p.type])+'</small>',
    quote(p),ink(day(p)),ink(effect(p)),spark(p.id),'<span class="'+(p.band?tone(p.band):!p.active?'warn':'soft')+'">'+status(p)+'</span>'
  ],p.id,p.id===focus));
  html('sheet',render.length?grid([head('name','证券 / 主营'),head('quote','价格'),head('daily','涨跌幅'),head('impact','相对对照'),'走势','状态'],render):empty('没有匹配的证券，试试清空检索或选择全部市场。'));
  html('pages','<span>共 '+items.length+' 项</span><button data-page="-1" '+(page===1?'disabled':'')+'>上一页</button><span>'+page+' / '+total+'</span><button data-page="1" '+(page===total?'disabled':'')+'>下一页</button>');
}
function facilitySheet(p){
  const f=now(),c=scenario,area=p.cc==='XSE'?c.d:p.cc;
  const sites=[...(p.sites||[]),area+'-Y',...(area!==c.d?[c.d+'-Y']:[]),...Object.keys(f.areas).filter(k=>k.endsWith('-Y'))].filter((s,i,a)=>f.areas[s]&&a.indexOf(s)===i);
  if(!sites.includes(siteKey))siteKey=sites.includes(p.hq)?p.hq:sites[0];
  const s=f.areas[siteKey];if(!s)return empty('没有可用的空间站样本。');
  const options=sites.map(k=>{const x=f.areas[k];return '<option value="'+k+'" '+(k===siteKey?'selected':'')+'>'+esc(k+'　'+(k.endsWith('-Y')?'船厂':k===p.hq?'总部':'工厂')+' · '+x.area)+'</option>'}).join('');
  const title='<div class="stationbar"><select id="facility" aria-label="选择工厂或船厂">'+options+'</select>'+(p.hq?'<button data-station="'+p.hq+'">看总部</button>':'')+
    (f.areas[area+'-Y']?'<button data-station="'+area+'-Y">看船厂</button>':'')+'</div>';
  return title+kpis([['结构完整度',s.hp+'%'],['在岗 / 满产',num(s.staff)+' / '+num(s.ideal)],['住宿容量',num(s.beds)],
    [s.capacity?'开工模块':'在建 / 排队',s.capacity?s.running+' / '+s.capacity:s.busy+' / '+s.queue]])+
    grid(['物资','在库 / 目标','挂买量','买价','挂卖量','卖价','实收','实发'],s.lines.map(([id,n,t,bq,bp,sq,sp,buy,sold])=>row([good(id),num(n)+' / '+num(t),num(bq),bp?cash(bp):'—',num(sq),sp?cash(sp):'—',num(buy),num(sold)])))+
    expl('站主 '+esc(region(s.cc).name)+' · 属地 '+esc(s.owner)+' · 模拟用工加成 '+ratio(s.bonus)+'。实收、实发只计上一分钟注入的交付事件。挂单是可交易数量，单站拆分、目标量与用工为场景参数。');
}
function chainSheet(p){
  const f=now(),c=scenario,cc=p.listed||c.d,material=p.product||c.part;
  if(p.network){
    const yard=f.areas['XEN-Y'];
    return expl('XEN K 级舰船 · 按本机 X4 配方展示一艘所需物资。'+esc(p.details))+
      grid(['投入物资','每艘所需','船厂在库','目标库存'],Object.entries(b.machineRecipe).map(([id,n])=>{
        const line=yard?.lines.find(r=>r[0]===id);
        return row([good(id),num(n),line?num(line[1]):'—',line?num(line[2]):'—']);
      }))+expl('点击下列标的查看电力、矿运与造舰的报价。')+
      '<div class="branchgrid">'+['XEN-07','XEN-S','XEN-K'].map(code=>'<div class="branch">'+taglink(find(f,code))+'</div>').join('')+'</div>';
  }
  const firm=b.tape.firms.find(t=>t.cc===cc&&t.product===material)||b.tape.firms.find(t=>t.product===material);
  if(!firm)return empty('当前标的没有生产配方，选择股票或期货后再查看。');
  const self=f.prices.find(q=>q.listed===cc&&q.product===material)||p;
  const forProduct=(g,h=cc)=>f.prices.find(q=>q.product===g&&q.listed===h);
  const recipe=Object.entries(firm.inputs).map(([id,n])=>'<div>'+good(id)+' × '+num(n)+(forProduct(id)?taglink(forProduct(id)):' · 未单列')+'</div>').join('')||'无直接生产原料';
  const buyers=f.prices.filter(q=>q.listed===cc&&b.tape.firms.some(t=>t.code===q.origin&&Object.hasOwn(t.inputs,material)));
  const subst=f.prices.filter(q=>q.listed&&q.listed!==cc&&q.product===material).sort((a,b)=>effect(b)-effect(a));
  const batch=self.yard;
  const bench=batch?'船厂库存 '+num(batch.$stored)+' / '+num(batch.$target)+'，挂买 '+num(batch.$requested)+'，实收 '+num(batch.$received)+'。':'船厂没有直接采购这一类物资。';
  return expl(esc(firm.code+' · '+firm.good)+'　配方 '+esc(firm.method)+' · '+esc(b.materials[material]?.analogy||'')+'。'+bench)+
    '<div class="branchgrid"><div class="branch"><b>上游投入</b>'+recipe+'</div><div class="branch selected"><b>当前产品</b>'+taglink(self)+'<div>库存水位 '+ratio(self.ratio)+'</div>经营模块 '+(self.working??0)+' / '+(self.capacity??0)+'<div>缺料模块 '+(self.gap??0)+'</div></div>'+
    '<div class="branch"><b>本国下游</b>'+(buyers.map(taglink).join('')||'没有匹配的上市客户')+'</div></div>'+
    expl('其他国家的同类供应商 · 点击可查看价格')+'<div class="branchgrid">'+subst.map(t=>'<div class="branch">'+taglink(t)+'</div>').join('')+'</div>'+expl('原料数量依据本机产品配方。具体设施选择、替代采购与转单力度由场景给定。');
}
function macroSheet(p){
  const f=now(),cc=p.cc==='XSE'?scenario.d:p.cc,r=reg(cc);
  if(!r)return empty('选择一个国家查看。');
  const score=p=>p>0?num(p/10000,1)+' 万':'0';
  return expl(esc(cc+' · '+region(cc).name+' · '+region(cc).currency)+'　'+esc(r.fx||''))+
    kpis([['最近一小时被毁估值',score(r.loss)+' Cr'],['同期交付估值',score(r.built)+' Cr'],['损失 / 交付',r.replacement>=0?num(r.replacement,2)+'×':'无交付样本'],['暴露产能',ratio(r.visible)],['战局烈度',ratio(r.weight)],['船厂缺口',ratio(r.shortage)]])+
    grid(['派系','汇率差','控制区','主力舰','损失 / 物流','开工模块','在岗','排队'],f.regs.map(q=>row([q.cc,ink(effect(find(f,q.currency))),q.land,q.shipCount,q.navy+' / '+q.transport,q.running+' / '+q.capacity,num(q.workers),q.queued],q.currency,q.cc===cc)))+
    expl('汇率差为相对无干预路径的差额。损失只计被击毁的受监测舰艇，交付估值只计同口径船型。没有分母时不推断船厂理论产能。');
}
function causalSheet(p){
  if(!p.earnings)return p.type===3?macroSheet(p):p.type===4?chainSheet(p):
    expl(esc(p.why))+grid(['指数成分','模拟股本','价格','相对对照'],now().prices.filter(q=>q.type===1&&q.valid&&(p.cc==='XSE'||q.cc===p.cc)&&(!p.group||p.group===q.group)).map(q=>row([esc(q.name),num(q.shares),cash(q.px),ink(effect(q))],q.id)));
  const v=p.earnings,arr=causes(p),limit=Math.max(100,...arr.map(([k,v])=>Math.abs(v)));
  const mult=reg(p.cc);
  return expl(esc(p.name)+' · '+esc(p.firm)+'　'+esc(p.analogy||b.materials[p.product]?.analogy||'')+'。'+(p.network?esc(p.details):p.transfer?esc(p.transfer):'法人归属 '+esc(p.owner)+'，总部属地 '+esc(p.host)+'。'))+
    kpis([['经营估值 V',cash(v.v)],['市场溢价',ink(v.premium/100)],['预期价格',cash(v.expect)],['虚拟深度',num(v.depth)+' 股'],['模拟股本',num(p.shares)],['本轮新增压力',num(v.bp)+' bp']])+
    expl('当前烈度 '+ratio(mult.weight)+'，新冲突意外度 '+ratio(mult.surprise)+'。下表为本轮信号，100 基点 = 1%。平滑、衰减和限价会改变最终回报。')+
    (arr.length?'<div class="analyze">'+[0,1].map(col=>'<div>'+arr.filter((_,i)=>i%2===col).map(([key,n])=>factor(drivers[key.slice(1)],n,limit)).join('')+'</div>').join('')+'</div>':empty('本轮暂无新增压力。'))+
    expl('价值资金 '+num(v.value,1)+' bp　趋势资金 '+num(v.trend,1)+' bp　做市缓冲 '+num(v.maker,1)+' bp。均为数值模型，未向游戏派系账户发出交易。');
}
function renderSheet(){
  const p=current();if(!p)return;
  activate('#tabs','view',tab);show('filterbar',tab==='board');show('pages',tab==='board');
  const scroll=$('sheet').querySelector('.gridscroll')?.scrollLeft||0;
  if(tab==='board')marketTable();
  else if(tab==='trial'){html('sheet',orderSheet(p));estimate()}
  else html('sheet',({factory:facilitySheet,chain:chainSheet,macro:macroSheet,cause:causalSheet}[tab])(p));
  const currentGrid=$('sheet').querySelector('.gridscroll');if(currentGrid)currentGrid.scrollLeft=scroll;
}
on('guide',()=>$('about').showModal());on('dismiss',()=>$('about').close());
html('guideText','<h3>这次推演怎么读</h3><p>先选情景，点击播放或拖动时间轴。T+00 是事件发生时刻，公开标线是交易所收到信息的时刻。开启前线直报可提前看到局部情况，不会改变报价。切换战局时计算条件相同、唯独没有这场冲击的对照路径。卡片和“相对对照”显示两条路径的同期价差。</p>'+
'<h3>如何比较试单</h3><p>回到 T+00，选择「模拟下单」，做多或做空。推演账户与游戏隔离，使用 Mod 的手续费、仓位、强平与封板规则。试单会保留在时间轴上。回看早先时刻不会重复成交，回到过去新增试单前会询问是否改写后面的操作。改换场景将重置账户。</p><h3>取自 X4 的部分</h3><p>本机已有的 9A 离线样本含 13 个上市阵营、627 座生产站、134 个产品组。使用其主营产品、站点代码、库存和卖价历史、模块统计及 9.00 配方。起点可选固定末次采样，或按游戏分钟叠加约 11 分钟原始记录，用完后保持末值。另纳入 XEN 的 27 座能量电池站，以单次观测均价和总库存起算。XEN 船厂与矿运网络按运营数据估值。数量按站点重分配。薄弱市场拆分独立生产站，IPO 单列。</p>'+
'<h3>由沙盘给定的部分</h3><p>星区部署和名称示例、舰种配置、战损估值、工人、货舱目标、船厂和分流订单属于推演输入。含 XEN 的战局沿用敌对关系。第三方只在具备匹配产品时直接承接转单。行业估值、货币、股本和深度属于金融模型。没有游戏存档连接、没有真实交易，也不读取钱包。</p>'+
'<h3>时间与价格</h3><p>每步为 1 游戏分钟。45 分钟交易，15 分钟休市，各地错峰。股票单步最多 ±3%，本时段相对前收最多 ±10%。本地股指下跌达到 7% 后，股票和本地股指每时段至多熔断一次，最长 5 分钟。外汇显示一单位的四位小数汇率，每手计 100 单位。不同品种不共用涨跌停。上市地须连续三次复核；XEN 在零号节点交易所上市。蓝线为报价，橙线为平滑经营估值，虚线为无干预对照。K 线按相邻采样生成，不补造盘中极值。均线为当前时间轴的 MA5 和 MA20。</p>'+
'<h3>数据流</h3><p>输入只改变模拟的 X4 对象和事件。公开后提交给本页内置的 Mod 脚本解释器，计算价格和指数。前线直报与两方战报属于可见性实验，不能当作已实测的游戏卫星接口。即时快讯会聚合，重复传闻不会二次计价。MD 版本指纹 <strong>'+esc(b.hash)+'</strong>。</p>');
window.addEventListener('error',e=>failure(e.message));
changeScenario('siege');

import {makeChart} from './chart.js';
const $=id=>document.getElementById(id);
const chart=makeChart();
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const amount=(x,p=2)=>Number.isFinite(x)?x.toLocaleString('en-US',{minimumFractionDigits:p,maximumFractionDigits:p}):'—';
const cash=x=>amount(x/100),signed=x=>(x>0?'+':'')+cash(x),whole=x=>amount(x,0);
const pos=n=>n>0?'positive':n<0?'negative':'';
const stamp=m=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(Math.floor(m%60)).padStart(2,'0');
const scale=s=>s.kind===3?1e4:100;
const price=(s,n=s.price)=>s.unpriced&&n===0?'—':amount(n/scale(s),s.kind===3?4:2);
const inputPrice=s=>s.unpriced?'':(s.price/scale(s)).toFixed(s.kind===3?4:2);
const unit=s=>s.kind===1?'股':s.kind===3?'手':'份';
const rate=s=>s.price===s.delta?0:100*s.delta/(s.price-s.delta);
const pct=n=>(n>0?'+':'')+amount(n)+'%';
const ret=s=>s.valid?pct(rate(s)):'—';
const direction=p=>p.side===0?'现货':(p.side===1?'多 ':'空 ')+p.lev+'×';
const riskLine=(p,s)=>p.liq>0&&p.side!==0?price(s,p.liq):'—';
const kinds=['','股票','指数','外汇','期货'];
const orderName={1:'买入',2:'做多','-1':'卖出','-2':'做空'};
const titles={buy:'买入',sell:'卖出',long:'做多',short:'做空',bid:'买入',ask:'卖出',limitlong:'做多',limitshort:'做空',
  cancel:'撤单',increase:'补仓',reduce:'减仓',close:'平仓',fund:'追加保证金',guard:'止盈止损',autofund:'自动追保',
  stopfund:'关闭追保',atexit:'到价平仓',noexit:'撤销到价平仓'};
const labels=['持仓','挂单','成交','相关消息','资料'];
let newsScope='related';
const relevance=(n,id=symbol)=>n.links?.['s'+id]??(n.links==null&&!n.personal&&n.category!==4&&n.id===id?'直接':'');
const relatedNews=()=>book.news.filter(n=>relevance(n)).reverse();
const sources=['全部','已核实','传闻','风险','账户','复核'];
const newsStates=new Map(Object.entries({
  verified:['已核实','accent'],confirmed:['已证实','accent'],rumour:['传闻','gold'],claim:['单方','review'],
  early:['待核','gold'],warning:['预警','warning'],unresolved:['未证实','review'],review:['复核','review'],
  account:['账户','muted'],notice:['公告','muted'],position:['披露','muted'],cleared:['已缓解','accent']
}));
function newsStatus(n){
  const [label,tone]=newsStates.get(n.status)||[sources[n.category]||'公告','muted'];
  return `<strong class="status ${tone}">${esc(label)}</strong>`;
}
function newsImpact(n){
  const effect=n.effects?.['s'+symbol];
  if(!effect||![-1,0,1].includes(effect.side))return '';
  const label=effect.side>0?'利好':effect.side<0?'利空':'中性';
  return `<strong class="impact ${pos(effect.side)||'neutral'}">${label} · ${esc(effect.why)}</strong>`;
}
function matchesChannel(n,k){
  if(!k)return true;
  if(k===2)return n.category===2&&!n.rumour;
  if(k===9)return n.rumour;
  return k===n.category||k===n.beat||(k===4&&n.personal);
}
const names={offline:'游戏未启动',waiting:'等待游戏授权',connecting:'同步行情中',stale:'连接中断',paused:'游戏暂停',seta:'SETA 加速',running:'游戏运行中',lost:'助手离线'};
const tip={offline:'助手已就绪，等待本机 X4 启动。',waiting:'已检测到 X4，尚未收到本局行情。',connecting:'游戏正在发送首笔行情。',stale:'游戏心跳中断，交易已锁定。恢复连接后将读取最新账本。',lost:'无法连接本机助手。请启动「启动网页交易.cmd」并从游戏重新打开。'};
const row=(k,v,cls='')=>`<div class="row"><span>${esc(k)}</span><strong class="${cls}">${esc(v)}</strong></div>`;
const empty=text=>`<div class="empty">${esc(text)}</div>`;
const option=(v,label)=>`<option value="${esc(v)}">${esc(label)}</option>`;
const chosen=(root,key,value)=>$(root).querySelectorAll('button').forEach(el=>el.classList.toggle('on',el.dataset[key]===String(value)));
const integer=(n,max=1000000)=>/^\d{1,10}$/.test(n)&&+n>0&&+n<=max?+n:0;
function decimal(value,base=100,max=1e9){
  const n=value.trim(),parts=n.split('.');
  if(!/^\d+(?:\.\d*)?$/.test(n)||n.length>14||(parts[1]?.length||0)>Math.log10(base))return 0;
  const result=Number(parts[0])*base+Number((parts[1]||'').padEnd(Math.log10(base),'0'));
  return result>0&&Number.isSafeInteger(result)&&result<=max?result:0;
}
const getPref=(k,d)=>{try{return localStorage.getItem('x4m.'+k)??d}catch{return d}};
const setPref=(k,v)=>{try{localStorage.setItem('x4m.'+k,v)}catch{}};
const favorites=new Set(getPref('fav','').split(',').filter(Boolean));
const steps=[1,10,100,1000],storedStep=+getPref('qtyStep','1');
let quantityStep=steps.includes(storedStep)?storedStep:1;
const maxLev=()=>book?.account?.maxlev??5;
const paused=s=>Math.abs(s.order)===2&&(s.legacyhold||s.orderlev>maxLev());
function sizeTools(s,id){
  return steps.slice(1).map(n=>`<button data-input="${id}" data-size="${n}">${whole(n)}${unit(s)}</button>`).join('')+
    `<select id="${id}Step" data-qty-step aria-label="${id==='quantity'?'数量':'调仓数量'}步长">${steps.map(n=>`<option value="${n}"${n===quantityStep?' selected':''}>步长 ${whole(n)}</option>`).join('')}</select>`;
}
function markSize(id){
  const value=integer($(id).value);
  document.querySelectorAll('[data-input="'+id+'"][data-size]').forEach(el=>el.classList.toggle('on',+el.dataset.size===value));
}
let token=sessionStorage.getItem('x4m.browser')||'';
let state={},book=null,items=new Map(),symbol=0,ticket=0,kind=1,tab=0,channel=0,sort='',ascending=false,
  page=1,pageSize=10,favOnly=false,period=1,ma=true,marks=true,contract=false,side=1,reload=false;
let detail=null,detailError='',detailRequest=0,polling=false,noticeTimer,draft=null,confirmation=null,sending=false;
const current=()=>items.get(symbol);
const activePosition=()=>book?.positions.find(p=>p.symbol===symbol&&p.ticket===ticket);
const regionOf=s=>book?.regions[s.region-1];
const compact=()=>matchMedia('(max-width:960px),(max-height:595px)').matches;
function flag(s){
  const region=regionOf(s);
  if(s.retired)return '已退市';
  if(s.unpriced)return '待报价';
  if(s.id===10&&book.minute<60)return book.minute<45?'申购中':'待上市';
  if(s.kind<=2&&region?.halt>book.minute)return '熔断 '+(region.halt-book.minute)+' 分';
  if(s.kind===1&&s.band)return s.band===1?'涨停':'跌停';
  if(!s.valid)return '暂停报价';
  return s.open?(s.kind>2?'连续交易':'开市'):'休市';
}
function toast(msg,bad=false){
  clearTimeout(noticeTimer);
  $('toast').classList.toggle('bad',bad);$('toast').querySelector('span').textContent=msg;
  $('toast').hidden=false;
  if(!bad)noticeTimer=setTimeout(()=>$('toast').hidden=true,6500);
}
async function api(url,body,key=token){
  const headers={};if(key)headers.Authorization='Bearer '+key;
  if(body)headers['Content-Type']='application/json';
  const response=await fetch(url,{method:body?'POST':'GET',cache:'no-store',headers,body:body?JSON.stringify(body):undefined,
    signal:AbortSignal.timeout(9000),referrerPolicy:'no-referrer'});
  const value=await response.json();
  if(!response.ok){const e=new Error(value.error||'请求未完成');e.status=response.status;throw e}
  return value;
}
function screen(name){
  $('desk').dataset.view=name;
  chosen('narrow','screen',name);
  if(compact())$('desk').scrollTop=0;
}
function closeModal(){
  $('modal').close();draft=confirmation=null;
}
function modal(title,body){
  $('modalBody').innerHTML=`<div class="modalTitle">${esc(title)}<button data-act="back" aria-label="关闭对话框">×</button></div>${body}`;
  if(!$('modal').open)$('modal').showModal();
}
function visible(enabled){
  $('lobby').hidden=enabled;
  for(const id of ['desk','footer','metrics','narrow','timer'])$(id).hidden=!enabled;
}
function suspend(message){
  if(book){
    if(confirmation||draft)closeModal();
    book=null;detail=null;items.clear();detailRequest++;chart(null);
    for(const id of ['list','instrument','facts','history','current','estimate','nav','cash','profit','orderCode','tabs','ohlc','footStatus'])$(id).replaceChildren();
    $('price').value='';$('submit').disabled=true;$('toast').hidden=true;
  }
  $('lobbyTitle').textContent=state.connected?'请从游戏中打开交易台':names[state.state]||'等待连接';
  $('reason').textContent=message||tip[state.state]||'此标签页尚未获得本局交易权限。请在游戏内点击「网页交易」或「重开网页」。';
  const status=(id,label,ok)=>{
    $(id).textContent=label;
    $(id).dataset.ok=String(ok);
  };
  const host=!!state.version,game=state.state==='waiting'||state.state==='connecting'||!!state.connected;
  status('assistantState',host?'已连接 · '+state.version:'未连接',host);
  status('gameState',game?'已检测':state.state==='offline'?'未启动':'待检测',game);
  status('accessState',state.state==='connecting'?'同步中':state.state==='stale'?'已暂停':'未授权',false);
  $('guardHint').hidden=state.state!=='waiting';
  visible(false);
}
function showStatus(){
  $('state').textContent=names[state.state]||'连接中';
  $('status').className=state.connected&&state.state!=='paused'?'live':'wait';
  const sec=Math.max(0,state.nextSeconds||0);
  $('count').textContent=stamp(sec);
  $('ring').setAttribute('stroke-dasharray',Math.min(60,sec)+' 60');
  $('clock').textContent='交易所时间  '+stamp(state.minute||0);
  $('latency').textContent='心跳 '+Math.max(0,state.heartbeatMs||0)+' ms';
  $('footStatus').textContent=state.state==='paused'?'游戏已暂停，恢复后可继续交易':state.busy?
    '游戏中有待确认操作，网页暂时只读':'已连接本局   ·   行情 #'+state.rev+'   ·   交易与持仓由 X4 结算';
  const lock=state.state==='paused'?'游戏暂停中，委托已锁定。':state.busy?'等待游戏处理当前操作。':'';
  $('onlineNotice').textContent=lock;$('onlineNotice').hidden=!lock;
  if(confirmation&&(!state.canTrade||state.rev!==confirmation.rev||Date.now()>confirmation.until)&&!sending){
    closeModal();toast('预览已失效，请重新核对行情。',true);
  }
}
async function poll(){
  if(polling){reload=true;return}
  polling=true;
  try{
    const reply=await api('/api/v1/status');
    const prior=state;state=reply.status;
    showStatus();
    if(!state.connected||!reply.authorized){
      if(!reply.authorized&&token){sessionStorage.removeItem('x4m.browser');token=''}
      suspend();return;
    }
    const fresh=!book||prior.session!==state.session;
    if(fresh||book.rev!==state.rev||reload){
      reload=false;
      const data=await api('/api/v1/snapshot');
      const reset=fresh||!data.items.some(s=>s.id===symbol);
      book=data;items=new Map(book.items.map(s=>[s.id,s]));
      if(reset){
        symbol=book.selected;ticket=0;kind=current().kind;tab=0;channel=0;page=1;favOnly=false;newsScope='related';
        $('currentOnly').checked=false;$('search').value='';
        document.documentElement.classList.toggle('green',getPref('green',book.red?'0':'1')==='1');
        resetTicket();screen('chart');
      }
      if(!activePosition())ticket=book.positions.find(p=>p.symbol===symbol)?.ticket||0;
      visible(true);
      renderFilters(reset);measure();render();
      loadDetail();
    }else if(state.canTrade!==prior.canTrade) {
      estimate();renderLedger();renderCurrent();
      if(state.canTrade&&detailError)loadDetail();
    }
  }catch(err){
    state={state:err.status?'stale':'lost',canTrade:false};
    showStatus();suspend(err.status?err.message:'');
  }finally{polling=false}
}

function renderFilters(reset=false){
  const region=$('region'),sector=$('sector');
  const oldRegion=reset?'':region.value,oldSector=reset?'':sector.value;
  region.innerHTML=option('','全部交易所')+book.regions.map((r,i)=>option(i+1,r.code+' · '+r.title)).join('')+option(0,'全市场');
  sector.innerHTML=option('','全部行业')+[...new Set(book.items.map(s=>s.industry).filter(Boolean))].map(f=>option(f,f)).join('');
  region.value=oldRegion;sector.value=oldSector;
  sector.hidden=kind!==1;
  chosen('types','type',kind);
}
function measure(){
  const h=$('list').clientHeight;
  if(!h)return;
  const size=Math.max(3,Math.floor(h/(innerHeight>900?56:47)));
  if(size!==pageSize||h>0){
    pageSize=size;
    $('list').style.setProperty('--rowH',Math.max(44,Math.floor(h/pageSize))+'px');
    if(book)renderMarket();
  }
}
new ResizeObserver(measure).observe($('list'));
function renderMarket(){
  const q=$('search').value.trim().toLowerCase().split(/\s+/),region=$('region').value,f=$('sector').value;
  const token=q.length===1?(/^(x族|x组)$/.test(q[0])?'XEN':q[0].replace(/-$/,'').toUpperCase()):'';
  const venue=token?book.regions.findIndex(r=>r.code===token)+1:0;
  const results=book.items.filter(s=>s.kind===kind&&(!region||s.region===+region)&&(!f||kind!==1||f===s.industry)&&
    (!favOnly||favorites.has(s.origCode||s.code))&&(venue?s.region===venue:q.every(word=>[s.code,s.name,s.good,s.industry,s.origCode,regionOf(s)?.title,regionOf(s)?.code,s.hq,s.analogy].join(' ').toLowerCase().includes(word))));
  if(sort)results.sort((a,b)=>(ascending?1:-1)*(sort==='name'?a.name.localeCompare(b.name,'zh-CN'):sort==='rate'?rate(a)-rate(b):a.price-b.price));
  for(const el of document.querySelectorAll('[data-sort]')){
    const label={name:'标的',price:'最新价',rate:'涨跌幅'}[el.dataset.sort];
    el.textContent=label+(el.dataset.sort===sort?(ascending?' ↑':' ↓'):'');
  }
  const pages=Math.max(1,Math.ceil(results.length/pageSize));
  page=Math.min(Math.max(1,page),pages);
  $('total').textContent=results.length;
  $('subtotal').textContent='共 '+results.length+' 个标的';$('pages').textContent=page+' / '+pages;
  $('prev').disabled=page===1;$('next').disabled=page===pages;
  $('fav').classList.toggle('on',favOnly);
  $('list').innerHTML=results.slice((page-1)*pageSize,page*pageSize).map(s=>{
    const star=favorites.has(s.origCode||s.code);
    return `<div class="ticker asset ${s.id===symbol?'selected':''}" role="button" tabindex="0" data-symbol="${s.id}" title="${esc(s.name+' · '+flag(s))}">
      <div><b>${esc(s.name.replace(/^[A-Z]{3} /,''))}</b><small><button class="star ${star?'saved':''}" data-star="${s.id}" aria-label="自选 ${esc(s.code)}">${star?'★':'☆'}</button>${esc(s.code)}${s.qty||s.lots?' · 持':''}</small></div>
      <strong class="${pos(s.delta)}">${price(s)}</strong><span class="${pos(s.delta)}">${ret(s)}</span></div>`;
  }).join('')||empty('没有匹配的标的。请调整关键词、分类或自选筛选。');
  const up=results.filter(s=>s.delta>0&&s.valid).length,dn=results.filter(s=>s.delta<0&&s.valid).length,flat=results.length-up-dn;
  $('breadth').innerHTML=`<div><span class="positive">涨 ${up}</span><span>平 / 停 ${flat}</span><span class="negative">跌 ${dn}</span></div><div class="meter"><i></i><i></i><i></i></div>`;
  $('breadth').querySelectorAll('i').forEach((el,i)=>el.style.flex=[up,flat,dn][i]);
}
function resetTicket(){
  contract=current().kind===4;side=1;
  $('quantity').value='10';$('method').value='market';$('price').value=inputPrice(current());
  $('leverage').value='5';$('auto').checked=false;$('cap').value='1000';
}
function pick(id,t=0,toTrade=false){
  if(!book||!items.has(id))return;
  const changed=id!==symbol;
  symbol=id;ticket=t||book.positions.find(p=>p.symbol===symbol)?.ticket||0;
  if(changed){
    detail=null;detailError='';resetTicket();
    newsScope='related';channel=0;
    if(tab===4||tab===3)$('history').scrollTop=0;
    if(kind!==current().kind){kind=current().kind;$('search').value='';renderFilters(true);page=1}
  }
  if(compact())screen(toTrade?'trade':'chart');
  render();if(changed||!detail)loadDetail();
  if(toTrade)$('current').scrollIntoView({block:'nearest'});
}
function draw(){
  if(!current())return;
  chart(detail||detailError?{item:detail||current(),position:activePosition(),marks,ma,period,missing:detailError}:null);
  $('periods').hidden=period===1;
  chosen('modes','period',period===1?1:3);chosen('periods','period',period);
  $('ma').classList.toggle('on',ma);$('marks').classList.toggle('on',marks);
}
async function loadDetail(){
  const request=++detailRequest,rev=book.rev,id=symbol,s=current();
  detailError='';
  if(s.tape||s.bars)detail=s;
  else{
    detail=null;draw();
    try{
      const info=await api('/api/v1/instruments/'+id);
      if(!book||request!==detailRequest||symbol!==id||book.rev!==rev)return;
      if(info.rev!==rev){reload=true;return}
      detail=info.item;
    }catch(err){
      if(!book||request!==detailRequest||symbol!==id)return;
      if(err.status===409&&state.state!=='paused')reload=true;
      detailError=err.message;
    }
  }
  renderQuote();draw();if(tab===4)renderLedger();
}
function renderQuote(){
  const s=current(),region=regionOf(s),d=detail?.id===s.id?detail:s;
  const star=favorites.has(s.origCode||s.code);
  $('instrument').innerHTML=`<div class="headline"><h2 title="${esc(s.name)}">${esc(s.name)}<button class="star ${star?'saved':''}" data-star="${s.id}" aria-label="切换自选">${star?'★':'☆'}</button></h2>
    <div><strong>${esc(s.code)}</strong><span class="badge ${s.open?'good':'wait'}">${esc(flag(s))}</span>${esc(region?.venue||'星海综合市场')}</div></div>
    <div class="latest ${pos(s.delta)}"><strong>${price(s)}</strong><div><b>${ret(s)}</b><b>${s.delta>0?'+':''}${price(s,s.delta)}</b></div></div>`;
  const refs=[['参考价',price(s,s.price-s.delta)]];
  if(s.kind===1){
    if(s.ceiling)refs.push(['涨停',price(s,s.ceiling)],['跌停',price(s,s.bottom)]);
    if(d.modules!=null&&s.network!=='haul')refs.push(['开工',(d.running??'—')+'/'+d.modules]);
    refs.push(s.network==='haul'?['矿运船',region?.tradeCount??'—']:['样本站',s.samples??'—']);
  }else{
    refs.push(['品种',kinds[s.kind]],s.kind===4?['距结算',Math.max(0,s.expiry-book.minute)+' 分']:['所属',region?.title||'全市场']);
    if(s.kind===3)refs.push(['每手','100 单位']);
  }
  $('facts').innerHTML=refs.map(([k,v])=>`<span>${esc(k)}<strong>${esc(v)}</strong></span>`).join('')+
    '<button data-tab="4">'+(s.kind===1?'公司资料':'品种资料')+' ›</button>';
  const related=relatedNews(),lead=related[0],preview=$('leadNews');
  preview.hidden=!lead;
  preview.title=lead?.text||'';
  preview.innerHTML=lead?`<b>相关消息 · ${related.length}</b><span>${newsStatus(lead)} ${newsImpact(lead)}　${stamp(lead.minute)}　${esc(relevance(lead))} · ${esc(lead.text)}</span>›`:'';
}
function render(){
  if(!book)return;
  if(detail&&detail.id!==symbol)detail=null;
  renderMarket();renderQuote();draw();estimate();renderCurrent();renderLedger();
}

function table(head,rows){
  return `<table><thead><tr>${head.map(k=>'<th>'+k+'</th>').join('')}</tr></thead><tbody>${rows}</tbody></table>`;
}
const stockLink=s=>s?`<button class="link" data-symbol="${s.id}">${esc(s.name)}</button><small>${esc(s.code)}</small>`:'—';
function renderLedger(){
  const positions=book.positions.filter(p=>!$('currentOnly').checked||p.symbol===symbol);
  const orders=book.items.filter(s=>s.order&&(!$('currentOnly').checked||s.id===symbol));
  const counts=[positions.length,orders.length];
  $('tabs').innerHTML=labels.map((k,i)=>`<button data-tab="${i}" class="${tab===i?'on':''}">${k}${i<2?'<b>'+counts[i]+'</b>':''}</button>`).join('');
  $('currentOnly').parentElement.hidden=tab===4||tab===3;
  let html='';
  const no=['还没有持仓。成交后可在这里查看浮盈和强平线。','暂无待成交委托。','暂无成交记录。','暂无该频道的消息。','等待游戏提供详情。'];
  if(tab===0&&positions.length){
    html=table(['标的 / 仓位','数量','均价','预计强平','浮盈 Cr','操作'],positions.map(p=>{
      const s=items.get(p.symbol);if(!s)return '';
      return `<tr class="${ticket===p.ticket?'selected':''}"><td>${stockLink(s)}</td><td>${whole(p.qty)}<small>#${p.ticket} · ${direction(p)}</small></td><td>${price(s,p.entry)}</td><td>${riskLine(p,s)}</td><td class="${pos(p.pnl)}">${signed(p.pnl)}<small class="${pos(p.pnl)}">${pct(100*p.pnl/Math.max(1,p.margin))}</small></td><td><button class="smallAct" data-position="${p.ticket}">管理</button></td></tr>`;
    }).join(''));
  }else if(tab===1&&orders.length){
    html=table(['标的','方向','触发 / 限价','数量','冻结 Cr','操作'],orders.map(s=>`<tr><td>${stockLink(s)}</td>
      <td>${orderName[s.order]}${Math.abs(s.order)===2?' '+s.orderlev+'×':''}${s.legacyhold?' · 旧单暂停，请撤单后重挂':paused(s)?' · 超上限暂停':''}</td>
      <td>${s.trigger===1?'≥ ':s.trigger===-1?'≤ ':''}${price(s,s.limit)}</td><td>${whole(s.size)}</td><td>${cash(s.locked)}</td>
      <td><button class="danger" data-cancel="${s.id}" ${state.canTrade?'':'disabled'}>撤单</button></td></tr>`).join(''));
  }else if(tab===2){
    const fills=book.fills.filter(f=>!$('currentOnly').checked||f.id===symbol).reverse();
    html=fills.map(f=>`<div class="story"><time>${stamp(f.minute)}</time><p>${esc(f.text)}</p>${items.has(f.id)?`<button class="newsLink" data-symbol="${f.id}">${esc(items.get(f.id).code)}</button>`:''}</div>`).join('');
  }else if(tab===3){
    const scoped=newsScope!=='all',pool=scoped?relatedNews():[...book.news].reverse();
    const channels=book.channels?.length?book.channels:sources.map(name=>({name}));
    const data=pool.filter(n=>matchesChannel(n,channel)&&(newsScope!=='direct'||n.id===symbol));
    html='<div class="filtersLine">'+[['related',current().code+' 相关'],['direct','直接报道'],['all','全市场']].map(([key,label])=>
      `<button class="${newsScope===key?'scope':''}" data-scope="${key}">${esc(label)}</button>`).join('')+
      channels.map(({name,hint},i)=>scoped&&i===4?'':`<button class="${i===channel?'on':''}" data-channel="${i}" title="${esc(hint||'')}">${esc(name)}</button>`).join('')+'</div>';
    if(channels[channel]?.hint)html+='<p class="newsHint muted">'+esc(channels[channel].hint)+'</p>';
    html+=data.map(n=>`<div class="story"><time>${stamp(n.minute)}</time>${newsStatus(n)}<span class="source">${esc(n.source||sources[n.category]||'交易所')}</span>
      <p>${scoped?newsImpact(n)+'<span class="relation">'+esc(relevance(n))+'</span>':''}${esc(n.text)}${n.asof<n.minute?'<small>发生于 '+stamp(n.asof)+' · 延迟 '+(n.minute-n.asof)+' 游戏分钟</small>':''}</p>${items.has(n.id)?`<button class="newsLink" data-symbol="${n.id}">${esc(items.get(n.id).code)} ›</button>`:''}</div>`).join('')||empty(scoped?'该标的暂无符合条件的消息。可切换到全市场查看。':no[tab]);
  }else if(tab===4){
    const s=detail?.id===symbol?detail:current(),region=regionOf(s);
    const driverNames={cycle:'区域景气',hq:'总部',war:'战局',input:'原料成本',clients:'下游',peers:'同业',freight:'航运',news:'消息',trend:'趋势',maker:'流动性',value:'估值回归',
      flag:'属地变化',mood:'情绪',yard:'造船缺料',fair:'经营',bid:'出厂报价',inventory:'库存',run:'开工缺料',fleet:'造舰军需',construction:'建站',
      front:'战线',diplomacy:'外交商路',competition:'玩家竞争',energy:'电价',attack:'舰队与受袭',operations:'劳力与仓储',
      network:'运营规模',territory:'XEN 扩张',supply:'矿硅补给',opening:'开盘校正',launch:'船坞交付',funds:'席位净买卖',lanes:'航路遇险'};
    const effects=Object.entries(s.drivers||{}).filter(([,v])=>typeof v==='number'&&v!==0).sort((a,b)=>Math.abs(b[1])-Math.abs(a[1]));
    const line=(k,v)=>v==null||v===''?'':`<p><span class="muted">${esc(k)}　</span>${esc(v)}</p>`;
    html=`<div class="report"><p><b>${esc([s.code,s.name,s.industry||kinds[s.kind]].filter(Boolean).join(' · '))}</b></p>`;
    const related=relatedNews();
    html+='<p><button class="link" data-tab="3" data-scope="related">相关消息 '+related.length+' ›</button>　'+(related.length?esc(related[0].text):'暂无相关报道')+'</p>';
    if(s.kind===1){
      html+=line('上市地',[region?.title,region?.venue,s.network==='haul'?whole(region?.tradeCount)+' 艘矿运船':whole(s.plants)+' 座基地',whole(s.shares)+' 股'].filter(Boolean).join(' · '))+
        line('主营',s.good||'待采样')+line('现实类比',s.analogy)+line(s.network?'运营网络':'总部',String(s.hq||'').replace(/^总部\s*/,'')||'待核实，暂用汇总数据。')+
        (s.network?'':line('属地与站主',`${s.hostName||'待定'} · ${s.ownerName||'待核实'}${s.contested?' · 争夺中':''}`));
    }
    html+=line('报价依据',s.why||detailError||(!detail?'正在读取本局资料…':'等待有效报价。'));
    if(s.kind===1&&detail?.id===symbol){
      const v=s.valuation;
      const quoted=s.samples>0;
      html+=(s.network?'':line('工厂报价',quoted?`${whole(s.samples)} 座报价站，均价 ${cash(s.ask)} Cr，库存 ${whole(s.stock)}。`:'暂未取得有效报价，均价与库存留空。'))+
        line('经营估值',v?.fair!=null?`${cash(v.fair)} Cr，预期价 ${cash(v.target)} Cr，虚拟深度 ${whole(v.depth)}。`:'等待有效的生产与供需样本。')+
        (s.network?'':line('生产样本',`${whole(s.running)} / ${whole(s.modules)} 模块开工，缺料 ${whole(s.blocked)}，在岗 ${whole(s.staff)} 人。`))+
        line('经营观察',s.detail)+line('上游原料',s.materials||'暂无可识别的模块原料')+
        line('下游客户',s.network==='haul'?'XEN 自动造舰':s.clients||'暂无可比的本地上市客户')+line('关注',s.hint);
    }
    if(effects.length)html+='<h3>影响估算 · 基点</h3><div class="signals">'+effects.map(([key,n])=>`<span>${esc(driverNames[key]||key)} <b class="${pos(n)}">${n>0?'+':''}${amount(n,1)}</b></span>`).join('')+'</div>';
    if(region)html+='<h3>派系观察</h3>'+line(region.code,region.report)+line('货币',region.currency)+line('汇率驱动',region.fxnote);
    if(s.why)html+=line('状态',detailError);
    html+='</div>';
  }
  $('history').innerHTML=html||empty(no[tab]);
}

function executionFee(s,price,qty){
  const base=Math.ceil(price*qty/1000),depth=s.bookDepth||0;
  if(!depth||s.retired)return base;
  const over=n=>Math.max(0,qty-Math.max(0,Math.floor(n)-(s.swept||0)));
  return base+Math.ceil(price*(qty*(s.spreadBP||0)+6*over(depth/10)+16*over(depth/2)+33*over(depth))/10000);
}
function buildOrder(){
  const s=current(),method=$('method').value,limit=method!=='market',selling=!contract&&side===-1;
  const lev=contract?+$('leverage').value:1;
  const op=contract?(side===1?(limit?'limitlong':'long'):(limit?'limitshort':'short')):(selling?(limit?'ask':'sell'):(limit?'bid':'buy'));
  const level=limit?decimal($('price').value,scale(s),10000000):0;
  const qty=integer($('quantity').value);
  const trigger=method==='up'?1:method==='down'?-1:0;
  const automated=contract&&$('auto').checked,autocap=automated?decimal($('cap').value):0;
  const blocked=!selling&&((s.band===1&&side===1)||(s.band===-1&&side===-1));
  const immediate=limit&&!trigger&&s.open&&!blocked&&(side===1?s.price<=level:s.price>=level);
  const quote=limit&&!immediate?level:s.price;
  const opposite=contract&&(!limit||immediate)?book.positions.reduce((n,p)=>n+(p.symbol===s.id&&p.side===-side?p.qty:0),0):0;
  const offset=Math.min(qty,opposite),left=qty-offset;
  const gross=quote*qty,margin=Math.ceil(quote*left/lev),fee=executionFee(s,quote,qty);
  const cost=Math.max(margin,Math.ceil(quote*left/8))+fee;
  const free=Math.max(0,s.qty-(s.order===-1?s.size:0));
  let max=selling?free:contract?1000000:Math.max(0,1000000-s.qty);
  if(!selling){
    let lo=0;
    if(!quote)max=0;
    while(lo<max){
      const n=Math.ceil((lo+max)/2);
      if(Math.ceil(Math.max(0,n-opposite)*quote/Math.min(8,lev))+executionFee(s,quote,n)<=book.account.cash)lo=n;
      else max=n-1;
    }
  }
  max=Math.max(max,opposite);
  const liq=contract&&left&&quote?(side===1?Math.floor((gross-Math.ceil(gross*3/(4*lev)))/qty):Math.ceil((gross+Math.ceil(gross*3/(4*lev)))/qty)):0;
  const error=!state.canTrade?'等待游戏恢复交易':!s.valid?'暂无有效报价':!limit&&!s.open?flag(s):limit&&s.order?'已有挂单，请先撤单':
    contract&&lev>maxLev()?'超过本局杠杆上限':limit&&!level?'请输入有效价格':!qty?'请输入 1 至 1,000,000 的整数数量':!limit&&blocked?'封板方向暂不可开仓':
    automated&&!autocap?'请填写自动追保累计上限':!selling&&!offset&&book.account.cash===0?'可用资金为 0 Cr。请在游戏内「银行上市 → 资金划转」入金。':
    qty>max?(selling?'可卖数量不足':'资金不足或超过持仓上限'):'';
  return {q:{op,symbol:s.id,price:s.price,rev:book.rev,qty,lev:contract?lev:2,limit:level,trigger,autocap},
    selling,quote,offset,fee,cost,gross,margin,liq,lev,max,error,immediate};
}
function estimate(){
  if(!book)return;
  const s=current(),account=book.account;
  $('nav').textContent=cash(account.nav);$('cash').textContent=cash(account.cash);
  $('profit').textContent=signed(account.floating);$('profit').className=pos(account.floating);
  $('orderCode').textContent=s.code;$('unit').textContent=unit(s);
  const tools=$('quantityTools');
  if(tools.dataset.unit!==unit(s)){tools.dataset.unit=unit(s);tools.innerHTML=sizeTools(s,'quantity')}
  markSize('quantity');
  chosen('product','contract',contract?1:0);chosen('side','side',side);
  $('product').firstElementChild.disabled=s.kind===4;
  $('buySide').textContent=contract?'做多':'买入';$('sellSide').textContent=contract?'做空':'卖出';
  $('leverageBox').hidden=$('autoBox').hidden=!contract;
  $('autoValue').hidden=!$('auto').checked;
  const top=maxLev();
  $('leverage').max=String(top);
  if(+$('leverage').value>top)$('leverage').value=String(top);
  const rank=account.rank;
  $('leverageNote').textContent=(rank?'Lv.'+rank.tier+' '+rank.name+' · ':'')+'当前上限 '+top+'×'+
    (rank?.target?' · '+whole(rank.xp)+' / '+whole(rank.target)+' XP 升至 '+rank.next+'×':'');
  for(const button of $('leverageSteps').children)button.hidden=+button.dataset.lev>top;
  $('multiplier').textContent=$('leverage').value+'×';
  chosen('leverageSteps','lev',$('leverage').value);
  const method=$('method').value;
  $('priceLabel').textContent=method==='market'?'市价':method==='limit'?'限价':'触发价';
  $('priceUnit').textContent=s.kind===3?'汇率':'Cr';
  $('price').readOnly=method==='market';
  if(method==='market')$('price').value=inputPrice(s);
  const {q,max,cost,fee,margin,gross,liq,selling,error,lev,immediate}=buildOrder();
  $('estimate').innerHTML=row(selling?'最多可卖':'最多可开',whole(max)+' '+unit(s))+
    row('委托金额',cash(gross)+' Cr')+
    (contract?row('所需保证金',cash(margin)+' Cr'):'')+row('交易费含价差与冲击',cash(fee)+' Cr')+
    (contract?row('预估强平价',liq>0?price(s,liq):'—','gold'):'')+
    row(selling?'预计卖出到账':q.limit&&!immediate?'预计冻结':'预计占用',cash(selling?gross-fee:cost)+' Cr','accent');
  $('estimate').lastElementChild.classList.add('total');
  $('risk').textContent=error||[q.trigger?'满足后按当期报价成交，跳价可能越过目标。':immediate?'限价已满足，会按当前报价成交。':'',
    contract?'逆向约 '+amount(75/lev,lev>100?3:2)+'% 可能触及强平线。':'',
    contract&&lev>100?'开仓费约占初始保证金的 '+amount(lev/10,1)+'%。':'',s.kind===3?'每手 100 单位。':''].join('');
  $('submit').disabled=!!error||sending;
  $('submit').textContent='预览'+titles[q.op]+' · '+s.code;
  $('submit').classList.toggle('sell',side===-1);
}
function renderCurrent(){
  const s=current(),all=book.positions.filter(p=>p.symbol===symbol),p=activePosition();
  $('current').innerHTML=`<div class="title"><h3>当前持仓</h3>${p?`<select id="tickets" aria-label="选择仓位">${all.map(t=>option(t.ticket,'#'+t.ticket+'  '+direction(t)+' · '+whole(t.qty)+unit(s))).join('')}</select>`:'<small>0 笔</small>'}</div>`;
  if(!p){
    $('current').insertAdjacentHTML('beforeend',s.order?'<button class="wide" data-tab="1">查看待成交委托</button>':empty('当前标的暂无仓位。'));
    return;
  }
  $('tickets').value=String(p.ticket);
  $('current').insertAdjacentHTML('beforeend',
    `<div class="gain ${pos(p.pnl)}">${signed(p.pnl)} <b>${pct(p.pnl*100/Math.max(1,p.margin))}</b></div>`+
    row('持仓均价',price(s,p.entry))+
    (p.side!==0?row('保证金',cash(p.margin)+' Cr')+row('预计强平价',riskLine(p,s),'gold')+
      row('自动追保',p.autoCap?cash(p.autoUsed)+' / '+cash(p.autoCap)+' Cr':'已关闭')+
      (p.exitWhen?row('到价平仓',(p.exitWhen>0?'≥ ':'≤ ')+price(s,p.exitPrice)):''):'')+
    '<div class="quick">'+['increase','reduce','close',...(p.side===0?[]:['fund','policy'])].map(op=>
      `<button data-manage="${op}" ${state.canTrade&&!(op==='increase'&&p.lev>maxLev())?'':'disabled'}>${titles[op]||'自动管理'}</button>`).join('')+'</div>'+
    (p.lev>maxLev()?'<small class="gold">此仓位超过当前上限，可追保、减仓或平仓。</small>':''));
}
function manage(op){
  const p=activePosition(),s=current();if(!p||!state.canTrade)return;
  draft={symbol:s.id,rev:book.rev,price:s.price,op,ticket:p.ticket};
  if(op==='close')return preview({...draft,qty:p.qty});
  const input=(id,label,value,tail='Cr')=>`<div class="number"><label for="${id}">${label}</label><input id="${id}" inputmode="decimal" value="${value}"><span>${tail}</span></div>`;
  let html=`<p>${esc(s.name)} · #${p.ticket} · ${direction(p)}</p>`+row('现有数量',whole(p.qty)+' '+unit(s))+row('持仓均价',price(s,p.entry));
  if(op==='policy'){
    html+='<div class="subhead">自动追保 · 本笔合约</div>'+row('累计已使用',cash(p.autoUsed||0)+' Cr')+
      input('autoLimit','累计上限',((p.autoCap||Math.max(100000,10000+(p.autoUsed||0)))/100).toFixed(2))+
      '<p>仅动用股票账户可支配资金。达到上限后不再追加，关闭后已用额度仍保留。</p>'+
      '<div class="actions"><button data-policy="autofund">设置追保</button>'+(p.autoCap?'<button data-policy="stopfund">关闭追保</button>':'')+'</div>'+
      '<div class="subhead">按目标价退出全部剩余数量</div>'+
      '<div class="inputRow"><label for="exitWhen">触发条件</label><select id="exitWhen"><option value="1">涨至 ≥</option><option value="-1">跌至 ≤</option></select></div>'+
      input('exitPrice','目标价',p.exitPrice?(p.exitPrice/scale(s)).toFixed(s.kind===3?4:2):inputPrice(s),s.kind===3?'汇率':'Cr')+
      '<div class="actions"><button data-policy="atexit">设置到价平仓</button>'+(p.exitWhen?'<button data-policy="noexit">撤销到价平仓</button>':'')+'</div>'+
      '<div class="subhead">固定止盈止损</div><button class="wide" data-policy="guard">'+(p.guard?'关闭':'开启')+'止盈 5% / 止损 3%</button>';
  }else{
    html+=op==='fund'?row('当前保证金',cash(p.margin)+' Cr')+input('adjust','追加保证金','500'):
      `<div class="number"><label for="adjust">${titles[op]}数量</label><button data-input="adjust" data-step="-1" aria-label="减少调仓数量">−</button><input id="adjust" inputmode="numeric" value="${Math.min(10,p.qty)}"><span>${unit(s)}</span><button data-input="adjust" data-step="1" aria-label="增加调仓数量">+</button></div>`+
      '<div class="presets sizes">'+sizeTools(s,'adjust')+'</div>';
    html+='<div class="actions"><button data-act="back">取消</button><button class="primary" data-policy="'+op+'">预览'+titles[op]+'</button></div>';
  }
  html+='<p id="adjustError" class="gold"></p>';
  modal(op==='policy'?'自动管理':titles[op],html);
  if(op==='increase'||op==='reduce')markSize('adjust');
  if($('exitWhen'))$('exitWhen').value=String(p.exitWhen||(p.side===1?-1:1));
}

function policy(op){
  if(!draft||draft.rev!==book.rev||draft.ticket!==ticket||draft.symbol!==symbol){
    closeModal();return toast('行情或仓位已变化，请重新选择。',true);
  }
  const p=activePosition(),s=current(),q={...draft,op};
  const fail=msg=>{$('adjustError').textContent=msg};
  if(!p)return fail('该仓位已经结算。');
  if(op==='fund'){
    q.amount=decimal($('adjust').value);
    if(!q.amount||q.amount>book.account.cash)return fail('请检查追加金额与可用资金。');
  }
  if(op==='autofund'){
    q.autocap=decimal($('autoLimit').value);
    if(!q.autocap||q.autocap<=(p.autoUsed||0))return fail('上限需高于已用额度，最高 1,000 万 Cr。');
  }
  if(op==='atexit'){
    q.limit=decimal($('exitPrice').value,scale(s),10000000);q.trigger=+$('exitWhen').value;
    if(!q.limit)return fail('请输入有效的触发价格。');
  }
  if(op==='increase'||op==='reduce'){
    q.qty=integer($('adjust').value);
    if(!q.qty||(op==='reduce'&&q.qty>p.qty)||(op==='increase'&&q.qty+p.qty>1000000))return fail('请检查本次交易数量。');
  }
  preview(q);
}
async function preview(q,e=null){
  if(sending||!book||!state.canTrade)return;
  sending=true;
  const s=items.get(q.symbol),p=book.positions.find(p=>p.ticket===q.ticket);
  try{
    const result=await api('/trade/review',q);
    if(!book||q.rev!==book.rev||!state.canTrade)throw Error('行情或账户已更新，预览已取消。');
    const op=q.op;
    let html=row('操作',titles[op]+'  '+s.code,'accent')+row('标的',s.name)+row('当前报价',price(s,q.price));
    if(p)html+=row('持仓编号','#'+p.ticket+' · '+direction(p));
    if(q.qty)html+=row('数量',whole(q.qty)+' '+unit(s));
    if(q.limit)html+=row(q.trigger===1?'涨至 ≥':q.trigger===-1?'跌至 ≤':'限价',price(s,q.limit));
    if(e){
      if(e.offset)html+=row('先抵反向仓',whole(e.offset)+' 份，余量再验资');
      if(e.lev>1)html+=row('杠杆',e.lev+'×');
      html+=row('预计费用',cash(e.fee)+' Cr')+row(e.selling?'预计到账':q.limit&&!e.immediate?'预计冻结':'预计占用',cash(e.selling?e.gross-e.fee:e.cost)+' Cr');
      if(e.liq)html+=row('预估强平价',price(s,e.liq),'gold');
    }
    if(op==='increase'){
      const basis=p.basis+s.price*q.qty;
      html+=row('新均价',price(s,basis/(p.qty+q.qty)))+row('预计占用',cash(Math.ceil(basis/Math.min(p.lev,8))+p.extra-p.margin-(p.risk||0)+executionFee(s,s.price,q.qty))+' Cr');
    }
    if(op==='close'||op==='reduce')html+=row('预计交易费',cash(executionFee(s,s.price,q.qty))+' Cr');
    if(op==='guard')html+=row('止盈 5% / 止损 3%',p.guard?'关闭':'开启');
    if(op==='cancel')html+=row('撤销委托',orderName[s.order]+' '+whole(s.size)+unit(s)+' @ '+price(s,s.limit));
    if(q.autocap)html+=row('自动追保累计上限',cash(q.autocap)+' Cr');
    if(q.amount)html+=row('追加金额',cash(q.amount)+' Cr');
    if(q.trigger)html+='<p class="gold">下一次有效报价起检查，实际成交可能越过目标价。</p>';
    draft=null;confirmation={id:result.id,rev:q.rev,until:Date.now()+result.seconds*1000};
    modal('确认本局交易',html+'<p>会改变当前游戏的股票账户。预览 20 秒内有效，下一版行情会使本次确认失效。</p>'+
      '<div class="actions"><button data-act="back">取消</button><button class="primary" id="confirm" data-act="confirm">确认执行</button></div>');
  }catch(err){
    if($('adjustError')&&$('modal').open)$('adjustError').textContent=err.message;
    else toast(err.message,true);
    reload=true;
  }finally{sending=false}
}
async function confirmOrder(){
  if(!confirmation||sending)return;
  const id=confirmation.id;sending=true;
  $('confirm').disabled=true;$('confirm').textContent='等待游戏…';
  try{
    const result=await api('/trade/confirm',{id});
    closeModal();toast(result.answer||'已收到游戏回执',!result.applied);
  }catch(err){
    closeModal();toast(err.status?err.message:'结果尚未确认。请回游戏核对交易，勿重复操作。',true);
  }finally{
    sending=false;reload=true;await poll();
  }
}
function help(){
  modal('连接与交易权限',`<p>当前状态　<b class="accent">${esc(names[state.state]||'等待连接')}</b></p>
    <p>在 X4 中进入存档，点「星海交易所 → 网页交易」。网页与交易台使用相同账户。关闭游戏交易台后仍可用，点「断开网页」结束。</p>
    <p>X4 暂停时只可查看当前数据。游戏退出、断线或读档后，需要从游戏重新授权。若切换窗口导致游戏暂停，请检查后台运行设置。</p>
    <p>在 X4 主菜单 → 设置 → 扩展，确认当前账号已启用 SirNukes Mod Support APIs。扩展列表上方的「受保护的用户界面模式」会禁用 Windows 管道。</p>
    <p>关闭保护会影响所有 UI Mod。只有在信任全部已启用的 UI Mod 时才考虑手动关闭，修改后需要完整重启 X4。保留保护时仍可以在游戏中交易。</p>
    <p>只有游戏内的「银行上市」能操作资金划转、借贷和上市。请勿分享带授权信息的地址。</p>
    <div class="actions"><button class="primary" data-act="back">知道了</button></div>`);
}
function apiHelp(){
  modal('AI 只读分析',`<p>本机可以通过 MCP 或 HTTP 读取当前行情、K 线、派系、新闻与股票持仓。分析接口不提供交易和出入金。</p>
    <div class="subhead">MCP · 标准输入输出</div>
    <code>X4Markets.Live.exe --mcp</code>
    <p>建议先调用 game_status，再用 list_quotes 查询标的编号。完整配置见项目 live/README.md。</p>
    <div class="subhead">HTTP · 仅本机</div>
    <code>GET ${esc(location.origin)}/api/v1/status</code>
    <p>除状态外均需单独的只读密钥。请勿把密钥、浏览器授权或本局持仓分享给不信任的工具。</p>
    <div class="actions"><button class="primary" data-act="back">关闭</button></div>`);
}

$('leverageSteps').innerHTML=[2,5,10,20,50,100,200,500,1000].map(n=>`<button data-lev="${n}">${n}×</button>`).join('');
$('portions').innerHTML=[10,25,50,75,100].map(n=>`<button data-portion="${n}">${n===100?'全部':n+'%'}</button>`).join('');
function handle(event){
  const button=event.target.closest('button,[data-symbol]');if(!button||button.disabled)return;
  const data=button.dataset,act=data.act;
  if(act==='back'){if(!sending)closeModal();return}
  if(act==='api')return apiHelp();
  if(act==='help')return help();
  if(act==='refresh'){reload=true;poll();return}
  if(act==='colors'){
    const green=document.documentElement.classList.toggle('green');setPref('green',green?'1':'0');
    toast(green?'绿涨红跌':'红涨绿跌');draw();return;
  }
  if(act==='hide'){$('toast').hidden=true;return}
  if(!book)return;
  if(data.screen)return screen(data.screen);
  if(data.star){
    const s=items.get(+data.star),key=s.origCode||s.code;
    favorites.has(key)?favorites.delete(key):favorites.add(key);
    setPref('fav',[...favorites].join(','));renderMarket();renderQuote();return;
  }
  if(data.symbol)return pick(+data.symbol);
  if(data.position){
    const p=book.positions.find(p=>p.ticket===+data.position);if(p)pick(p.symbol,p.ticket,true);return;
  }
  if(data.type){
    kind=+data.type;page=1;renderFilters();renderMarket();return;
  }
  if(data.sort){
    ascending=sort===data.sort?!ascending:data.sort==='name';sort=data.sort;page=1;renderMarket();return;
  }
  if(act==='fav'||act==='prev'||act==='next'){
    if(act==='fav'){favOnly=!favOnly;page=1}else page+=act==='prev'?-1:1;
    renderMarket();return;
  }
  if(data.period||act==='ma'||act==='marks'){
    if(data.period)period=+data.period;
    if(act==='ma')ma=!ma;
    if(act==='marks')marks=!marks;
    draw();return;
  }
  if(data.tab||data.channel||data.scope){
    if(data.tab){tab=+data.tab;if(tab===3){newsScope='related';channel=0}}
    if(data.scope){newsScope=data.scope;channel=0}
    if(data.channel)channel=+data.channel;
    if(compact())screen('ledger');
    renderLedger();$('history').scrollTop=0;return;
  }
  if(data.cancel){
    const s=items.get(+data.cancel);
    return preview({op:'cancel',symbol:s.id,price:s.price,rev:book.rev});
  }
  if(data.manage)return manage(data.manage);
  if(data.policy)return policy(data.policy);
  if(act==='order'){
    const e=buildOrder();if(e.error)return toast(e.error,true);return preview(e.q,e);
  }
  if(act==='confirm')return confirmOrder();
  if(data.contract){contract=data.contract==='1';side=1}
  if(data.side)side=+data.side;
  if(data.lev)$('leverage').value=data.lev;
  if(data.step||data.size){
    const id=data.input||'quantity',field=$(id);
    const target=data.size?+data.size:integer(field.value)+Number(data.step)*quantityStep;
    field.value=String(Math.max(1,Math.min(1000000,target)));
    field.dispatchEvent(new Event('input',{bubbles:true}));return;
  }
  if(data.portion)$('quantity').value=String(Math.floor(buildOrder().max*Number(data.portion)/100));
  estimate();
}
document.addEventListener('click',handle);
document.addEventListener('change',event=>{
  const e=event.target;
  if(!e.matches('[data-qty-step]')||!steps.includes(+e.value))return;
  quantityStep=+e.value;setPref('qtyStep',String(quantityStep));
  document.querySelectorAll('[data-qty-step]').forEach(el=>el.value=String(quantityStep));
});
document.addEventListener('input',event=>{
  if(event.target.id==='adjust'&&$('adjustStep')){markSize('adjust');$('adjustError').textContent=''}
});
document.addEventListener('keydown',e=>{
  if($('modal').open||!book||/INPUT|SELECT/.test(e.target.tagName))return;
  if(e.key==='/'){e.preventDefault();if(compact())screen('list');$('search').focus()}
  if(e.key==='Enter'&&e.target.hasAttribute('data-symbol'))handle(e);
});
$('modal').addEventListener('cancel',e=>{if(sending)e.preventDefault();else draft=confirmation=null});
$('search').addEventListener('input',()=>{page=1;renderMarket()});
for(const k of ['region','sector'])$(k).addEventListener('change',()=>{page=1;renderMarket()});
$('currentOnly').addEventListener('change',renderLedger);
for(const k of ['quantity','price','leverage','cap','auto','method'])$(k).addEventListener('input',estimate);
$('current').addEventListener('change',e=>{
  if(e.target.id==='tickets'){ticket=+e.target.value;renderCurrent();renderLedger();draw()}
});
// A browser may reuse an open localhost tab. A fragment-only navigation
// would otherwise leave this tab with the previous, now revoked credential.
window.addEventListener('hashchange',()=>{
  if(new URLSearchParams(location.hash.slice(1)).has('pair'))location.reload();
});
async function start(){
  const invitation=new URLSearchParams(location.hash.slice(1)).get('pair');
  if(location.hash)history.replaceState(null,'',location.pathname);
  if(invitation){
    try{
      const access=await api('/session',{},invitation);
      token=access.token;sessionStorage.setItem('x4m.browser',token);
    }catch(err){toast(err.message,true)}
  }
  await poll();setInterval(poll,850);
}
start();

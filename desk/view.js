'use strict';
(()=>{
  const $=id=>document.getElementById(id),many=sel=>Array.from(document.querySelectorAll(sel));
  const {icon,insignia}=art,{sum,clamp}=Market;
  for(const el of many('[data-i]')){
    el.innerHTML=icon(el.dataset.i);
    if(el.title)el.setAttribute('aria-label',el.title);
  }
  const number=new Intl.NumberFormat('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
  const price=(s,n)=>(n/10**s.dp).toFixed(s.dp);
  const money=n=>number.format(n/100),qty=n=>n.toLocaleString('en-US');
  const signed=n=>(n>0?'+':'')+money(n);
  const pct=n=>(n>0?'+':'')+n.toFixed(2)+'%';
  const color=n=>n>0?'up':n<0?'dn':'flat';
  const pretty=(n,str)=>`<span class="${color(n)}">${str}</span>`;
  const pad=n=>String(n).padStart(2,'0'),clock=sec=>pad(Math.floor(sec/60))+':'+pad(sec%60);
  const stamp=i=>clock(i*world.tape.step),sourceName=t=>t.id==='8L'?'8.00 · 长档':'9.00 · 样本 '+t.id[1];
  const chart=makeChart({price,stamp});
  const kinds={stock:'股票',index:'指数',fx:'外汇',future:'期货'};
  const assetRows={stock:'stocks',index:'indices',fx:'fx',future:'futures'};
  const actions={buy:'买入',sell:'卖出',long:'做多',short:'做空',add:'补仓',fund:'追加保证金',reduce:'减仓',close:'平仓',liquidate:'强制平仓',cancel:'撤单',reject:'资金不足撤单',expire:'到期撤单',settle:'到期结算'};
  const entry=(f,p)=>price(f,Math.round(p.entry));
  const liqText=(f,p)=>p.liq===null?'—':p.liq===0?'无正价触发线':price(f,p.liq);
  const labelPos=p=>p.side==='buy'?'现货':(p.side==='long'?'多仓 ':'空仓 ')+p.lev+'×';
  const read=(k,d)=>{try{return JSON.parse(localStorage.getItem('x4m_desk_'+k))??d}catch{return d}};
  const store=(k,v)=>{try{localStorage.setItem('x4m_desk_'+k,JSON.stringify(v))}catch{}};
  const favorites=new Set(read('favorites',[])),sessions=new Map(),prefs=read('prefs',{reverse:false,ma:true,macd:true});
  const changePrefs=()=>{document.body.classList.toggle('reverse',prefs.reverse);store('prefs',prefs)};
  changePrefs();
  let world,book,s,code,kind='stock',sort='',desc=true,onlyStars=false,ledger='news';
  let mode='line',span=3,product='spot',bias='up',type='market',leverage=5,lastRatio=0;
  let playing=true,speed=1,fraction=0,previous=performance.now(),toastTimer,dialogAction=null;
  let currentRows=[],rowKey='',page=1;
  const rate=(a,t=book.tick)=>(a.prices[t]/a.prices[0]-1)*100;
  const spotOK=()=>kind==='stock'||kind==='index';
  const side=()=>product==='spot'?(bias==='up'?'buy':'sell'):(bias==='up'?'long':'short');
  const selected=()=>book.positions.filter(p=>p.code===code);
  const here=()=>book.price(code);
  const toggle=(id,v)=>{const el=$(id);el.classList.toggle('active',!!v);el.setAttribute('aria-pressed',String(!!v))};
  function tabs(key,v){
    for(const b of many('[data-a="'+key+'"]')){
      const on=b.dataset.v===String(v);
      b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on));
    }
  }
  function toast(msg,tone=''){
    $('toast').className=tone;
    $('toast').innerHTML=icon(tone==='warn'?'warning':tone==='info'?'info':'ok',18)+`<span>${msg}</span>`;
    $('toast').hidden=false;clearTimeout(toastTimer);
    toastTimer=setTimeout(()=>{$('toast').hidden=true},3800);
  }
  function mobile(tab){
    $('terminal').dataset.screen=tab;tabs('mobile',tab);
    if(tab==='account'&&ledger==='news'){ledger='positions';paintLedger()}
    if(tab==='chart')requestAnimationFrame(()=>chart.draw());
  }
  const list=()=>world[assetRows[kind]],per=()=>Number($('per').value);
  function clearFilters(){
    $('search').value=$('faction').value=$('industry').value='';
    onlyStars=false;sort='';page=1;$('rows').scrollTop=0;
  }
  function session(id,reset=false){
    if(!sessions.has(id)||reset){
      const w=Market.load(Samples.tapes.find(x=>x.id===id));
      sessions.set(id,{book:new Exchange.Book(w),code:w.stocks[0].code});
    }
    const b=sessions.get(id);book=b.book;world=book.world;fraction=0;playing=!book.ended;previous=performance.now();
    $('faction').innerHTML='<option value="">全部交易所</option>'+[...world.byOwner].map(([v,fs])=>`<option value="${fs[0].house[0]}">${fs[0].house[0]} · ${fs[0].market}</option>`).join('');
    $('industry').innerHTML='<option value="">全部行业</option>'+[...world.byIndustry.keys()].map(v=>`<option>${v}</option>`).join('');
    $('kinds').innerHTML=Object.entries(kinds).map(([v,name])=>`<button data-a="kind" data-v="${v}">${name}</button>`).join('');
    $('source').innerHTML=`<i></i>存档回放 <b>X4 ${sourceName(world.tape)}</b> ${icon('down',14)}`;
    clearFilters();rowKey='';lastRatio=0;
    ledger=book.positions.length?'positions':'news';
    select(b.code,true);paintTimer();
  }
  function select(next,clear=false){
    const old=kind;
    code=next;s=world.map.get(code);kind=s.kind;
    sessions.get(world.tape.id).code=code;
    if(clear||old!==kind)clearFilters();
    if(!spotOK())product='margin';else if(clear||old!==kind)product='spot';
    if(clear||old!==kind)bias='up';
    lastRatio=0;
    $('limit').value=price(s,here());$('qty').value=kind==='index'?'10':kind==='fx'?'10':'100';
    $('limit').placeholder=price(s,here());document.title=s.title+' · 星海交易所';
    const where=filtered().findIndex(x=>x.code===code);
    if(where>=0)page=1+Math.floor(where/per());
    chart.reset();paint();
    const item=$('rows').querySelector('.selected');
    if(item){const pane=$('rows');if(item.offsetTop<pane.scrollTop||item.offsetTop+item.offsetHeight>pane.scrollTop+pane.clientHeight)pane.scrollTop=item.offsetTop}
  }
  function spark(stock){
    const a=stock.prices.slice(Math.max(0,book.tick-75),book.tick+1);
    const low=Math.min(...a),range=Math.max(1,Math.max(...a)-low),n=a.length;
    const pts=a.map((v,i)=>(i*62/Math.max(1,n-1)).toFixed(1)+','+(23-(v-low)*20/range).toFixed(1)).join(' ');
    return `<svg viewBox="0 0 62 26" class="spark" preserveAspectRatio="none" aria-hidden="true"><polygon points="0,26 ${pts} 62,26" fill="currentColor" opacity=".06"/><polyline points="${pts}" stroke="currentColor" stroke-width="1.3" fill="none" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>`;
  }
  function filtered(){
    const parts=$('search').value.toLowerCase().trim().split(/\s+/).filter(Boolean),own=$('faction').value,ind=$('industry').value;
    const arr=list().filter(a=>(!onlyStars||favorites.has(a.code))&&parts.every(p=>a.search.includes(p)||a.search.replaceAll('-','').includes(p))&&
      (kind==='future'||!own||a.house?.[0]===own)&&(kind!=='stock'||!ind||ind===a.industry));
    if(sort)arr.sort((a,b)=>{
      const diff=sort==='name'?a.title.localeCompare(b.title,'zh-Hans'):sort==='price'?a.prices[book.tick]-b.prices[book.tick]:rate(a)-rate(b);
      return (desc?-1:1)*diff||a.code.localeCompare(b.code);
    });
    return arr;
  }
  function paintRows(){
    const t=book.tick,all=filtered(),count=Math.max(1,Math.ceil(all.length/per()));
    page=clamp(page,1,count);
    const arr=all.slice((page-1)*per(),page*per());
    currentRows=arr;
    if($('page').options.length!==count)$('page').innerHTML=Array.from({length:count},(_,i)=>`<option value="${i+1}">${i+1} / ${count}</option>`).join('');
    $('page').value=String(page);$('prev-page').disabled=page<=1;$('next-page').disabled=page>=count;
    const container=$('rows'),ids=arr.map(a=>a.code).join(',');
    $('asset-count').textContent=all.length;
    $('asset-count').title='当前筛选 / 全部 '+all.length+' / '+list().length;
    toggle('favorites',onlyStars);tabs('kind',kind);
    $('filters').hidden=kind==='future';$('industry').hidden=kind!=='stock';
    for(const id of ['faction','industry']){
      $(id).classList.toggle('chosen',!!$(id).value);$(id).title=$(id).selectedOptions[0].textContent;
    }
    toggle('filter',!!($('faction').value||$('industry').value||$('search').value||sort||onlyStars));
    $('search').nextElementSibling.hidden=!!$('search').value;
    $('search').parentNode.lastElementChild.hidden=!$('search').value;
    for(const b of many('.sortrow button')){
      const active=sort===b.dataset.v;b.classList.toggle('active',active);
      b.querySelector('span').innerHTML=icon(active?(desc?'desc':'asc'):'sort',13);
    }
    if(!arr.length){
      container.innerHTML=`<div class="empty">${icon(onlyStars?'star':'search',25)}<b>${onlyStars?'当前分类没有匹配的自选':'没有找到相关标的'}</b><button data-a="clear-all">查看全部${kinds[kind]}</button></div>`;
      rowKey='';
    }else if(rowKey!==ids){
      rowKey=ids;
      container.innerHTML=arr.map(a=>`<div class="watchgrid ticker" data-id="${a.code}">
        <button class="star" data-a="star" data-v="${a.code}" title="切换自选 · ${a.title}"></button>
        <button class="stock-title" data-a="select" data-v="${a.code}" title="${a.title} · ${a.market}"><strong>${a.title}</strong><small>${a.code}<span></span></small></button>
        <span class="mini"></span><span class="last"></span><span class="rate"></span></div>`).join('');
    }
    const held=new Set(book.positions.map(p=>p.code));
    const up=all.filter(a=>rate(a)>0).length,dn=all.filter(a=>rate(a)<0).length;
    arr.forEach((a,i)=>{
      const node=container.children[i],v=rate(a),isStar=favorites.has(a.code),state=color(v);
      node.className='ticker watchgrid '+state+(a.code===code?' selected':'');
      const [star,b,mini,p,c]=node.children;
      if(star.getAttribute('aria-pressed')!==String(isStar)){
        star.setAttribute('aria-pressed',String(isStar));star.innerHTML=icon('star',14,isStar);star.classList.toggle('saved',isStar);
      }
      b.querySelector('small span').textContent=held.has(a.code)?'持仓':'';
      if(mini.dataset.at!==String(t)){mini.innerHTML=spark(a);mini.dataset.at=t}
      p.textContent=price(a,a.prices[t]);c.textContent=pct(v);
    });
    $('breadth').innerHTML=`<div class="counts"><span class="up">上涨 ${up}</span><span>平盘 ${all.length-up-dn}</span><span class="dn">下跌 ${dn}</span></div><div class="ratio"><i style="flex:${up}"></i><i style="flex:${all.length-up-dn}"></i><i style="flex:${dn}"></i></div>`;
  }
  const pairs=rows=>rows.map(([k,v])=>`<div><span>${k}</span><b>${v}</b></div>`).join('');
  function quote(){
    const p=here(),a=s.prices.slice(0,book.tick+1),o=a[0],hi=Math.max(...a),lo=Math.min(...a),r=rate(s);
    $('quote').innerHTML=`<div class="company">${insignia(s)}<div class="co-name"><div><button data-a="detail" title="查看企业与数据来源">${s.title}</button><button class="star ${favorites.has(code)?'saved':''}" data-a="star" data-v="${code}" title="切换自选">${icon('star',17,favorites.has(code))}</button></div><small>${code} <i></i> ${s.market}</small></div></div>
      <div class="now ${color(r)}"><strong>${price(s,p)}</strong><div>${r>0?'+':''}${price(s,p-o)} <b>${pct(r)}</b></div></div>
      <div class="ohlc">${pairs([['开盘',price(s,o)],['最高',pretty(hi-o,price(s,hi))],['振幅',((hi-lo)*100/o).toFixed(2)+'%'],['最低',pretty(lo-o,price(s,lo))]])}</div>`;
    $('order-symbol').innerHTML=`<span>${s.title}</span> <small>${code}</small>`;
    $('tickers').innerHTML=['XSE-ALL','ARG-IX','TEL-IX','TER-IX','PAR-IX'].map(id=>{
      const a=world.map.get(id);return a?`<button data-a="jump" data-v="${id}" title="查看${a.title}">${a.title} ${pretty(rate(a),price(a,a.prices[book.tick])+'  '+pct(rate(a)))}</button>`:'';
    }).join('');
    $('elapsed').innerHTML=icon('clock',14)+'游戏时间 <b>'+stamp(book.tick)+'</b> / '+stamp(world.tape.end);
    tabs('mode',mode);tabs('span',mode==='k'?span:'');toggle('macd',prefs.macd);toggle('ma',prefs.ma);
    chart.draw({s,tick:book.tick,mode,span,ma:prefs.ma,macd:prefs.macd,positions:selected()});
  }
  function input(){
    let limit=null;
    if(type==='limit'){
      const value=$('limit').value.trim();
      if(!new RegExp('^\\d{1,8}(?:\\.\\d{0,'+s.dp+'})?$').test(value))throw Error('限价最多保留 '+s.dp+' 位小数');
      limit=Math.round(Number(value)*10**s.dp);
    }
    return {code,side:side(),qty:/^\d+$/.test($('qty').value)?Number($('qty').value):0,lev:product==='spot'?1:Number($('lev').value),limit};
  }
  const exposure=val=>Math.round(Math.abs(val.liq-val.price)/val.price*10000)/100;
  function estimate(){
    let data,error='',max=0;
    try{
      const q=input(),one=book.preview({...q,qty:1});max=one.max;
      if(lastRatio>0){
        q.qty=max>0?Math.max(1,Math.floor(max*lastRatio/100)):0;
        $('qty').value=String(q.qty);
      }
      data=book.preview(q);error=data.error;
    }catch(e){error=e.message}
    const size=product==='margin',sell=side()==='sell',verb=actions[side()],active=size&&Number($('lev').value)>=50;
    const rows=[[sell?'可卖数量':'最多可'+(size?'开':'买'),qty(max)+' '+s.unit],
      ['委托金额',data?money(data.nominal)+' Cr':'—']];
    if(size)rows.push(['所需保证金',data?money(data.deposit)+' Cr':'—']);
    rows.push(['手续费 (0.1%)',data?money(data.commission)+' Cr':'—']);
    if(size)rows.push(['预估强平价',data?`<span class="amber">${price(s,data.liq)}</span>`:'—']);
    rows.push([sell?'预计到账':data&&!data.hit?'预计冻结':'预计占用',data?money(sell?data.nominal-data.commission:data.frozen)+' Cr':'—']);
    $('type-note').textContent=type==='market'?'按最新报价成交':data?.hit?'可立即成交':'达到限价时成交';
    $('estimate').innerHTML=pairs(rows);
    const issue=$('issue');
    issue.hidden=!error&&!active;
    issue.className=error?'error':'warn';
    issue.textContent=error||(active&&data?'逆向变动约 '+exposure(data).toFixed(2)+'% 即触发模拟强平。':'');
    $('trade').disabled=!!error&&!book.ended;
    $('trade').className='cta '+(book.ended?'':bias==='up'?'positive':'negative');
    const separate=side()!=='sell'&&selected().some(p=>p.side===side());
    $('trade').innerHTML=book.ended?'选择其他回放':(type==='limit'?'限价':'')+verb+' '+s.title+(separate?'（新仓）':'');
    tabs('pct',lastRatio);
  }
  let orderStep=1;
  function quickSizes(unit,adjust=false){
    const cmd=adjust?'adjust-qty':'fixed-qty';
    return [10,100,1000].map(n=>`<button data-a="${cmd}" data-v="${n}">${qty(n)}${unit}</button>`).join('')+
      `<select aria-label="${adjust?'调仓':''}数量步长" data-step-picker>${[1,10,100,1000].map(n=>`<option value="${n}"${n===orderStep?' selected':''}>步长 ${qty(n)}</option>`).join('')}</select>`;
  }
  function paintOrder(){
    tabs('product',product);tabs('side',bias);tabs('type',type);
    const lev=product==='margin';
    const a=document.querySelector('[data-a="product"][data-v="spot"]');
    a.disabled=!spotOK(); a.title=spotOK()?'现货全额买入':'外汇和期货仅提供杠杆合约';
    $('buy').innerHTML=icon('rise',15)+(lev?'做多':'买入');
    $('sell').innerHTML=icon('fall',15)+(lev?'做空':'卖出');
    $('unit').textContent=s.unit;$('leverage').hidden=!lev;
    if($('quantity-tools').dataset.unit!==s.unit){
      $('quantity-tools').dataset.unit=s.unit;
      $('quantity-tools').innerHTML=quickSizes(s.unit);
    }
    $('limit').readOnly=type==='market';
    $('price-unit').textContent=kind==='fx'?'CR':kind==='index'?'点':'Cr';
    if(type==='market')$('limit').value=price(s,here());
    $('price-box').classList.toggle('readonly',type==='market');
    $('lev-slider').style.setProperty('--pct',((leverage-2)/98*100)+'%');
    tabs('lev',leverage);
    estimate();
  }
  function paintCash(){
    const a=book.totals();
    $('equity').textContent=money(a.equity);$('free').textContent=money(a.cash);
    $('float').className=color(a.pnl);$('float').textContent=signed(a.pnl);
    $('float').parentNode.title='持仓浮盈按最新报价计算，未扣平仓费。已结算损益（含已付费用） '+signed(a.realized)+' Cr';
    $('free').parentNode.title='挂单冻结 '+money(a.frozen)+' Cr，仓位占用 '+money(a.held)+' Cr';
    const ps=selected(),total=sum(ps,p=>p.qty),cost=sum(ps,p=>p.basis);
    const pnl=sum(ps,p=>book.pnl(p)),deposit=sum(ps,p=>p.margin),roi=deposit?pnl/deposit*100:0;
    const mix=new Set(ps.map(p=>p.side)).size>1;
    const leveraged=ps.some(p=>p.side!=='buy');
    const control=(name,label)=>`<button data-a="manage" data-v="${name}" class="manage-${name}">${label}</button>`;
    $('local').innerHTML=`<div class="section-title"><h3>当前持仓 ${ps.length===1?'<small>'+labelPos(ps[0])+'</small>':''}</h3><button data-a="view-pos" class="minor">${ps.length} 笔 ${icon('forward',13)}</button></div>
      <div class="local-main"><span>持仓浮盈 <small>Cr</small></span><div class="${color(pnl)}"><b>${signed(pnl)}</b> <em>${pct(roi)}</em></div></div>
      <div class="local-info">${pairs([[mix?'总数量':'持有数量',qty(total)+' '+s.unit],[mix?'分笔成本':'持仓均价',mix?'见持仓表':total?price(s,Math.round(cost/total)):'—']])}</div>
      ${total?`<div class="manage">${!book.ended?control('add','补仓'):''}${leveraged&&!book.ended?control('fund','追加保证金'):''}${control('reduce','减仓')}${control('close',leveraged?'平仓':'卖出')}</div>`:''}`;
  }
  function news(){
    // Only observations up to the playhead are visible. Identify issuer-specific reports.
    const news=[];
    const scope=s.members||[s];
    for(const a of scope){
      for(let i=a.tape.length-1;i>0;i--){
        const [tick,ask,stock,changed]=a.tape[i];
        if(tick>book.tick)continue;
        const prev=a.tape[i-1],delta=ask-prev[1],cargo=stock-prev[2];
        if(!delta&&!cargo)continue;
        const text=[];
        if(delta)text.push(`${a.good}卖价均值${delta>0?'升':'降'}至 ${money(ask)} Cr（${pct(100*delta/prev[1])}）`);
        if(cargo)text.push(`库存${cargo>0?'增加':'减少'} ${qty(Math.abs(cargo))} 件`);
        news.push({tick,code:a.code,title:a.title,text:text.join('，'),tag:delta?'报价':'库存',changed});
        if(scope.length>1&&news.length>80)break;
      }
    }
    news.sort((a,b)=>b.tick-a.tick);
    return '<div class="news">'+news.slice(0,32).map(n=>`<button data-a="jump" data-v="${n.code}" title="${n.title} · ${n.changed} 座站点数据变化"><time>${stamp(n.tick)}</time><em class="${n.tag==='库存'?'stock-tag':'quote-tag'}">${n.tag}</em><span><b>${n.title}</b>${n.text}</span></button>`).join('')+`<div class="news-end">${s.n} 座生产站 · 仅展示记录中的商品卖价和库存变化</div></div>`;
  }
  function about(a){
    if(a.kind!=='stock'){
      const note={index:'成分股从回放起点开始，按生产站数加权，基点 1,000。',fx:'派系指数除以星海综合，起点为 1.0000。1 手等于 100 单位。',future:'以同种商品的生产站平均挂卖价计价，每手 1 件，回放结束按末价现金结算。'}[a.kind];
      return `<div class="about"><p>${note} 共 ${a.members.length} 家企业、${a.n} 座生产站。</p><div class="members">${a.members.map(f=>`<button data-a="jump" data-v="${f.code}">${f.title} <small>${f.code}</small></button>`).join('')}</div></div>`;
    }
    const r=a.readings[book.tick],begin=a.readings[0];
    return `<div class="about"><div class="facts">${pairs([['主营业务',a.good],['行业',a.industry],['所属派系',a.house[1]],['代表站',a.hq],['商品卖价均值',money(r.ask)+' Cr'],['当前库存',qty(r.stock)+' 件']])}</div>
      <p>${a.n} 座生产站分布在 ${a.sectorCount} 个星区。相比回放起点，商品均价变化 ${pct(100*(r.ask/begin.ask-1))}，库存变化 ${qty(r.stock-begin.stock)} 件。最近一次记录更新在 ${stamp(r.stamp)}。</p>
      <div class="codes">${a.sites.map(c=>`<small class="${c===a.hq?'hq':''}">${c}</small>`).join('')}</div></div>`;
  }
  function paintLedger(){
    const tabsList={positions:'持仓',orders:'当前委托',log:'交易记录',news:'市场快讯',about:kind==='stock'?'公司资料':'标的详情'};
    $('tabs').innerHTML=Object.entries(tabsList).map(([k,title])=>`<button data-a="tab" data-v="${k}">${title}${['orders','positions'].includes(k)?' <small>'+book[k].length+'</small>':''}</button>`).join('');
    tabs('tab',ledger);
    const jump=id=>`<button class="link" data-a="jump" data-v="${id}">${book.asset(id).title}<small>${id}</small></button>`;
    let heads=[],rows=[],empty='';
    if(ledger==='positions'){
      heads=['标的','仓位','数量','成本 / 现价','浮盈 / 收益率','强平价','操作'];
      empty='暂无持仓，成交后在这里查看逐笔浮盈';
      rows=book.positions.slice().reverse().map(p=>{
        const f=book.asset(p.code),pl=book.pnl(p);
        return [jump(p.code),pretty(p.side==='short'?-1:1,p.side==='buy'?'现货':(p.side==='short'?'空 ':'多 ')+p.lev+'×'),qty(p.qty),
          entry(f,p)+'<small>'+price(f,book.price(p.code))+'</small>',pretty(pl,signed(pl)+'<small>'+pct(pl/p.margin*100)+'</small>'),
          liqText(f,p),`<div class="row-actions">${book.ended?'':`<button class="link" data-a="add" data-v="${p.id}">补仓</button>`}<button class="link" data-a="close" data-v="${p.id}">${p.side==='buy'?'卖出':'平仓'}</button></div>`];
      });
    }else if(ledger==='orders'){
      heads=['标的','方向','数量','限价','现价','冻结','操作'];empty='暂无挂单，未成交的限价单会显示在这里';
      rows=book.orders.slice().reverse().map(o=>[jump(o.code),actions[o.side]+(o.lev>1?' '+o.lev+'×':''),qty(o.qty),price(book.asset(o.code),o.limit),price(book.asset(o.code),book.price(o.code)),o.side==='sell'?qty(o.qty)+book.asset(o.code).unit:money(o.frozen),`<button class="link" data-a="cancel" data-v="${o.id}">撤单</button>`]);
    }else if(ledger==='log'){
      heads=['标的','时间','操作','数量','价格','手续费','已结算损益'];empty='暂无交易记录';
      rows=book.log.map(o=>[jump(o.code),stamp(o.tick),actions[o.type]+(o.lev>1?' '+o.lev+'×':''),o.type==='fund'?money(o.amount)+' Cr':qty(o.qty),o.type==='fund'?'—':price(book.asset(o.code),o.price),money(o.commission),pretty(o.real,signed(o.real))]);
    }
    $('table').innerHTML=ledger==='news'?news():ledger==='about'?about(s):rows.length?
      `<table><thead><tr>${heads.map(h=>'<th>'+h+'</th>').join('')}</tr></thead><tbody>${rows.map(r=>'<tr>'+r.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')}</tbody></table>`:
      `<div class="empty">${icon('bag',23)}<b>${empty}</b></div>`;
  }
  function paint(){paintRows();quote();paintOrder();paintCash();paintLedger()}
  const modal=$('dialog');
  function hide(){if(modal.open)modal.close();previous=performance.now();dialogAction=null;paintTimer()}
  function show(title,html,label,fn,tone=''){
    dialogAction=fn||null;
    $('dialog-title').textContent=title;
    $('dialog-body').innerHTML=html+(fn?`<div class="confirm"><button data-a="dismiss">取消</button><button class="cta ${tone}" id="confirm" data-a="confirm">${label}</button></div>`:'');
    if(!modal.open)modal.showModal();paintTimer();
  }
  modal.addEventListener('cancel',e=>{e.preventDefault();hide()});
  modal.addEventListener('click',e=>{if(e.target===modal){const r=modal.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)hide()}});
  const summary=rows=>`<div class="breakdown">${pairs(rows)}</div>`;
  function balance(){
    const t=book.totals(),n=t.equity-Exchange.initial;
    show('模拟账户明细',summary([['账户权益',money(t.equity)+' Cr'],['初始资金',money(Exchange.initial)+' Cr'],
      ['可用资金',money(t.cash)+' Cr'],['委托冻结',money(t.frozen)+' Cr'],['持仓成本与保证金',money(t.held)+' Cr'],
      ['持仓浮盈',pretty(t.pnl,signed(t.pnl)+' Cr')],['已结算损益（含费用）',pretty(t.realized,signed(t.realized)+' Cr')],
      ['累计盈亏',pretty(n,signed(n)+' Cr · '+pct(n/Exchange.initial*100))]])+
      '<p>账户权益包含可用资金、冻结资金、持仓成本、逐仓保证金和浮盈。累计盈亏包含持仓浮盈和已结算损益。</p><button class="link" data-a="rules">查看模拟规则</button>');
  }
  function settings(){
    show('数据与设置',`<h3>选择存档回放</h3><div class="sources">${Samples.tapes.map(t=>
      `<button data-a="source" data-v="${t.id}" class="${t===world.tape?'chosen':''}"><b>X4 ${sourceName(t)}</b><span>${t.firms.length} 家企业 · ${stamp(t.end)}</span>${icon(t===world.tape?'ok':'forward',16)}</button>`).join('')}</div>
      <p>每个样本独立记账，切换时保留进度。回放来自本机已有存档的商品挂卖价和库存，每次前进 3 个游戏秒。企业名称、股价与交易都是模拟结果，不连接正在运行的游戏。</p>
      <h3>涨跌配色</h3><div class="swatches"><button data-a="color" data-v="normal" class="${!prefs.reverse?'chosen':''}">红涨绿跌</button><button data-a="color" data-v="reverse" class="${prefs.reverse?'chosen':''}">绿涨红跌</button></div>
      <p>刷新网页会重置模拟账户。自选与图表偏好尽量保存在当前浏览器。弹窗打开或切到后台时暂停更新。</p>
      <div class="more"><button data-a="rules">查看模拟规则</button><button data-a="restart">重置当前回放</button></div>`);
  }
  function rules(){
    show('模拟规则',`<h3>数据从哪里来</h3><p>当前样本有 ${world.all.n} 座生产站。每个派系中，至少 3 座主营相同且有有效挂卖报价的站合并为一家企业。代表站取自存档。只用采样时已经出现的报价和库存记录，股价还受同行、派系与全市场相对变化影响。分时和 K 线展示推算股价。</p>
      <h3>怎样看盈亏</h3><p>初始资金 100,000 模拟 Cr。持仓浮盈按最新价与开仓价之差计算，做空方向相反。收益率用浮盈除以占用资金。开仓、平仓各按成交金额收取 0.1% 手续费，直接计入已结算损益。现货卖出按先进先出，逐笔卖出可指定持仓。</p>
      <h3>管理持仓</h3><p>主交易按钮每次开新仓。「补仓」按当前市价增加同一笔持仓，沿用方向和杠杆，重新计算加权均价。「追加保证金」只从可用资金转入本笔保证金，不收手续费。减仓按比例释放本笔保证金，部分结算盈亏。</p>
      <h3>逐仓合约</h3><p>杠杆范围 2–100 倍。亏损达到基础保证金的约 75% 加上追加保证金时，按当前报价强平，亏损以本笔保证金和已付开仓费为限。100 倍时，未追加保证金的仓位遇到约 0.75% 逆向变化就可能强平。外汇每手 100 单位。</p>
      <h3>回放限制</h3><p>所有市场连续模拟交易，整笔按每档报价撮合。限价单在达到条件后成交，资金不足则撤单。回放结束时撤销挂单、现金结算期货，其他持仓可以手动平仓。重新开始会重置该局账户。</p><button class="link" data-a="settings">数据与设置</button>`);
  }
  function trade(){
    if(book.ended)return settings();
    const order=input(),a=book.preview(order);
    if(a.error)throw Error(a.error);
    const sell=side()==='sell',label=(a.hit?'确认':'挂单')+actions[a.side];
    const lines=[['标的',s.title+' · '+code],['委托',type==='market'?'市价':('限价 '+price(s,a.limit))],['数量',qty(a.qty)+' '+s.unit],
      [a.hit?'成交报价':'委托报价',price(s,a.price)],['委托金额',money(a.nominal)+' Cr']];
    if(a.lev>1)lines.push(['杠杆 / 保证金',a.lev+'× / '+money(a.deposit)+' Cr'],['预估强平价',price(s,a.liq)]);
    lines.push(['手续费',money(a.commission)+' Cr'],[sell?'预计到账':a.hit?'占用资金':'冻结资金',money(sell?a.nominal-a.commission:a.frozen)+' Cr']);
    show('模拟'+actions[a.side],summary(lines)+(a.lev>1?`<p class="amber">逆向变动约 ${exposure(a).toFixed(2)}% 会触发逐仓强平。</p>`:'')+
      `<p>${a.hit?'确认后按当前模拟报价成交。':'等待达到限价后整笔成交，可在「当前委托」撤单。'}不会动用游戏钱包。</p>`,
      label,()=>{
        const result=book.submit(order);lastRatio=0;
        ledger=result.type==='limit'?'orders':'positions';
        if(result.type==='sell'&&!book.positions.length)ledger='log';
        $('table').scrollTop=0;paint();
        toast(s.title+' · '+(result.type==='limit'?'已挂单':actions[a.side]+'成交')+' '+qty(a.qty)+' '+s.unit);
      },bias==='up'?'positive':'negative');
  }
  function manage(mode){
    const candidates=selected().filter(p=>mode!=='fund'||p.side!=='buy');
    if(!candidates.length)throw Error('未找到可操作的仓位');
    if(candidates.length===1)return adjustPanel(candidates[0].id,mode);
    show('选择要'+actions[mode]+'的仓位',`<div class="sources">${candidates.map(p=>`<button data-a="choose-position" data-v="${p.id}" data-mode="${mode}"><b>${labelPos(p)} · ${stamp(p.tick)}</b><span>${qty(p.qty)} ${s.unit} @ ${entry(s,p)}</span>${pretty(book.pnl(p),signed(book.pnl(p)))}</button>`).join('')}</div>`);
  }
  function adjustPanel(id,mode){
    if(mode==='close')return closePosition(id);
    const p=book.position(id),f=book.asset(p.code),fund=mode==='fund',add=mode==='add',spot=p.side==='buy';
    const available=book.available(id,mode),unit=fund?'Cr':f.unit;
    const tabItems=book.ended?['reduce']:spot?['add','reduce']:['add','fund','reduce'];
    const v=book.price(p.code),initialSize=fund?Math.min(50000,available):Math.min(available,add?p.qty:Math.max(1,Math.floor(p.qty/2)));
    const renderAmount=n=>fund?(n/100).toFixed(2):String(n);
    const choices=fund?[10000,50000,100000,500000]:[.1,.25,.5,1].map(k=>Math.min(available,Math.max(1,Math.floor(p.qty*k))));
    const operation=actions[mode];
    let choice=0;
    show(f.title+' · '+labelPos(p),`<div class="manage-tabs">${tabItems.map(k=>`<button data-a="choose-position" data-v="${id}" data-mode="${k}" class="${k===mode?'chosen':''}">${actions[k]}</button>`).join('')}</div>
      <div class="adjust-top"><span>现价 <b>${price(f,v)}</b></span><span>可用 <b>${money(book.cash)} Cr</b></span></div>
      <div class="field adjust-input"><label for="adjust-amount">${fund?'追加金额':operation+'数量'}</label>
        ${fund?'':'<button data-a="adjust-step" data-v="-1" aria-label="减少调仓数量">−</button>'}
        <input id="adjust-amount" aria-label="${fund?'追加金额':operation+'数量'}" autocomplete="off" inputmode="${fund?'decimal':'numeric'}" value="${renderAmount(initialSize)}"><em>${unit}</em>
        ${fund?'':'<button data-a="adjust-step" data-v="1" aria-label="增加调仓数量">+</button>'}</div>
      ${fund?'':'<div class="proportions size-tools">'+quickSizes(unit,true)+'</div>'}
      <div class="proportions">${choices.map((n,i)=>`<button data-a="adjust-qty" data-v="${renderAmount(n)}" ${n>available||n<1?'disabled':''}>${fund?qty(n/100):[10,25,50,100][i]+'%'}</button>`).join('')}
        ${add?`<button data-a="adjust-qty" data-v="${available}" title="按可用资金补到上限">最大</button>`:''}
      </div>
      <p class="adjust-tip">${fund?'只增加本笔抵押资金，不改变持仓数量和均价。':add?'比例按原有持仓计算。补仓按当前市价并入这一笔，最大可补 '+qty(available)+' '+unit+'。':'按当前市价卖出所选数量，同时释放对应的占用资金。'}</p>
      <div id="adjust-detail"></div>`,'确认'+operation,()=>{
        book.adjust(id,mode,choice);
        ledger=book.positions.length?'positions':'log';
        if(code!==f.code)select(f.code,true);else paint();
        toast(f.title+' · '+operation+'成功 '+(fund?money(choice):qty(choice))+' '+unit);
      });
    const field=$('adjust-amount');
    const recalc=()=>{
      const raw=field.value.trim(),button=$('confirm');
      try{
        if(fund?!/^\d+(?:\.\d{0,2})?$/.test(raw):!/^\d+$/.test(raw))throw Error(fund?'金额最多保留两位小数':'请输入正整数数量');
        const n=fund?Math.round(Number(raw)*100):Number(raw);
        const {next,commission,delta,real,afterPL}=book.adjustment(id,mode,n);
        const arrow=(a,b)=>`<i>${a}</i> <em>→</em> <strong>${b}</strong>`;
        const rows=[['持仓数量',arrow(qty(p.qty),qty(next.qty)+' '+f.unit)],['持仓均价',arrow(entry(f,p),next.qty?entry(f,next):'—')]];
        if(!spot)rows.push(['保证金 (Cr)',arrow(money(p.margin),money(next.margin))],['强平价',arrow(liqText(f,p),liqText(f,next))]);
        rows.push(['持仓浮盈 (Cr)',pretty(afterPL,signed(afterPL))],['手续费',money(commission)+' Cr']);
        if(!add&&!fund)rows.push(['本次结算损益',pretty(real,signed(real)+' Cr')]);
        rows.push([delta<0?'预计占用':'预计收回',money(Math.abs(delta))+' Cr']);
        choice=n;$('adjust-detail').innerHTML=summary(rows);
        button.disabled=false;button.textContent=n===p.qty&&!add&&!fund?'确认全部平仓':'确认'+operation;
      }catch(e){choice=0;button.disabled=true;$('adjust-detail').innerHTML='<p class="error">'+e.message+'</p>'}
    };
    field.addEventListener('input',recalc);
    recalc();field.focus();field.select();
  }
  function practice(){
    const t=Samples.tapes[0],w=Market.load(t),id='TEL-07';
    const b=new Exchange.Book(w,163);
    b.submit({code:id,side:'long',lev:100,qty:1000});
    while(b.tick<176)b.advance();
    sessions.set(t.id,{book:b,code:id});
    session(t.id);playing=false;product='margin';bias='up';
    $('qty').value='1000';lev(100);paintTimer();
    document.querySelector('.demo').textContent='补仓练习';
    document.title='补仓练习 · 星海交易所';
    if(matchMedia('(max-width: 900px)').matches)mobile('deal');
    requestAnimationFrame(()=>{$('local').scrollIntoView({block:'nearest'})});
  }
  function closePosition(id){
    const p=book.positions.find(p=>p.id===id);
    if(!p)return;
    if(p.side==='buy'&&book.freeQty(p.code)<p.qty)throw Error('请先撤回待成交卖单');
    const f=book.asset(p.code),gain=book.pnl(p),v=book.price(p.code),fee=Exchange.fee(v*p.qty);
    show('确认'+(p.side==='buy'?'卖出':'平仓'),summary([['标的',f.title],['方向',actions[p.side]+' '+p.lev+'×'],['数量',qty(p.qty)+' '+f.unit],['成本 / 现价',price(f,p.entry)+' / '+price(f,v)],['持仓浮盈',pretty(gain,signed(gain)+' Cr')],['平仓费',money(fee)+' Cr'],['预计收回',money(Math.max(0,p.margin+gain-fee))+' Cr']]),'确认'+(p.side==='buy'?'卖出':'平仓'),()=>{
      const r=book.close(id);ledger=book.positions.length?'positions':'log';paint();toast('已结算 '+f.title+' · 本次损益 '+signed(r.real)+' Cr');
    });
  }
  let clockState='';
  function paintTimer(){
    const status=book.ended?'已结束':modal.open?'操作中暂停':!playing?'已暂停':'距下次更新';
    const remaining=(1-fraction)*5/speed;
    const count=book.ended?'00:00':speed>=5?Math.max(.1,remaining).toFixed(1)+'s':clock(Math.ceil(remaining));
    if($('count').textContent!==count)$('count').textContent=count;
    $('ring').style.strokeDashoffset=String(100*fraction);
    const key=status+playing;
    if(clockState===key)return;
    clockState=key;$('clock-label').textContent=status;
    $('play').innerHTML=icon(book.ended?'reset':playing?'pause':'play',17,playing?false:true);
    $('play').title=book.ended?'回放与重置':playing?'暂停回放':'继续回放';$('play').setAttribute('aria-label',$('play').title);
    $('next').disabled=book.ended;
  }
  function advance(){
    const events=book.advance();
    if(events.length){
      const e=events.find(x=>x.type==='liquidate')||events[0];
      toast(book.asset(e.code).title+' · '+actions[e.type]+(events.length>1?' 等 '+events.length+' 笔':''),['liquidate','reject'].includes(e.type)?'warn':'');
      if(['liquidate','reject','settle'].includes(e.type))ledger='log';
      else if(e.type!=='expire')ledger='positions';
    }
    if(book.ended){playing=false;fraction=0;if(!events.length)toast('样本已结束，可从设置切换或重置回放','info')}
    paint();paintTimer();
  }
  function update(){
    const now=performance.now(),elapsed=now-previous;previous=now;
    if(!modal.open&&!document.hidden&&playing&&!book.ended){
      fraction+=Math.min(1,elapsed*speed/5000);
      if(fraction>=1){fraction-=1;advance()}
    }
    paintTimer();
  }
  function lev(v,normalize=true){
    leverage=clamp(Math.round(Number(v)||2),2,100);
    if(normalize)$('lev').value=leverage;
    $('lev-slider').value=leverage;paintOrder();
  }
  function search(focusFirst=false){
    page=1;$('rows').scrollTop=0;
    const matches=filtered();
    if(focusFirst===true&&matches.length&&!matches.includes(s))select(matches[0].code);
    else paintRows();
  }
  function goPage(n){page=n;$('rows').scrollTop=0;paintRows()}
  function action(a,v,b){
    switch(a){
      case 'page':return goPage(page+Number(v));
      case 'favorites':onlyStars=!onlyStars;return search(true);
      case 'clear-all':clearFilters();return search();
      case 'clear-search':$('search').value='';$('search').focus();return search();
      case 'star':if(favorites.has(v))favorites.delete(v);else favorites.add(v);store('favorites',[...favorites]);paintRows();return quote();
      case 'kind':{
        if(v===kind)return;
        const keep=$('faction').value,keepStar=onlyStars;
        const first=world[assetRows[v]].find(x=>(!keep||v==='future'||x.house?.[0]===keep)&&(!keepStar||favorites.has(x.code)));
        select(first?.code||world[assetRows[v]][0].code,true);
        if(v!=='future')$('faction').value=keep;
        onlyStars=keepStar;return search();
      }
      case 'sort':
        if(sort!==v){sort=v;desc=v!=='name'}
        else if(desc===(v!=='name'))desc=!desc;else sort='';
        return search();
      case 'select':case 'jump':
        if(modal.open)hide();
        select(v,a==='jump'&&!filtered().some(f=>f.code===v));
        if(matchMedia('(max-width: 900px)').matches)mobile('chart');
        return;
      case 'detail':show(s.title,about(s)+'<p>资料来源于独立的 X4 存档样本，名称和证券为模拟设计。</p>');return;
      case 'mode':mode=v;chart.reset();return quote();
      case 'span':span=Number(v);mode='k';chart.reset();return quote();
      case 'ma':case 'macd':prefs[a]=!prefs[a];changePrefs();return quote();
      case 'home':return chart.reset();
      case 'zoom':return chart.zoom(Number(v));
      case 'expand':{
        const big=document.body.classList.toggle('focus-chart');
        $('expand').innerHTML=icon(big?'shrink':'expand');$('expand').title=big?'缩回图表':'放大图表';return;
      }
      case 'product':product=v;lastRatio=0;return paintOrder();
      case 'side':bias=v;lastRatio=0;if(side()==='sell'&&book.freeQty(code)>0)$('qty').value=Math.min(Number($('qty').value)||100,book.freeQty(code));return paintOrder();
      case 'type':type=v;lastRatio=0;paintOrder();if(type==='limit'){$('limit').focus();$('limit').select()}return;
      case 'lev':return lev(v);
      case 'pct':lastRatio=Number(v);return estimate();
      case 'qty':lastRatio=0;$('qty').value=clamp((Number($('qty').value)||0)+orderStep*Number(v),1,Exchange.maximum);return estimate();
      case 'fixed-qty':lastRatio=0;$('qty').value=v;return estimate();
      case 'adjust-step':$('adjust-amount').value=clamp((Number($('adjust-amount').value)||0)+orderStep*Number(v),1,Exchange.maximum);return $('adjust-amount').dispatchEvent(new Event('input'));
      case 'trade':return trade();
      case 'cancel':book.cancel(+v);paint();return toast('已撤单，冻结的资金或数量已释放');
      case 'manage':return manage(v);
      case 'add':return adjustPanel(+v,'add');
      case 'choose-position':return adjustPanel(+v,b.dataset.mode);
      case 'adjust-qty':$('adjust-amount').value=v;return $('adjust-amount').dispatchEvent(new Event('input'));
      case 'close':return closePosition(+v);
      case 'view-pos':ledger='positions';paintLedger();mobile('account');return;
      case 'tab':ledger=v;$('table').scrollTop=0;return paintLedger();
      case 'mobile':return mobile(v);
      case 'balance':return balance();
      case 'settings':return settings();
      case 'source':hide();if(v!==world.tape.id)session(v);return;
      case 'rules':return rules();
      case 'color':prefs.reverse=v==='reverse';changePrefs();paint();return settings();
      case 'restart':return show('重置本局模拟账户？','<p>仅清空当前网页样本的持仓、委托和记录，回到初始资金 100,000 Cr。游戏存档不受影响。</p>','重置本局',()=>session(world.tape.id,true));
      case 'dismiss':return hide();
      case 'confirm':{const fn=dialogAction;hide();return fn?.()}
      case 'play':if(book.ended)return settings();playing=!playing;previous=performance.now();return paintTimer();
      case 'step':fraction=0;previous=performance.now();return advance();
    }
  }
  $('lev-options').innerHTML=[2,5,10,20,50,100].map(n=>`<button data-a="lev" data-v="${n}">${n}×</button>`).join('');
  document.addEventListener('click',e=>{
    const btn=e.target.closest('[data-a]'),row=e.target.closest('.ticker');
    try{if(btn&&!btn.disabled)action(btn.dataset.a,btn.dataset.v,btn);else if(row)action('select',row.dataset.id)}
    catch(error){toast(error.message,'warn');console.error(error)}
  });
  $('search').addEventListener('input',search);
  document.addEventListener('change',e=>{
    if(!e.target.matches('[data-step-picker]'))return;
    orderStep=+e.target.value;
    document.querySelectorAll('[data-step-picker]').forEach(el=>el.value=String(orderStep));
  });
  $('search').addEventListener('keydown',e=>{if(e.key==='Enter'&&currentRows[0]&&!e.isComposing){action('select',currentRows[0].code);$('search').blur()}});
  for(const id of ['per','industry','faction'])$(id).addEventListener('change',()=>search(id!=='per'));
  $('page').addEventListener('change',e=>goPage(+e.target.value));
  $('speed').addEventListener('change',e=>{speed=+e.target.value;previous=performance.now();paintTimer()});
  $('qty').addEventListener('input',()=>{lastRatio=0;estimate()});
  $('limit').addEventListener('input',estimate);
  $('lev-slider').addEventListener('input',e=>lev(e.target.value));
  $('lev').addEventListener('input',e=>lev(e.target.value,false));
  $('lev').addEventListener('change',e=>lev(e.target.value));
  document.addEventListener('visibilitychange',()=>{previous=performance.now()});
  document.addEventListener('keydown',e=>{
    if(modal.open||e.ctrlKey||e.metaKey||e.altKey)return;
    if(e.target.closest('[data-a="balance"]')&&(e.key==='Enter'||e.key===' ')){e.preventDefault();return balance()}
    if(e.key==='Escape'&&document.body.classList.contains('focus-chart'))return action('expand');
    if(e.target.closest('input,select,textarea'))return;
    if(e.key==='/'){e.preventDefault();if(matchMedia('(max-width: 900px)').matches)mobile('list');$('search').focus()}
    if(e.key===' '&&e.target===document.body){e.preventDefault();action('play')}
  });
  if(document.body.dataset.practice==='add')practice();else session('9A');
  window.setInterval(update,50);
})();

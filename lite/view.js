'use strict';
(()=>{
  const R=Market,$=id=>document.getElementById(id),data=JSON.parse($('observations').textContent);
  let m=R.create(data),i=0,side='buy',lev=5,tab=0,timer=null,candles=false,region=0,situation='order',tier=2,newQty=100;
  let reference=R.create(data);
  const fmt=(x,n=2)=>x==null?'—':x.toLocaleString('zh-CN',{maximumFractionDigits:n,minimumFractionDigits:n});
  const signed=(n,d=2)=>n==null?'—':(n>0?'+':'')+fmt(n,d);
  const cash=n=>fmt(n/100),flow=n=>signed(n/100),pct=n=>n==null?'—':signed(n)+'%';
  const tone=n=>n>0?'plus':n<0?'minus':'';
  const tint=(n,s)=>`<span class="${tone(n)}">${s}</span>`;
  const price=(n,id=i)=>n==null?'—':id>=14&&id<17?fmt(n/10000,4):cash(n);
  const cur=()=>m.history.at(-1);
  const btn=(action,label,value='',style='',disabled=false)=>`<button type="button" data-act="${action}" data-value="${value}" class="${style}" ${disabled?'disabled':''}>${label}</button>`;
  const line=(name,value)=>`<div class="line"><span>${name}</span><b>${value}</b></div>`;
  const empty=(s,d)=>`<div class="empty"><strong>${s}</strong><small>${d}</small></div>`;
  const panelNames=['我的持仓','交易记录','帝国推演','星际银行','IPO','玩法与数据','行情情报'];
  function notify(content,warn=false){
    $('notice').textContent=content;
    $('notice').classList.toggle('alert',warn);
  }
  function header(){
    const live=R.live(m.t),finish=m.t===R.end,period=1+Math.floor(m.t/R.day),n=m.t%R.day;
    $('clock').innerHTML=`<div class="clockline"><span class="badge ${live?'':'closed'}">${finish?'回放结束':live?'股市开盘':'股市休市'}</span><strong>第 ${period} 期</strong><span>${finish?'仅可减仓':(live?R.openFor-n:R.day-n)+' 分钟后'+(live?'休市':'开盘')}</span></div>`;
    $('calendar').innerHTML=`<span>游戏时间　${String(m.t).padStart(2,'0')} / ${R.end} 分</span><div class="track">${Array.from({length:R.day},(_,j)=>`<div class="${j===n?'here':j<n?'past':j>=R.openFor?'off':''}"></div>`).join('')}</div><span>每期开市 9 分钟 · 休市 3 分钟 · 汇市与期货连续报价</span>`;
    $('run').textContent=timer?'Ⅱ 暂停':'▶ 播放';
    for(const id of ['jump','step','run'])$(id).disabled=finish;
    $('jump').textContent=R.nextOpen(m.t)>R.end?'至片尾':'下次开盘';
    const a=R.account(m);
    const parts=[['可用资金 · Cr',cash(m.cash),'blue'],['个人权益 · '+Math.round(a.share*100)+'%',cash(a.owned)],['个人盈亏',flow(a.pnl),tone(a.pnl)],['保证金与申购款',cash(a.deposited+m.frozen)],['借款本息',cash(a.debt),a.debt?'gold':'']];
    $('balance').innerHTML=parts.map(([s,v,c])=>`<div class="metric"><small>${s}</small><b class="${c||''}">${v}</b></div>`).join('');
  }
  function watch(){
    const type=R.list[i].type,f=cur();
    const old=$('watch').querySelector('.items')?.scrollTop||0;
    let html='<div class="buttons">'+['股票','指数','外汇','期货'].map((s,k)=>btn('pick',s,[0,13,14,17][k],s===type?'on':'')).join('')+'</div>';
    html+='<div class="wlabels"><span>市场 / 标的</span><span>最新价</span><span>本次涨跌</span></div><div class="items">';
    R.list.forEach((v,j)=>{
      if(v.type!==type)return;
      const d=f.deltas[j],tag=type==='股票'?`<em>${R.codes[v.country]}</em>`:'';
      html+=btn('pick',`<span>${tag}${v.name}</span><strong>${price(f.prices[j],j)}</strong><span class="${d===null?'gold':tone(d)}">${d===null?(m.t>=R.lock?'待上市':'申购期'):pct(d)}</span>`,j,'ticker'+(i===j?' on':''));
    });
    const all=f.deltas.slice(0,10).filter(v=>v!=null);
    html+='</div><div class="mini">'+(type==='股票'?`${m.news.length?'含假设情景':'存档行情'}　·　<span class="plus">涨 ${all.filter(x=>x>0).length}</span>　<span class="minus">跌 ${all.filter(x=>x<0).length}</span>　平 ${all.filter(x=>x===0).length}`:type==='指数'?'每国 3 家企业，等股数持有。新股暂不纳入。':type==='期货'?'每份 1 件。两期一结，到期自动平仓。报价基于三地同商品工厂的平均卖价。':'模拟派系货币，汇率由两地经济强度之比决定。每手按 100 × 汇率 Cr 计价。')+'</div>';
    $('watch').innerHTML=html;
    $('watch').querySelector('.items').scrollTop=old;
  }
  function chart(){
    const tape=m.history.filter(f=>f.prices[i]!=null&&(i>=14||R.live(f.t)));
    if(!tape.length)return empty('第 24 分钟挂牌','申购价 100.00 Cr · 上市前没有交易价格');
    const vals=tape.map(f=>f.prices[i]),lo=Math.min(...vals),hi=Math.max(...vals);
    const pad=Math.max(3,(hi-lo)*.13),a=lo-pad,b=hi+pad;
    const left=60,right=554,base=180,offset=tape[0].t,last=m.t;
    const x=t=>left+(t-offset)*(right-left)/Math.max(1,last-offset),y=n=>10+(b-n)/(b-a)*(base-16);
    const path=tape.map((f,j)=>(j?'L':'M')+x(f.t)+','+y(f.prices[i])).join(' ');
    let svg=`<svg viewBox="0 0 572 211" preserveAspectRatio="none" role="img" aria-label="${R.list[i].name}，从第 ${offset} 到 ${last} 分钟行情"><defs><linearGradient id="screen" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#4eb3ea" stop-opacity=".30"/><stop offset="1" stop-color="#4eb3ea" stop-opacity=".01"/></linearGradient></defs>`;
    if(i<14)for(let t=R.openFor;t<=last;t+=R.day){
      if(t+3<=offset)continue;
      const start=x(Math.max(offset,t-.5)),stop=x(Math.min(last,t+2.5));
      svg+=`<rect x="${start}" y="6" width="${Math.max(0,stop-start)}" height="174" fill="#eabc77" opacity=".075"/>`;
    }
    for(let j=0;j<5;j++){
      const v=a+(b-a)*j/4,h=y(v);
      svg+=`<path d="M${left} ${h}H${right}" stroke="#27394e" stroke-dasharray="3 4"/><text x="0" y="${h+4}">${price(Math.round(v))}</text>`;
    }
    for(let t of new Set([offset,Math.round((offset+last)*.5),last]))svg+=`<text text-anchor="middle" x="${x(t)}" y="204">${t}′</text>`;
    if(candles){
      const bars={};for(const f of tape)(bars[Math.floor(f.t/3)]??=[]).push(f);
      for(const group of Object.values(bars)){
        const ps=group.map(f=>f.prices[i]),o=ps[0],c=ps.at(-1),h=Math.max(...ps),l=Math.min(...ps);
        const w=Math.min(22,840/Math.max(1,last-offset)),cx=x((group[0].t+group.at(-1).t)/2);
        const col=c>o?'var(--up)':c<o?'var(--down)':'#9cb6d0';
        svg+=`<g fill="${col}" stroke="${col}"><title>${group[0].t}′ 起，开 ${price(o)} 高 ${price(h)} 低 ${price(l)} 收 ${price(c)}</title><path d="M${cx} ${y(l)}V${y(h)}"/><rect x="${cx-w/2}" y="${Math.min(y(o),y(c))}" width="${w}" height="${Math.max(1,Math.abs(y(o)-y(c)))}"/></g>`;
      }
    }else{
      svg+=`<path d="${path}L${x(tape.at(-1).t)} 180H${left}Z" fill="url(#screen)"/><path d="${path}" stroke-linejoin="round" fill="none" stroke="#71cdfc" stroke-width="2.5" vector-effect="non-scaling-stroke"/>`;
      tape.forEach((f,j)=>{
        svg+=`<circle cx="${x(f.t)}" cy="${y(f.prices[i])}" r="${j===tape.length-1?4:2}" fill="#afe3ff"/><circle cx="${x(f.t)}" cy="${y(f.prices[i])}" r="8" fill="transparent"><title>第 ${f.t} 分钟 · ${price(f.prices[i])}</title></circle>`;
      });
    }
    for(const n of m.news.filter(n=>n.t>=offset))svg+=`<path d="M${x(n.t)} 7V180" stroke="#fcc27b" opacity=".75" stroke-dasharray="3 5"><title>${n.label}</title></path>`;
    return svg+'</svg>';
  }
  function reason(){
    const asset=R.list[i],f=cur(),t=i<14?f.priced:f.t;
    let body='',foot=[],label=i<10?'股价驱动':i<14?'指数成分':i<17?'货币强弱':'期货结算';
    if(i<10){
      const group=data.groups[i],sig=f.signals[i];
      if(i===9&&m.t<R.debut){
        body='由 3 座联邦微芯片厂的商品报价与库存定价。第 21 分钟锁定申购，第 24 分钟挂牌，首日也可能跌破发行价。';
        foot=[btn('tab','前往 IPO 申购',4,'on')];
      }else if(!sig)body='有效样本不足，沿用上一报价。';
      else{
        const [sale,stock]=group.samples[t];
        const event=sig.event?`，情景 ${signed(sig.event)}`:'';
        body=`${asset.ware}卖价${sig.ask?'变动 '+signed(sig.ask/100)+' Cr':'不变'}，库存${sig.stock?'变动 '+signed(sig.stock,0)+' 件':'不变'}。供需信号 ${signed(sig.strength)}，${i===9?'独立定价':'同业调整 '+signed(-.5*sig.industry)}${event}。${Math.abs(sig.raw)>3?'触及单次 3% 上限。':''}`;
        foot=[group.sites.length+' 座工厂','均价 '+cash(sale)+' Cr','库存 '+fmt(stock,0)+' 件'];
      }
    }else if(i<14){
      const ids=i===13?[0,1,2,3,4,5,6,7,8]:[0,1,2].map(n=>3*asset.country+n);
      const sorted=[...ids].sort((a,b)=>f.deltas[b]-f.deltas[a]);
      body=`${ids.length} 只成分股按等股数计入，1 点对应 1 Cr 试盘份额。相对最强为 ${R.names[sorted[0]]} ${pct(f.deltas[sorted[0]])}，最弱为 ${R.names[sorted.at(-1)]} ${pct(f.deltas[sorted.at(-1)])}。`;
      foot=(i===13?[10,11,12]:ids).map(n=>btn('pick',R.list[n].name+' '+pct(f.deltas[n]),n));
    }else if(i<17){
      const {a,b}=asset;
      body=`${R.money[a]}兑${R.money[b]}。两地产业强度与局势分别推动币值，基础货币相对走强时货币对上涨。股市休市时继续定价。`;
      foot=[a,b].map(n=>R.codes[n]+' 供需 '+signed(f.forces[n].local)+' / 局势 '+signed(f.forces[n].event));
    }
    if(i>=17){
      const g=asset.sector,groups=[g,g+3,g+6].map(n=>data.groups[n]);
      body=`按三地 ${R.sum(groups.map(v=>v.sites.length))} 座工厂的商品挂卖均价结算。第 ${R.expiry(t)} 分钟到期，自动现金平仓。${R.expiry(t)>R.end?'本段将在到期前结束，可手动平仓。':'不自动续仓。'}`;
      foot=groups.map((v,j)=>R.codes[j]+' '+cash(v.samples[t][0])+' Cr');
    }
    return `<div class="explain"><div class="bulletin"><h3>${label}</h3><small class="${m.news.length?'gold':''}">${m.news.length?'含情景推演':'存档采样'} · 第 ${t} 分钟</small></div><p>${body}</p><div class="sources">${foot.map(x=>x.startsWith('<button')?x:'<span>'+x+'</span>').join('')}</div></div>`;
  }
  function asset(){
    const v=R.list[i],p=cur().prices[i],d=cur().deltas[i];
    const tag=v.type==='期货'?'仅合约 · 1 份 / 件':v.type==='外汇'?'每手 '+cash(p)+' Cr':v.type==='指数'?'指数点数 · 1 Cr / 点':R.states[v.country]+' · '+v.ware;
    const chartBtn=[false,true].map((c,k)=>btn('chart',c?'3 分 K':'分时',k,candles===c?'on':'')).join('');
    $('asset').innerHTML=`<div class="assetHead"><div><h2>${v.name}</h2><span class="muted">${v.code}</span></div><div class="buttons">${chartBtn}</div></div>
      <div class="quote"><strong>${price(p)}</strong><b class="${tone(d)}">${p==null?'待上市':pct(d)}</b><span class="desc">${tag}</span></div>
      <div id="chart">${chart()}</div>${reason()}`;
  }
  const isMargin=()=>['long','short'].includes(side);
  const max=()=>R.capacity(m,i,side,lev);
  function estimate(){
    const q=$('quantity').valueAsNumber;
    const r=R.evaluate(m,i,q,side,lev);
    $('capacity').textContent=`可${side==='sell'?'卖':'开'} ${fmt(max(),0)} ${R.list[i].unit}`;
    const title=isMargin()?'占用保证金':side==='sell'?'实收金额':'合计扣款';
    let cost=r.price?line('名义金额',cash(r.gross))+line('交易费用',cash(r.charge))+line(title,cash(isMargin()?r.deposit:Math.abs(r.net))):'';
    if(r.c){
      cost+=line('强平参考价',price(R.trigger(r.c)))+line('合计扣款',cash(-r.net));
    }
    if(r.error)cost+=`<small class="gold">${r.error}</small>`;
    $('cost').innerHTML=cost;
    $('send').disabled=!!r.error;
    $('send').textContent=R.sides[side]+' '+R.list[i].name+(isMargin()?' · '+lev+'×':'');
  }
  function ticket(){
    $('terms').innerHTML='<div class="modes">'+Object.entries(R.sides).map(([k,v])=>btn('side',({buy:'现货买入',sell:'现货卖出',long:'杠杆做多',short:'杠杆做空'})[k],k,(side===k?'on ':'')+(['buy','long'].includes(k)?'bull':'bear'),i>=17&&['buy','sell'].includes(k))).join('')+'</div>'+
      (isMargin()?'<div class="buttons">'+[2,5,10,20].map(v=>btn('lev',v+'×',v,v===lev?'on':'')).join('')+'</div>':'');
    $('unit').textContent=R.list[i].unit+' · 模拟 Cr';
    $('fractions').innerHTML=[25,50,75,100].map(v=>btn('fraction',v+'%',v)).join('');
    $('fine').textContent=isMargin()?'逐仓保证金。权益降至初始保证金的 25% 时强平。开平仓各收名义金额的 0.1%。':'系统按当前报价全额成交，买卖各收 0.1%。交易本身不会推动报价。';
    estimate();
  }
  const table=(titles,rows)=>`<div class="scroll"><table><thead><tr>${titles.map(t=>'<th>'+t+'</th>').join('')}</tr></thead><tbody>${rows.map(r=>'<tr>'+r.map(t=>'<td>'+t+'</td>').join('')+'</tr>').join('')}</tbody></table></div>`;
  function book(){
    const a=R.account(m);
    const rows=a.spots.map(h=>[btn('pick',R.list[h.i].name,h.i),'现货',fmt(h.qty,0),price(h.cost/h.qty,h.i),price(cur().prices[h.i],h.i),'—',tint(h.pnl,flow(h.pnl)),btn('sellAll','全部卖出',h.i,'',!!R.permission(m,h.i,true))]);
    for(const c of a.positions){
      rows.push([btn('pick',R.list[c.i].name,c.i),c.lev+'× '+(c.sign===1?'多仓':'空仓'),fmt(c.qty,0),price(c.price,c.i),price(cur().prices[c.i],c.i),`<span class="${c.warning?'gold':''}">${price(R.trigger(c),c.i)}</span><small>保证金 ${cash(c.margin)}</small>`,tint(c.pnl,flow(c.pnl)),btn('topup','补 500',c.id,'',m.cash<50000||R.overdue(m)||m.t===R.end)+' '+btn('close','平仓',c.id,'',!R.active(c.i,m.t))]);
    }
    const intro=rows.length?table(['标的','持仓','数量','成本 / 开仓价','现价','强平参考价','净浮盈亏 · Cr','管理'],rows):empty('还没有持仓','选择一只股票，按当前价买入，再点「＋1 分钟」。也可去「帝国推演」试一笔船厂采购。');
    return intro+`<small>公司净资产 ${cash(a.nav)} Cr　·　交易已实现 ${flow(m.realized)}　·　累计手续费 ${cash(m.fees)}　·　已计利息 ${cash(m.interest)}　·　持仓按扣除平仓费估值</small>`;
  }
  function history(){
    if(!m.log.length)return empty('暂时没有交易记录','成交、申购、发行、还贷和推演事件都会记录时间。');
    return table(['时间','业务','摘要','现金变化 · Cr','交易盈亏 · Cr'],[...m.log].reverse().map(l=>[l.t+'′',l.kind,l.text,flow(l.net),l.pnl==null?'—':tint(l.pnl,flow(l.pnl))]));
  }
  function select(id,name,choices,value){
    return `<select id="${id}" aria-label="${name}">${choices.map(([key,s])=>`<option value="${key}" ${key===value?'selected':''}>${s}</option>`).join('')}</select>`;
  }
  function intel(){
    const latest=cur(),now=latest.priced,prev=Math.max(R.first,now-3);
    const ids=R.list.flatMap((v,j)=>j<10&&latest.prices[j]!=null?[j]:[]);
    const sorted=[...ids].sort((a,b)=>latest.deltas[b]-latest.deltas[a]);
    const rows=sorted.map(j=>{
      const group=data.groups[j],base=group.samples[prev],curr=group.samples[now];
      const signal=R.changes(group.samples[R.first],base,curr);
      const story=signal.ask>0&&signal.stock<0?'价升去库':signal.ask<0&&signal.stock>0?'价跌累库':signal.stock<0?'库存回落':signal.stock>0?'库存增加':signal.ask?'报价调整':'暂时平稳';
      const move=latest.deltas[j];
      return [btn('pick',R.names[j],j),R.codes[R.list[j].country],group.sites.length+' 站',tint(move,pct(move)),signed(signal.ask/100),signed(signal.stock,0),story];
    });
    const strongest=sorted[0],weakest=sorted.at(-1);
    return `<div class="twocol"><section><h3>公开快报 · 第 ${now} 分钟</h3>
      <p>最新领涨观察　${R.names[strongest]} ${tint(latest.deltas[strongest],pct(latest.deltas[strongest]))}。相对最弱　${R.names[weakest]} ${tint(latest.deltas[weakest],pct(latest.deltas[weakest]))}。${m.news.length?'假设情景已开启。':'当前只按存档变化定价。'}</p></section>
      <section><h3>贸易网 · 第 ${prev} 至 ${now} 分钟</h3><p>右侧两列变化来自存档。对照左侧涨跌，判断哪些股票已经涨过头。库存下降还可能来自停产或调货。试盘开放完整情报，游戏内拟用卫星和贸易订阅解锁。</p></section></div>`+
      table(['选择企业','派系','样本','本次股价','商品均价变动 · Cr','库存变动 · 件','贸易信号'],rows);
  }
  function compare(){
    if(!m.news.length)return '';
    const fx=14+R.fx.findIndex(([a,b])=>a===region||b===region);
    const group=[3*region,3*region+1,3*region+2,10+region,13,fx];
    const rows=group.map(j=>{
      const baseline=R.prices(reference)[j],actual=R.prices(m)[j],delta=R.ret(baseline,actual);
      return [btn('pick',R.list[j].name,j),price(baseline,j),price(actual,j),tint(delta,pct(delta))];
    });
    return '<h3 class="paneltitle">与同一分钟的原始回放对照 · '+R.codes[region]+'</h3>'+
      table(['选择标的','仅存档行情','叠加推演后','累计偏离'],rows)+
      '<small>两盘取相同存档、同一时刻和同一交易日历。偏离包含本轮所有假设事件，股市休市时差额在复市后反映。</small>';
  }
  function empire(){
    const d=R.scenarios[situation],isBusiness=['order','supply'].includes(situation);
    const area=select('region','市场地区',R.states.map((s,k)=>[k,s]),region);
    const event=select('situation','世界事件',['order','supply','exit','war','peace','embargo','convoy'].map(k=>[k,R.scenarios[k].name]),situation);
    const level=select('tier','业务规模',R.tiers.map((v,k)=>[k,v.name+' · '+fmt(100*v.share,1)+'%']),tier);
    const x=R.exposure(m,region,situation,tier);
    const block=m.pending?'待生效 · '+m.pending.label:m.t===R.end?'已抵达回放终点':x.error;
    let html=`<div class="twocol"><section><h3 class="paneltitle">假设情景 · 玩家改变世界</h3><div class="leg">${area}${event}${isBusiness?level:''}</div>
      <p>${isBusiness?'用本次新增采购或供给占当地同类业务的比例，比较独行商人、贸易船队与工业帝国。':'切换地区状态。先有交战才能停火，先有封锁才能复通。'} 这些事件由你设定，存档只提供基础行情。</p>
      <div class="leg">${btn('schedule','加入下分钟推演','','solid',!!block)}${btn('step','＋1 分钟','','',m.t===R.end)}<small class="gold">${block||'切换状态时生效一次，休市消息留至开市。'}</small></div>
    </section><section><h3 class="paneltitle">${isBusiness?'船材股对同一行动的反应':'地区冲击'} <span class="muted">· 估算百分点，未含存档波动</span></h3>`;
    if(isBusiness){
      html+='<div class="samples">'+R.tiers.map(l=>{
        const amount=d.v[0]*l.share;
        return `<div class="rowinfo"><span>${l.name}　${fmt(l.share*100,1)}%</span><div class="bar"><i style="width:${Math.max(1,l.share*300)}%"></i></div><b class="${tone(amount)}">${signed(amount,3)}</b></div>`;
      }).join('')+'</div><small>对照从常态开始。切换规模只计差额，重复设置不会叠加。</small>';
    }
    if(!x.error)html+=' <p>本次净变化　'+['船材','能源','医疗','芯片','币值'].map((s,k)=>k!==3||region===0?s+' '+tint(x.vec[k],signed(x.vec[k],3)):'').filter(Boolean).join('　')+'</p>';
    if(m.news.length)html+='<small class="gold">最近事件 · '+m.news.slice(-3).map(n=>n.t+'′ '+n.label).join('　')+'</small>';
    return html+'</section></div>'+compare();
  }
  function bank(){
    const a=R.account(m),can=!m.loan&&m.t+2*R.day<=R.end&&a.nav>0;
    return `<div class="twocol"><section><h3 class="paneltitle">周转贷款　<span class="muted">总利息 2% · 期限 24 游戏分钟</span></h3>
     <p>放款增加可用资金和负债。提前偿还不减息。到期先从可用现金中扣款，抵押保证金与冻结申购款不会被划走。</p>
     <div class="leg">${[20000,50000].map(n=>btn('loan','借入 '+fmt(n,0)+' Cr',n,'',!can)).join('')}<small>${m.loan?'每次只允许一笔贷款':!can?'需有正净值且剩余至少 24 分钟':'股市休市期间也可办理'}</small></div>
     </section><section>${m.loan?`<h3 class="paneltitle">${R.overdue(m)?'逾期 · 限制开仓':'第 '+m.loan.due+' 分钟到期'}</h3>${line('剩余本息',cash(m.loan.balance)+' Cr')}<div class="leg">${btn('repay','用可用资金还款','','solid',!m.cash)}<small>优先全额偿还，余额不足时部分还款。</small></div>`:empty('暂无未清贷款','资金不足时可卖出现货或平仓还款。借款未结清时无法发行自己的股票。')}</section></div>`;
  }
  function ipo(){
    const can=m.t<R.lock;
    let content=`<div class="twocol"><section><h3 class="paneltitle">晨星微芯片 · 联邦新股　<span class="gold">${can?'开放申购':m.t<R.debut?'申购锁定':'已挂牌'}</span></h3>
      <p>发行价 100 Cr，限 200 股。第 21 分钟锁定，第 24 分钟按申购量全额配售，免申购费。定价来自三家微芯片厂，可能破发。</p>`;
    if(can)content+=`<div class="leg"><input type="number" value="${newQty}" aria-label="申购股数" min="1" max="200" id="newQty">${btn('subscribe',m.frozen?'改为此数量':'申购新股','','solid')}${btn('cancel','撤销','','',!m.frozen)}</div>`;
    content+=m.t>=R.debut?btn('pick','查看上市行情',9):`<small>已申购 ${m.frozen/R.issue} 股　·　占款 ${cash(m.frozen)} Cr</small>`;
    content+='</section><section><h3 class="paneltitle">玩家控股公司 · 申请上市</h3>';
    if(m.listing?.sold){
      content+=line('公司募得',cash(m.listing.raised)+' Cr')+line('当前公司净资产',cash(R.account(m).nav)+' Cr')+'<p>创始人持有 80%。新股由系统认购，公司现金可用于后续交易。募资不直接计为个人盈利。</p>';
    }else{
      const checks=R.eligible(m);
      content+='<p>试盘以账户模拟公司，正式玩法还需自有产业。发行后系统持股 20%，募集发行前净值的四分之一。开盘时复核。</p>';
      if(m.listing)content+=`<span class="gold">已递交申请 · 第 ${m.listing.due} 分钟复核</span>`;
      else content+='<div class="leg">'+checks.map(([s,b])=>`<span class="pill ${b?'met':''}">${b?'✓ ':''}${s}</span>`).join('')+btn('issue','申请发行 20%','','solid',!checks.every(c=>c[1]))+'</div>';
    }
    return content+'</section></div>';
  }
  function rules(){
    return `<div class="twocol"><section><h3>从散户到产业资本</h3>
    <p>选股后点现货买入，推进时间查看净盈亏。也可以在「帝国推演」选择地区、动作和业务规模，观察同一行动怎样传到股票、股指与汇率。播放时每 4 秒推进 1 个游戏分钟。跳转也会逐分钟执行风险检查。</p>
    <p>第 5 分钟从 100 Cr 定基，第 15 分钟接手，第 52 分钟结束。股票每期交易 9 分钟，休市 3 分钟。图中浅金色带代表休市，金色虚线为假设事件。配色在页面顶部切换。分时为系统报价，三分钟 K 线取已有报价的开高低收。</p>
    <p>保证金逐笔独立，初始保证金 = 名义金额 ÷ 杠杆。可在持仓中补款。休市不对股票强平，重新开盘按新价检查。空头也需要平仓。损失以该仓保证金和开仓费为限。</p>
    </section><section><h3>这盘数据从哪里来</h3>
    <p>离线重建一局 X4 8.00 的价格与库存，按一分钟取当时已记录的最新端点。前九股使用 84 座工厂。晨星微芯片另用 3 座。企业名、汇率、交易与结算规则由试盘设定。存档含模组标记，不能推断其他宇宙的波动。</p>
    <p>商品卖价上调、库存下降常使供需信号走强。剔除一半行业共同变化，叠加可选情景，每次最多涨跌约 3%。这是一种短期景气估计，不能解读成厂商利润。外汇不用派系账户余额。</p>
    <p>${i<10?'当前样本站号　'+data.groups[i].sites.join(' · '):'选择股票可以核对当前样本站号。'}</p></section></div>`;
  }
  function desk(){
    const n=R.account(m),total=n.spots.length+n.positions.length;
    $('tabs').innerHTML=[0,6,2,1,3,4,5].map(k=>{
      const name=panelNames[k];
      const flag=[total,'',m.pending?'待生效':m.news.length?'已推演':'',m.loan?R.overdue(m)?'逾期':'还款中':'',m.t<R.lock?'可申购':m.listing?.sold?'已发行':'',''][k];
      return btn('tab',name+(flag?'<em>'+flag+'</em>':''),k,tab===k?'on':'');
    }).join('');
    $('panel').innerHTML=[book,history,empire,bank,ipo,rules,intel][tab]();
  }
  function render(){header();watch();asset();ticket();desk()}
  function stop(){
    if(timer)clearInterval(timer);
    timer=null;
  }
  function step(count=1){
    const r=R.advance(m,count);
    if(m.t>reference.t)R.advance(reference,m.t-reference.t);
    if(m.t>=R.end||m.warnings.length)stop();
    render();
    let text=r.message||r.error;
    if(!m.warnings.length&&!r.error){
      const event=m.news.filter(v=>v.t>m.t-count).at(-1);
      if(event)text='推演 · '+event.label+'。'+(R.live(m.t)?'已纳入当前报价。':'外汇已更新，股价等开市。');
      else if(m.t===R.end)text='本段结束。可清算仓位、偿还贷款或重置再试。';
      else if(!R.live(m.t))text='股市休市，保留上次涨跌。外汇、期货和银行继续运作，下一次开盘在第 '+R.nextOpen(m.t)+' 分钟。';
      else if(m.t===R.debut)text='晨星微芯片今日上市 · 首次报价 '+price(cur().prices[9],9)+' Cr。';
      else if(m.t%R.day===0)text='开盘 · 休市期间的变化已经计入新报价。';
      else{
        const sorted=cur().deltas.slice(0,10).map((d,k)=>[d,k]).filter(x=>x[0]!=null).sort((a,b)=>b[0]-a[0]);
        const fmtRow=([d,k])=>R.list[k].name+' '+pct(d);
        text=(m.news.length?'含情景推演':'存档行情')+'　·　相对最强 '+fmtRow(sorted[0])+'　·　相对最弱 '+fmtRow(sorted.at(-1));
      }
    }
    notify(text,!!r.error||!!m.warnings.length);
  }
  function finish(r,show=false){
    if(!r.error&&show)tab=0;
    render();
    notify(r.error||r.message,!!r.error);
  }
  function restart(){
    m=R.create(data);reference=R.create(data);i=0;side='buy';lev=5;tab=0;region=0;situation='order';tier=2;newQty=100;candles=false;
    $('quantity').value='100';
    render();
    notify('第 15 分钟接手。先买入星环船材，再试试「帝国推演」中的船厂采购。');
  }
  $('quantity').addEventListener('input',estimate);
  $('order').addEventListener('submit',e=>{
    e.preventDefault();stop();
    finish(R.trade(m,i,$('quantity').valueAsNumber,side,lev),true);
  });
  $('reset').addEventListener('close',()=>{if($('reset').returnValue==='yes')restart()});
  document.addEventListener('change',e=>{
    const input=e.target;
    if(input.id==='region')region=Number(input.value);
    else if(input.id==='situation')situation=input.value;
    else if(input.id==='tier')tier=Number(input.value);
    else return;
    desk();
  });
  document.addEventListener('input',e=>{
    if(e.target.id==='newQty')newQty=Number.isSafeInteger(e.target.valueAsNumber)?e.target.valueAsNumber:0;
  });
  document.addEventListener('click',e=>{
    const button=e.target.closest('button[data-act]');
    if(!button||button.disabled)return;
    const {act,value}=button.dataset,k=Number(value);
    if(act==='run'){
      if(timer)stop();
      else{timer=setInterval(()=>step(),4000);notify('播放中 · 每 4 秒推进一分钟。发生强平、上市或贷款到期时暂停。')}
      header();return;
    }
    if(['step','jump','restart','topup','close','sellAll','loan','repay','subscribe','cancel','issue','schedule','tab'].includes(act)){
      stop();header();
    }
    switch(act){
      case 'palette':document.body.classList.toggle('green');button.textContent=document.body.classList.contains('green')?'绿涨红跌 ⇄':'红涨绿跌 ⇄';break;
      case 'step':step();break;
      case 'jump':step(Math.min(R.nextOpen(m.t),R.end)-m.t);break;
      case 'restart':$('reset').returnValue='';$('reset').showModal();break;
      case 'side':side=value;ticket();break;
      case 'lev':lev=k;ticket();break;
      case 'chart':candles=!!k;asset();break;
      case 'fraction':$('quantity').value=Math.floor(max()*k/100);estimate();break;
      case 'pick':
        i=k;if(i>=17&&!isMargin())side='long';render();
        if(i===9&&m.t<R.debut){tab=4;desk()}
        if(innerWidth<=755)$('asset').scrollIntoView({block:'start'});
        break;
      case 'tab':tab=k;desk();$('desk').scrollIntoView({block:'nearest'});break;
      case 'close':finish(R.close(m,k));break;
      case 'topup':finish(R.addMargin(m,k,50000));break;
      case 'sellAll':finish(R.trade(m,k,m.hold[k].qty,'sell'));break;
      case 'loan':finish(R.borrow(m,k*100));break;
      case 'repay':finish(R.repay(m));break;
      case 'subscribe':finish(R.subscribe(m,$('newQty').valueAsNumber));break;
      case 'cancel':finish(R.subscribe(m,0));break;
      case 'issue':finish(R.applyIPO(m));break;
      case 'schedule':{
        const r=R.schedule(m,region,situation,tier);
        if(!r.error&&['order','supply','exit'].includes(situation))i=region*3;
        finish(r);break;
      }
    }
  });
  restart();
})();

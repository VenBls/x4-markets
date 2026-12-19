'use strict';
// A local research view. All data points originate in the evidence files, never generated ticks.
const D = window.X4M_DATA;
const host = document.getElementById('market');
const viewSource = document.getElementById('source');
const state = {page:'value', station:D.readings.findIndex(r=>r.code==='DCR-141'), series:'asks', record:0, index:'flow', reversed:false, item:0, shares:D.model.hypotheticalShares};
const goods = {hullparts:'船体部件',microchips:'微芯片',spices:'香料',refinedmetals:'精炼金属',energycells:'能量电池',medicalsupplies:'医疗物资'};
const factions = {argon:'Argon 联邦',teladi:'Teladi 公司',holyorder:'教皇圣教团',freesplit:'自由部族',split:'Zyarth',boron:'Boron',antigone:'安提戈涅共和国',paranid:'Paranid'};
const notes = {
  'DCR-141':'仓内还有 61,224 件，卖单只剩 399 件。近期压缩日志缺少末端单价，最后一点单独取自存档内的当前卖单。',
  'KGW-441':'仓内库存比当前卖单多 2,750 件。预留或交易规则可能造成差异，仅凭这两个数不能认定卖掉了 2,750 件。',
  'EOB-617':'微芯片卖价比开局高，当前生产模块却正在等原料。只按商品价格给工厂估值，会忽略停工风险。',
  'BIL-614':'香料库存有两次交易标记的减少，随后因生产回升 500 件。挂单价格与实际出库发生在不同时间。',
  'ACJ-359':'主产品库存仅有初始化记录，卖价仍出现变化。报价上涨本身不能证明销量增加。',
  'CXD-220':'精炼金属库存因生产增加 352 件。部分变化被压缩在一条记录中，图中只展示可核对的端点。',
  'AUA-264':'开局到快照的库存减少 5,830 件，有四条交易标记。日志缺少成交单价，不能用期末卖价倒算收入。'
};
goods.computronicsubstrate='电子基质';
goods.graphene='石墨烯';
factions.pioneers='塞格瑞斯先驱者';
state.order=0;
const num=(v,d=0)=>v==null?'—':v.toLocaleString('zh-CN',{minimumFractionDigits:d,maximumFractionDigits:d});
const change=(v,unit='%')=>v==null?'—':(v>0?'+':'')+num(v,2)+unit;
const trend=v=>v>0?'up':v<0?'down':'subtle';
const stamp=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
const exact=t=>t.toFixed(3);
const frac=(a,b)=>a>0?100*(b/a-1):null;
const button=(key,v,label,on)=>`<button type="button" data-${key}="${v}" aria-pressed="${on}">${label}</button>`;
const table=(columns,rows)=>`<div class="table-wrap"><table><thead><tr>${columns.map(h=>`<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map(value=>`<td>${value}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
const stats=lst=>`<div class="numbers">${lst.map(([label,value])=>`<div><small>${label}</small><b>${value}</b></div>`).join('')}</div>`;
const rowVal=v=>`<b class="${trend(v)}">${change(v)}</b>`;
const movement=pts=>frac(pts[0][1],pts.at(-1)[1]);
const kinds={init:'初始化',trade:'交易标记',produce:'生产标记','produce-end':'生产区间末端',selloffer:'挂卖报价','selloffer-end':'挂卖区间末端',snapshot:'当前卖单快照'};
function spark(pts){
  const prices=pts.map(p=>p[1]), low=Math.min(...prices),span=Math.max(...prices)-low;
  const p=pts.map(([t,v])=>`${(3+t/D.time*90).toFixed(2)},${(span?25-(v-low)*21/span:14).toFixed(2)}`).join(' ');
  return `<svg class="spark ${trend(movement(pts))}" aria-hidden="true" viewBox="0 0 96 29"><polyline points="${p}" fill="none" stroke="currentColor" stroke-width="1.5"/><circle cx="${p.split(' ').at(-1).split(',')[0]}" cy="${p.split(',').at(-1)}" r="2.2" fill="currentColor"/></svg>`;
}

function draw(){
  const box = document.getElementById('plot');
  if(!box)return;
  const price=state.series==='asks';
  const data=D.readings[state.station][state.series];
  const values=data.map(p=>p[1]);
  const low=Math.min(...values), high=Math.max(...values);
  const depth=Math.max(high-low,20),min=Math.max(0,low-depth*.15),max=high+depth*.15;
  const w=box.clientWidth,h=box.clientHeight, x0=65, y0=13, x1=w-16, y1=h-28;
  const coordx=t=>x0+(x1-x0)*t/D.time;
  const coordy=v=>y1-(y1-y0)*(v-min)/(max-min);
  const label=v=>price?num(v/100,2):num(v);
  const paint=price?'var(--blue)':'var(--green)';
  const horizontal=Array.from({length:5},(_,i)=>{
    const v=min+(max-min)*i/4,y=coordy(v);
    return `<path d="M${x0},${y}H${x1}" stroke="var(--line)"/><text x="${x0-10}" y="${y+4}" text-anchor="end">${label(v)}</text>`;
  }).join('');
  const times=(w<430?[0,300,600]:[0,120,240,360,480,600]).map(t=>`<text x="${coordx(t)}" y="${y1+20}" text-anchor="middle">${stamp(t)}</text>`).join('');
  const edges=data.map(([t,v])=>[coordx(t),coordy(v)]);
  const links=edges.map(([x,y],i)=>`${i?'L':'M'}${x},${y}`).join(' ');
  const marks=data.map(([t,v,k],i)=>`<circle cx="${edges[i][0]}" cy="${edges[i][1]}" r="${i===data.length-1?4:3.2}" stroke="var(--panel)" stroke-width="1" fill="${paint}"><title>${exact(t)} s · ${kinds[k]} · ${label(v)}${price?' Cr':' 件'}</title></circle>`).join('');
  box.innerHTML=`<svg role="img" aria-label="${price?'商品卖价':'主产品库存'}，记录从 ${label(values[0])} 到 ${label(values.at(-1))}"><defs><linearGradient id="shade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${paint}" stop-opacity=".22"/><stop offset="1" stop-color="${paint}" stop-opacity="0"/></linearGradient></defs>${horizontal}${times}${data.length>1?`<path d="${links} L${edges.at(-1)[0]},${y1} L${edges[0][0]},${y1}Z" fill="url(#shade)"/><path d="${links}" fill="none" stroke="${paint}" stroke-width="2" stroke-linejoin="round"/>`:''}${marks}</svg>`;
}
function valuation(){
  const m=D.model,s=D.readings[state.station],v=s.valuation,n=state.shares;
  const valued=v.status==='observed';
  const partLabel=id=>({hab:'居住舱',dock:'停机坪',def:'防御',pier:'码头',prod:'生产',stor:'储存',conn:'连接'})[id.split('_')[2]]||'模块';
  const each=(row,k)=>row.status==='observed'?(row.structureCr+row[k+'ActivityCr'])/n:null;
  const parts=v.parts.map(({definition:d,count,subtotalCr})=>[
    `<span class="identifier">${partLabel(d.ware)}<small>${d.ware}</small></span>`,num(count),num(d.cr),num(subtotalCr),d.source+' · '+d.line
  ]);
  const periods=['前期','本期'].map((title,i)=>{
    const key=i?'second':'first',a=v.activity?.[key];
    return `<div class="window">
      <h3>${title} · ${exact(i?m.split:m.left)}–${exact(i?D.time:m.split)} 秒</h3>
      ${[['生产增加 / 件',a?.produced],['交易出库 / 件',a?.tradeOut],['较小值 / 件',a?.minVolume],['经营加项 / Cr',v[key+'ActivityCr']]].map(([name,j])=>`<div class="spread"><span>${name}</span><b>${num(j)}</b></div>`).join('')}
      <div class="spread result"><span>每股 / Cr</span><b>${num(each(v,key),5)}</b></div>
    </div>`;
  }).join('');
  const status=valued ? v.secondActivityCr>0?'实物量按目录均价折算。两项取小只衡量同一期的产销活跃度，无法识别售出批次或实收利润。':'本期至少一项为零。生产周期可能长于观察期，暂时没有经营加项，不能据此判定工厂停产。':
    '一段生产日志横跨两个窗口，无法分清每期产量。仅展示站体参考值，保留两期估值空缺。';
  const list=[...D.readings.keys()].sort((i,j)=>(D.readings[j].valuation.secondActivityCr??-1)-(D.readings[i].valuation.secondActivityCr??-1));
  return `<div class="columns">
    <section class="pane estimates">
      <div class="hd"><div class="spread"><h2>单站股票试算</h2><span class="seal">${D.readings.length} 座工厂</span></div><p class="desc">以当前模块估算站体，比较两期经营贡献</p></div>
      <div class="listhead"><span>站号 / 产品</span><span class="right">本期 Cr / 股</span><span class="right">差额 Cr / 股</span></div>
      ${list.map(i=>{
       const r=D.readings[i],mark=r.valuation,delta=mark.activity?(mark.secondActivityCr-mark.firstActivityCr)/n:null;
       return `<button class="choice" data-station="${i}" aria-pressed="${i===state.station}"><span><b class="key">${r.code}</b><small>${goods[r.product]}</small></span><b class="right">${num(each(mark,'second'),4)}</b><span class="right ${trend(delta)}">${delta==null?'缺数据':(delta>0?'+':'')+num(delta,4)}</span></button>`;
      }).join('')}
      <p class="caption">同一份存档中，${m.uniqueCandidates} 个候选站有 ${m.counts.observed} 个能拆分两期记录，其中 ${m.changedActivity} 个产销指标发生变化。这里选取不同情形展示。</p>
    </section>
    <div class="stack">
      <section class="pane detail pad" aria-live="polite">
        <div class="spread detailTitle"><h2><span class="mono">${s.code}</span>　${goods[s.product]}</h2><span class="flag">模型试算 · 未发行</span></div>
        <div class="spread"><div><small>本期每股参考 · Cr / 股</small><div class="pair"><span class="big">${num(each(v,'second'),5)}</span>${valued?`<b class="${trend(v.secondActivityCr-v.firstActivityCr)}">${change(frac(each(v,'first'),each(v,'second')))}</b>`:''}</div></div>
        <div><small>假设股本 · 股</small><div class="controls">${[10000,100000,1000000].map(q=>button('shares',q,num(q/10000)+' 万',n===q)).join('')}</div></div></div>
        <div class="eq"><div><small>现有模块 / Cr</small><b>${num(v.structureCr)}</b></div><div><small>经营加项 / Cr</small><b>${num(v.secondActivityCr)}</b></div><div><small>假设股本 / 股</small><b>${num(n)}</b></div></div>
        <p class="note extra">每股参考值 =（现有模块价值 + 经营加项）÷ 假设股本</p>
        <p class="reason">${status}</p>
      </section>
      <section class="pane pad">
        <div class="toolbar"><h2>两期产销 · 每期 5 分钟</h2><button class="action" data-link="station">核对库存原始记录 →</button></div>
        <p class="desc extra">每期取生产与交易出库较小值，乘以${goods[s.product]}目录均价 ${num(v.unit.cr)} Cr/件。</p>
        <div class="window-grid">${periods}</div>
        <p class="note extra">两期都用快照时的模块清单，便于单独看经营影响。假设股本只调整每股份额。该计算没有历史股价、现金流或真实分红。</p>
      </section>
      <details class="pane" open><summary>站体明细 · ${v.parts.reduce((sum,p)=>sum+p.count,0)} 个模块　${num(v.structureCr)} Cr</summary>
        ${table(['模块 / 目录 ID','数量','均价 / Cr','小计 / Cr','来源包 · 行号'],parts)}
        <p class="caption">按存档模块匹配 X4 9.00 的 libraries/wares.xml。仅取原版与所装官方扩展的独立定义。未合并第三方改价，未计库存、升级与损伤。</p>
      </details>
    </div>
  </div>`;
}

function inputs(s){
  const b=s.batch;
  if(!b)return '';
  const rows=b.inputs.map(x=>[goods[x.ware],num(x.qty),num(x.stored),num(x.batches),num(x.price/100,2),num(x.price*x.qty/100,2)]);
  return `<section class="pane">
    <div class="hd"><div class="spread"><h2>原料与产出 · 单模块一批</h2><span class="flag">按本站报价试算</span></div>
      <p class="desc">默认配方 · ${b.seconds} 秒 · 基础产量 ${b.output} 件</p></div>
    ${table(['原料','每批','库存','可供批数','买价 Cr/件','投入 Cr'],rows)}
    <div class="pad">
      <div class="spread"><span>投入按本站挂买价</span><b>${num(b.buy/100,2)} Cr</b></div>
      <div class="spread"><span>产出按本站挂卖价</span><b>${num(b.sell/100,2)} Cr</b></div>
      <div class="spread"><span>每批报价差</span><b class="gold">${num((b.sell-b.buy)/100,2)} Cr</b></div>
      <p class="reason">假设原料全部可用且不再补货，可供单模块 ${b.full} 批，或 ${s.modules} 个模块同时完整开工 ${Math.floor(b.full/s.modules)} 轮。未计预留、劳动力加成和实际成交，不能据此认定利润或停产时间。</p>
    </div>
  </section>`;
}
function stations(){
  const s=D.readings[state.station],price=state.series==='asks',pts=s[state.series];
  const chosen=price?'商品挂卖价格':'主产品库存';
  const details=pts.map(([t,v,k],i)=>[
    exact(t),kinds[k],price?num(v/100,2):num(v),!i?'—':(v>pts[i-1][1]?'+':'')+(price?num((v-pts[i-1][1])/100,2):num(v-pts[i-1][1]))
  ]);
  const waiting=s.states.filter(v=>v==='waitingforresources').length;
  return `<div class="columns">
    <section class="pane">
      <div class="hd"><div class="spread"><h2>生产站观察名单</h2><span class="seal">${D.readings.length} 个样本</span></div><p class="desc">按真实站号选取 · 相对开局的商品卖价变动</p></div>
      <div class="listhead"><span>站号 / 主产品</span><span class="sparktitle">报价走势</span><span class="right">Cr / 件</span><span class="right">变动</span></div>
      ${D.readings.map((r,i)=>`<button data-station="${i}" class="choice" aria-pressed="${i===state.station}"><span><b class="key">${r.code}</b><small>${goods[r.product]}</small></span>${spark(r.asks)}<b class="right">${num(r.asks.at(-1)[1]/100,2)}</b><span class="right">${rowVal(movement(r.asks))}</span></button>`).join('')}
      <div class="caption">卖价由工厂挂出。股票需要另行估值，入选观察名单不代表已发行。<p><button class="action extra" data-link="value">查看 ${s.code} 的估值 →</button></p></div>
    </section>
    <div class="stack">
      <section class="pane detail pad" aria-live="polite">
        <div class="spread detailTitle"><h2><span class="mono">${s.code}</span>　${goods[s.product]}</h2><span class="${waiting?'flag':'seal'}">${waiting?'等待原料':'生产中'}</span></div>
        <div class="spread"><div><small>当前商品卖价 · Cr / 件</small><div class="pair"><span class="big">${num(s.asks.at(-1)[1]/100,2)}</span>${rowVal(movement(s.asks))}</div></div><div class="right"><strong>${factions[s.owner]}</strong><div class="source-note">${s.sector}</div></div></div>
        ${stats([['仓内库存 / 件',num(s.stored)],['挂卖余量 / 件',num(s.offered)],['开工模块 / 总数',s.states.filter(x=>x==='producing').length+' / '+s.modules]])}
        <p class="reason">${notes[s.code]}</p>
      </section>
      ${inputs(s)}
      <section class="pane pad">
        <div class="toolbar"><h2>${chosen}</h2><div class="controls">${button('series','asks','卖价',price)}${button('series','cargo','库存',!price)}</div></div>
        <figure id="plot" class="chart"></figure>
        <p class="note">游戏时间（分:秒） · ${pts.length} 个存档观测点。${pts.length===1?'只有初值，暂无可画区间。':'连线只表示先后顺序。'}${price?'单位为 Cr/件。':'单位为件。'}</p>
      </section>
      <details class="pane" open><summary>核对原始记录 · ${chosen}</summary>${table(['游戏秒','记录类别',price?'卖价 / Cr':'库存 / 件','与上一点之差'],details)}
        <div class="caption">数据来自 economylog / ${price?'tradeoffer':'cargo'}。压缩区间只取已保存的端点。${pts.at(-1)[2]==='snapshot'?'最后一行取自 station / trade / offers。':''}</div>
      </details>
    </div></div>`;
}
function deliveries(){
  const s=D.orders[state.order],r=D.orderSummary;
  const ratio=100*s.delivered/s.desired,drop=s.before-s.after;
  return `<div class="stack">
    <div class="toolbar"><div class="section-title"><h2>从出库到交货</h2><small>同一份存档 · 库存变动与在途卖单并排核对</small></div>
      <div class="controls">${D.orders.map((o,i)=>button('order',i,o.code+' · '+goods[o.product],state.order===i)).join('')}</div></div>
    <div class="duo" aria-live="polite">
      <section class="pane pad detail">
        <div class="spread detailTitle"><h2><span class="mono">${s.code}</span>　${goods[s.product]}</h2><span class="seal">${factions[s.owner]}</span></div>
        <small>最近一次交易标记出库 / 件</small><b class="big">${num(drop)}</b>
        <p class="desc">游戏第 ${exact(s.t)} 秒，库存从 ${num(s.before)} 降至 ${num(s.after)} 件。</p>
        <p class="reason">出库量与此站同货物在途订单的目标量一致。货物日志没有可用于关联的订单号，不能仅凭数量相等认定为同一笔。</p>
      </section>
      <section class="pane pad">
        <div class="spread detailTitle"><h2>在途订单 · ${num(s.desired)} 件</h2><span class="flag">部分交付</span></div>
        <small>已交付 / 件</small><b class="big">${num(s.delivered)}　<small>${num(ratio,2)}%</small></b>
        <div class="bar delivery"><i style="width:${ratio}%"></i></div>
        <div class="spread"><span>已交 ${num(s.delivered)} 件</span><span>剩余 ${num(s.left)} 件</span></div>
        <div class="spread extra"><span>在途订单单价</span><b>${num(s.unit/100,2)} Cr/件</b></div>
        <div class="spread"><span>当前商品卖价</span><b>${num(s.ask/100,2)} Cr/件</b></div>
      </section>
    </div>
    <section class="pane pad">
      <h2>为什么没有登记销售收入</h2>
      <p class="reason">这两张样本订单均有卖方扣货、买卖双方虚拟资金标记。已交件数可以检查物流，无法证明卖方账户实际到账。${s.ask===s.unit?'即使订单单价与当前报价相同，也不能用目标数量代替交付量。':'当前报价已高于在途订单单价，拿当前报价倒推历史收入还会高估单价。'}</p>
      ${stats([['全档在途订单',num(r.active)],['部分交付',num(r.partlyTransferred)],['含虚拟资金标记',num(r.virtualMoney)]])}
      <p class="note extra">${r.comparable} 条订单同时有目标、交付与剩余量字段，${r.desiredReconciled} 条核平。其余 ${r.missingTransferred} 条缺交付字段，未按零处理。</p>
    </section>
    <details class="pane" open><summary>${s.code} · 主产品库存依据</summary>
      ${table(['游戏秒','标记','记录末端 / 件','变化 / 件'],s.history.map(([t,end,k,value],i)=>[
        t===end?exact(t):exact(t)+'–'+exact(end),kinds[k],num(value),!i?'—':`<b class="${t===s.t?'gold':''}">${num(value-s.history[i-1][3])}</b>`
      ]))}
      <p class="caption">库存来自 economylog / cargo。在途量来自 station / trade / active。两者分别保存。</p>
    </details>
  </div>`;
}

function operating(){
  const s=D.records[state.record],a=s.first,b=s.second;
  const cap=Math.max(1,a.produced,a.tradeOut,b.produced,b.tradeOut);
  const direction=x=>x.produced<x.tradeOut?'产量较小':x.produced>x.tradeOut?'出库量较小':'两者相等';
  const labels=['前期 · 15–30 分','本期 · 30–45 分'];
  const warning=s.relative==null?'前期为零，保留实物量，不计算涨幅。':s.code==='BZL-099'?'前期只有 3 件，低基数导致极端比值。这个数不能直接作为股价。':
    '本期'+direction(b)+'，取两项较小值。这个指标同时要求生产和流通，无法证明具体批次已售出。';
  return `<div class="columns">
    <section class="pane activity-list">
      <div class="hd"><div class="spread"><h2>船体部件生产站</h2><span class="seal">${D.records.length} 站</span></div><p class="desc">产量与交易标记出库量的较小值 · 前期为 100</p></div>
      <div class="listhead"><span>站号 / 派系</span><span class="right">前期 / 件</span><span class="right">本期 / 件</span><span class="right">经营指标</span></div>
      <div class="item-scroll">${D.records.map((r,i)=>`<button class="choice" data-record="${i}" aria-pressed="${i===state.record}"><span><b class="key">${r.code}</b><small>${factions[r.owner]}</small></span><b class="right">${num(r.first.minVolume)}</b><b class="right">${num(r.second.minVolume)}</b><b class="right ${r.relative==null?'subtle':trend(r.relative-100)}">${num(r.relative,2)}</b></button>`).join('')}</div>
      <p class="caption">共匹配 ${D.matched} 站，${D.flowCount} 站能核平整段库存，${D.records.length} 站能无歧义地分进这两个时段。破折号表示基期为零。</p>
    </section>
    <div class="stack">
      <section class="pane pad detail" aria-live="polite">
        <div class="spread detailTitle"><h2><span class="mono">${s.code}</span>　${factions[s.owner]}</h2><span class="flag">非证券报价</span></div>
        <div class="spread"><div><small>产销经营指标 · 前期为 100</small><div class="pair"><span class="big">${num(s.relative,2)}</span>${s.relative==null?'':rowVal(s.relative-100)}</div></div><div class="right"><span class="meta">主产品</span><h3>船体部件</h3></div></div>
        <div class="window-grid">${[a,b].map((v,i)=>`<div class="window"><h3>${labels[i]}</h3>${[['生产增加',v.produced,''],['交易出库',v.tradeOut,'out']].map(([label,q,c])=>`<div class="spread"><span>${label}</span><b>${num(q)}</b></div><div class="bar"><i class="${c}" style="width:${q/cap*100}%"></i></div>`).join('')}<div class="spread result"><span>取较小值</span><b>${num(v.minVolume)}</b></div></div>`).join('')}</div>
        <p class="reason">${warning}</p>
      </section>
      <section class="pane">
        <div class="hd"><h2>出入库依据</h2><p class="desc">同一开局 · 游戏第 900 至 2,700 秒 · 单位为件</p></div>
        ${table(['游戏秒','所属期','记录','变动','期末存量'],s.events.map(([t,end,kind,q,v])=>[t===end?exact(t):exact(t)+'–'+exact(end),t<=1800?'前期':'本期',kinds[kind],`<b class="${kind==='trade'?'up':'blue'}">${q>0?'+':''}${num(q)}</b>`,num(v)]))}
        <p class="caption">变化量由相邻库存端点推算。交易出库不含对手信息与实收金额。带时间范围的行只提供合计变化。</p>
      </section>
    </div>
  </div>`;
}

function industries(){
  const flow=state.index==='flow';
  const rows=flow ? D.records.map((r,i)=>[`<button class="action" data-jump="${i}">${r.code} ↗</button>`,factions[r.owner],num(r.first.minVolume),num(r.second.minVolume),num(r.relative,2),rowVal((r.second.minVolume-r.first.minVolume)*100/D.activity.start)]) :
    D.prices.map(q=>[q.code,num(q.start/100,2),num(q.end/100,2),rowVal(frac(q.start,q.end)),rowVal(frac(q.start,q.end)/D.prices.length)]);
  const methods=[
    ['flow','船体部件 · 产销经营指数',D.activity.index,`15–30 分 → 30–45 分 · ${D.records.length} 站`,`各站先取产量与交易出库的较小值，再加总。前期 ${num(D.activity.start)} 件，本期 ${num(D.activity.end)} 件。`],
    ['ask','船体部件 · 等权卖价指数',D.askIndex,`${D.start} s → ${D.end} s · ${D.prices.length} 站`,'两次存档都出现有效卖价的工厂等权。逐站计算期末卖价与期初卖价的比值，再取算术平均。']
  ];
  return `<div class="stack">
    <div class="section-title"><h2>同一行业的两种观测</h2><small>两者均以 100 起算，观测期间和成分不同，不能直接相减。这里没有已发行的证券。</small></div>
    <div class="duo">${methods.map(([key,name,index,label,how])=>`<section class="pane pad ${state.index===key?'active':''}"><div class="spread"><h2>${name}</h2>${rowVal(index-100)}</div><b class="big">${num(index,2)}</b><small>${label}</small><p class="reason">${how}</p><button class="action" data-index="${key}" aria-pressed="${state.index===key}">${state.index===key?'正在显示成分 ↓':'查看成分与贡献'}</button></section>`).join('')}</div>
    <section class="pane"><div class="hd"><h2>${flow?'经营指数':'卖价指数'}成分 · ${rows.length} 站</h2><p class="desc">每站贡献以百分点计。${flow?'单站基期为零时，行业总量仍可计入新增产销。点站号可回查。':'仅作商品询价分析，筛选两期都有报价的样本存在选择偏差。'}</p></div>
    ${table(flow?['站号','派系','前期 / 件','本期 / 件','个站指标','贡献 / 百分点']:['站号','期初 Cr / 件','期末 Cr / 件','卖价变化','贡献 / 百分点'],rows.map(r=>[...r.slice(0,-1),r.at(-1).replace('%','')]))}</section>
  </div>`;
}
function relative(){
  const [l,r]=state.reversed?['teladi','argon']:['argon','teladi'];
  const a=D.fx[l],b=D.fx[r], item=state.item;
  const factor=data=>data.items.reduce((n,g)=>n+g.endMedianRaw/g.startMedianRaw,0)/data.items.length;
  const rate=factor(a)/factor(b);
  function basket(data,name){
    return `<div><small>${name} · 物价指数</small><div class="pair"><b>${num(data.costIndex,2)}</b>${rowVal(data.costIndex-100)}</div></div>`;
  }
  function breakdown(arr,title){
    const good=arr.items[item];
    return `<section class="pane"><div class="hd"><h2>${title} · ${goods[good.ware]}</h2><p class="desc">${good.pairs} 站 · 中位卖价 ${num(good.startMedianRaw/100,3)} → ${num(good.endMedianRaw/100,3)} Cr/件</p></div>${table(['站号','期初 Cr / 件','期末 Cr / 件','变动'],good.quotes.map(q=>[q.code,num(q.start/100,2),num(q.end/100,2),rowVal(frac(q.start,q.end))]))}</section>`;
  }
  const na=factions[l],nb=factions[r];
  return `<div class="stack">
    <section class="pane pad detail"><div class="fx-top">
      <div aria-live="polite"><h2>${l.toUpperCase()} / ${r.toUpperCase()} <button data-flip="1" class="action">⇄ 换向</button></h2><div class="big">${num(rate,6)}</div><small>相对物价 · 基期为 1</small></div>
      ${basket(a,na)}${basket(b,nb)}</div>
      <p class="reason">两地同类商品各自相对基期的价格变化之比。比值大于 1 表示分子派系的篮子涨幅更高或跌幅更小。原版以 Cr 交易，这里没有真实外币余额。</p>
    </section>
    <section class="pane">
      <div class="hd"><h2>共同商品篮子</h2><p class="desc">按工厂所属派系分组。每种商品取固定配对站的中位卖价，再对四种价格比等权平均。每组最少 3 站。</p></div>
      ${table(['商品',na+' / 站数',na+' / 变动',nb+' / 站数',nb+' / 变动'],a.items.map((x,i)=>[goods[x.ware],x.pairs,rowVal(frac(x.startMedianRaw,x.endMedianRaw)),b.items[i].pairs,rowVal(frac(b.items[i].startMedianRaw,b.items[i].endMedianRaw))]))}
    </section>
    <div class="toolbar"><h2>卖价样本明细</h2><div class="controls">${a.items.map((v,i)=>button('item',i,goods[v.ware],i===item)).join('')}</div></div>
    <div class="duo">${breakdown(a,na)}${breakdown(b,nb)}</div>
    <p class="footnote">同局两个快照 · 游戏秒 ${D.start} 至 ${D.end} · 只用两期均有正价格、正余量的主产品卖单。</p>
  </div>`;
}
function render(){
  for(const b of document.querySelectorAll('nav button')) b.setAttribute('aria-pressed',String(b.dataset.view===state.page));
  viewSource.textContent=['station','value','order'].includes(state.page)?'X4 9.00 · '+D.time+' s':'X4 8.00 · 同局回放';
  host.innerHTML=({value:valuation,station:stations,order:deliveries,activity:operating,industry:industries,relative})[state.page]();
  draw();
}
document.addEventListener('click',e=>{
  const target=e.target.closest('button');
  if(!target)return;
  const [key,value]=Object.entries(target.dataset)[0]||[];
  if(!key)return;
  const previous=host.querySelector('.item-scroll')?.scrollTop;
  if(key==='view')state.page=value;
  else if(key==='link'){state.page=value;state.series='cargo'}
  else if(key==='flip')state.reversed=!state.reversed;
  else if(key==='jump'){state.page='activity';state.record=Number(value)}
  else if(['record','station','item','shares','order'].includes(key))state[key]=Number(value);
  else if(['series','index'].includes(key))state[key]=value;
  else return;
  render();
  if(key==='record'&&previous!=null)host.querySelector('.item-scroll').scrollTop=previous;
  if(key==='jump'||key==='view'||key==='link'){
    window.scrollTo(0,0);
    const row=host.querySelector('.item-scroll [aria-pressed="true"]');
    if(row)row.parentElement.scrollTop=row.offsetTop-row.parentElement.querySelector('button').offsetTop;
  } else host.querySelector(`button[data-${key}="${value}"]`)?.focus({preventScroll:true});
});
new ResizeObserver(draw).observe(host);
render();

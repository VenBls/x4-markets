'use strict';
(()=>{
  const $=id=>document.getElementById(id),U=Universe;
  const {worlds,catalog,defaults,footprints}=JSON.parse($('source').textContent);
  let batch=0,all=U.firms(worlds[0],catalog),chosen=all.find(f=>f.title==='星环船材'),sort=-1,injured=false;
  let mode='边境冲突',signals=[...U.scenario[mode]];
  let map=U.regions(all,defaults,footprints[0]),rank='now',direction=-1;
  const level={verylow:'极低',low:'低',normal:'中',high:'高',veryhigh:'极高'};
  const facility={shipbuilding:'造船设施',equipmentdock:'装备坞',tradestation:'贸易站',defencestation:'防御站',piratebase:'海盗基地'};
  const format=(n,d=0)=>n.toLocaleString('zh-CN',{minimumFractionDigits:d,maximumFractionDigits:d});
  const val=n=>{if(Math.abs(n)<.005)n=0;return `<b class="${n>0?'pos':n<0?'neg':'muted'}">${n>0?'+':''}${format(n,2)}</b>`};
  const affected=f=>$('zone').value?f.owner===$('zone').value:f===chosen;
  const score=f=>U.stress(f,signals,affected(f),f===chosen&&injured,f===chosen);
  $('nation').innerHTML='<option value="">全部派系</option>'+Object.entries(U.houses).map(([k,h])=>`<option value="${k}">${h[0]} ${h[1]}</option>`).join('');
  $('industry').innerHTML='<option value="">全部板块</option>'+Object.keys(U.goods).map(key=>`<option>${key}</option>`).join('');
  $('zone').innerHTML=$('nation').innerHTML.replace('全部派系','仅所选企业');
  function panel(compare){
    $('matrix').hidden=!compare;$('directory').hidden=compare;
    for(const id of ['compare','companies']){
      const show=(id==='compare')===compare;
      $(id).classList.toggle('on',show);$(id).setAttribute('aria-pressed',String(show));
    }
  }
  function matrix(scores){
    const x=footprints[batch].byFaction.find(o=>o.id==='xenon');
    $('xenon').innerHTML=`<b>XEN　拆家指 · 观察</b><span>进攻倾向 ${level[x.savedAggression]||'未记录'}</span><span>控制 ${x.sectors} 区</span><span>在建舰船 ${x.building}</span><span>排队 ${x.queued}</span><small>本局快照，不发行股票</small>`;
    for(const btn of document.querySelectorAll('[data-rank]')){
      btn.dataset.base ||= btn.textContent;
      btn.textContent=btn.dataset.base+(rank===btn.dataset.rank?(direction===-1?' ↓':' ↑'):'');
    }
    const table=map.map(r=>({...r,now:r.members.reduce((n,f)=>n+scores.get(f)*f.weight,0)}));
    const read=r=>rank==='plants'||rank==='now'?r[rank]:rank.length===1?r.sensitivity[Number(rank)]:r.live[rank];
    table.sort((a,b)=>direction*(rank==='id'?a.house[0].localeCompare(b.house[0]):read(a)-read(b))||a.house[0].localeCompare(b.house[0]));
    $('regions').innerHTML=table.map(r=>`<tr class="${signals[4]&&r.id===$('zone').value?'danger':''}"><td><button data-region="${r.id}"><b>${r.house[0]}</b> ${r.house[1]}</button></td>
      <td class="current">${val(r.now)}</td><td>${level[r.cfg.aggression]} / ${level[r.cfg.avarice]}</td>
      <td>${r.members.length} / ${r.plants}</td><td>${r.top}　${format(r.sectorShare*100,0)}%</td>
      <td>${r.live.building} / ${r.live.queued}</td><td>${r.live.tradeLogRows}</td>
      ${r.sensitivity.map(q=>`<td>${val(q)}</td>`).join('')}</tr>`).join('');
  }
  function controls(){
    $('events').innerHTML=Object.keys(U.scenario).map(s=>`<button data-mode="${s}" class="${mode===s?'on':''}">${s}</button>`).join('');
    $('factors').innerHTML=U.prompts.map((p,j)=>`<label>${p}<b id="f${j}">${signals[j]}</b><input type="range" min="${j>=4?0:-100}" max="100" step="5" data-index="${j}" value="${signals[j]}" aria-label="${p}"></label>`).join('');
  }
  function filter(){
    const q=$('search').value.trim().toLowerCase();
    const country=$('nation').value,branch=$('industry').value;
    return all.filter(f=>(!country||f.owner===country)&&(!branch||branch===f.industry)&&
      [f.title,f.code,f.hq,f.house[1],U.names[f.product],...Object.keys(f.production.inputs).map(k=>U.names[k])].join(' ').toLowerCase().includes(q));
  }
  function summary(){
    $('overview').innerHTML=`<span><b>${all.length}</b>家企业</span><span><b>${new Set(all.map(s=>s.owner)).size}</b>个派系</span><span><b>${new Set(all.map(s=>s.product)).size}</b>种主营产品</span><span><b>${all.reduce((n,s)=>n+s.n,0)}</b>座样本站</span><span>存档时间 ${worlds[batch].time} 秒 · 仅做敏感度分析</span>`;
  }
  function render(reset=false){
    const rows=filter();
    if(rows.length&&!rows.includes(chosen)){chosen=rows[0];injured=false}
    const scores=new Map(all.map(f=>[f,score(f).value]));
    const zone=$('zone').value;
    $('focus').textContent=(signals[4]?'前线风险 '+signals[4]+' · '+(zone?U.houses[zone][1]:chosen.title):'前线风险 0')+
      ((injured||signals[5])?'　单股影响 · '+chosen.title:'');
    matrix(scores);
    rows.sort((a,b)=>sort*(scores.get(a)-scores.get(b))||a.code.localeCompare(b.code));
    $('count').textContent='匹配 '+rows.length+' / '+all.length;
    $('sort').textContent='情景分 '+(sort===-1?'↓':'↑');
    const y=$('results').scrollTop;
    $('results').innerHTML=rows.map(f=>`<button class="company ${f===chosen?'on':''}" data-code="${f.code}"><div><small>${f.code}</small><b>${f.title}</b><em>${f.house[1]} · ${f.industry}</em></div><span>${f.n}</span><strong>${val(scores.get(f))}</strong></button>`).join('')||'<p>没有符合条件的企业。可尝试放宽筛选。</p>';
    $('results').scrollTop=reset?0:y;
    if(!rows.length){$('selected').innerHTML='<h2>没有匹配项</h2><p>试试「船体部件」「水」或「电子基质」。</p>';return}
    const s=chosen,calc=score(s);
    const mat=Object.entries(s.production.inputs).map(([p,n])=>(U.names[p]||p)+' × '+format(n)).join('、')||'基础发电，无清单内主原料';
    const ship=s.ship?`样例驱逐舰基础船体消耗 ${format(s.ship.inputs[s.product])} 件${U.names[s.product]}。`:'';
    const dest=s.out.slice(0,5).join('、')+(s.out.length>5?' 等':'');
    const section=(n,v)=>`<div><small>${n}</small><b>${v}</b></div>`;
    const sector=all.filter(f=>f.owner===s.owner);
    const {cfg,live}=map.find(v=>v.id===s.owner);
    const weighted=sector.reduce((n,f)=>n+scores.get(f)*f.weight,0);
    const indicators=[...U.prompts,'总部受创'];
    const list=calc.parts.map((v,j)=>{
      const w=Math.min(49,Math.abs(v)*22);
      return `<div class="keyline"><span>${indicators[j]}</span><div class="track"><i class="${v>0?'pos':'neg'}" style="left:${v>=0?50:50-w}%;width:${w}%"></i></div>${val(v)}</div>`;
    }).join('');
    $('selected').innerHTML=`<div class="row"><div><div class="tag">${s.code}　/　${s.house[3]}</div><h2 class="title">${s.title}</h2></div><div class="right"><small>假设情景 · 方向分</small><div class="big">${val(calc.value)}</div></div></div>
      <p>${s.house[1]}　·　主营${U.names[s.product]}　·　候选总部 ${s.hq}　·　横跨 ${s.sectorCount} 个星区</p>
      <div class="nation-note"><b>${s.house[0]} 初始倾向</b>　进攻 ${level[cfg.aggression]}　·　逐利 ${level[cfg.avarice]}　·　派系总部首选${facility[cfg.firstHQ]||'未列出'}<br>存档快照　造舰 ${live.building}　·　排队 ${live.queued}　·　在途贸易记录 ${live.activeTrades}</div>
      <div class="stats">${section('商品均价 · Cr',format(s.meanAsk/100,2))}${section('主产品库存 · 件',format(s.stock))}${section('生产中 / 已记录模块',s.operating+' / '+s.modules)}${section('缺料模块',s.waiting)}</div>
      <div class="pieces"><div><strong>主要采购</strong><p>${mat}</p><small>${s.production.method} 配方 · wares.xml 第 ${s.production.line} 行</small></div><div><strong>可能的需求来源</strong><p>${ship}${dest?'下游可用于'+dest+'。':!ship?'需结合当地买单和终端消费确认。':''}</p><small>仅据配方推演，未确认客户或实际订单</small></div></div>
      <div class="risk"><h3>这家公司为什么有反应？</h3><label><input id="damage" type="checkbox" ${injured?'checked':''}>假设总部重创</label></div>
      ${list}
      <p>开工比 ${format(100*calc.op,1)}%。${injured?'总部重创令正向机会只保留一成，再扣两分，并禁止净分转正。':signals[4]>0&&affected(s)?'前线暴露同时减少交货机会并增加本地经营风险。':'正向机会受开工比限制。'} ${Math.abs(calc.raw-calc.value)>.0001?'原始合计 '+format(calc.raw,2)+'，已触及限制。':''}</p>
      <div class="benchmark">${section('无本地冲击',val(U.stress(s,signals,false,false).value))}${section('计入本地冲击',val(calc.value))}${section(s.house[4]+' · 模拟分',val(weighted))}</div>
      <small>按该派系候选站数加权，该股权重 ${format(100*s.weight,1)}%。场外市场仅作分组观察。数据档内没有真实股价。</small>`;
  }
  document.addEventListener('click',e=>{
    const b=e.target.closest('button');if(!b)return;
    if(b.dataset.mode){mode=b.dataset.mode;signals=[...U.scenario[mode]];injured=false;$('zone').value=mode==='Xenon 压境'?chosen.owner:'';controls();render(true)}
    else if(b.id==='compare'||b.id==='companies'){panel(b.id==='compare')}
    else if(b.dataset.rank){direction=rank===b.dataset.rank?-direction:b.dataset.rank==='id'?1:-1;rank=b.dataset.rank;matrix(new Map(all.map(f=>[f,score(f).value])))}
    else if(b.dataset.region){
      $('search').value='';$('nation').value=b.dataset.region;$('industry').value='';
      panel(false);render(true);
    }
    else if(b.dataset.code){if(chosen.code!==b.dataset.code)injured=false;chosen=all.find(s=>s.code===b.dataset.code);render();if(innerWidth<995)$('selected').scrollIntoView({block:'start'})}
    else if(b.id==='sort'){sort=-sort;render(true)}
    else if(b.id==='color'){document.body.classList.toggle('green');b.textContent=document.body.classList.contains('green')?'绿涨红跌 ⇄':'红涨绿跌 ⇄'}
  });
  document.addEventListener('input',e=>{
    const el=e.target;
    if(el.type==='range'){
      const k=Number(el.dataset.index);signals[k]=el.valueAsNumber;$('f'+k).textContent=el.value;
      mode='';document.querySelectorAll('#events button').forEach(b=>b.classList.remove('on'));render();
    }else if(el.id==='search')render(true);
  });
  document.addEventListener('change',e=>{
    const el=e.target;
    if(el.id==='damage'){injured=el.checked;render()}
    if(['nation','industry','zone'].includes(el.id))render(true);
    if(el.id==='universe'){
      batch=Number(el.value);all=U.firms(worlds[batch],catalog);
      map=U.regions(all,defaults,footprints[batch]);
      chosen=all.find(x=>x.code===chosen.code)||all[0];injured=false;summary();render(true);
    }
  });
  controls();summary();render();
})();

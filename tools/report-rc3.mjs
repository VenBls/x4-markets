// Aggregate only derived market paths and closed simulated trades. No save content in report.
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
const [dir='local/rc3',out='dist/RC3-public.html']=process.argv.slice(2);
const names={trade:'站间贸易',ter:'地球工业',pirate:'海盗',legends:'战后重建',fleet:'舰队博物馆'};
const traces=[], summaries=[];
for(const [id,name] of Object.entries(names)){
  const load=s=>readFileSync(join(dir,id+s),'utf8').trim();
  const json=s=>JSON.parse(load(s));
  const [h,...r]=load('.jsonl').split(/\r?\n/).map(JSON.parse);
  const meta=json('-snapshot.json'),ix=h.assets.findIndex(a=>a[0]==='XSE-ALL');
  assert.ok(meta.dynamic&&h.minutes===1440&&r.length===1441&&ix>=0&&meta.included===h.sites);
  const idx=json('-idx.out'),basket=json('-basket.out');
  assert.equal(idx.exit,1440);assert.ok(basket.exit>=60);
  const market=r.map(row=>row[ix][0]);
  let peak=0,dd=0;
  for(const v of market){peak=Math.max(peak,v);dd=Math.max(dd,1-v/peak)}
  const summary={id,name,startSites:h.sites-meta.pending,endSites:h.sites,initial:h.initial,assets:h.assets.length,
    index:+(100*(market.at(-1)/market[0]-1)).toFixed(4),drawdown:+(100*dd).toFixed(4),
    basket:basket.pct,basketExit:basket.exit,indexTrade:idx.pct};
  function curve(key){
    const d=json('-'+key+'.json');
    assert.equal(d.initial,10000000);
    let cash=d.initial,m=0;
    const a=Array(1441).fill(0);
    for(const t of d.results){
      assert.ok(t.exit>=m&&t.exit<=1440);
      a.fill(cash,m,t.exit);m=t.exit;cash+=t.net;
    }
    assert.equal(cash,d.cash);a.fill(cash,m);
    summary[key]={seed:d.seed??111,minDrop:d.minDrop??0,count:d.count,wins:d.wins,
      return:+(cash/100000-100).toFixed(3),drawdown:+(100*d.maxDrawdown).toFixed(3)};
    return a;
  }
  traces.push([market,curve('dips'),curve('sharp')].map(a=>a.map(v=>+(100*(v/a[0]-1)).toFixed(4))));
  const prior=json('-earlier.json'),window=json('-earlier-snapshot.json');
  assert.ok(window.end<=meta.start&&window.time===720*60&&prior.minDrop===summary.sharp.minDrop);
  summary.earlier={seed:prior.seed,count:prior.count,wins:prior.wins,
    return:+((prior.cash/prior.initial-1)*100).toFixed(3),drawdown:+(100*prior.maxDrawdown).toFixed(3)};
  summaries.push(summary);
}
console.log(JSON.stringify(summaries,null,2));
const html=`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>星海交易所 · 五档回放</title>
<style>
body{background:#09131f;color:#e7f1ff;font:15px/1.65 system-ui;margin:0}main{max-width:1080px;margin:auto;padding:4vw}h1{margin:6px 0 14px;font-size:clamp(24px,3vw,42px)}small,p{color:#a9bfd5}b{color:#66dcca}button{background:#15283f;color:#cfe3fc;border:1px solid #315071;padding:10px 16px;cursor:pointer;font:inherit}button.on{color:#071924;background:#61dacb}canvas{width:100%;height:345px;display:block;touch-action:pan-y}article{background:#101f31;padding:18px 2%;border:1px solid #253950;margin:14px 0}section{overflow:auto}table{width:100%;text-align:right;border-collapse:collapse;white-space:nowrap;font-variant-numeric:tabular-nums}th,td{border-bottom:1px solid #253950;padding:9px;color:#cbdfef}td:first-child,th:first-child{text-align:left}output{font-variant-numeric:tabular-nums;display:block;min-height:30px}th{color:#89a9c6;font-weight:400}</style>
<main><b>X4 MARKETS　/　2.00 RC3</b><h1>五个宇宙的最后 24 小时</h1>
<p>每档回放 1,440 分钟。存档提供历史卖价和库存，企业行情由模组脚本计算。选一项查看表现，移动指针可对齐五档的同一时刻。</p>
<nav><button>全市场指数</button><button>每五分钟抄底</button><button>仅跌超 0.9% 才抄底</button></nav>
<article><output></output><canvas></canvas><section><table></table></section></article>
<p id="note"></p><p>两组策略各从 10 万 Cr 起步，使用 5 倍合约，目标名义本金为可用资金与 10 万中较小值的 4 倍。曲线只在平仓时计入净损益。回撤按每分钟含浮盈亏的净值计算。第二组换了随机种子，仍使用相同的历史窗口。</p>
<h2>换到更早的 12 小时</h2>
<p>仍用 0.9% 跌幅筛选，提前到不重叠的时间段重新开户，随机种子 2917。早期历史记录较稀疏，战后重建档出现亏损。</p>
<section><table><tr><th>宇宙</th><th>盈利笔数 / 总笔数</th><th>净收益</th><th>净值最大回撤</th></tr>
${summaries.map(({name,earlier:d})=>'<tr><td>'+name+'</td><td>'+d.wins+' / '+d.count+'</td><td>'+d.return+'%</td><td>'+d.drawdown+'%</td></tr>').join('')}</table></section>
<small>离线情景研究　·　站主和生产模块采用存档终点快照，无法还原所有已毁工厂和历史战况。样本增加包含原有工厂首次具备可用记录。图中不是原版 X4 实际成交史。</small></main>
<script>
const a=${JSON.stringify(summaries)},traces=${JSON.stringify(traces)},colors=['#66dac7','#71adff','#ffb662','#ef90bc','#c3a3ff'];
const c=document.querySelector('canvas'),g=c.getContext('2d'),buttons=[...document.querySelectorAll('button')];
let tab=0,m=1440;
const fmt=v=>(v>0?'+':'')+v.toFixed(3)+'%';
function draw(){
 const w=c.clientWidth,h=c.clientHeight,p=devicePixelRatio||1;c.width=w*p;c.height=h*p;g.scale(p,p);
 const series=traces.map(x=>x[tab]),all=series.flat(),lo=Math.min(...all),hi=Math.max(...all),x=i=>66+(w-90)*i/1440,y=v=>h-38-(h-60)*(v-lo)/(hi-lo);
 g.font='12px system-ui';g.fillStyle='#a8bed4';
 function line(x1,y1,x2,y2,col){g.strokeStyle=col;g.beginPath();g.moveTo(x1,y1);g.lineTo(x2,y2);g.stroke()}
 for(let i=0;i<=5;i++){const v=lo+i*(hi-lo)/5;line(66,y(v),w-24,y(v),'#263c53');g.fillText(v.toFixed(tab?1:3)+'%',2,y(v)+4)}
 line(66,y(0),w-24,y(0),'#59738d');
 for(let i=0;i<=24;i+=w<530?6:3)g.fillText(i+'h',x(i*60)-7,h-10);
 line(x(m),14,x(m),h-38,'#788ca0');
 series.forEach((s,i)=>{g.strokeStyle=g.fillStyle=colors[i];g.lineWidth=1.6;g.beginPath();s.forEach((v,j)=>g.lineTo(x(j),y(v)));g.stroke();g.beginPath();g.arc(x(m),y(s[m]),4,0,7);g.fill()});
 const val=i=>'<span style="color:'+colors[i]+'">'+fmt(series[i][m])+'</span>';
 document.querySelector('output').innerHTML='<b>'+Math.floor(m/60)+' 时 '+m%60+' 分</b>　'+a.map((d,i)=>val(i)).join('　');
 const heads=tab?['宇宙','盈利笔数 / 总笔数','指针收益','最终收益','净值最大回撤']:['宇宙','站点样本','证券数','指针涨跌','指数涨跌','指数最大回撤'];
 document.querySelector('table').innerHTML='<tr><th>'+heads.join('</th><th>')+'</th></tr>'+a.map((d,i)=>{
 const t=d[tab===1?'dips':'sharp'],cells=tab?[t.wins+' / '+t.count,val(i),fmt(t.return),t.drawdown+'%']:[d.startSites+' → '+d.endSites,d.initial+' → '+d.assets,val(i),fmt(d.index),d.drawdown+'%'];
 return '<tr><td style="color:'+colors[i]+'">● '+d.name+'</td><td>'+cells.join('</td><td>')+'</td></tr>'}).join('');
}
function select(i){tab=i;buttons.forEach((b,j)=>b.className=i===j?'on':'');document.querySelector('#note').innerText=['指数为报价变化，不含交易成本。五个样本均缓慢上涨，需留意幸存样本偏差。','每五分钟挑上一分钟跌幅最大的合格股票，持有五分钟。不能成交时等待。','同样的交易规则，额外要求上一分钟跌幅超过 0.9%。阈值从第一组结果挑选，存在过拟合风险。'][i];draw()}
buttons.forEach((b,i)=>b.onclick=()=>select(i));c.onpointermove=e=>{m=Math.max(0,Math.min(1440,Math.round(1440*(e.offsetX-66)/(c.clientWidth-90))));draw()};window.onresize=draw;select(0);
</script></html>`;
writeFileSync(out,html);

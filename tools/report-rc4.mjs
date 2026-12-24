// No original save identifiers or station data are written to the portable charts.
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
const [base='local/rc3',dir='local/rc4',out='dist/RC4-public.html']=process.argv.slice(2);
const names={trade:'站间贸易',ter:'地球工业',pirate:'海盗',legends:'战后重建',fleet:'舰队博物馆'};
const num=x=>+x.toFixed(4),series=[],summary=[];
function measure(prices){
  let peak=0,dd=0,rv=0;
  const data=prices.map((v,j)=>{
    peak=Math.max(peak,v);
    dd=Math.max(dd,1-v/peak);
    if(j)rv+=(v/prices[j-1]-1)**2;
    return num(100*(v/prices[0]-1));
  });
  return {data,stats:{change:data.at(-1),dd:num(100*dd),rv:num(100*Math.sqrt(rv))}};
}
for(const [id,name] of Object.entries(names)){
 const read=(suffix,src=dir)=>readFileSync(join(src,id+suffix),'utf8').trim();
 const asset=(suffix,src)=>JSON.parse(read(suffix,src));
 const run=k=>asset('-'+k+'.out');
 const stats={id,name},lines={};
 for(const [tag,path] of [['rc3',base],['rc4',dir]]){
   const [h,...r]=read('.jsonl',path).split(/\r?\n/).map(JSON.parse);
   assert.equal(r.length,1441);assert.equal(h.seed,111);
   const codes=new Map(h.assets.map((x,i)=>[x[0],i]));
   const idx=measure(r.map(row=>row[codes.get('XSE-ALL')][0]));
   lines[tag]=idx.data;
   const dip=tag==='rc3'?asset('-dips.json',base):run('dips');
   let cash=dip.initial,i=0,gross=0,comm=0,net=0;
   const equity=Array(r.length);
   for(const t of dip.results){
     assert.ok(t.exit>=i&&t.exit<=1440&&cash===t.cash);
     const j=codes.get(t.code);
     const buy=r[t.minute][j][0]*t.qty,sell=r[t.exit][j][0]*t.qty;
     const commission=Math.ceil(buy/1000)+Math.ceil(sell/1000);
     assert.ok(sell-buy-commission>=t.net);
     gross+=(sell-buy)/buy;comm+=commission/buy;net+=t.net/buy;
     equity.fill(cash,i,t.exit);i=t.exit;cash+=t.net;
   }
   assert.equal(cash,dip.cash);equity.fill(cash,i);
   lines[tag+'dip']=measure(equity).data;
   const avg=v=>num(v*100/dip.count);
   stats[tag]={...idx.stats,initial:h.initial,final:h.assets.length,dip:num(100*(cash/dip.initial-1)),
     count:dip.count,wins:dip.wins,avgGross:avg(gross),avgCommissionOnly:avg(gross-comm),avgNet:avg(net)};
 }
 for(const k of ['sharp','earlier','index','winner','future','moderate']){
   const d=run(k);
   const legs=d.trades??d.results;
   const end=d.nav??d.cash;
   const fees=legs.reduce((a,t)=>a+t.fees,0);
   stats[k]={n:d.count,wins:d.wins,open:!!d.open,skipped:d.skipped??d.rejected,
     change:num(100*(end/d.initial-1)),dd:num(100*(d.drawdown??d.maxDrawdown)),
     gross:Number.isFinite(fees)&&!d.open?num(100*((end+fees)/d.initial-1)):null};
 }
 stats.basket=run('basket').pct;
 series.push(lines);summary.push(stats);
}
console.log(JSON.stringify(summary,null,2));
const html=`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>星海交易所 ｜ RC4 经济回放</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#08121f;color:#e6efff;font:15px/1.65 system-ui,'Microsoft YaHei';font-variant-numeric:tabular-nums}main{max-width:1150px;width:95%;margin:3em auto}b,em{font-style:normal;color:#53ddc2}h1{font-size:clamp(24px,4vw,38px);margin:.18em 0}p,small{color:#9fbbd0}button,select{background:#112a40;border:1px solid #25445e;color:#cfe6f4;padding:9px 14px;cursor:pointer;font:inherit}select{margin-right:auto}nav,header{display:flex;flex-wrap:wrap;gap:5px;align-items:center}.on{color:#08251e;background:#65dec6}article{margin-top:16px;background:#0d1f30;padding:16px 2%;border:1px solid #24394d}header{justify-content:space-between}canvas{width:100%;height:330px;touch-action:pan-y}section{overflow:auto}table{border-collapse:collapse;white-space:nowrap;width:100%;text-align:right}th,td{padding:9px;border-bottom:1px solid #21394d}th{font-weight:normal;color:#9fbbd0}th:first-child,td:first-child{text-align:left}tr.active{background:#123846}h2{font-size:20px;margin:26px 0 6px}strong{color:#ffbb75}output{margin-left:6px}
</style>
<main><b>X4 MARKETS　 /　 RC3 → RC4</b><h1>同一段经济历史，两种市场表现</h1>
<p>五份公开存档，各取最后 24 小时。可切换宇宙和指标，在图上移动查看相同分钟的结果。</p>
<nav><select aria-label="宇宙">${summary.map((s,i)=>'<option value="'+i+'">'+s.name+'</option>').join('')}</select><button>综合指数</button><button>每五分钟抄底</button></nav>
<article><header><span id="label"></span><output></output></header><canvas></canvas><section id="comparison"></section></article>
<p id="caption"></p><h2>同一宇宙里的不同策略</h2><section id="strategy"></section>
<p>各账户从 10 万 Cr 开始。5 倍合约，常规测试目标敞口为可用现金与 10 万中较小值的 4 倍，轻仓组取 1 倍。毛收益按实际数量加回成交费用，不重新复投。未单独记录费用时显示横线。回撤含未平仓浮盈亏。信号不足时显示空仓。较早的 12 小时是另外一段历史，单独初始化。</p>
<small>数据范围　·　输入为存档的商品卖价、库存及终点工厂状态。历史战况、真实逐分钟交易对手与已毁工厂无法完整恢复。图中价格和账户来自模组离线模拟。</small></main>
<script>
const all=${JSON.stringify(summary)},paths=${JSON.stringify(series)};
const sel=document.querySelector('select'),c=document.querySelector('canvas'),g=c.getContext('2d'),tabs=[...document.querySelectorAll('button')];
let tab=0,m=1440;
const pct=v=>(v>0?'+':'')+v.toFixed(2)+'%';
function table(head,rows,mark=-1){
 return '<table><tr><th>'+head.join('</th><th>')+'</th></tr>'+rows.map((r,i)=>'<tr class="'+(i==mark?'active':'')+'"><td>'+r.join('</td><td>')+'</td></tr>').join('')+'</table>'
}
function chart(){
 const s=paths[sel.value],a=tab?s.rc3dip:s.rc3,b=tab?s.rc4dip:s.rc4;
 const w=c.clientWidth,h=c.clientHeight,p=window.devicePixelRatio||1;c.width=w*p;c.height=h*p;g.scale(p,p);
 const lo=Math.min(...a,...b),hi=Math.max(...a,...b),x=j=>64+j*(w-88)/1440,y=v=>h-32-(v-lo)*(h-52)/(hi-lo);
 const line=(l,t,r,b,col)=>{g.beginPath();g.strokeStyle=col;g.moveTo(l,t);g.lineTo(r,b);g.stroke()};
 g.font='12px system-ui';g.fillStyle='#abc2d9';
 for(let i=0;i<6;i++){const v=lo+(hi-lo)*i/5;line(x(0),y(v),x(1440),y(v),'#223c53');g.fillText(pct(v),0,y(v)+3)}
 for(let i=0;i<=24;i+=w<520?6:3)g.fillText(i+'h',x(i*60)-6,h-7);
 line(x(0),y(0),x(1440),y(0),'#527089');line(x(m),10,x(m),h-30,'#7092af');
 for(const [arr,color] of [[a,'#ffbb75'],[b,'#53ddc2']]){
 g.lineWidth=1.8;g.strokeStyle=g.fillStyle=color;g.beginPath();arr.forEach((v,i)=>g.lineTo(x(i),y(v)));g.stroke();g.beginPath();g.arc(x(m),y(arr[m]),4,0,7);g.fill()}
 document.querySelector('output').innerHTML=Math.floor(m/60)+' 时 '+m%60+' 分　<strong>RC3 '+pct(a[m])+'</strong>　<b>RC4 '+pct(b[m])+'</b>';
}
function show(){
 const i=+sel.value,r=all[i];
 tabs.forEach((b,j)=>b.className=tab===j?'on':'');
 document.querySelector('#label').textContent=r.name+(tab?'　已平仓累计收益':'　指数累计涨跌');
 document.querySelector('#comparison').innerHTML=table(tab?['宇宙','RC3 净收益','RC4 净收益','RC4 每笔毛收益','仅扣佣金','扣全部成本']:['宇宙','RC3 涨跌','RC4 涨跌','RC3 最大回撤','RC4 最大回撤','RC4 实现波动率'],all.map(({name,rc3:a,rc4:b})=>[name,...(tab?[a.dip,b.dip,b.avgGross,b.avgCommissionOnly,b.avgNet]:[a.change,b.change,a.dd,b.dd,b.rv]).map((v,j)=>!tab&&j>=2?v.toFixed(2)+'%':pct(v))]),i);
 document.querySelector('#caption').textContent=tab?'每五分钟开一笔，选上一分钟跌幅最大的可交易股票。右侧三列为各笔相对开仓名义金额的简单均值。仅扣佣金列固定实际订单数量，不重新复投。':'实现波动率按分钟收益平方和的平方根计算，不年化。指数点位由可报价成分股的市值变化决定。';
 document.querySelector('#strategy').innerHTML=table(['RC4 策略','盈利笔数 / 总笔数','毛收益','成交成本','净收益','最大回撤','状态'],Object.entries({sharp:'跌超 0.9% 抄底',earlier:'跌超 0.9% · 更早 12h',moderate:'跌超 0.3% · 轻仓',index:'做空领涨指数 · 60 分钟',winner:'做空领涨股 · 60 分钟',future:'买入领跌期货 · 30 分钟'}).map(([k,t])=>{const z=r[k];return [t,z.wins+' / '+z.n,z.n&&z.gross!=null?pct(z.gross):'—',z.n&&z.gross!=null?(z.gross-z.change).toFixed(2)+'%':'—',z.n||z.open?pct(z.change):'—',z.dd.toFixed(2)+'%',z.open?'仍有持仓':z.n?'已结清':'空仓']}));
 chart();
}
sel.onchange=show;tabs.forEach((b,i)=>b.onclick=()=>{tab=i;show()});c.onpointermove=e=>{m=Math.max(0,Math.min(1440,Math.round(1440*(e.offsetX-64)/(c.clientWidth-88))));chart()};window.onresize=chart;show();
</script></html>`;
writeFileSync(out,html);

import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const data=JSON.parse(readFileSync(process.argv[2]||'local/rc5/scan.json','utf8'));
const currency=JSON.parse(readFileSync(process.argv[3]||'local/rc5/fx.json','utf8'));
assert.equal(currency.count,1440);
const names=['站间贸易','地球工业','海盗','战后重建','舰队博物馆'];
const current=data.slice(0,5),early=data.slice(5);
assert.equal(data.length,10);
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const fix=x=>+x.toFixed(4);
const keys=Object.keys(current[0].rc5.runs);
function group(rows,v,k){
 const trades=rows.map(s=>s[v].runs[k]);
 const sum=field=>trades.reduce((a,b)=>a+b[field],0);
 const res={n:sum('n'),wins:sum('win'),open:sum('open'),profitable:trades.filter(t=>t.net>0).length,upFree:trades.filter(t=>t.free>0).length};
 for(const name of ['free','gross','base','extra','net','dd','tiny','larger','delay5']){
   if(name in trades[0])res[name]=fix(sum(name)/rows.length);
 }
 return res;
}
const avg={};
for(const v of ['rc4','rc5']){
 const hash=new Set(data.map(x=>x[v].xml));assert.equal(hash.size,1);
 const wide={};
 for(const k of ['rv','dd','net'])wide[k]=fix(mean(current.map(s=>s[v].wide[k])));
 avg[v]={xml:[...hash][0],wide,runs:Object.fromEntries(keys.map(k=>[k,group(current,v,k)]))};
}
const low=keys.filter(k=>/-(120|240|360)$/.test(k)).map(key=>{
 const a=avg.rc5.runs[key],b=avg.rc5.runs[key+'-offset'],c=group(early,'rc5',key),d=group(early,'rc5',key+'-offset');
 return {key,positive:[a,b,c,d].map(o=>o.profitable),net:[a,b,c,d].map(o=>o.net),count:[a,b,c,d].map(o=>o.n),worst:Math.min(a.net,b.net,c.net,d.net)};
}).sort((a,b)=>b.worst-a.worst);
const checks=data.flatMap(x=>Object.values(x.rc5.runs)).filter(x=>x.checked);
const meta={currency,checkedAccounts:checks.length,checkedExits:checks.reduce((a,x)=>a+x.n,0),averages:avg,low,windows:data.map(s=>({id:s.id,seed:s.seed,sites:s.sites,input:s.input,minutes:s.minutes,old:s.rc4.wide,new:s.rc5.wide}))};
const detail=['future-fade-120','future-slide-120','fx-slide-240','fx-chase-240','index-fade-60','future-dip-30','index-fade-120','future-dip-120',...low.slice(0,3).map(x=>x.key)];
meta.detail=Object.fromEntries([...new Set(detail)].map(k=>[k,data.map(x=>x.rc5.runs[k])]));
console.log(JSON.stringify(meta,null,2));
mkdirSync('dist',{recursive:true});
writeFileSync('dist/RC5-public.html',`<!DOCTYPE html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>星海交易所 · 小资金回放</title>
<style>
*{box-sizing:border-box}body{background:#07121e;color:#e4eef8;font:16px/1.6 "Microsoft Yahei",sans-serif;margin:0;font-variant-numeric:tabular-nums}
main{max-width:1120px;margin:auto;padding:4vh 24px 72px}h1{font-size:clamp(24px,4vw,36px);margin:10px 0}h2{font-size:19px;margin:30px 0 12px}small,p{color:#a6bbd0}b{color:#66dfcc}select{background:#12263c;color:white;padding:9px;border:1px solid #345471;border-radius:6px;font:inherit}
nav{display:flex;gap:13px;flex-wrap:wrap;margin:22px 0}label{font-size:14px;color:#9eb7d1;display:grid;gap:5px}
table{width:100%;white-space:nowrap;border-collapse:collapse;text-align:right}td,th{padding:10px;border-bottom:1px solid #233950}th{font-weight:400;color:#aec7db;background:#132940}td:first-child,th:first-child{text-align:left}section{overflow:auto}td.pos{color:#65e2ca}td.neg{color:#ffab97}tr:last-child{font-weight:600;background:#0f2336}p{font-size:14px}aside{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:9px}article{background:#102338;border-top:2px solid #2b5c79;padding:12px}strong{display:block;font-size:24px}
</style><main>
<b>X4 MARKETS　 /　 2.00 RC5</b><h1>小账户能靠反转赚钱吗？</h1>
<small>五个真实存档 · 一万 Cr 起步 · 单笔敞口不超过本金 · 旧版 RC4 与新版 RC5 同时段对照</small>
<nav>
<label>品种<select id="kind"><option value="index">指数</option><option value="future">期货</option><option value="equity">股票</option><option value="fx">外汇</option></select></label>
<label>交易规则<select id="rule"><option value="fade">做空领涨</option><option value="dip">买入领跌</option><option value="chase">买入领涨</option><option value="slide">做空领跌</option></select></label>
<label>换仓周期<select id="interval"></select></label>
<label>开始时间<select id="off"><option>整周期</option><option>错开半周期</option></select></label>
<label>存档窗口<select id="period"><option>最近 24 小时</option><option>更早 12 小时</option></select></label>
</nav>
<aside></aside>
<h2>同一策略，分别关闭和开启交易费用</h2>
<section id="results"></section>
<p>零费账户独立复投。实收费用包括基础佣金、动态价差和深度成本。因每笔可用资金不同，零费收益减去实收费用与净收益可能有差异。收益均相对起始资金。正收益用青色，负收益用橙色。</p>
<h2>RC5 扣费表现</h2><section id="costs"></section>
<h2>换一段历史，结果还在吗？</h2><section id="repeat"></section>
<p>各组均为五档平均。盈利档数根据净收益统计，包含无可用信号的存档。没有完成交易的组显示横线。</p>
<p>回撤包含浮动盈亏。期货每两小时到期，错开换仓时可能提前结算。无信号时持币，未平仓按窗口末价计入净值。30、60 分钟的对照策略只测原时点。</p>
<h2>值得追查的汇率异常</h2>
<p>站间贸易档的 HAT / Cr 在一天内从 ${(currency.start/100).toFixed(2)} 降至 ${(currency.end/100).toFixed(2)}。逐分钟复算显示，企业信号累计贡献约 ${Math.round(currency.basisPoints.enterprise)} 个基点，政策干预与增发约 ${Math.round(currency.basisPoints.intervention)} 个基点。实际走势按分钟复合。这一档可能明显抬高做空领跌货币的平均收益。</p>
<p>历史输入为工厂报价和库存记录，站主及生产模块采用存档终点信息。较早时段记录压缩较多。模组离线回放不包含完整战争和 NPC 行为，策略之间重复使用同一批样本。</p>
</main><script>
const data=${JSON.stringify(data)},names=${JSON.stringify(names)};
const el=id=>document.getElementById(id),mean=a=>a.reduce((a,b)=>a+b,0)/a.length;
const p=n=>(n>0?'+':'')+n.toFixed(2)+'%',cost=n=>n.toFixed(2)+'%';
function display(id,head,rows){
 el(id).innerHTML='<table><tr>'+head.map(x=>'<th>'+x+'</th>').join('')+'</tr>'+rows.map((r,i)=>'<tr><td>'+(id==='repeat'?['24 小时 · 整周期','24 小时 · 错开','更早 12 小时 · 整周期','更早 12 小时 · 错开'][i]:names[i]||'五档均值')+'</td>'+r.map(x=>'<td class="'+(x[0]=='+'?'pos':x[0]=='-'?'neg':'')+'">'+x+'</td>').join('')+'</tr>').join('')+'</table>';
}
function render(){
 const time=+el('interval').value,short=time<120;
 el('off').disabled=short;if(short)el('off').selectedIndex=0;
 const key=[el('kind').value,el('rule').value,time].join('-')+(el('off').selectedIndex?'-offset':'');
 const a=data.slice(el('period').selectedIndex*5,el('period').selectedIndex*5+5);
 function pick(v){const r=a.map(s=>s[v].runs[key]);return r.concat(Object.fromEntries(Object.keys(r[0]).map(k=>[k,mean(r.map(t=>+t[k]))])))}
 const r=pick('rc5'),old=pick('rc4');
 document.querySelector('aside').innerHTML=[['RC4 零费均值',p(old[5].free)],['RC5 零费均值',p(r[5].free)],['RC5 净收益均值',p(r[5].net)],['扣费后盈利',r.slice(0,5).filter(x=>x.net>0).length+' / 5 档']].map(([label,num])=>'<article><small>'+label+'</small><strong>'+num+'</strong></article>').join('');
 display('results',['宇宙','RC4 零费','RC5 零费','RC4 费用','RC5 费用','RC4 净收益','RC5 净收益'],r.map((x,i)=>[p(old[i].free),p(x.free),cost(old[i].base+old[i].extra),cost(x.base+x.extra),p(old[i].net),p(x.net)]));
 const repeat=[0,1,2,3].map(n=>{
   const key2=key.replace('-offset','')+(n%2?'-offset':'');
   if(short&&n%2)return Array(6).fill('—');
   const q=data.slice(n<2?0:5,n<2?5:10).map(s=>s.rc5.runs[key2]);
   const count=q.reduce((sum,x)=>sum+x.n,0);
   if(!count)return Array(6).fill('—');
   const means=k=>mean(q.map(x=>x[k]));
   return [String(count),q.filter(x=>x.net>0).length+' / 5',p(means('free')),p(means('net')),p(Math.min(...q.map(x=>x.net))),p(Math.max(...q.map(x=>x.net)))];
 });
 display('repeat',['时间窗口','总平仓笔数','盈利档数','独立零费','净收益','最弱一档','最强一档'],repeat);
 const sizes=r[0].tiny!=null;
 display('costs',['宇宙','平仓笔数','佣金','价差与冲击','最大回撤',...(sizes?['3 千 Cr','1 万 Cr','3 万 Cr']:['净收益'])],r.map(x=>[String(+x.n.toFixed(1)),cost(x.base),cost(x.extra),cost(x.dd),...(sizes?[p(x.tiny),p(x.net),p(x.larger)]:[p(x.net)])]));
}
function reset(){const k=el('kind').value;el('interval').innerHTML=[120,240,360,...(k==='index'?[60]:k==='future'?[30]:[])].map(t=>'<option value="'+t+'">'+t+' 分钟</option>').join('');render()}
document.querySelectorAll('select').forEach(x=>x.onchange=render);el('kind').onchange=reset;reset();
</script></html>`);

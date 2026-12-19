'use strict';
// Independent offline playback. No clock-dependent pricing or random paths.
const Market = (() => {
  const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
  const sum=(xs,fn)=>xs.reduce((v,x)=>v+fn(x),0);
  const groups=(items,key)=>{
    const out=new Map();
    for(const item of items){
      if(!out.has(item[key]))out.set(item[key],[]);
      out.get(item[key]).push(item);
    }
    return out;
  };
  const order=['ARG-11','TEL-07','ARG-17','PAR-11','ARG-15','TER-07','TEL-11','HOP-07','BOR-11','ZYA-15','ANT-11','PIO-15','PAR-15','FRF-11'];
  const rank=code=>order.includes(code)?order.indexOf(code):100;
  function load(tape){
    const count=tape.end+1, seq=fn=>Array.from({length:count},(_,t)=>fn(t));
    const stocks=tape.firms.map(f=>{
      const s={...f,kind:'stock',market:f.house[3],unit:'股',lot:1,dp:2,n:f.sites.length};
      const [,p,q]=f.tape[0];
      let idx=0;
      s.readings=seq(t=>{
        if(idx+1<f.tape.length&&f.tape[idx+1][0]===t)idx++;
        const [stamp,ask,stock,n]=f.tape[idx];
        const demand=.60*Math.log(ask/p)+.28*(q-stock)/Math.max(1,q);
        return {stamp,ask,stock,changes:t===stamp?n:0,demand:clamp(demand,-.36,.36)};
      });
      return s;
    }).sort((a,b)=>rank(a.code)-rank(b.code)||a.code.localeCompare(b.code,'en'));
    const byOwner=groups(stocks,'owner'),byProduct=groups(stocks,'product'),byIndustry=groups(stocks,'industry');
    const avg=(a,fn)=>sum(a,s=>fn(s)*s.n)/sum(a,s=>s.n);
    const signals=a=>seq(t=>avg(a,s=>s.readings[t].demand));
    const summarize=m=>new Map(Array.from(m,([key,a])=>[key,signals(a)]));
    const world=signals(stocks),regional=summarize(byOwner),industry=summarize(byIndustry),products=summarize(byProduct);
    for(const s of stocks){
      const region=regional.get(s.owner),sector=industry.get(s.industry),peers=products.get(s.product);
      const goods=byProduct.get(s.product),start=s.readings[0].ask;
      // A stock is a share in the production pool. Prices are in cents per unit.
      const base=Math.round(100*(55+Math.sqrt(start/100)*2.8+3.2*s.n+2*s.sectorCount));
      const at=(a,t)=>a[Math.max(0,t)];
      let last=0;
      s.prices=seq(t=>{
        const own=s.readings[t].demand;
        const other=goods.length>1?(peers[t]*sum(goods,x=>x.n)-own*s.n)/(sum(goods,x=>x.n)-s.n):sector[t];
        const fair=.76*own-.28*other+.30*sector[t]+.32*region[t]-.70*world[t];
        // Short repricing of actual changes in demand, relative to the entire market.
        const impulse=1.25*(region[t]-at(region,t-4))+.85*(sector[t]-at(sector,t-4))-1.4*(world[t]-at(world,t-4));
        const target=clamp(fair+impulse,-.45,.55);
        last+=clamp((target-last)*.55,-.022,.022);
        return Math.max(1,Math.round(base*(1+last)));
      });
    }
    const sumSites=a=>sum(a,s=>s.n);
    const basket=(code,title,a,house)=>({
      kind:'index',code,title,n:sumSites(a),members:a,lot:1,unit:'份',dp:2,industry:'派系指数',
      market:house?.[3]||'跨市综合',house,good:house?.[1]||'全市场',
      prices:seq(t=>Math.round(100000*avg(a,s=>s.prices[t]/s.prices[0])))
    });
    const all=basket('XSE-ALL','星海综合',stocks);
    const indices=[all,...Array.from(byOwner.values(),a=>basket(a[0].house[0]+'-IX',a[0].house[4],a,a[0].house))];
    const fx=indices.slice(1).map(b=>{
      const cc=b.house[0];
      return {kind:'fx',title:cc+' / CR',code:cc+'-CR',good:b.house[1],industry:'模拟外汇',house:b.house,
        lot:100,unit:'手',dp:4,n:b.n,members:b.members,market:'星际汇兑',
        prices:seq(t=>Math.round(10000*b.prices[t]/all.prices[t]))};
    });
    // One fictional commodity contract per observed ware, cash settlement at replay end.
    const futures=Array.from(byProduct.values(),a=>{
      const f=a[0];
      return {kind:'future',title:f.good+'期货',code:'XCF-'+f.code.slice(4),n:sumSites(a),industry:'商品期货',
        members:a,good:f.good,unit:'手',lot:1,dp:2,market:'大交易所 · 商品板',
        prices:seq(t=>Math.round(avg(a,s=>s.readings[t].ask)))};
    });
    const assets=[...stocks,...indices,...fx,...futures],map=new Map(assets.map(s=>[s.code,s]));
    for(const s of assets){
      s.search=[s.code,s.title,s.industry,s.market,s.good,s.hq,s.owner,s.product,...(s.house||[]),...(s.sites||[])].filter(Boolean).join(' ').toLowerCase();
    }
    return {tape,stocks,indices,fx,futures,assets,map,byOwner,byIndustry,all};
  }
  function bars(s,tick,span){
    const data=[];
    let ema12=s.prices[0],ema26=ema12,dea=0;
    for(let start=0;start<=tick;start+=span){
      // Adjacent K lines share the boundary quote. At an exact boundary
      // keep the just-completed candle until the next quote arrives.
      if(span>1&&start!==0&&start===tick)break;
      const end=Math.min(tick,start+(span>1?span:0)),part=s.prices.slice(start,end+1);
      const o=part[0],c=part.at(-1),h=Math.max(...part),l=Math.min(...part);
      ema12+=(c-ema12)*2/13; ema26+=(c-ema26)*2/27;
      const diff=ema12-ema26;
      dea+=(diff-dea)*2/10;
      const k={start,end,o,h,l,c,diff,dea,hist:(diff-dea)*2};
      data.push(k);
      for(const n of [5,20])k['ma'+n]=data.length>=n?sum(data.slice(-n),v=>v.c)/n:null;
    }
    return data;
  }
  return {load,bars,clamp,sum};
})();
if(typeof module!=='undefined')module.exports=Market;

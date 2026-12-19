'use strict';
// Rules shared by the offline terminal and regression tests. Amounts are integer hundredths of a Cr.
const Market=(()=>{
  const first=5, entry=15, end=52, day=12, openFor=9;
  const seed=10000000, issue=10000, debut=24, lock=21, allotment=200;
  const codes=['ARG','TEL','PAR'], states=['Argon 联邦','Teladi 公司','Paranid 神界'];
  const money=['联邦券','利润铢','圣殿盾'];
  const names=['星环船材','曙光电池','银湾医疗','泰会赚船材','利滚利电池','保命药业','三眼船材','圣光电池','三心医疗','晨星微芯片'];
  const goods=['船体部件','能量电池','医疗物资','微芯片'];
  const fx=[[0,1],[2,1],[0,2]];
  const list=names.map((name,i)=>({
    name,code:i===9?'ARG·04':codes[Math.floor(i/3)]+'·0'+(i%3+1),type:'股票',unit:'股',
    country:i===9?0:Math.floor(i/3),sector:i===9?3:i%3,ware:goods[i===9?3:i%3]
  }));
  for(let f=0;f<3;f++)list.push({name:['道·琼星工业指','泰会赚商业指','三位一体产业指'][f],code:codes[f]+'3',type:'指数',unit:'份',country:f});
  list.push({name:'星海九股综指',code:'X9',type:'指数',unit:'份'});
  for(const [a,b] of fx)list.push({name:codes[a]+' / '+codes[b],code:codes[a]+codes[b],type:'外汇',unit:'手',a,b});
  for(let j=0;j<3;j++)list.push({name:goods[j]+'期货',code:['HULL','CELL','MED'][j],type:'期货',unit:'份',sector:j});
  const expiry=t=>t+2*day-t%(2*day);
  function underlying(data,t){
    return [0,1,2].map(g=>{
      const members=[g,g+3,g+6].map(i=>data.groups[i]);
      return Math.round(sum(members.map(m=>m.samples[t][0]*m.sites.length))/sum(members.map(m=>m.sites.length)));
    });
  }
  const sum=xs=>xs.reduce((n,x)=>n+x,0), mean=xs=>sum(xs)/xs.length;
  const clamp=(x,k)=>Math.max(-k,Math.min(k,x)), fee=amount=>Math.ceil(amount/1000);
  const ret=(p,q)=>p===null||q===null?null:100*(q/p-1);
  const live=t=>t%day<openFor, nextOpen=t=>t+(day-t%day);
  const active=(i,t)=>i>=14||(live(t)&&(i!==9||t>=debut));
  const basket=(xs,f)=>mean(xs.slice(f*3,f*3+3));
  const scenarios={
    war:{name:'边境开战',key:'war',v:[2.2,-1.8,0.7,-1.5,-1.3]},
    peace:{name:'签订停火',key:'war',v:[0,0,0,0,0]},
    embargo:{name:'航道封锁',key:'route',v:[-1.2,-2.3,-1,-2.1,-1.8]},
    convoy:{name:'护航复通',key:'route',v:[0,0,0,0,0]},
    supply:{name:'玩家向本地增供船材',key:'player',v:[-7,1,0,1.5,1.6]},
    order:{name:'玩家船厂集中采购',key:'player',v:[8,1.8,0,3,1.2]},
    exit:{name:'玩家业务恢复常态',key:'player',v:[0,0,0,0,0]}
  };
  const tiers=[{name:'独行飞行员',share:.002},{name:'贸易船队',share:.05},{name:'工业帝国',share:.30}];
  function effects(a,key,tier){
    const d=scenarios[key],scale=d.key==='player'?tiers[tier].share:1;
    return d.v.map((n,j)=>n*scale-a[d.key][j]);
  }
  function zero(){return [0,0,0,0,0]}
  function territory(){return {war:zero(),route:zero(),player:zero()}}
  function exposure(model,f,key,tier){
    if(!Number.isInteger(f)||f<0||f>2||!Object.hasOwn(scenarios,key)||!Number.isInteger(tier)||!tiers[tier])return {error:'请选择有效的地区和情景'};
    const vec=effects(model.regions[f],key,tier);
    if(vec.every(n=>Math.abs(n)<1e-9))return {error:'当前已处于这一状态，不会重复冲击'};
    return {vec};
  }
  function schedule(model,f,key,tier=0){
    if(model.t>=end)return {error:'回放已完成'};
    if(model.pending)return {error:'已有待推演事件，请先推进一分钟'};
    const x=exposure(model,f,key,tier);
    if(x.error)return x;
    const d=scenarios[key];
    const label=codes[f]+' '+d.name+(['supply','order'].includes(key)?' · 份额 '+(tiers[tier].share*100).toFixed(1)+'%':'');
    model.pending={f,key,tier,label,...x};
    return {message:'已安排 '+label+'。推进一分钟生效。'};
  }
  function read(data,t){return data.groups.map(g=>g.samples[t])}
  function changes(b,a,c){
    if(![b,a,c].every(x=>Array.isArray(x)&&x.length===2&&x.every(Number.isFinite)&&x[0]>0&&x[1]>=0)||b[1]<=0)return null;
    const sale=100*(c[0]-a[0])/b[0],supply=50*(a[1]-c[1])/b[1];
    return {sale,supply,strength:clamp(sale+supply,6),ask:c[0]-a[0],stock:c[1]-a[1]};
  }
  function series(data,t,prev){return read(data,first).map((b,i)=>changes(b,data.groups[i].samples[prev],data.groups[i].samples[t]))}
  function quote(stocks,currency){
    const idx=[0,1,2].map(f=>Math.round(basket(stocks,f)));
    return [...stocks,...idx,Math.round(mean(stocks.slice(0,9))),...fx.map(([a,b])=>Math.round(10000*currency[a]/currency[b]))];
  }
  function move(p,percent){
    const limit=Math.floor(p*.03);
    return Math.max(1000,Math.min(1000000,p+clamp(Math.round(p*percent/100),limit)));
  }
  function queue(model){
    if(!model.pending)return;
    const {f,key,tier,label,vec}=model.pending,d=scenarios[key];
    model.regions[f][d.key]=d.v.map(x=>x*(d.key==='player'?tiers[tier].share:1));
    model.buffers[f]=vec.map((v,j)=>model.buffers[f][j]+v);
    model.news.push({t:model.t,label});
    record(model,'情景推演',label);
    model.pending=null;
  }
  function reprice(model){
    const {t,data,history}=model,before=history.at(-1);
    const stocks=before.prices.slice(0,10);
    const now=series(data,t,t-1);
    // FX has its own clock. Common currency factors avoid three inconsistent, independent pairs.
    const forces=before.currency.map((_,f)=>{
      const a=now.slice(3*f,3*f+3);
      const local=a.every(Boolean) ? .22*mean(a.map(x=>x.strength)):0;
      const event=model.buffers[f][4];
      model.buffers[f][4]=0;
      return {local,event};
    });
    const currency=before.currency.map((value,f)=>value*(1+clamp(forces[f].local+forces[f].event,3)/100));
    let signals=before.signals,priced=before.priced;
    if(live(t)){
      signals=series(data,t,priced);
      const until=t===debut?9:10;
      for(let i=0;i<until;i++){
        if(i===9&&t<debut)continue;
        const sig=signals[i],{sector,country}=list[i];
        const pool=i===9?[]:[sector,sector+3,sector+6].map(j=>signals[j]);
        if(!sig||pool.some(x=>!x)){signals[i]=null;continue}
        sig.industry=pool.length?mean(pool.map(x=>x.strength)):0;
        sig.event=model.buffers[country][sector];
        sig.raw=sig.strength-.5*sig.industry+sig.event;
        stocks[i]=move(stocks[i],sig.raw);
      }
      if(t===debut){
        const sig=signals[9];
        // The offering price already incorporates all news through the end of subscriptions.
        if(!sig)throw Error('上市数据缺失');
        sig.industry=0;sig.event=model.buffers[0][3];sig.raw=sig.strength+sig.event;
        stocks[9]=move(issue,sig.raw);
      }
      model.buffers=model.buffers.map(()=>zero());
      priced=t;
    }
    const prices=quote(stocks,currency).concat(underlying(data,t));
    const deltas=prices.map((p,i)=>p===null?null:(!live(t)&&i<14?before.deltas[i]:ret(i===9&&t===debut?issue:before.prices[i],p)));
    history.push({t,priced,signals,forces,currency,prices,deltas});
  }
  function create(data){
    const products=['hullparts','energycells','medicalsupplies','microchips'];
    const owners=['argon','teladi','paranid'];
    if(data.step!==60||data.groups.length!==10||data.groups.some((g,i)=>g.product!==products[list[i].sector]||g.owner!==owners[list[i].country]||g.samples.length<=end||!changes(g.samples[first],g.samples[first],g.samples[first])))throw Error('回放样本与市场清单不匹配');
    const currency=[1,1,1],prices=quote([...Array(9).fill(10000),null],currency).concat(underlying(data,first));
    const model={
      t:first,data,history:[{t:first,priced:first,prices,signals:[],currency,forces:[],deltas:list.map(()=>null)}],
      regions:[territory(),territory(),territory()],buffers:[zero(),zero(),zero()],news:[],pending:null,
      cash:seed,fees:0,realized:0,interest:0,loan:null,hold:list.map(()=>({qty:0,cost:0})),contracts:[],seq:1,
      frozen:0,listing:null,log:[],warnings:[]
    };
    while(model.t<entry)tick(model);
    return model;
  }
  const prices=m=>m.history.at(-1).prices;
  const sides={buy:'买入',sell:'卖出',long:'做多',short:'做空'};
  const maxQty=1000000;
  function record(m,kind,text,net=0,pnl=null){
    const event={t:m.t,kind,text,net,pnl};
    m.log.push(event);
    return event;
  }
  function mark(c,p){
    const closeFee=fee(p*c.qty),delta=(p-c.price)*c.qty*c.sign;
    const equity=c.margin+delta-closeFee,value=Math.max(0,equity);
    return {closeFee,delta,equity,value,pnl:value-c.margin-c.openFee,breach:equity<=c.floor,warning:equity<=2*c.floor};
  }
  function trigger(c){
    let lo=0,hi=c.price*3;
    while(hi-lo>1){
      const mid=Math.floor((hi+lo)/2);
      if(mark(c,mid).breach===(c.sign===1))lo=mid;else hi=mid;
    }
    if(!mark(c,c.sign===1?lo:hi).breach)return null;
    return c.sign===1?lo:hi;
  }
  function account(m){
    const q=prices(m);
    const spots=m.hold.flatMap((h,i)=>{
      if(!h.qty)return [];
      const gross=h.qty*q[i],value=gross-fee(gross);
      return [{...h,i,value,pnl:value-h.cost}];
    });
    const positions=m.contracts.map(c=>({...c,...mark(c,q[c.i])}));
    const deposited=sum(m.contracts.map(c=>c.margin));
    const debt=m.loan?.balance??0;
    const nav=m.cash+m.frozen+sum([...spots,...positions].map(p=>p.value))-debt;
    const share=m.listing?.sold ? .8 : 1;
    const owned=Math.round(nav*share);
    return {spots,positions,deposited,debt,nav,share,owned,pnl:owned-seed};
  }
  function overdue(m){return !!m.loan&&m.t>=m.loan.due}
  function permission(m,i,closing=false){
    if(!Number.isSafeInteger(i)||!list[i])return '标的无效';
    if(i===9&&m.t<debut)return '待上市，可去 IPO 申购';
    if(!active(i,m.t))return '股市休市，外汇仍可交易';
    if(!closing&&m.t>=end)return '回放结束，仅可卖出、平仓或还款';
    if(!closing&&overdue(m))return '有逾期贷款，仅可减仓及还款';
    return null;
  }
  function evaluate(m,i,qty,side,lev=1){
    if(!Object.hasOwn(sides,side))return {error:'交易方向无效'};
    const err=permission(m,i,side==='sell');
    if(err)return {error:err};
    if(!Number.isSafeInteger(qty)||qty<1||qty>maxQty)return {error:'单笔数量须为 1 至 100 万的整数'};
    const margin=side==='long'||side==='short';
    if(i>=17&&!margin)return {error:'期货仅支持合约多空'};
    if(margin&&![2,5,10,20].includes(lev))return {error:'无效杠杆'};
    const price=prices(m)[i],gross=qty*price,charge=fee(gross);
    const deposit=margin?Math.ceil(gross/lev):gross,net=side==='sell'?gross-charge:-deposit-charge;
    const c=margin?{i,qty,price,lev,sign:side==='long'?1:-1,openFee:charge,margin:deposit,floor:Math.ceil(deposit/4)}:null;
    const result={price,gross,charge,deposit,net,c};
    if(side==='sell'&&m.hold[i].qty<qty)return {...result,error:'可卖数量不足'};
    if(net+m.cash<0)return {...result,error:'资金不足，请减少数量或预留手续费'};
    if(!Number.isSafeInteger(m.cash+net))return {error:'金额超出限制'};
    return result;
  }
  function capacity(m,i,side,lev){
    if(permission(m,i,side==='sell'))return 0;
    if(side==='sell')return Math.min(maxQty,m.hold[i].qty);
    let lo=0,hi=maxQty+1;
    while(hi-lo>1){
      const n=Math.floor((lo+hi)/2);
      if(evaluate(m,i,n,side,lev).error)hi=n;else lo=n;
    }
    return lo;
  }
  function spot(m,i,qty,cost){m.hold[i].qty+=qty;m.hold[i].cost+=cost}
  function trade(m,i,qty,side,lev=1){
    const r=evaluate(m,i,qty,side,lev);
    if(r.error)return r;
    const h=m.hold[i];
    let pnl=null;
    if(r.c)m.contracts.push({...r.c,id:m.seq++});
    else if(side==='buy')spot(m,i,qty,-r.net);
    else{
      const cost=qty===h.qty?h.cost:Math.round(h.cost*(qty/h.qty));
      h.qty-=qty;h.cost-=cost;pnl=r.net-cost;m.realized+=pnl;
    }
    m.cash+=r.net;m.fees+=r.charge;
    const txt=list[i].name+' '+qty+list[i].unit+' × '+(r.price/100).toFixed(2)+' Cr'+(r.c?' · '+lev+'×':'');
    record(m,sides[side],txt,r.net,pnl);
    return {...r,pnl,message:sides[side]+'成交 · '+txt};
  }
  function close(m,id,forced=false){
    const c=m.contracts.find(p=>p.id===id);
    if(!c)return {error:'合约已结算'};
    const err=permission(m,c.i,true);
    if(err)return {error:err};
    const p=prices(m)[c.i],v=mark(c,p);
    m.contracts=m.contracts.filter(x=>x.id!==id);
    m.cash+=v.value;m.realized+=v.pnl;m.fees+=v.closeFee;
    const label=(forced==='expiry'?'期货到期':forced?'强制平仓':'平仓')+' · '+list[c.i].name+' '+(c.sign===1?'多':'空')+' '+c.qty+list[c.i].unit+' × '+(p/100).toFixed(2)+' Cr';
    record(m,forced==='expiry'?'到期':forced?'强平':'平仓',label,v.value,v.pnl);
    if(forced)m.warnings.push(label);
    return {...v,message:label};
  }
  function addMargin(m,id,cents){
    const c=m.contracts.find(p=>p.id===id);
    if(!c||!Number.isSafeInteger(cents)||cents<1||cents>m.cash||overdue(m)||m.t===end)return {error:'无法追加，请核对合约、可用资金与欠款'};
    c.margin+=cents;m.cash-=cents;
    record(m,'追加保证金',list[c.i].name,-cents);
    return {message:'已追加保证金，强平价已更新'};
  }
  function borrow(m,cents){
    if(m.loan||![2000000,5000000].includes(cents)||m.t+2*day>end||account(m).nav<=0)return {error:'须有正净值、无未结贷款且余下两期回放'};
    const interest=Math.ceil(cents*.02),due=m.t+2*day;
    m.loan={principal:cents,due,balance:cents+interest};
    m.cash+=cents;m.interest+=interest;
    record(m,'放款','两期借款 · 第 '+due+' 分钟到期',cents);
    return {message:'借款到账。总利息已记入负债，提前还款利息不变。'};
  }
  function repay(m,automatic=false){
    if(!m.loan)return {error:'当前没有贷款'};
    const paid=Math.min(m.cash,m.loan.balance);
    if(!paid&&!automatic)return {error:'没有可还款现金，可先卖出持仓'};
    m.cash-=paid;m.loan.balance-=paid;
    if(!m.loan.balance)m.loan=null;
    const label=m.loan?(overdue(m)?'逾期，已限制开仓':'部分偿还'):'本息已结清';
    if(paid||automatic)record(m,automatic?'到期扣款':'还款',label,-paid);
    if(automatic)m.warnings.push('贷款'+label);
    return {message:label};
  }
  function subscribe(m,qty){
    if(m.t>=lock||overdue(m))return {error:'认购已关闭或账户受限'};
    if(!Number.isInteger(qty)||qty<0||qty>allotment)return {error:'申购数量须为 0 至 200 股'};
    const total=qty*issue,diff=total-m.frozen;
    if(m.cash<diff)return {error:'可用资金不足'};
    if(!diff)return {error:'申购数量未变化'};
    m.frozen=total;m.cash-=diff;
    record(m,'新股',qty?'晨星微芯片 · 累计申购 '+qty+' 股':'撤销申购',-diff);
    return {message:qty?'已冻结认购款，开市按发行价配售':'已撤销并退还认购款'};
  }
  function eligible(m){
    return [
      ['进入第三交易期',m.t>=debut],
      ['净资产 ≥ 80,000 Cr',account(m).nav>=8000000],
      ['无未清贷款',!m.loan],
      ['可赶上下次开盘',nextOpen(m.t)<=end]
    ];
  }
  function applyIPO(m){
    if(m.listing||eligible(m).some(x=>!x[1]))return {error:'尚未满足发行条件或已申请'};
    m.listing={due:nextOpen(m.t),sold:false};
    record(m,'发行申请','玩家控股公司 · 向系统增发 20%');
    return {message:'已申请，下次开盘复核并结算'};
  }
  function issuePlayer(m){
    const nav=account(m).nav;
    if(nav<8000000||m.loan){
      m.listing=null;
      m.warnings.push('净值下降或存在负债，发行申请未通过');
      record(m,'发行暂缓',m.warnings.at(-1));
      return;
    }
    const raised=Math.round(nav/4);
    m.cash+=raised;
    m.listing={sold:true,due:m.t,raised};
    record(m,'发行成功','创始人保留 80% · 募资进入公司',raised);
    m.warnings.push('玩家企业已上市，创始人持有 80%');
  }
  function tick(m){
    if(m.t>=end)return false;
    m.t++;
    queue(m);reprice(m);
    if(m.t===debut&&m.frozen){
      const qty=m.frozen/issue;
      spot(m,9,qty,m.frozen);m.frozen=0;
      record(m,'新股配售','晨星微芯片 · '+qty+' 股按 100 Cr 配售');
      m.warnings.push('晨星微芯片已入账，上市价 '+(prices(m)[9]/100).toFixed(2)+' Cr');
    }
    for(const c of [...m.contracts]){
      if(!active(c.i,m.t))continue;
      const check=mark(c,prices(m)[c.i]);
      if(check.breach)close(m,c.id,true);
      else if(c.i>=17 && m.t%(2*day)===0)close(m,c.id,'expiry');
      else if(check.warning&&!c.warned)m.warnings.push(list[c.i].name+' 保证金预警');
      c.warned=check.warning;
    }
    if(m.loan?.due===m.t)repay(m,true);
    if(m.listing&&!m.listing.sold&&m.listing.due===m.t)issuePlayer(m);
    return true;
  }
  function advance(m,count=1){
    if(!Number.isSafeInteger(count)||count<=0||m.t>=end)return {error:'没有后续样本'};
    m.warnings=[];
    for(let j=0;j<count&&tick(m);j++){}
    return {message:m.warnings.join(' / ')||'行情已更新至第 '+m.t+' 分钟'};
  }
  return {first,entry,end,day,openFor,seed,issue,debut,lock,allotment,codes,states,money,names,goods,fx,list,scenarios,tiers,expiry,
    sum,mean,fee,ret,live,nextOpen,active,exposure,schedule,changes,create,prices,sides,mark,trigger,account,overdue,permission,
    evaluate,capacity,trade,close,addMargin,borrow,repay,subscribe,eligible,applyIPO,advance};
})();
if(typeof module!=='undefined')module.exports=Market;

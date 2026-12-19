'use strict';
// Money uses integer hundredths of Cr. For FX one lot = 100 units, so a
// four-decimal pair quote is also the number of cents paid for a whole lot.
const Exchange=(()=>{
  const sum=(xs,fn)=>xs.reduce((a,x)=>a+fn(x),0);
  const check=(ok,reason)=>{if(!ok)throw Error(reason)};
  const fee=nominal=>Math.ceil(nominal/1000);
  const openActions=['buy','sell','long','short'];
  const sign=p=>p.side==='short'?-1:1;
  // A weighted entry may contain a fraction of a cent. Keep the total basis
  // exact and round only when splitting the original lot for a partial close.
  const gain=(p,price)=>(price*p.qty-p.basis)*sign(p);
  const part=(total,n,d)=>Number((BigInt(total)*BigInt(n)+BigInt(Math.floor(d/2)))/BigInt(d));
  const margin=(value,lev)=>Math.ceil(value/lev);
  function shape(p,qty,basis,extra){
    const deposit=margin(basis,p.lev)+extra;
    const buffer=Math.ceil(.75*basis/p.lev)+extra;
    const liq=p.side==='buy'||!qty?null:p.side==='short'?Math.ceil((basis+buffer)/qty):Math.max(0,Math.floor((basis-buffer)/qty));
    return {qty,basis,extra,entry:qty?basis/qty:0,margin:deposit,liq};
  }
  const threshold=(entry,lev,side)=>shape({side,lev},1,entry,0).liq;
  const remainder=(p,n)=>shape(p,p.qty-n,p.basis-part(p.basis,n,p.qty),p.extra-part(p.extra,n,p.qty));
  const opening=(price,q,lev)=>margin(price*q,lev)+fee(price*q);
  const initial=10000000;
  const maximum=9999999;
  class Book {
    constructor(world,tick=world.tape.version===800?540:140){
      this.world=world; this.tick=tick; this.cash=initial; this.seq=1;
      this.realized=0; this.orders=[]; this.positions=[]; this.log=[];
    }
    get ended(){return this.tick>=this.world.tape.end}
    asset(code){const s=this.world.map.get(code);check(s,'找不到这个标的');return s}
    price(code){return this.asset(code).prices[this.tick]}
    pnl(p){return gain(p,this.price(p.code))}
    stocks(code){return this.positions.filter(p=>p.code===code&&p.side==='buy')}
    freeQty(code){
      return sum(this.stocks(code),p=>p.qty)-sum(this.orders.filter(o=>o.code===code&&o.side==='sell'),o=>o.qty);
    }
    totals(){
      const held=sum(this.positions,p=>p.margin),frozen=sum(this.orders,o=>o.frozen),pnl=sum(this.positions,p=>this.pnl(p));
      return {cash:this.cash,held,frozen,pnl,equity:this.cash+frozen+held+pnl,realized:this.realized};
    }
    max(code,side,price,lev){
      if(side==='sell')return this.freeQty(code);
      if(!Number.isSafeInteger(price)||price<1||!Number.isInteger(lev)||lev<1||lev>100)return 0;
      let lo=0,hi=Math.min(maximum,Math.floor(this.cash*lev/price));
      while(hi>lo){const m=Math.ceil((lo+hi)/2);if(opening(price,m,lev)<=this.cash)lo=m;else hi=m-1}
      return lo;
    }
    preview({code,side,lev,qty,limit=null},matching=false){
      const asset=this.asset(code),spot=side==='buy'||side==='sell',current=this.price(code);
      check(matching||!this.ended,'这段回放已结束，可切换样本或重新开始');
      check(openActions.includes(side),'无效的交易方向');
      check(!spot||asset.kind==='stock'||asset.kind==='index','外汇和期货请用合约交易');
      check(Number.isInteger(lev)&&(spot?lev===1:lev>=2&&lev<=100),'合约杠杆范围为 2 至 100 倍');
      check(Number.isSafeInteger(qty)&&qty>0&&qty<=maximum,'数量需为 1 至 9,999,999 的整数');
      check(limit===null||Number.isSafeInteger(limit)&&limit>=1&&limit<=1e7,'请检查限价与小数位数');
      const bid=side==='buy'||side==='long';
      const hit=limit===null||(bid?current<=limit:current>=limit);
      const price=hit?current:limit, nominal=qty*price,commission=fee(nominal),deposit=margin(nominal,lev);
      const frozen=side==='sell'?0:deposit+commission;
      const max=this.max(code,side,price,lev);
      const error=qty<=max?'':side==='sell'?'可卖数量不足，请检查挂单或持仓':'可用资金不足，请减少数量';
      return {code,side,lev,qty,price,limit,nominal,deposit,commission,hit,frozen,max,error,
        liq:spot?null:threshold(price,lev,side)};
    }
    submit(input){
      const info=this.preview(input);
      check(!info.error,info.error);
      if(info.hit)return this.fill(info);
      const o={...info,id:this.seq++,tick:this.tick};
      this.cash-=o.frozen;this.orders.push(o);
      return {type:'limit',...o};
    }
    logFill(record){
      const r={...record,tick:this.tick,id:this.seq++};this.log.unshift(r);return r;
    }
    fill(info){
      const {code,qty,price,side,lev,commission,deposit,frozen,liq}=info;
      if(side==='sell'){
        let remain=qty,real=0;
        for(const p of this.stocks(code)){
          const n=Math.min(p.qty,remain);
          const next=remainder(p,n);
          real+=price*n-(p.basis-next.basis);
          Object.assign(p,next);remain-=n;
          if(!remain)break;
        }
        this.positions=this.positions.filter(p=>p.qty>0);
        this.cash+=price*qty-commission;
        this.realized+=real-commission;
        return this.logFill({type:side,code,price,qty,lev,commission,real:real-commission});
      }
      this.cash-=frozen; this.realized-=commission;
      const p={id:this.seq++,tick:this.tick,code,side,lev,adds:[],...shape({side,lev},qty,qty*price,0)};
      this.positions.push(p);
      return this.logFill({type:side,code,price,qty,lev,commission,real:-commission});
    }
    position(id){
      const p=this.positions.find(p=>p.id===id);
      check(p,'持仓已结算');
      return p;
    }
    available(id,mode){
      const p=this.position(id);
      if(mode==='reduce')return Math.min(p.qty,p.side==='buy'?this.freeQty(p.code):p.qty);
      if(this.ended)return 0;
      if(mode==='fund')return p.side==='buy'?0:this.cash;
      check(mode==='add','不支持这种持仓操作');
      const price=this.price(p.code);
      let lo=0,hi=maximum-p.qty;
      while(lo<hi){
        const n=Math.ceil((hi+lo)/2),v=n*price;
        if(margin(p.basis+v,p.lev)-margin(p.basis,p.lev)+fee(v)<=this.cash)lo=n;
        else hi=n-1;
      }
      return lo;
    }
    adjustment(id,mode,n){
      const p=this.position(id),price=this.price(p.code);
      check(['add','fund','reduce'].includes(mode),'不支持这种持仓操作');
      check(mode==='reduce'||!this.ended,'回放结束后只能减仓或平仓');
      check(Number.isSafeInteger(n)&&n>0,mode==='fund'?'请输入有效金额':'请输入正整数数量');
      const direction=sign(p);
      let next,commission=0,delta=0,real=0;
      if(mode==='add'){
        check(n+p.qty<=maximum,'超过单笔仓位上限');
        next=shape(p,p.qty+n,p.basis+price*n,p.extra);
        commission=fee(price*n);real=-commission;
        delta=p.margin-next.margin-commission;
      }else if(mode==='fund'){
        check(p.side!=='buy','现货无需追加保证金');
        check(n<=this.cash,'可用资金不足');
        next=shape(p,p.qty,p.basis,p.extra+n);delta=-n;
      }else{
        check(n<=p.qty,'减仓数量超过持仓数量');
        if(p.side==='buy')check(this.freeQty(p.code)>=n,'有待成交卖单，请先撤单');
        next=remainder(p,n);
        const release=p.margin-next.margin,gross=direction*(price*n-(p.basis-next.basis));
        const back=Math.max(0,release+gross);
        commission=Math.min(back,fee(price*n));
        delta=back-commission;real=delta-release;
      }
      check(this.cash+delta>=0,'可用资金不足');
      const afterPL=direction*(price*next.qty-next.basis);
      return {next,commission,delta,real,price,afterPL};
    }
    adjust(id,mode,n,reason){
      const p=this.position(id);
      const {next,commission,delta,real,price}=this.adjustment(id,mode,n);
      this.cash+=delta;this.realized+=real;
      if(!next.qty)this.positions.splice(this.positions.indexOf(p),1);
      else {
        Object.assign(p,next);
        if(mode==='add')p.adds.push(this.tick);
      }
      return this.logFill({type:reason||(next.qty?mode:'close'),side:p.side,code:p.code,qty:mode==='fund'?0:n,
        amount:mode==='fund'?n:undefined,lev:p.lev,price,commission,real});
    }
    close(id,reason='close'){
      return this.adjust(id,'reduce',this.position(id).qty,reason);
    }
    cancel(id,reason='cancel'){
      const i=this.orders.findIndex(o=>o.id===id);
      check(i>=0,'委托已成交或撤回');
      const [o]=this.orders.splice(i,1);
      this.cash+=o.frozen;
      if(reason==='release')return o;
      return this.logFill({type:reason,side:o.side,qty:o.qty,lev:o.lev,code:o.code,price:o.limit,commission:0,real:0});
    }
    advance(){
      if(this.ended)return [];
      this.tick++;
      const events=[];
      for(const p of [...this.positions]){
        if(p.liq==null)continue;
        const price=this.price(p.code);
        if(p.side==='short'?price>=p.liq:price<=p.liq)events.push(this.close(p.id,'liquidate'));
      }
      for(const o of [...this.orders]){
        const bid=o.side==='long'||o.side==='buy',p=this.price(o.code);
        if(bid?p>o.limit:p<o.limit)continue;
        this.cancel(o.id,'release');
        const info=this.preview({...o,limit:null},true);
        // A sell-short gap can require more deposit than the reserved amount.
        if(info.error)events.push(this.logFill({type:'reject',side:o.side,code:o.code,price:p,qty:o.qty,lev:o.lev,commission:0,real:0}));
        else events.push(this.fill(info));
      }
      if(this.ended){
        for(const o of [...this.orders])events.push(this.cancel(o.id,'expire'));
        for(const p of [...this.positions])if(this.asset(p.code).kind==='future')events.push(this.close(p.id,'settle'));
      }
      return events;
    }
  }
  return {Book,gain,initial,fee,opening,maximum,threshold};
})();
if(typeof module!=='undefined')module.exports=Exchange;

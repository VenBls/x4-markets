// Independent M3 reference ledger for evidenced or explicitly simulated
// transactions. No game hook. Monetary inputs and balances are integer ct.
const assets=['cash','facility','inventory','transit','work','receivable'];
const liabilities=['debt','payable','dividendsDue'];
const equity=['capital','declared','revenue','cost','loss','interest'];
const nonnegative=new Set(assets);
const accounts=[...assets,...liabilities,...equity];
const limit=9223372036854775807n;
const valid=n=>{if(typeof n!=='bigint'||n<0n||n>limit)throw RangeError('Expected nonnegative int64');return n};
const exact=n=>{if(n>limit||n< -limit)throw RangeError('Amount out of range');return n};
const sum=(values)=>values.reduce((s,v)=>s+v,0n);
function take(lot,qty){
  if(!lot||!valid(qty)||qty>lot.qty)throw RangeError('Stock too low');
  // Use the unrounded total. The final unit always takes the remainder.
  const ct=(qty*lot.ct+lot.qty/2n)/lot.qty;
  lot.qty-=qty;lot.ct-=ct;
  return ct;
}
function put(lots,key,qty,ct){
  if(!key||!valid(qty))throw RangeError('Missing quantity or location');
  const lot=lots.get(key)??{qty:0n,ct:0n};
  lot.qty=valid(lot.qty+qty);lot.ct=valid(lot.ct+ct);
  lots.set(key,lot);
}
export const flowBalance=({opening,produced=0,received=0,tradeOut=0,used=0,loss=0,closing})=>
  closing-(opening+produced+received-tradeOut-used-loss);
export function windows(history,bounds){
  // Never split one compressed record between two windows.
  if(history.some(h=>bounds.some(t=>h.time<=t&&t<h.endTime)))return null;
  return bounds.slice(1).map((end,i)=>history.filter(h=>bounds[i]<h.time&&h.endTime<=end));
}
export class ReferenceBooks {
  #lots=new Map();
  #shipments=new Map();
  #jobs=new Map();
  #balances=Object.fromEntries(accounts.map(k=>[k,0n]));
  #journal=new Map();
  #prior={cash:0n,equity:0n};
  #flows={operating:0n,investing:0n,financing:0n};
  #opening={...this.#balances};
  stock(site){return {...this.#lots.get(site)}}
  balance(key){return this.#balances[key]}
  post(id,type,{site,qty,ct,ref,credit=false,internalCt}={}){
    if(!id)throw Error('Missing event identity');
    const args=[type,site,qty,ct,ref,credit,internalCt];
    const saved=this.#journal.get(id);
    if(saved){
      if(args.some((x,i)=>x!==saved.args[i]))throw Error('Conflicting replay');
      return saved.entry;
    }
    // Stage the entire event before committing either physical or financial state.
    const [lots,shipments,jobs]=structuredClone([this.#lots,this.#shipments,this.#jobs]);
    const b={...this.#balances},flows={...this.#flows},moves=[];
    const book=(debit,credit,amount,flow)=>{
      valid(amount);
      b[debit]=exact(b[debit]+amount);b[credit]=exact(b[credit]-amount);
      if(flow)flows[flow]=exact(flows[flow]+(debit==='cash'?amount:-amount));
      moves.push(Object.freeze({debit,credit,amount}));
    };
    const pay=(debit,amount)=>book(debit,credit?'payable':'cash',amount,credit?null:'operating');
    const consume=()=>take(lots.get(site),qty);
    let eliminated=0n;
    switch(type){
      case 'capital':book('cash','capital',ct,'financing');break;
      case 'site':book('facility','capital',ct);break;
      case 'opening':put(lots,site,qty,ct);book('inventory','capital',ct);break;
      case 'purchase':put(lots,site,qty,ct);pay('inventory',ct);break;
      case 'issue':{
        const cost=consume();
        jobs.set(id,cost);book('work','inventory',cost);break;
      }
      case 'complete':{
        const cost=jobs.get(ref);
        if(cost===undefined)throw Error('Unknown job');
        jobs.delete(ref);put(lots,site,qty,cost);book('inventory','work',cost);break;
      }
      case 'sale':
        book('cost','inventory',consume());
        book(credit?'receivable':'cash','revenue',ct,credit?null:'operating');break;
      case 'collect':book('cash','receivable',ct,'operating');break;
      case 'settle':book('payable','cash',ct,'operating');break;
      case 'dispatch':{
        const cost=consume();
        shipments.set(id,{qty,ct:cost});book('transit','inventory',cost);
        // Memorandum only. Both sides of an internal markup are eliminated.
        if(internalCt!==undefined)eliminated=valid(internalCt)-cost;
        break;
      }
      case 'receive':{
        const cost=take(shipments.get(ref),qty);
        if(!shipments.get(ref).qty)shipments.delete(ref);
        put(lots,site,qty,cost);book('inventory','transit',cost);break;
      }
      case 'borrow':book('cash','debt',ct,'financing');break;
      case 'repay':book('debt','cash',ct,'financing');break;
      case 'interest':book('interest','cash',ct,'operating');break;
      case 'build':book('facility','cash',ct,'investing');break;
      case 'destroy':book('loss','facility',ct);break;
      case 'declare':
        if(valid(ct)>-b.revenue-b.cost-b.loss-b.interest-b.declared||ct>b.cash+b.dividendsDue)
          throw Error('No distributable surplus');
        book('declared','dividendsDue',ct);break;
      case 'pay':book('dividendsDue','cash',ct,'financing');break;
      default:throw Error('Unknown transaction');
    }
    if(accounts.some(k=>nonnegative.has(k)?b[k]<0n:liabilities.includes(k)&&b[k]>0n))
      throw RangeError('Unfunded posting');
    if(sum(Object.values(b))!==0n||b.inventory!==sum([...lots.values()].map(x=>x.ct))||
       b.transit!==sum([...shipments.values()].map(x=>x.ct))||b.work!==sum([...jobs.values()]))
      throw Error('Unbalanced entry');
    const entry=Object.freeze({id,type,moves:Object.freeze(moves),eliminated});
    this.#lots=lots;this.#shipments=shipments;this.#jobs=jobs;
    this.#balances=b;this.#flows=flows;this.#journal.set(id,{args,entry});
    return entry;
  }
  close(){
    const b=this.#balances;
    const change=k=>b[k]-this.#opening[k];
    const r={...this.#flows,cash:b.cash,stock:b.inventory,receivable:b.receivable,
      assets:sum(assets.map(k=>b[k])),liabilities:-sum(liabilities.map(k=>b[k])),
      equity:-sum(equity.map(k=>b[k])),capital:-change('capital'),declared:change('declared'),
      sales:-change('revenue'),cost:change('cost'),loss:change('loss'),interest:change('interest')};
    r.profit=r.sales-r.cost-r.loss-r.interest;
    if(r.cash!==this.#prior.cash+sum(Object.values(this.#flows))||r.assets!==r.liabilities+r.equity||
       r.equity!==this.#prior.equity+r.profit+r.capital-r.declared)throw Error('Statement mismatch');
    this.#prior={cash:r.cash,equity:r.equity};
    this.#opening={...b};this.#flows={operating:0n,investing:0n,financing:0n};
    return r;
  }
}

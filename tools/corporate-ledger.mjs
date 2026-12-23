// Research-only corporate ledger. Never supplies credits or orders to X4.
// All amounts/units are BigInt cents or whole shares. Each external command
// must use the next sequence number; restore the entire journal with the book.
const check=(ok,msg='invalid amount')=>{if(!ok)throw Error(msg)};
const limit=9223372036854775807n;
const sum=a=>a.reduce((s,x)=>s+x,0n);
const min=(...a)=>a.reduce((x,y)=>x<y?x:y);
const exact=(n,d)=>{check(d>0n&&n%d===0n,'fractional split');return n/d};
export function transact(book,seq,op,...args){
  if(seq<=book.seq)return book;
  check(seq===book.seq+1,'sequence gap');
  const s=structuredClone(book),{cash,shares}=s;
  const transfer=(a,b,n)=>{
    check(n>=0n&&cash[a]>=n&&cash[b]>=0n,'unfunded');
    cash[a]-=n;cash[b]+=n;
  };
  const move=(a,b,n)=>{
    check(n>0n&&shares[a]>=n);
    shares[a]-=n;shares[b]=(shares[b]??0n)+n;
  };
  const floating=()=>sum(Object.values(shares))-shares.treasury;
  const free=()=>cash.firm-s.reserve-s.restricted-s.due;
  const d=s.declaration;
  check(!s.closed,'closed');
  if(d&&!d.paid)check(['trade','ex','pay'].includes(op),'distribution pending');
  switch(op){
    case 'declare':{
      const reason=!s.complete?'incomplete':s.equity<=0n?'equity':s.profit<=0n||s.retained<=0n?'loss':
        free()<=0n?'restricted':!floating()?'no holders':null;
      const amount=reason?0n:min(s.profit*3n/10n,s.retained,free())/floating();
      s.reason=reason??(amount?'ok':'rounding');
      if(!amount)break;
      const total=amount*floating();
      transfer('firm','payable',total);
      s.declaration={amount,total,owners:{...shares},period:s.period,ex:false,paid:false};
      s.retained-=total;s.equity-=total;
      s.complete=false;
      break;
    }
    case 'trade':{
      const [buyer,seller,n]=args;
      check(buyer!==seller&&!['firm','treasury'].some(x=>[buyer,seller].includes(x)));
      transfer(buyer,seller,s.price*n);move(seller,buyer,n);break;
    }
    case 'ex':{
      check(d&&!d.ex);
      const amount=d.amount;
      for(const k of ['price','close','limit','stop','derivativeEntry','maintenancePrice']){
        check(s[k]>amount,'unrepresentable ex price');
        s[k]-=amount;
      }
      // Rebase the trial on the post-payable equity. Never deduct again.
      s.anchor={price:s.price,value:s.equity};
      s.indexIncome+=d.total;
      d.ex=true;
      break;
    }
    case 'pay':{
      check(d?.ex&&!d.paid);
      for(const [owner,n] of Object.entries(d.owners))if(owner!=='treasury')transfer('payable',owner,n*d.amount);
      d.paid=true;break;
    }
    case 'issue':{
      const [who,requested,offered,price]=args;
      check(price>0n&&requested>0n&&offered>0n);
      const n=min(requested,offered,cash[who]/price);
      check(n>0n);
      const cap=floating()*s.price+n*price;
      transfer(who,'firm',n*price);
      s.issued+=n;shares[who]=(shares[who]??0n)+n;s.equity+=n*price;
      s.price=cap/floating();s.rounding=cap%floating();
      break;
    }
    case 'repurchase':{
      const [who,n]=args;
      check(n*s.price<=free()&&n<floating());
      transfer('firm',who,n*s.price);move(who,'treasury',n);s.equity-=n*s.price;break;
    }
    case 'split':{
      const [m]=args;
      for(const k of ['price','close','limit','stop','derivativeEntry','maintenancePrice','cost'])s[k]=exact(s[k],m);
      for(const k of Object.keys(shares))shares[k]*=m;
      s.issued*=m;s.orderQty*=m;s.multiplier*=m;break;
    }
    case 'liquidate':{
      check(s.destroyed===true&&s.reconciled===true,'no verified liquidation');
      // A receivable contributes only when the debtor pays.
      transfer('debtor','firm',min(cash.debtor,s.receivable));
      s.defaults={};
      for(const k of ['expenses','senior','ordinary']){
        const paid=min(s.claims[k],cash.firm);
        transfer('firm',k,paid);s.defaults[k]=s.claims[k]-paid;
      }
      const per=floating()?cash.firm/floating():0n;
      for(const [k,n] of Object.entries(shares))if(k!=='treasury')transfer('firm',k,n*per);
      s.closed=true;break;
    }
    default:throw Error('unknown command');
  }
  check(Object.values(cash).every(n=>n>=0n&&n<=limit)&&sum(Object.values(book.cash))===sum(Object.values(cash)),'cash range');
  check(Object.values(shares).every(n=>n>=0n)&&sum(Object.values(shares))===s.issued&&s.issued<=limit,'register');
  s.seq=seq;
  return s;
}

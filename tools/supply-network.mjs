// Independent M4 oracle. One ware, one window, current snapshots (not deltas).
// Inputs with an ETA or a campaign ID are evidence from a fixture, never
// manufactured from trade.amount, an announcement or a missing X4 field.
const qty=n=>{
  if(!Number.isSafeInteger(n)||n<0)throw RangeError('Expected nonnegative whole units');
  return n;
};
const cmp=(a,b)=>a<b?-1:a>b?1:0;
function unique(rows){
  const map=new Map();
  for(const r of rows){
    if(!r.id)throw Error('Missing identity');
    const old=map.get(r.id);
    if(old&&(old.rev??0)===(r.rev??0)&&JSON.stringify(old)!==JSON.stringify(r))throw Error('Conflicting snapshot');
    if(!old||(old.rev??0)<(r.rev??0))map.set(r.id,r);
  }
  return [...map.values()].sort((a,b)=>cmp(a.id,b.id));
}
export function backlog({ware,yard,end,stock,tasks,orders}){
  let required=0,inbound=0;
  for(const t of unique(tasks)){
    if(t.yard!==yard||t.kind!=='ship'||!['queued','building'].includes(t.state)||!(t.issueAt<=end))continue;
    required=qty(required+qty(t.remaining[ware]??0));
  }
  for(const o of unique(orders)){
    if(o.ware!==ware||o.destination!==yard||o.state!=='confirmed'||!o.usable||
       !Number.isFinite(o.eta)||o.eta>end)continue;
    inbound=qty(inbound+qty(qty(o.units)-qty(o.inStock)-qty(o.lost)));
  }
  return {required,inbound,gap:Math.max(0,required-qty(stock)-inbound)};
}
// The free offer already excludes reservations. Only deduct obligations not
// netted in stock/releasable output, then intersect with that offer.
export function available({stock,release=0,internal=0,committed=0,offer}){
  return Math.min(qty(offer),Math.max(0,qty(qty(stock)+qty(release))-qty(internal)-qty(committed)));
}
export function allocate(buyers,sources,route){
  const sellers=unique(sources).map(s=>({...s,free:available(s)}));
  const yards=unique(buyers).map(b=>({...b,left:Math.min(qty(b.gap),qty(b.bid)),matched:0}));
  const links=[];
  for(const y of yards){
    const candidates=[];
    for(const s of sellers){
      const r=route(s.id,y.id);
      if(!s.free||!y.left||s.id===y.id||!r?.allowed||!Number.isInteger(r.hops)||r.hops<0||
        !Number.isFinite(r.price)||!(r.price>0&&r.price<=y.limit))continue;
      const reliability=r.reliability??1;
      if(!(reliability>0&&reliability<=1))continue;
      candidates.push({y,s,r,reliability,units:0});
    }
    if(!candidates.length)continue;
    const prices=candidates.map(c=>c.r.price).sort((a,b)=>a-b),k=prices.length>>1;
    const median=(prices[k]+prices[(prices.length-1)>>1])/2;
    for(const e of candidates){
      e.weight=2**(-e.r.hops/3)*Math.exp(-2*(e.r.price/median-1))*e.reliability;
      links.push(e);
    }
  }
  function take(e,n){
    n=Math.min(n,e.y.left,e.s.free);
    e.y.left-=n;e.y.matched+=n;e.s.free-=n;e.units+=n;
  }
  for(let i=0;i<3;i++){
    for(const s of sellers)s.requested=0;
    for(const y of yards)y.sum=0;
    for(const e of links)e.y.sum+=(e.score=e.weight*e.s.free);
    for(const e of links)e.s.requested+=(e.x=e.y.sum?e.y.left*e.score/e.y.sum:0);
    for(const e of links)e.raw=e.s.requested>e.s.free?e.x*e.s.free/e.s.requested:e.x;
    for(const e of links){
      take(e,Math.floor(e.raw));
      e.fraction=e.raw%1;
    }
    // JS stable sort preserves the canonical buyer/supplier order for ties.
    for(const e of [...links].sort((a,b)=>b.fraction-a.fraction))if(e.fraction>0)take(e,1);
  }
  return {
    lots:links.map(({y,s,units})=>[y.id,s.id,units]),
    yards:yards.map(y=>[y.id,y.matched,y.gap-y.matched]),
    free:sellers.map(s=>[s.id,s.free])
  };
}
// A replacement campaign identifier MUST come from the source. Unlinked
// loss hypotheses remain separate and never enter a procurement pool.
export function campaigns(events){
  const stages=['loss','queued','ordered','delivered','built','cancelled'];
  const linked=new Map(),unlinked=[];
  for(const e of unique(events)){
    if(!stages.includes(e.stage))throw Error('Unknown stage');
    if(!e.campaign){unlinked.push(e);continue}
    const old=linked.get(e.campaign);
    if(!old||qty(e.sequence)>qty(old.sequence))linked.set(e.campaign,e);
    else if(e.sequence===old.sequence)throw Error('Ambiguous campaign step');
  }
  return {linked,unlinked};
}

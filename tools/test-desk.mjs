// Entirely local tests for the demo. No game or network connection is used.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import M from '../desk/market.js';
import X from '../desk/account.js';
const json=n=>JSON.parse(readFileSync(new URL('../evidence/'+n+'.json',import.meta.url),'utf8'));
const worlds=json('desk-replay').tapes.map(M.load),baseline=json('listing-stats-9');
const {Book,initial,fee}=X;
const code='ARG-11', buy={code,side:'buy',qty:100,lev:1},long={...buy,side:'long',lev:100};
const make=()=>new Book(worlds[0]);
let tests=0,states=0,liquidations=0;
function verify(b){
  const a=b.totals();
  assert.equal(a.equity,initial+a.realized+a.pnl);
  assert.equal(a.equity,a.held+a.frozen+a.cash+a.pnl);
  for(const v of Object.values(a))assert.ok(Number.isSafeInteger(v));
  assert.ok(a.cash>=0&&a.held>=0&&a.frozen>=0);
  for(const p of b.positions){
    assert.ok(p.qty>0&&p.margin>0);
    assert.ok(b.freeQty(p.code)>=0);
  }
  states++;
}
const test=(desc,fn)=>{fn();tests++;console.log('OK',desc)};
test('three independent tapes, station counts, issuer IDs and sample boundaries',()=>{
  for(const [i,w] of worlds.entries()){
    const t=w.tape;
    assert.deepEqual([w.stocks.length,w.all.n,w.byOwner.size,w.byIndustry.size,w.futures.length],
      [[134,627,13,9,41],[119,586,13,9,36],[116,553,13,9,35]][i]);
    assert.equal(new Set(w.stocks.flatMap(s=>s.sites)).size,w.all.n);
    assert.equal(w.byOwner.get('argon').length,[16,14,12][i]);
    assert.equal(w.map.size,w.assets.length);
    assert.equal(t.end,Math.floor(t.time/t.step));
    for(const s of w.stocks){
      assert.ok(s.n>=3&&s.sites.includes(s.hq));
      assert.equal(s.tape[0][0],0);
      assert.equal(s.tape[0][3],0);
      let prev=-1;
      for(const [tick,ask,stock,changes] of s.tape){
        assert.ok(tick>prev&&tick<=t.end&&ask>0&&stock>=0&&changes<=s.n);prev=tick;
        assert.equal(s.readings[tick].ask,ask);
        if(tick>0)assert.ok(s.readings[tick-1].stamp<tick);
      }
      if(i<2){
        const f=baseline[i].listings.find(a=>a.owner===s.owner&&a.product===s.product);
        assert.deepEqual([s.n,s.hq,s.sectorCount],[f.n,f.hq,f.sectorCount]);
      }
    }
    for(const s of w.assets)assert.ok(s.prices.length===t.end+1&&s.prices.every(v=>Number.isSafeInteger(v)&&v>0));
  }
});
test('prices never depend on observations later than the playhead for the same constituents',()=>{
  for(const w of worlds){
    const end=115,short=M.load({...w.tape,end,firms:w.tape.firms.map(f=>({...f,tape:f.tape.filter(r=>r[0]<=end)}))});
    for(const s of w.assets)assert.deepEqual(s.prices.slice(0,end+1),short.map.get(s.code).prices);
  }
});
test('flat readings produce flat quotes, real tracks change, stock/index/FX/future uses one valuation',()=>{
  const w=worlds[0],t=w.tape,flat=M.load({...t,end:40,firms:t.firms.map(f=>({...f,tape:f.tape.slice(0,1)}))});
  assert.ok(flat.assets.every(s=>new Set(s.prices).size===1));
  const selected=w.map.get(code);
  assert.ok(selected.prices[141]!==selected.prices[140]);
  assert.equal(w.all.prices[0],100000);
  for(const s of w.fx){
    assert.equal(s.prices[0],10000);assert.equal(s.lot,100);
    assert.equal(s.prices[140],Math.round(w.map.get(s.house[0]+'-IX').prices[140]/w.all.prices[140]*10000));
  }
  for(const s of w.futures)assert.equal(s.prices[123],Math.round(M.sum(s.members,o=>o.n*o.readings[123].ask)/s.n));
});
test('candle continuity, high/low, incomplete final period and MACD',()=>{
  for(const w of worlds)for(const s of w.assets)for(const span of [1,3,5,10,20]){
    const data=M.bars(s,142,span);
    assert.equal(data.at(-1).c,s.prices[142]);
    for(const [i,d] of data.entries()){
      if(i&&span>1)assert.equal(d.o,data[i-1].c);
      const a=s.prices.slice(d.start,d.end+1);
      assert.deepEqual([d.o,d.h,d.l,d.c],[a[0],Math.max(...a),Math.min(...a),a.at(-1)]);
      assert.ok(Number.isFinite(d.hist));
    }
  }
});
test('cash shares, FIFO, frozen partial sales and exact fee reconciliation',()=>{
  const b=make(),p=b.price(code);
  b.submit(buy);verify(b);
  assert.equal(b.cash,initial-p*100-fee(p*100));
  b.advance();b.submit({...buy,qty:50});verify(b);
  const order=b.submit({...buy,qty:80,side:'sell',limit:p*2});
  assert.equal(b.freeQty(code),70);
  assert.throws(()=>b.close(b.positions[0].id),/撤单/);
  assert.throws(()=>b.submit({...buy,side:'sell',qty:71}),/不足/);
  b.submit({...buy,side:'sell',qty:70});verify(b);assert.equal(b.freeQty(code),0);
  b.cancel(order.id);
  for(const p of [...b.positions])b.close(p.id);
  verify(b);assert.equal(b.cash,initial+b.realized);
  assert.throws(()=>b.close(1),/结算/);
});
test('limit fills at improved price, releases reserve, cancellation is idempotent on cash',()=>{
  const b=make(),p=b.price(code),next=b.world.map.get(code).prices[b.tick+1];
  assert.ok(next<p);
  const o=b.submit({...buy,limit:p-1});verify(b);assert.ok(o.frozen>0);
  const r=b.advance();verify(b);
  assert.equal(r[0].price,next);assert.equal(b.orders.length,0);assert.equal(b.totals().frozen,0);
  const other=b.submit({...long,limit:p-500});const free=b.cash;
  b.cancel(other.id);assert.equal(b.cash,free+other.frozen);
  assert.throws(()=>b.cancel(other.id),/成交/);verify(b);
});
test('strict units / leverage, exact maximum affordable, invalid prices never spend money',()=>{
  const b=make();
  for(const lev of [0,1,101,Infinity,NaN,2.2])assert.throws(()=>b.submit({...long,lev}));
  for(const qty of [0,-1,'3',1.1,Infinity,1e8])assert.throws(()=>b.submit({...buy,qty}));
  for(const limit of [0,-1,1.1,1e9,NaN])assert.throws(()=>b.submit({...buy,limit}));
  assert.throws(()=>b.submit({...buy,code:b.world.fx[0].code}));
  assert.throws(()=>b.submit({...buy,code:b.world.futures[0].code}));
  assert.equal(b.cash,initial);
  for(const lev of [2,3,5,10,20,33,50,99,100]){
    const m=b.max(code,'long',b.price(code),lev);
    assert.ok(!b.preview({...long,lev,qty:m}).error);
    assert.ok(b.preview({...long,lev,qty:m+1}).error);
  }
  verify(b);
});
test('all issuers, indices, pairs and futures opened both ways at 100x until end',()=>{
  for(const w of worlds)for(const s of w.assets)for(const side of ['long','short']){
    const b=new Book(w);b.submit({code:s.code,side,lev:100,qty:10});
    const start=b.cash;
    while(!b.ended){
      const evt=b.advance();
      if(evt.some(x=>x.type==='liquidate')){assert.ok(b.cash>=start);liquidations++}
      verify(b);
    }
    if(s.kind==='future')assert.equal(b.positions.length,0);
    for(const p of [...b.positions])b.close(p.id);
    assert.ok(!b.orders.length&&!b.positions.length);verify(b);
  }
  assert.ok(liquidations>0);
});
test('screenshot replay, margin top-up, partial reduction and weighted fill at 100x',()=>{
  const b=new Book(worlds[0],163),f='TEL-07';
  b.submit({...long,code:f,qty:1000});
  const p=b.positions[0];
  while(b.tick<176)b.advance();
  assert.deepEqual([p.entry,p.liq,b.price(f),b.pnl(p),b.max(f,'long',b.price(f),100)],[10745,10664,10789,44000,83264]);
  const before=b.totals(),preview=b.adjustment(p.id,'fund',50000);
  assert.deepEqual([preview.next.liq,preview.next.qty,preview.next.entry,preview.afterPL],[10614,1000,10745,44000]);
  assert.deepEqual(b.totals(),before);
  assert.throws(()=>b.adjust(p.id,'add',83265),/不足/);
  assert.throws(()=>b.adjust(p.id,'fund',b.cash+1),/不足/);
  assert.throws(()=>b.adjust(p.id,'add',-1));
  assert.throws(()=>b.adjust(p.id,'reduce',1001));
  b.adjust(p.id,'add',1000);verify(b);
  assert.deepEqual([p.qty,p.entry,p.margin,p.liq,b.pnl(p),b.positions.length],[2000,10767,215340,10686,44000,1]);
  assert.equal(b.totals().equity,before.equity-10789);
  b.adjust(p.id,'fund',50000);verify(b);
  assert.deepEqual([p.qty,p.entry,p.margin,p.liq,b.pnl(p)],[2000,10767,265340,10661,44000]);
  assert.equal(b.totals().equity,before.equity-10789);
  b.adjust(p.id,'reduce',1000);verify(b);
  assert.deepEqual([p.qty,p.entry,p.margin,p.extra,p.liq,b.pnl(p)],[1000,10767,132670,25000,10661,22000]);
  b.close(p.id);verify(b);assert.equal(b.cash,10000888);
});
test('fractional basis and multiple positions, each direction, sell locks and released margin',()=>{
  for(const side of ['buy','long','short']){
    const b=make(),q={...long,side,lev:side==='buy'?1:37,qty:17};
    b.submit(q);b.submit(q);b.advance();
    const p=b.positions[0],other=structuredClone(b.positions[1]);
    const gain=b.pnl(p);
    b.adjust(p.id,'add',11);assert.equal(b.pnl(p),gain);verify(b);
    assert.equal(p.qty,28);assert.equal(p.basis,17*11926+11*11921);
    assert.notEqual(p.entry,Math.round(p.entry));
    if(side==='buy'){
      assert.throws(()=>b.adjust(p.id,'fund',10),/现货/);
      const o=b.submit({...q,side:'sell',qty:40,limit:13000});
      assert.throws(()=>b.adjust(p.id,'reduce',6),/撤单/);
      b.cancel(o.id);b.submit({...q,side:'sell',qty:5});verify(b);
    }else{
      const prev=p.liq;
      b.adjust(p.id,'fund',5000);verify(b);
      assert.ok(side==='long'?p.liq<prev:p.liq>prev);
    }
    assert.deepEqual(other,b.positions[1]);
    for(const n of [1,3,7,5]){
      const old=b.totals();
      const record=b.adjust(p.id,'reduce',n);
      assert.equal(b.totals().equity,old.equity-record.commission);verify(b);
    }
    for(const p of [...b.positions])b.close(p.id);
    verify(b);assert.equal(b.totals().held,0);
  }
});
test('final quote fills valid orders and cancels unmatched orders without replaying past the end',()=>{
  const w=worlds[0],last=w.tape.end,b=new Book(w,last-1),s=w.stocks.find(a=>a.prices[last]<a.prices[last-1]);
  b.submit({...buy,code:s.code,limit:s.prices[last]});b.submit({...buy,limit:1});verify(b);
  assert.deepEqual(b.advance().map(e=>e.type),['buy','expire']);verify(b);
  assert.deepEqual(b.advance(),[]);assert.equal(b.tick,last);
  assert.throws(()=>b.submit(buy),/结束/);
});
console.log(tests,'desk scenarios,',states,'ledger checks,',liquidations,'isolated closures.');

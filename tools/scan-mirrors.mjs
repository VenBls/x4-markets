import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
// A quote screen only. Do not treat overlapping trades or synthetic cycles as
// independent samples. Verify interesting windows with save-strategy.mjs.
const pct=x=>+x.toFixed(4);
const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
const net=(v,side)=>side*v-.1*(2+v/100);
function scan(file){
  const [h,...r]=readFileSync(file,'utf8').trim().split(/\r?\n/).map(JSON.parse);
  assert.equal(r.length,h.minutes+1);
  const ids=h.assets.map(([code,k],i)=>({code,k,i}));
  const ix=ids.find(a=>a.code==='XSE-ALL').i;
  const ret=(i,a,b)=>100*(r[b][i][0]/r[a][i][0]-1);

  const end=Math.min(h.minutes,h.end);
  const index=r.map(row=>row[ix][0]);
  let peak=0,dd=0;
  for(const p of index){peak=Math.max(p,peak);dd=Math.max(dd,100*(1-p/peak))}
  const summary={file,sites:h.sites,assets:ids.length,observed:end,minutes:h.minutes,
    ixReturn:pct(ret(ix,0,h.minutes)),drawdown:pct(dd),elapsedWindows:0,observedWindows:0,
    opening:[],adjacent:[],timing:[],assets60:{}};
  function indexWindow(m,len,sign){
    return net(ret(ix,m,m+len),sign);
  }
  for(let m=59;m+2<=h.minutes;m+=60){
    summary.elapsedWindows++;if(m+2<=end)summary.observedWindows++;
    summary.timing.push(pct(indexWindow(m,2,-1)));
  }
  for(const len of [1,2,3,5,10]){
    for(let m=45;m<=70&&m+len<=end;m++){
      summary.adjacent.push([m,len,...[1,-1].map(side=>pct(indexWindow(m,len,side)))]);
    }
  }
  for(const {i,code,k} of ids){
    if(end>=60&&r[0][i][1]&&r[60][i][1]&&!r[0][i][2])summary.assets60[code]=[k,pct(ret(i,0,60))];
  }
  const futures=ids.filter(q=>q.k===4&&r[0][q.i][1]);
  for(let m=1;m<=Math.min(119,end);m++){
    const subset=futures.filter(({i})=>r[m][i][1]);
    if(subset.length!==futures.length)continue;
    const priceReturn=mean(subset.map(({i})=>ret(i,0,m)));
    summary.opening.push([m,pct(net(priceReturn,1)),pct(net(priceReturn,-1))]);
  }
  return summary;
}
const all=process.argv.slice(2).map(scan);
assert.ok(all.length);
const common=Object.keys(all[0].assets60).filter(k=>all.every(s=>s.assets60[k]));
const consistent=common.flatMap(code=>{
  const a=all.map(s=>s.assets60[code][1]);
  const best=[1,-1].find(side=>a.every(v=>net(v,side)>0));
  return best?[{code,side:best,minimum:pct(Math.min(...a.map(v=>net(v,best)))),returns:a}]:[];
}).sort((a,b)=>b.minimum-a.minimum);
console.log(JSON.stringify({all,common:common.length,consistent},null,2));

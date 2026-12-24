// Price-only screens. Entry signals use only currently active, unlocked quotes
// and past observations. Keep unresolved exits visible. All returns unlevered.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const files=process.argv.slice(2);
assert.ok(files.length);
for(const file of files){
  const [h,...r]=readFileSync(file,'utf8').trim().split(/\r?\n/).map(JSON.parse);
  assert.equal(h.minutes,r.length-1);
  const bins={};
  const ok=(m,i)=>r[m]?.[i]?.[1]&&r[m][i][0]>0;
  function add(label,m,i,side,hold){
    if(!ok(m,i)||r[m][i][2]===side)return;
    const b=bins[label]??={total:0,miss:0,wins:0,net:0,low:Infinity,high:-Infinity};
    if(!ok(m+hold,i)){b.miss++;return}
    const ratio=r[m+hold][i][0]/r[m][i][0];
    const ret=100*side*(ratio-1)-.1*(1+ratio);
    b.total++;b.wins+=+(ret>0);b.net+=ret;
    b.low=Math.min(b.low,ret);b.high=Math.max(b.high,ret);
  }
  const ix=code=>h.assets.findIndex(a=>a[0]===code);
  for(let m=0;m<r.length-1;m++){
    if(m%60===59&&r[m+2])add('indexShort',m,ix('XSE-ALL'),-1,2);
    if(m%60===0&&r[m+60]){
      for(const [k,d] of [['XCF-33',-1],['XCF-41',1],['XCF-18',1],['PIO-07',1],['XEN-CR',-1],['ARG-23',1],['XSE-ALL',1]]){
        if(ix(k)>=0)add(k,m,ix(k),d,60);
      }
    }
    if(m===0||m%5!==0||m+5>=r.length)continue;
    let winner=0,loser=0,up,down;
    for(let i=0;i<h.assets.length;i++){
      if(h.assets[i][1]!==1||!ok(m,i))continue;
      if(m%15===0)add('afterCensus',m,i,1,5);
      if(!ok(m-1,i))continue;
      const v=r[m][i][0]/r[m-1][i][0]-1;
      if(v>winner&&r[m][i][2]!==1){winner=v;up=i}
      if(v<loser&&r[m][i][2]!==-1){loser=v;down=i}
    }
    if(up!=null){
      add('leader',m,up,1,5);add('sellRally',m,up,-1,5);
      add('sellRally1',m,up,-1,1);
    }
    if(down!=null){
      add('laggard',m,down,-1,5);add('buyDip',m,down,1,5);
      add('buyDip1',m,down,1,1);
      // Same signal on both paths, delayed execution gets no reselection.
      if(loser<-.009&&ok(m+1,down)&&ok(m+5,down)&&ok(m+6,down)&&
        r[m][down][2]===0&&r[m+1][down][2]===0){
        add('sharpNow',m,down,1,5);
        add('sharpLate',m+1,down,1,5);
      }
    }
  }
  for(const b of Object.values(bins)){
    b.avg=+(b.net/Math.max(b.total,1)).toFixed(4);
    for(const k of ['low','high','net'])b[k]=+b[k].toFixed(4);
  }
  console.log(JSON.stringify({file,initial:h.initial,assets:h.assets.length,inferred:h.inferred,bins}));
}

// Screen price predictability without training parameters. Only past/current quotes
// determine entry. Prices include round-trip commission but not depth or rounding.
import {readFileSync} from 'node:fs';
for(const path of process.argv.slice(2)){
 const [h,...r]=readFileSync(path,'utf8').trim().split(/\r?\n/).map(JSON.parse);
 const results={};
 const world=h.assets.findIndex(a=>a[0]==='XSE-ALL');
 for(const time of [5,15,30,60]){
  const add=(key,d,move)=>{
   const k=key+time,b=results[k]??={n:0,w:0,sum:0,max:0,min:0};
   const y=d*move-0.1*(2+move/100);
   b.n++;b.w+=+(y>0);b.sum+=y;b.max=Math.max(b.max,y);b.min=Math.min(b.min,y);
  };
  for(let m=time;m+time<r.length;m+=time){
   const best=[],worst=[];
   for(let i=0;i<h.assets.length;i++){
    if(!r[m][i][1]||!r[m-time][i][1]||r[m][i][2])continue;
    const k=h.assets[i][1],v=r[m][i][0]/r[m-time][i][0]-1;
    if(v>0&&(!best[k]||v>best[k].v))best[k]={v,i};
    if(v<0&&(!worst[k]||v<worst[k].v))worst[k]={v,i};
   }
   function test(key,i,d){
    const px=r[m][i][0];if(!r[m+time][i][1]||!px)return;
    const v=100*(r[m+time][i][0]/px-1);
    add(key,d,v);add(key+'Rev',-d,v);
   }
   for(let k=1;k<=4;k++){
    if(best[k])test(k+'winner',best[k].i,1);
    if(worst[k])test(k+'loser',worst[k].i,-1);
   }
   if(world>=0&&r[m][world][1]&&r[m-time][world][1]&&r[m][world][0]!==r[m-time][world][0])
    test('world',world,Math.sign(r[m][world][0]-r[m-time][world][0]));
  }
 }
 for(const b of Object.values(results))b.avg=+(b.sum/b.n).toFixed(4);
 console.log(JSON.stringify({path,results}));
}

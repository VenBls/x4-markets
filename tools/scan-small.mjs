// Matched small-account screens. No fills at a future known exit, no hindsight
// liquidity filter. Selected orders are checked through the MD settlement logic.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {account} from './check-small-orders.mjs';
import {join} from 'node:path';
const dir=process.argv[2]||'local/rc5';
const ids=['trade','ter','pirate','legends','fleet'];
const round=v=>Number(v.toFixed(5));
const load=(v,id)=>{
 const [head,...rows]=readFileSync(join(dir,v+'-'+id+'.jsonl'),'utf8').trim().split(/\r?\n/).map(JSON.parse);
 assert.equal(rows.length,1+head.end);
 return {head,rows};
};
function cost(v,r,n,settled,used=0){
 const [p,,,d,bp]=r,over=t=>Math.max(0,n-Math.max(0,Math.floor(t)-used));
 const basic=Math.ceil(p*n/(v==='rc4'?1000:2000));
 const [a,b,c]=v==='rc4'?[6,16,33]:[2,6,12];
 return [basic,!d||settled?0:Math.ceil(p*(n*bp+a*over(d/10)+b*over(d/2)+c*over(d))/10000)];
}
function simulate(t,v,kind,period,top,side,offset=0,budget=10000,free=false,delay=0){
 const {head:h,rows}=t,initial=budget*100;
 const crossCheck=period===120&&(kind===2&&top===1&&side===-1||kind===4&&side===-top)
   ||period===240&&kind===3&&side===top;
 const check=!delay&&!free&&budget===10000&&v==='rc5'&&crossCheck?account(kind,initial):null;
 let cash=initial,basic=0,extra=0,win=0,n=0,open,peak=initial,dd=0,turn=0,skipped=0,roll=0;
 const assets=h.assets.flatMap(([,k],i)=>k===kind?[i]:[]);
 for(let m=0;m<=h.end;m++){
   let used=0,prior=-1;
   if(open){
     const {i,p,q,expiry,entry,start}=open,r=rows[m][i];
     assert.ok(side*(r[0]-p)/p>-.375,'verify liquidation in full engine');
     const due=kind===4&&m>=expiry;
     if((due&&r[6])||(m>=entry+period-delay&&r[1])){
       const [a,b]=free?[0,0]:cost(v,r,q,due);
       basic+=a;extra+=b;cash+=side*(r[0]-p)*q-a-b;
       check?.(m,i,r,side,q,true,due,cash);
       win+=+(cash>start);n++;open=null;
       if(!due){prior=i;used=q}else roll++;
     }
   }
   const signalMinute=m-delay;
   if(!open&&signalMinute>=period+offset&&(signalMinute-offset)%period===0&&signalMinute+period<=h.end){
     let high=0,j=-1;
     for(const i of assets){
       const r=rows[signalMinute][i],prev=rows[signalMinute-period][i];
       if(!r?.[1]||!prev?.[1]||r[2])continue;
       const signal=(r[0]/prev[0]-1)*top;
       if(signal>high){high=signal;j=i}
     }
     if(j>=0&&rows[m][j][1]&&!rows[m][j][2]){
       const r=rows[m][j],q=Math.floor(Math.min(initial,cash)/r[0]);
       if(q>0){
         const [a,b]=free?[0,0]:cost(v,r,q,false,j===prior?used:0);
         open={i:j,p:r[0],q,expiry:r[5],entry:m,start:cash};
         basic+=a;extra+=b;cash-=a+b;turn+=r[0]*q;
         check?.(m,j,r,side,q,false,false,cash);
       }else skipped++;
     }
   }
   const mark=cash+(open?side*(rows[m][open.i][0]-open.p)*open.q:0);
   peak=Math.max(peak,mark);dd=Math.max(dd,1-mark/peak);
 }
 const final=cash+(open?side*(rows.at(-1)[open.i][0]-open.p)*open.q:0);
 const pct=x=>round(100*x/initial);
 return {n,win,checked:!!check,skipped,roll,open:!!open,gross:pct(final-initial+basic+extra),base:pct(basic),extra:pct(extra),net:pct(final-initial),dd:round(dd*100),turn:round(turn/initial)};
}
function wide({head:h,rows}){
 const i=h.assets.findIndex(a=>a[0]==='XSE-ALL');
 let peak=0,dd=0,rv=0,prev=rows[0][i][0];
 for(const r of rows){const p=r[i][0];peak=Math.max(peak,p);dd=Math.max(dd,1-p/peak);rv+=(p/prev-1)**2;prev=p}
 return {dd:round(dd*100),rv:round(Math.sqrt(rv)*100),net:round(100*(prev/rows[0][i][0]-1))};
}
const data=[];
const versions=new Map();
for(const suffix of ['','-earlier'])for(const name of ids){
 if(process.argv[3]&&name+suffix!==process.argv[3])continue;
 const id=name+suffix;
 const a=load('rc4',id),b=load('rc5',id);
 for(const key of ['start','end','input','seed','assets'])assert.deepEqual(a.head[key],b.head[key]);
 for(const [tag,t] of [['rc4',a],['rc5',b]]){
   if(!versions.has(tag))versions.set(tag,t.head.xml);
   assert.equal(versions.get(tag),t.head.xml,'mixed scripts for '+tag);
   assert.equal(t.head.end,suffix?720:1440);
   assert.ok(t.head.start>2700);
 }
 const result={id,input:a.head.input,minutes:a.head.end,seed:a.head.seed,sites:a.head.sites};
 for(const [v,t] of [['rc4',a],['rc5',b]]){
   const runs={};
   for(const [kind,label] of [[1,'equity'],[2,'index'],[4,'future'],[3,'fx']]){
     for(const [rule,rank,side] of [['fade',1,-1],['dip',-1,1],['chase',1,1],['slide',-1,-1]]){
       for(const time of [120,240,360,...(kind===2?[60]:kind===4?[30]:[])]){
         const key=label+'-'+rule+'-'+time;
         for(const offset of time>=120?[0,time/2]:[0]){
           const row=runs[key+(offset?'-offset':'')]=simulate(t,v,kind,time,rank,side,offset);
           row.free=simulate(t,v,kind,time,rank,side,offset,10000,true).net;
           if(!offset&&time===120&&rank===1&&side===-1&&(kind===2||kind===4)){
             row.delay5=simulate(t,v,kind,time,rank,side,offset,10000,false,5).net;
           }
           if(kind===2||kind===4){
             row.tiny=simulate(t,v,kind,time,rank,side,offset,3000).net;
             row.larger=simulate(t,v,kind,time,rank,side,offset,30000).net;
           }
         }
       }
     }
   }
   result[v]={xml:t.head.xml,wide:wide(t),runs};
 }
 data.push(result);
}
console.log(JSON.stringify(data));

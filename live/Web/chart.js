// Draw only rows returned by the save's market script. No interpolated OHLC rows.
const one=id=>document.getElementById(id);
const stamp=t=>String(Math.floor(t/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0');
const fmt=(n,d)=>Number.isFinite(n)?Number(n).toFixed(d):'—';
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));

export function makeChart(){
  const canvas=one('plot'),ctx=canvas.getContext('2d'),legend=one('ohlc'),empty=one('emptyChart');
  let state=null,hover=null,coords=null;
  function draw(){
    const width=canvas.clientWidth,height=canvas.clientHeight;
    if(!width||!height)return;
    const dpr=Math.min(3,window.devicePixelRatio||1);
    const w=Math.round(width*dpr),h=Math.round(height*dpr);
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
    ctx.setTransform(dpr,0,0,dpr,0,0);
    ctx.clearRect(0,0,width,height);
    if(!state){legend.textContent='';empty.hidden=false;empty.textContent='加载本局价格序列…';return}
    const {item,period,marks,ma,position,missing}=state;
    const lineMode=period===1;
    const series=(lineMode?item.tape:period===3?item.bars:item.periods?.find(k=>k.minutes===period)?.history)||[];
    const bars=series.filter(b=>Number.isFinite(b.t)&&Number.isFinite(b.c)&&(lineMode||[b.o,b.h,b.l].every(Number.isFinite)));
    const n=bars.length;
    if(!n){
      empty.hidden=false;empty.textContent=missing||'等待第一笔有效行情';legend.textContent='';coords=null;return;
    }
    empty.hidden=true;
    const digits=item.kind===3?4:2;
    const price=x=>fmt(x/(10**digits),digits);
    const css=getComputedStyle(document.documentElement);
    const color=name=>css.getPropertyValue('--'+name).trim();
    const up=color('up'),dn=color('dn'),blue=color('blue'),gold=color('gold'),purple=color('violet');
    const grid='#1e2b3c',quiet='#8da5be',font='11.5px "Segoe UI","Microsoft YaHei UI",sans-serif';
    const line=(x,y,X,Y,c,thick=1,dash=[])=>{
      ctx.beginPath();ctx.setLineDash(dash);ctx.lineWidth=thick;ctx.moveTo(x,y);ctx.lineTo(X,Y);
      ctx.strokeStyle=c;ctx.stroke();ctx.setLineDash([]);
    };
    const text=(s,x,y,c,align='left',f=font)=>{
      ctx.font=f;ctx.fillStyle=c;ctx.textAlign=align;ctx.textBaseline='middle';ctx.fillText(s,x,y);
    };
    const chip=(s,x,y,c,fg='#06121f',left=false)=>{
      ctx.font=font;
      const w=Math.ceil(ctx.measureText(s).width)+12;
      const X=left?x:x-w/2;
      ctx.fillStyle=c;ctx.beginPath();ctx.roundRect(X,y-9,w,18,3);ctx.fill();
      text(s,X+w/2,y,fg,'center');
    };
    const guides=[];
    if(marks){
      if(position){
        guides.push([position.entry,position.side===-1?'空仓均价':position.side===1?'多仓均价':'持仓均价',gold]);
        if(position.side!==0&&position.liq>0)guides.push([position.liq,'强平',dn]);
        if(position.exitPrice>0)guides.push([position.exitPrice,'自动平仓',purple]);
      }
      if(item.order&&item.limit)guides.push([item.limit,'委托',blue]);
    }
    let lo=Math.min(...bars.map(b=>lineMode?b.c:b.l)),hi=Math.max(...bars.map(b=>lineMode?b.c:b.h));
    const margin=Math.max((hi-lo)*.15,hi*.00045,2);
    for(const [level] of guides)if(Math.abs(level-item.price)<Math.max((hi-lo)*1.6,item.price*.04)){
      hi=Math.max(hi,level);lo=Math.min(lo,level);
    }
    const padding=Math.max(margin,(hi-lo)*.12);
    lo=Math.max(0,lo-padding);hi+=padding;
    const tickCount=clamp(Math.floor(height/54),3,7);
    const raw=(hi-lo)/tickCount,unit=10**Math.floor(Math.log10(raw));
    const step=Math.max(1,Math.round(([1,2,2.5,5,10].find(x=>x*unit>=raw)||10)*unit));
    lo=Math.max(0,Math.floor(lo/step)*step);hi=Math.ceil(hi/step)*step;
    ctx.font=font;
    const gutter=Math.max(56,ctx.measureText(price(hi)).width+18);
    const L=5,T=14,R=width-gutter-4,B=Math.max(T+24,height-27);
    if(R<L+30)return;
    const stride=(R-L)/Math.max(n,lineMode?1:Math.min(12,Math.max(n,8)));
    const at=i=>L+stride*(i+.5);
    const py=q=>T+(B-T)*(hi-q)/(hi-lo);
    coords={x:L,y:T,w:R-L,h:B-T,n,stride};
    const avg=span=>bars.map((_,i)=>i+1<span?null:bars.slice(i+1-span,i+1).reduce((t,b)=>t+b.c,0)/span);
    const ma5=avg(5),ma20=avg(20);
    const idx=hover?clamp(hover.i,0,n-1):n-1,b=bars[idx];
    const units=[[stamp(b.t),''],...(lineMode?[['报价',price(b.c)]]:[['开',price(b.o)],['高',price(b.h)],['低',price(b.l)],['收',price(b.c)]])];
    if(ma&&ma5[idx]!=null)units.push(['MA5',price(ma5[idx]),'gold']);
    if(ma&&ma20[idx]!=null)units.push(['MA20',price(ma20[idx]),'ma20']);
    legend.replaceChildren(...units.map(([title,value,cls])=>{
      const span=document.createElement('span'),number=document.createElement('b');
      number.textContent=value;number.className=cls||'';span.append(title+' ',number);return span;
    }));
    for(let val=lo;val<=hi;val+=step){
      const y=py(val);
      line(L,y,R,y,grid,1,[3,4]);
      if(Math.abs(py(bars[n-1].c)-y)>17)text(price(val),width-gutter/2,y,quiet,'center');
    }
    const columns=Math.max(1,Math.min(n,Math.floor((R-L)/88)+1));
    for(let j=0;j<columns;j++){
      const k=columns===1?0:Math.round(j*(n-1)/(columns-1)),x=at(k);
      line(x,T,x,B,grid,1,[3,5]);text(stamp(bars[k].t),clamp(x,L+17,R-17),B+16,quiet,'center');
    }
    ctx.save();ctx.beginPath();ctx.rect(L,T-6,R-L+2,B-T+11);ctx.clip();
    const plot=(points,stroke,thickness,fill=false)=>{
      ctx.beginPath();let start=-1;
      points.forEach((p,i)=>{
        if(p==null)return;
        if(start<0){ctx.moveTo(at(i),py(p));start=i}else ctx.lineTo(at(i),py(p));
      });
      if(start<0)return;
      ctx.strokeStyle=stroke;ctx.lineWidth=thickness;ctx.lineJoin='round';ctx.stroke();
      if(fill){
        ctx.lineTo(at(n-1),B);ctx.lineTo(at(start),B);ctx.closePath();
        const grad=ctx.createLinearGradient(0,T,0,B);
        grad.addColorStop(0,'rgba(38,181,243,.29)');grad.addColorStop(1,'rgba(38,181,243,.01)');
        ctx.fillStyle=grad;ctx.fill();
      }
    };
    if(lineMode){
      plot(bars.map(b=>b.c),blue,2,true);
      const x=at(n-1),y=py(bars[n-1].c);
      ctx.fillStyle='#3cc5ff35';ctx.beginPath();ctx.arc(x,y,8,0,Math.PI*2);ctx.fill();
      ctx.fillStyle=blue;ctx.beginPath();ctx.arc(x,y,3.8,0,Math.PI*2);ctx.fill();
    }else{
      const body=clamp(Math.round(stride*.63),2,20);
      bars.forEach((b,i)=>{
        const x=at(i),c=b.c>b.o?up:b.c<b.o?dn:'#afc2d9';
        line(x,py(b.h),x,py(b.l),c,1.2);
        ctx.fillStyle=c;ctx.fillRect(x-body/2,py(Math.max(b.o,b.c)),body,Math.max(1,Math.abs(py(b.c)-py(b.o))));
      });
    }
    if(ma){plot(ma5,gold,1.3);plot(ma20,purple,1.3)}
    ctx.restore();
    const last=bars[n-1].c;
    line(L,py(last),R,py(last),blue,1,[4,5]);chip(price(last),width-gutter/2,py(last),blue);
    let offset=0;
    for(const [v,label,c] of guides){
      if(v<lo||v>hi)continue;
      const y=py(v);
      line(L,y,R,y,c,1,[5,4]);
      chip(label+' '+price(v),L+4+offset,clamp(y-10,T,B),c,'#071220',true);
      offset=offset+114>R-L-90?0:offset+114;
    }
    if(n===1)text('已有 1 个采样点，下一次行情后继续绘制',R/2,T+20,quiet,'center');
    if(hover){
      const x=at(idx),y=hover.y==null?py(b.c):clamp(hover.y,T,B);
      const cursor=hi-(y-T)/(B-T)*(hi-lo);
      line(L,y,R,y,'#a9bacd',1,[3,3]);line(x,T,x,B,'#a9bacd',1,[3,3]);
      chip(price(cursor),width-gutter/2,y,'#daedf8');chip(stamp(b.t),clamp(x,L+23,R-23),B+15,'#daedf8');
      ctx.beginPath();ctx.arc(x,py(b.c),4,0,Math.PI*2);ctx.fillStyle='#f4faff';ctx.fill();
    }
  }
  function select(e){
    if(!coords)return;
    const b=canvas.getBoundingClientRect();
    hover={i:Math.floor((e.clientX-b.left-coords.x)/coords.stride),y:e.clientY-b.top};draw();
  }
  canvas.addEventListener('pointermove',select);
  canvas.addEventListener('pointerdown',select);
  canvas.addEventListener('pointerleave',()=>{hover=null;draw()});
  canvas.addEventListener('keydown',e=>{
    if(!coords||!['ArrowLeft','ArrowRight','Escape'].includes(e.key))return;
    e.preventDefault();
    hover=e.key==='Escape'?null:{i:clamp((hover?.i??(coords.n-1))+(e.key==='ArrowLeft'?-1:1),0,coords.n-1)};
    draw();
  });
  new ResizeObserver(draw).observe(canvas);
  return next=>{if(!state||!next||state.item.id!==next.item.id||state.period!==next.period)hover=coords=null;state=next;draw()};
}

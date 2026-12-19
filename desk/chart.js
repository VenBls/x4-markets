'use strict';
function makeChart({price,stamp}){
  const box=document.getElementById('plot'),svg=document.getElementById('series'),cursor=document.getElementById('cursor');
  const back=document.getElementById('live'),clamp=Market.clamp;
  let cfg=null,windowSize=0,stop=0,drag=null,pointer=null,geo=null,resizing=0;
  const num=v=>Number(v.toFixed(2)),col=n=>n>0?'var(--up)':n<0?'var(--dn)':'var(--quiet)';
  const text=(x,y,s,fill='var(--quiet)',anchor='start',size=11.5,w=400)=>`<text x="${num(x)}" y="${num(y)}" text-anchor="${anchor}" fill="${fill}" font-size="${size}" font-weight="${w}">${s}</text>`;
  const line=(x,y,X,Y,c='var(--grid)',width=1,dash='')=>`<path d="M${num(x)} ${num(y)}L${num(X)} ${num(Y)}" stroke="${c}" fill="none" stroke-width="${width}" stroke-dasharray="${dash||'none'}"/>`;
  const rect=(x,y,w,h,c,r=0)=>`<rect x="${num(x)}" y="${num(y)}" width="${num(w)}" height="${num(h)}" fill="${c}" rx="${r}"/>`;
  const badge=(x,y,w,s,bg,fg)=>rect(x,y-10,w,20,bg,3)+text(x+w/2,y+4,s,fg,'middle',11.5,600);
  const path=(d,c,w=1.3,fill='none')=>`<path d="${d}" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" fill="${fill}"/>`;
  function draw(options){
    if(options)cfg=options;
    if(!cfg)return;
    const {s,tick,mode,span,ma,macd,positions}=cfg,W=box.clientWidth,H=box.clientHeight;
    if(W<190||H<96)return;
    const view=`0 0 ${W} ${H}`;
    svg.setAttribute('viewBox',view);cursor.setAttribute('viewBox',view);
    const candles=mode==='k',all=Market.bars(s,tick,candles?span:1),count=all.length;
    const size=Math.min(count,windowSize||Math.max(32,Math.floor(W/(candles?8.7:5.5))));
    const end=stop?clamp(stop,size,count):count,rows=all.slice(end-size,end);
    const min=Math.min(...rows.map(k=>k.l)),max=Math.max(...rows.map(k=>k.h));
    const ref=rows.at(-1),suffix=s.dp===4?68:max>=100000?73:65,left=15,right=W-suffix-8,top=31,wide=right-left;
    const sub=macd&&H>=215?clamp(H*.235,60,122):0,bottom=H-25-sub,axis=Math.max(35,bottom-top);
    const ticks=clamp(Math.floor(axis/46),3,7),range=Math.max(8,max-min,Math.round(max*.002));
    const inc=Math.ceil(range*1.16/ticks);
    const low=(max+min)/2-inc*ticks/2,high=low+inc*ticks;
    const dx=wide/(size+(candles?1.35:2.15)),shift=candles?.65:0;
    const x=i=>left+(i+shift)*dx,y=p=>top+axis*(high-p)/(high-low);
    const px=v=>price(s,Math.round(v)),xLast=x(size-1);
    const points=(fn,fy=y)=>rows.map((d,i)=>fn(d)==null?'':num(x(i))+' '+num(fy(fn(d)))).filter(Boolean);
    const curve=(fn,c,w,fy=y)=>{const a=points(fn,fy);return a.length?path('M'+a.join('L'),c,w):''};
    const active=s.prices[tick],lastCol=col(active-s.prices[0]),nx=clamp(Math.floor(wide/100),3,9);
    let html=`<defs><linearGradient id="area-fill" x1="0" y1="0" x2="0" y2="1"><stop stop-color="var(--plot)" stop-opacity=".25"/><stop offset="1" stop-color="var(--plot)" stop-opacity=".012"/></linearGradient>
    <clipPath id="bounds"><rect x="${left-3}" y="${top-2}" width="${wide+4}" height="${axis+4}"/></clipPath></defs>`;
    for(let i=0;i<=ticks;i++){
      const p=high-i*inc,Y=y(p);
      html+=line(left,Y,right,Y);
      if(end<count||Math.abs(Y-y(active))>17)html+=text(W-11,Y+4,px(p),'var(--quiet)','end');
    }
    for(let j=0;j<=Math.min(nx,size-1);j++){
      const i=Math.round(j*(size-1)/Math.max(1,Math.min(nx,size-1))),X=x(i);
      html+=line(X,top,X,H-24,'var(--grid)',.85,'3 4')+text(X,H-7,stamp(rows[i].start),undefined,j===0?'start':j===nx?'end':'middle',11);
    }
    html+='<g clip-path="url(#bounds)">';
    if(candles){
      const w=clamp(dx*.68,1,18);
      rows.forEach((k,i)=>{
        const c=col(k.c-k.o),X=x(i),Y=y(Math.max(k.o,k.c));
        html+=line(X,y(k.h),X,y(k.l),c,1.1)+rect(X-w/2,Y,w,Math.max(1.4,Math.abs(y(k.c)-y(k.o))),c,.65);
      });
    }else html+=path('M'+points(k=>k.c).join('L')+'L'+num(xLast)+' '+bottom+'L'+left+' '+bottom+'Z','none',0,'url(#area-fill)');
    if(ma)html+=curve(k=>k.ma20,'var(--violet)',1.3)+curve(k=>k.ma5,'var(--amber)',1.25);
    if(!candles)html+=curve(k=>k.c,'var(--plot)',2.1);
    html+='</g>';
    const usedY=[];
    for(const side of new Set(positions.map(p=>p.side))){
      const ps=positions.filter(p=>p.side===side);
      const cost=Market.sum(ps,p=>p.qty*p.entry)/Market.sum(ps,p=>p.qty),Y=y(cost);
      if(Y<top||Y>bottom)continue;
      const tag=({buy:'成本',long:'多仓',short:'空仓'})[side]+' '+px(cost);
      const labelY=[-11,12,-34,35,-57,58].map(offset=>clamp(Y+offset,top+7,bottom-8)).find(y=>usedY.every(t=>Math.abs(y-t)>20));
      html+=line(left,Y,right,Y,'var(--amber)',1,'5 5');
      if(labelY!=null){usedY.push(labelY);html+=badge(left+2,labelY,94,tag,'#463925','#ffd88d')}
    }
    const marks=new Set();
    for(const p of positions){
      for(const stamp of [p.tick,...p.adds]){
        const i=rows.findIndex(k=>stamp>=k.start&&stamp<=k.end);
        const short=p.side==='short',key=i+'-'+short;
        if(i>=0&&!marks.has(key)){
          marks.add(key);
          html+=badge(x(i)-8,clamp(y(rows[i].c)+(short?-19:19),top+9,bottom-9),17,stamp===p.tick?(short?'S':'B'):'+',col(short?-1:1),'#101420');
        }
      }
    }
    if(end===count){
      const Y=y(active),c=candles?lastCol:'var(--plot)';
      html+=line(left,Y,right+5,Y,c,.9,'4 4');
      if(!candles)html+=`<circle cx="${xLast}" cy="${Y}" r="8" fill="var(--plot)" opacity=".18"/><circle cx="${xLast}" cy="${Y}" r="3.6" fill="var(--plot)" stroke="#0c1422" stroke-width="1"/>`;
      html+=badge(right+4,Y,suffix-4,price(s,active),c,'#091421');
    }
    let macY=0;
    if(sub){
      const subStart=bottom+5,center=subStart+(sub+13)/2;
      macY=subStart+13;
      const peak=Math.max(.005,...rows.flatMap(k=>[Math.abs(k.diff),Math.abs(k.dea),Math.abs(k.hist)]));
      const my=v=>center-v*(sub-24)/2/peak;
      html+=line(left,subStart,right,subStart)+line(left,center,right,center,'var(--rule)')+text(W-12,center+4,'0.00',undefined,'end');
      const bw=clamp(dx*.67,1,13);
      html+='<g opacity=".78">';
      for(const [i,k] of rows.entries())html+=rect(x(i)-bw/2,Math.min(center,my(k.hist)),bw,Math.max(.65,Math.abs(my(k.hist)-center)),col(k.hist));
      html+='</g>'+curve(k=>k.diff,'var(--amber)',1.25,my)+curve(k=>k.dea,'var(--violet)',1.25,my);
    }
    svg.innerHTML=html;
    geo={W,H,rows,s,ref,count,size,end,left,right,top,bottom,x,y,dx,shift,macY,ma,sub,suffix,low,high,axis,px};
    back.hidden=end===count;hover();
  }
  function hover(){
    if(!geo)return;
    const {W,H,rows,s,ref,size,left,right,top,bottom,x,dx,shift,macY,ma,sub,suffix,high,low,axis,px}=geo;
    const cross=pointer&&pointer.x>=left-4&&pointer.x<=right&&pointer.y>=top-10&&pointer.y<=H-18;
    const i=cross?clamp(Math.round((pointer.x-left)/dx-shift),0,size-1):size-1;
    const k=rows[i],X=x(i),Y=cross?clamp(pointer.y,top,bottom):0;
    let html='',offset=left;
    const tag=(s,c)=>{
      const w=(s.replace(/[\u3400-\u9fff]/g,'zz').length*6.85)+12;
      if(offset+w<W+8){ html+=text(offset,17,s,c,'start',11.5,500);offset+=w }
    };
    const details=cfg.mode==='k'||cross;
    if(details&&W>=455){
      const c=col(k.c-k.o);
      for(const [t,n] of [['开',k.o],['高',k.h],['低',k.l],['收',k.c]])tag(t+' '+px(n),c);
    } else tag((cfg.mode==='k'?'收盘 ':'分时 ')+px(k.c),'var(--plot)');
    if(ma){
      if(k.ma5!=null)tag('MA5 '+px(k.ma5),'var(--amber)');
      if(k.ma20!=null)tag('MA20 '+px(k.ma20),'var(--violet)');
    }
    if(sub){
      const scale=10**s.dp,fmt=v=>(v/scale).toFixed(s.dp+1);
      offset=left;
      for(const [s,c] of [['MACD (12,26,9)','var(--quiet)'],['DIF '+fmt(k.diff),'var(--amber)'],['DEA '+fmt(k.dea),'var(--violet)'],['柱 '+fmt(k.hist),col(k.hist)]]){
        const w=s.length*6.55+15;
        if(offset+w<W)html+=text(offset,macY,s,c,'start',11);
        offset+=w;
      }
    }
    if(cross){
      html+=line(X,top,X,H-21,'#7994a9',1,'4 4')+badge(clamp(X-33,3,W-68),H-12,66,stamp(k.end),'#2e435a','#f7fbff');
      if(pointer.y<=bottom){
        const v=high-(Y-top)*(high-low)/axis;
        const at=geo.y(ref.c),tagY=geo.end===geo.count&&Math.abs(at-Y)<21?at+(at>top+24?-22:22):Y;
        html+=line(left,Y,right,Y,'#7994a9',1,'4 4')+badge(right+4,tagY,suffix-4,px(v),'#364d65','#fff');
      }
      html+=`<circle cx="${X}" cy="${geo.y(k.c)}" r="4" fill="var(--plot)" stroke="#fff" stroke-width="1.1"/>`;
      const bw=148,bx=X>W/2?left+5:right-bw-3,by=top+8;
      if(bottom-top>148&&W>320&&!drag){
        const list=[['开盘',px(k.o)],['最高',px(k.h)],['最低',px(k.l)],['收盘',px(k.c)],['区间涨跌',((k.c/s.prices[0]-1)*100).toFixed(2)+'%']];
        if(s.readings)list.push(['商品卖价',(s.readings[k.end].ask/100).toFixed(2)],['库存',s.readings[k.end].stock.toLocaleString('en-US')]);
        const rowsCount=Math.min(list.length,Math.floor((bottom-top-44)/18));
        html+=`<rect x="${bx}" y="${by}" width="${bw}" height="${32+rowsCount*18}" fill="#101c2bf5" stroke="#354861" rx="5"/>`;
        html+=text(bx+10,by+18,stamp(k.start)+(k.start===k.end?'':' – '+stamp(k.end)),'#eff8ff','start',12,600);
        list.slice(0,rowsCount).forEach(([t,v],i)=>{html+=text(bx+10,by+37+i*18,t,'#96acbf')+text(bx+bw-10,by+37+i*18,v,i===4?col(k.c-s.prices[0]):'#eff6ff','end')});
      }
    }
    cursor.innerHTML=html;
  }
  function zoom(dir,anchor=1){
    if(!geo)return;
    const {count,size,end}=geo;
    windowSize=clamp(Math.round(size*(dir>0?.74:1.35)),Math.min(count,12),count);
    const target=Math.round(end+(windowSize-size)*(1-anchor));
    stop=target>=count?0:Math.max(windowSize,target);
    draw();
  }
  function reset(){stop=windowSize=0;pointer=drag=null;draw()}
  const coords=e=>{const r=box.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top}};
  box.addEventListener('wheel',e=>{
    if(!geo||e.ctrlKey)return;e.preventDefault();
    pointer=coords(e);
    zoom(-e.deltaY,clamp((pointer.x-geo.left)/(geo.right-geo.left),0,1));
  },{passive:false});
  box.addEventListener('pointerdown',e=>{
    if(!geo||e.target.closest('button'))return;
    pointer=coords(e);drag={x:pointer.x,end:geo.end};box.setPointerCapture?.(e.pointerId);hover();
  });
  box.addEventListener('pointermove',e=>{
    pointer=coords(e);
    if(drag){
      const target=clamp(drag.end-Math.round((pointer.x-drag.x)/geo.dx),geo.size,geo.count);
      stop=target===geo.count?0:target;draw();
    }else hover();
  });
  box.addEventListener('pointerleave',()=>{if(!drag)pointer=null;hover()});
  box.addEventListener('pointerup',()=>{drag=null;hover()});
  box.addEventListener('pointercancel',()=>{drag=pointer=null;hover()});
  box.addEventListener('dblclick',reset);
  box.addEventListener('keydown',e=>{
    if(!geo||!['ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();
    const x=(pointer?.x??geo.x(geo.size-1))+(e.key==='ArrowLeft'?-geo.dx:geo.dx);
    pointer={x:clamp(x,geo.x(0),geo.x(geo.size-1)),y:(geo.top+geo.bottom)/2};hover();
  });
  if(window.ResizeObserver)new ResizeObserver(()=>{cancelAnimationFrame(resizing);resizing=requestAnimationFrame(()=>draw())}).observe(box);
  else window.addEventListener('resize',()=>draw());
  return {draw,zoom,reset};
}

'use strict';
const art = (() => {
 const paths={
  search:'M20 20l-4.5-4.5M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0Z',
  filter:'M3 7h4m4 0h10M3 17h10m4 0h4M11 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M17 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  down:'m6 9 6 6 6-6', forward:'m9 5 7 7-7 7', left:'m15 5-7 7 7 7',
  pause:'M8 5v14M16 5v14',play:'m7 4 12 8-12 8Z',step:'m5 5 10 7-10 7zM19 5v14',
  star:'M12 2.5 15 9l7 .9-5.2 4.9 1.4 7-6.2-3.6-6.2 3.6 1.4-7L2 9.9 9 9Z',
  plus:'M12 5v14M5 12h14',minus:'M5 12h14',x:'M5 5l14 14M5 19 19 5',
  settings:'m10 2-.7 2.45-2.1.95-2.35-1.05-2.1 3.7 1.95 1.78v4.35l-1.95 1.77 2.1 3.7 2.35-1.05 2.1.95L10 22h4l.7-2.45 2.1-.95 2.35 1.05 2.1-3.7-1.95-1.77V9.83l1.95-1.78-2.1-3.7-2.35 1.05-2.1-.95L14 2zM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',
  sort:'m8 10 4-4 4 4m0 4-4 4-4-4',asc:'m7 14 5-5 5 5',desc:'m7 10 5 5 5-5',
  trend:'M3 4v16h18M5.5 15.5l5-6 4.5 3.4 6-8',
  candle:'M7 2v5m0 9v5M4 7h6v9H4zM17 3v3m0 7v7m-3-14h6v7h-6z',
  expand:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',shrink:'M3 9h6V3m6 0v6h6m0 6h-6v6M9 21v-6H3',
  reset:'M4 5v6h6M4 11a8 8 0 1 1 1.3 6',info:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 11v5m0-9v.6',
  rise:'M5 17 18 4M7 4h11v11',fall:'M5 6l13 13M7 19h11V8',
  db:'M4 6c0-4 16-4 16 0s-16 4-16 0v12c0 4 16 4 16 0V6M4 12c0 4 16 4 16 0',
  layers:'m2 7 10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
  ok:'m4 13 5 5L20 6',warning:'M12 3 1.7 21h20.6zM12 10v4m0 3v.3',
  news:'M5 4h13v16H5zM8 8h7M8 12h7M8 16h4',bag:'M4 7h16v13H4zM8 7V4h8v3M4 12h16m-9 0v2h2v-2',
  clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l4 2',
  chart:'M3 19h18M6 15V9m6 6V4m6 11v-4'
 };
 const icon=(key,size=17,filled=false)=>`<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" stroke="currentColor" fill="${filled?'currentColor':'none'}" stroke-linecap="round" stroke-linejoin="round" stroke-width="${key==='pause'?3:1.8}"><path d="${paths[key]}"/></svg>`;
 const insignia=s=>{
   const hues={ARG:'#4bbaff',TEL:'#d5af5b',HOP:'#ed8369',PAR:'#b99bff',TER:'#acbaff',BOR:'#58dfcb',ZYA:'#f88876'};
   const c=hues[s.house?.[0]]||'#56c5fc';
   const path=s.kind==='stock'?'M4 24 20 7l16 17-8-3-8-7-8 7zM9 29l11-11 11 11-11-4zM17 30l3-2 3 2-3 4z':s.kind==='index'?'M9 31V20h5v11zm8 0V13h5v18zm8 0V7h5v24z':s.kind==='fx'?'M7 13h16V7l10 8-10 7v-5H7zM33 27H17v6L7 25l10-7v5h16z':'M20 6 34 14 20 22 6 14zm-14 12 12 7v10L6 28zm28 0-12 7v10l12-7z';
   return `<svg class="insignia" width="42" height="42" viewBox="0 0 40 40" aria-hidden="true" style="color:${c}"><circle cx="20" cy="20" r="19" fill="currentColor" fill-opacity=".10" stroke="currentColor" stroke-opacity=".3"/><path fill="currentColor" d="${path}"/></svg>`;
 };
 return {icon,insignia};
})();

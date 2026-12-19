export const defaultCase={label:'主星突袭',kind:'war',a:'TER',d:'ARG',third:'TEL',zone:'ARG-0',hq:'OWY-786',
  af:32,df:18,commit:19,al:3,dl:11,fl:7,length:9,result:'capture',cease:false,warning:false,
  delay:3,damage:86,supply:92,energy:56,labor:51,queue:22,divert:100,part:'hullparts',systemwide:true,
  background:'flat',seed:111};
export const cases={
  siege:defaultCase,
  border:{...defaultCase,label:'边境摩擦',a:'HOP',zone:'ARG-5',hq:'',af:16,commit:2,al:1,dl:0,fl:0,length:5,
    result:'repel',cease:true,warning:true,damage:0,supply:5,energy:0,labor:0,queue:3,divert:9,systemwide:false},
  upset:{...defaultCase,label:'以小胜大',warning:true,af:45,df:12,commit:22,al:17,dl:1,fl:1,result:'repel',cease:true,
    damage:22,supply:27,energy:7,labor:14,queue:18,divert:30,systemwide:false},
  xenon:{...defaultCase,label:'氙族入侵',a:'XEN',af:22,df:12,commit:18,al:3,dl:9,fl:14,result:'contest',damage:78,energy:75,supply:80},
  shipyard:{...defaultCase,label:'船厂抢料',kind:'shipyard',damage:0,queue:27,supply:92,energy:0,labor:0,divert:52},
  power:{...defaultCase,label:'能源危机',kind:'power',damage:0,queue:0,supply:95,energy:88,labor:8,divert:38,part:'energycells'},
  dump:{...defaultCase,label:'玩家倾销',kind:'dump',damage:0,queue:0,supply:100,energy:0,labor:0,divert:0},
  quiet:{...defaultCase,label:'无干预',kind:'quiet'}
};

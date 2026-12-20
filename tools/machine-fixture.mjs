// Test-only X4-shaped observations. No ship or station is created in a game.
// Only world properties change. All prices, trading and bulletins come from MD.
export function machineFixture(ctx) {
  const {world:u,ware:w,faction:{xenon:f}}=ctx;
  const home=u.sectors.find(a=>a.owner===f),base=u.sites.find(s=>s.originalproduct?.id==='energycells');
  for(const other of ctx.lookup.faction.list){
    if(other===f||!other.ishostileto)continue;
    other.ishostileto.xenon=f.ishostileto[other.id]=true;
    other.relationto.xenon=f.relationto[other.id]=-1;
  }
  function site(code,extra){
    const s={...base,trueowner:f,sector:home,id:code,idcode:code,name:code,workforce:{races:[],amount:0,capacity:0,optimal:0,bonus:0},
      isknown:false,hastradesubscription:false,originalproduct:null,productions:[],products:{list:[]},
      buyOffers:[],sellOffers:[],buyprice:{},sellprice:{},istraderestricted:{},resources:{list:[]},...extra};
    u.sites.push(s);
    return s;
  }
  const stations=Array.from({length:3},(_,i)=>site('XG-'+i,{
    originalproduct:w.energycells,products:{list:[w.energycells]},sellprice:{energycells:1511},istraderestricted:{energycells:false},
    cargo:{list:[w.energycells],energycells:{target:1000,count:700}},
    productions:[{...base.productions[0],products:{energycells:{exists:true},list:[w.energycells]},resources:{list:[]}}]
  }));
  const list=[w.energycells,w.ore,w.silicon];
  const yard=site('XY-0',{isshipyard:true,resources:{list},buildprocessors:[{},{},{},{}],builds:{inprogress:[],queued:[]},
    cargo:{list,energycells:{count:2010,target:3000},ore:{count:820,target:1000},silicon:{count:800,target:1000}}});
  u.yards.push(yard);
  const ships=Array.from({length:8},(_,i)=>({
    trueowner:f,id:'XF-'+i,primarypurpose:i<6?'mine':'fight',class:i<6?'m':'xl',fight:i>=6,
    isclass:{ship_m:i<6,ship_l:false,ship_xl:i>=6},sector:home,isoperational:true,value:90000000
  }));
  u.ships.push(...ships);
  u.machine={home,stations,yard,ships};
}

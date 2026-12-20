// A deterministic X4-shaped test world. The scenario sets only physical
// fields and emits MD events. Stock, index, currency and future prices,
// sessions, bands and halts are calculated by the actual exchange XML.
export function scenarioLab(createSandbox,b){
  const assert={
    ok(v,m){if(!v)throw Error(m||'条件不成立')},
    equal(a,c,m){if(a!==c)throw Error([m||'数值不符',a,c].join(' '))},
    notEqual(a,c){if(a===c)throw Error('数据缺失')}
  };
  const {makeWorld}=createSandbox(b.md,assert);
  const lookup=code=>b.countries.find(c=>c.code===code);
  const clamp=(n,a=0,z=1)=>Math.min(z,Math.max(a,n));
  const keys=(n,fn)=>Array.from({length:n},(_,i)=>fn(i));
  const terran=c=>['TER','PIO'].includes(c);
  const industryParts=c=>c==='XEN'?Object.keys(b.machineRecipe):terran(c)?['computronicsubstrate','metallicmicrolattice','siliconcarbide','energycells']:['hullparts','weaponcomponents','advancedelectronics','engineparts','energycells'];
  const owner=(c,ctx)=>ctx.faction[lookup(c)?.owner||'xenon'];
  const getGood=(ctx,id)=>ctx.ware[id]??={id,name:b.materials[id]?.name||id};
  const offer=(c,id,amount,price)=>({ware:getGood(c,id),amount:Math.max(0,Math.round(amount)),unitprice:Math.max(1,Math.round(price))});
  function addShip(c,code,idx,role='fight'){
    const size=role==='fight'?(idx%5===0?'xl':'l'):(idx%5===0?'l':'m');
    const f=owner(code,c),home=c.world.sectors.find(a=>a.owner===f)||c.world.sectors[0];
    const ship={id:code+'-'+role+'-'+idx,trueowner:f,primarypurpose:role,
      fight:role==='fight',class:size,isclass:{ship_m:size==='m',ship_l:size==='l',ship_xl:size==='xl'},
      value:({xl:3400,l:role==='fight'?960:330,m:87}[size])*1000000,
      isoperational:true,docked:false,sector:home,home,code};
    c.world.ships.push(ship);return ship;
  }
  function jobs(n,faction){return keys(Math.round(n),()=>({isshipbuild:true,iscancelled:false,faction}))}
  function prep(c,config){
    const {world:u}=c;
    // The adapter already feeds all data at the chosen public clock. Avoid
    // applying the in-game sensor delay a second time.
    c.Exchange.$NewsLag=0;
    u.byID=new Map(u.sites.map(s=>[s.idcode,s]));
    u.zones={};u.sectors=[];u.fleets={};u.freight={};u.yard={};u.ports={};
    c.faction.xenon.name='XEN 氙族';
    for(const info of b.countries){
      const f=c.faction[info.owner];f.name=info.name;
      for(const z of info.zones){
        const zone={...z,owner:z.home?f:null,iscontestedby:{xenon:false},iscontested:false};
        u.zones[z.id]=zone;u.sectors.push(zone);
      }
    }
    for(const [id,w] of Object.entries(b.materials))getGood(c,id).name=w.name;
    // The price series and quantities are recorded group totals. Split the
    // totals deterministically, preserving the exact sum across real IDs.
    for(const f of b.tape.firms){
      const g=c.ware[f.product],inputs=Object.keys(f.inputs).map(id=>getGood(c,id));
      let offset=0;
      f.layout.forEach(({code,zone,modules},i)=>{
        const s=u.byID.get(code);s.firm=f;s.cc=f.cc;s.sector=u.zones[zone];s.siteIndex=i;
        s.name=f.cc+' '+f.good+'工厂';s.isHQ=!i;
        s.productions=keys(modules,()=>{
          const n=offset++;
          const prod=n<f.stats.operating,wait=!prod&&n<f.stats.operating+f.stats.waiting;
          return {isproducing:prod,normal:prod,iswaitingforresources:wait,normalWait:wait,
            products:{list:[g],[g.id]:{exists:true}},resources:{list:inputs},ispaused:false,iswaitingforstorage:false};
        });
        s.resources={list:inputs};s.workforce=f.cc==='XEN'?{races:[],amount:0,capacity:0,optimal:0,bonus:0}:{races:[],amount:modules*104,capacity:modules*135,optimal:modules*120,bonus:.13};
        s.sellprice={};s.buyprice={};s.cargo={list:[g,...inputs]};
        s.goal=Math.max(120,Math.round(f.minutes[0][1]*1.67/f.sites.length));
        s.cargo[g.id]={count:0,target:s.goal};
        for(const w of inputs)s.cargo[w.id]={count:0,target:Math.max(40,f.inputs[w.id]*modules*8)};
        s.istraderestricted={[g.id]:false};
      });
    }
    const template=u.sites[0];
    for(const info of b.countries){
      const code=info.code,f=c.faction[info.owner];
      if(code!=='XEN'){
        f.relationto.xenon=-1;f.ishostileto.xenon=true;c.faction.xenon.ishostileto[f.id]=true;
        c.faction.xenon.relationto[f.id]=-1;
      }
      const base={...template,trueowner:f,cc:code,sector:u.zones[code+'-0'],originalproduct:null,isHQ:false,firm:null,
        productions:[],products:{list:[]},resources:{list:[]},tradewares:{list:[]},buyprice:{},sellprice:{},cargo:{list:[]},buyOffers:[],sellOffers:[],istraderestricted:{}};
      const port={...base,istradestation:true,id:code+'-P',idcode:code+'-P',name:'模拟贸易站'};
      if(code!=='XEN'){u.ports[code]=port;u.sites.push(port)}
      if(!['SCA','HAT'].includes(code)){
        const list=industryParts(code).map(id=>getGood(c,id));
        const yard={...base,isshipyard:true,id:code+'-Y',idcode:code+'-Y',name:code+' 模拟综合船厂',
          buildprocessors:keys(Math.max(4,info.building+4),()=>({})),builds:{inprogress:jobs(info.building,f),queued:jobs(info.queued,f)},
          resources:{list},cargo:{list},workforce:{races:[],amount:1620,capacity:2200,optimal:2000,bonus:.12}};
        if(code==='XEN')yard.workforce={races:[],amount:0,capacity:0,optimal:0,bonus:0};
        for(const w of list)yard.cargo[w.id]={target:code==='XEN'?b.machineRecipe[w.id]*12:w.id==='energycells'?40000:12000,count:0};
        u.yard[code]=yard;u.yards.push(yard);u.sites.push(yard);
      }
      const n=code===config.a?config.af:code===config.d?config.df:Math.max(4,Math.round(info.stations*.16));
      u.fleets[code]=keys(n,i=>addShip(c,code,i));
      u.freight[code]=keys(Math.max(20,Math.ceil(info.stations/3)),i=>addShip(c,code,i,i%3===0?'mine':'trade'));
    }
    u.factories=u.sites.filter(s=>s.originalproduct);
    u.casualties={att:0,def:0,freight:0};
    u.vessels={};u.events=[];
    for(const s of u.sites)u.byID.set(s.idcode,s);
    condition(c,config,-8,-1000,false);
  }
  function lose(c,ships,n){
    let lost=0;
    for(const s of ships){
      if(lost>=n)break;
      if(!s.isoperational)continue;
      c.runCue('HullLoss',{object:s,param2:'lowattentionattack'});
      s.isoperational=false;
      lost++;
    }
    return lost;
  }
  function recorded(f,t,mode){
    // The no-war control shares every background observation. Freeze when
    // the 9A history ends. No random future candles or independent drift.
    return f.minutes[mode==='tape'?clamp(t+7,0,f.minutes.length-1):f.minutes.length-1];
  }
  function deliver(c,station,id,n,buy){
    if(!n)return;
    const carrier={id:'supply-'+station.cc,trueowner:station.trueowner};
    const qty=Math.round(n),unitprice=station.buyprice[id]||station.sellprice[id]||b.firstPrice[id]||1200;
    const order={ware:c.ware[id],unitprice,transferredamount:qty,buyer:buy?station:carrier,seller:buy?carrier:station};
    c.runCue('Delivery',{param:order,param2:order});
  }

  // t is the visible clock, k the age of the latest publicly received
  // shock. A private scout report is intentionally not passed into pricing.
  function condition(w,c,t,k,live){
    const u=w.world,A=owner(c.a,w),D=owner(c.d,w),z=u.zones[c.zone];
    const isWar=c.kind==='war'&&live,engaged=isWar&&k>=0,done=engaged&&k>=c.length;
    const over=done&&c.cease,war=engaged&&!over,entry=engaged&&k>=1;
    const act=live&&k>=0,st=clamp((k+1)/6);
    const shock=act?Math.min(1,(k+1)*.16)*clamp(1-(k-c.length-1)*.030):0;
    const retreat=done&&c.result!=='capture',capture=done&&c.result==='capture';
    const siege=entry&&!retreat&&!done;
    const inbound=Math.min(c.af,c.commit),fired=isWar&&k>=2;
    const frac=entry?clamp(k/Math.max(2,c.length)):0;
    const machines=c.a==='XEN'||c.d==='XEN';
    const firstWave=isWar&&k<0&&k>=-6&&c.warning&&!machines;
    if(isWar&&!machines){
      D.relationto[A.id]=A.relationto[D.id]=war?-1:firstWave?-.18:0;
      D.ishostileto[A.id]=A.ishostileto[D.id]=war;
    }
    if(entry){
      const casualty=u.casualties;
      casualty.att+=lose(w,u.fleets[c.a],Math.round(c.al*frac)-casualty.att);
      casualty.def+=lose(w,u.fleets[c.d],Math.round(c.dl*frac)-casualty.def);
      casualty.freight+=lose(w,u.freight[c.d],Math.round(c.fl*frac)-casualty.freight);
    }
    u.fleets[c.a].forEach((s,i)=>{s.sector=i<inbound&&(siege||firstWave||capture)?z:s.home});
    z.iscontested=Boolean(siege||done&&c.result==='contest'&&!over);
    z.iscontestedby.xenon=z.iscontested&&c.a==='XEN';
    if(capture)z.owner=A;
    const areaDamage=fired?clamp((k-1)/4)*clamp(1-Math.max(0,k-c.length)*.022):0;
    const shortage=c.supply/100*shock, energy=c.energy/100*shock;
    const workforce=c.labor/100*shock, priceImpulse=c.divert/100*shock;
    const hasScope=(s)=>s.cc===c.d&&(c.systemwide||s.sector.id===z.id);
    const part=c.part;
    const sameRecipe=(id)=>Object.hasOwn(b.materials,id);
    const directBuyers=new Set(b.tape.firms.filter(f=>f.cc===c.d&&Object.hasOwn(f.inputs,part)).map(f=>f.product));
    const lagged=k>=2?shortage:0;
    for(const s of u.factories){
      const f=s.firm,id=f.product,home=s.cc===c.d,at=hasScope(s),hit=at&&s.idcode===c.hq;
      const local=home&&s.sector.id===z.id;
      const focus=id===part,inputs=f.inputs,electric=Object.hasOwn(inputs,'energycells');
      const isSupply=directBuyers.has(id);
      const warMaterial=industryParts(s.cc).includes(id);
      const alternative=s.cc===c.third&&(focus||warMaterial&&isWar&&industryParts(c.d).includes(id));
      const imported=alternative?priceImpulse:0;
      const stopped=at&&isWar&&c.systemwide?shortage:0;
      const blockade=at&&isWar?shortage*(c.systemwide?1:.66):0;
      const power=home&&electric?energy:0;
      const buySide=c.kind!=='dump'&&home&&isSupply?lagged:0;
      const dumping=c.kind==='dump'&&home&&focus?shortage:0;
      const orders=act&&warMaterial&&(isWar&&(s.cc===c.a||home)||c.kind==='shipyard'&&home)?(c.queue/24)*shock:0;
      const squeeze=home&&c.kind==='power'&&focus?shortage:0;
      const [ask,total]=recorded(f,t,c.background),avg=total/f.sites.length,base=Math.floor(avg)+Number(s.siteIndex<total%f.sites.length);
      const sell=clamp(1+imported*.46+orders*.095+squeeze*.35+(id==='energycells'&&home?.37*energy:0)-.41*blockade-.36*dumping-.26*buySide-.13*power,.42,1.62);
      const pile=clamp(1+.47*blockade+.78*dumping+.20*buySide+.08*power-.27*imported-.12*orders-.30*squeeze-(id==='energycells'&&home?.26*energy:0),.30,1.95);
      const price=s.sellprice[id]=Math.max(25,Math.round(ask*sell));
      const row=s.cargo[id];row.count=Math.max(0,Math.round(base*pile));
      s.sellOffers=row.count?[offer(w,id,row.count*(1-.17-.54*blockade),price)]:[];
      s.hullpercentage=100-(hit?Math.min(98,c.damage)*areaDamage:local&&isWar&&c.hq?areaDamage*c.damage*.20:0);
      if(hit&&fired&&k<c.length&&c.damage>0)s.lastattacktime=w.player.age;
      s.istraderestricted[id]=blockade>.44;
      s.buyOffers=[];s.buyprice={};
      for(const [material,qty] of Object.entries(inputs)){
        if(!sameRecipe(material))throw Error('缺少配方 '+material);
        const key=material==='energycells'?power:material===part&&home&&c.kind!=='dump'?lagged:0;
        const item=s.cargo[material],demand=Math.max(key,.6*blockade);
        const bid=s.buyprice[material]=Math.round((b.firstPrice[material]||1600)*(1+.47*demand));
        item.count=Math.max(0,Math.round(item.target*(.73-.705*demand)));
        s.buyOffers.push(offer(w,material,Math.max(0,item.target-item.count)*.85,bid));
      }
      const hitPressure=hit?Math.min(1,areaDamage*c.damage/76):0;
      const lack=Math.max(at?workforce:0,stopped,blockade,buySide,power,hitPressure);
      const m=s.productions.length;
      const staffed=s.cc==='XEN'?0:Math.round(m*104*(1-(at?workforce:0)));
      s.workforce.amount=staffed;s.workforce.bonus=.13*staffed/(m*104);
      s.productions.forEach((module,j)=>{
        const insufficient=lack>(j+.48)/m;
        module.isproducing=module.normal&&!insufficient;
        module.ispaused=insufficient&&hitPressure>.6;
        module.iswaitingforstorage=insufficient&&!module.ispaused&&blockade>.62;
        module.iswaitingforresources=module.normalWait||insufficient&&!module.ispaused&&!module.iswaitingforstorage;
      });
      if(live&&imported>0)deliver(w,s,id,Math.ceil(avg*imported*.025),false);
      if(live&&dumping>0)deliver(w,s,id,Math.ceil(avg*dumping*.09),true);
    }
    for(const s of u.yards){
      const info=lookup(s.cc),local=s.cc===c.d,hit=s.sector===z&&local;
      const ordersHere=(isWar&&(local||s.cc===c.a))||c.kind==='shipyard'&&local;
      const back=act&&ordersHere?Math.round(c.queue*st*clamp(1-Math.max(0,k-c.length)*.10)):0;
      const hurt=hit&&c.hq?areaDamage*c.damage*.72:0;
      s.hullpercentage=100-hurt;
      const jobsNow=Math.max(0,Math.round((info.building+Math.min(4,back))*(1-hurt*.01)));
      s.builds={inprogress:jobs(jobsNow,s.trueowner),queued:jobs(back+info.queued,s.trueowner)};
      s.buyOffers=[];
      for(const mat of s.resources.list){
        const id=mat.id,row=s.cargo[id];
        const drain=Math.max(ordersHere&&act?.76*clamp(back/16):0,local&&id===part&&c.kind!=='dump'?shortage:0,local&&id==='energycells'?energy:0);
        row.count=Math.round(row.target*(.81-.76*drain));
        s.buyprice[id]=Math.round((b.firstPrice[id]||1600)*(1+.41*drain));
        s.buyOffers.push(offer(w,id,(row.target-row.count)*.88,s.buyprice[id]));
        if(act&&back>0&&drain<.82)deliver(w,s,id,Math.round(row.target*.024*st),true);
      }
      if(act&&back>0&&k>0&&k%4===0&&hurt<45&&jobsNow>=2){
        const ship=addShip(w,s.cc,100+k,'fight');
        w.runCue('Commission',{object:s,param3:{buildobject:ship,isshipbuild:true,iscancelled:false}});
      }
    }
  }

  function station(w,s){
    const sales=w.x.$PreviousFlow[s.id]?.$entries||{};
    const bids=new Map(s.buyOffers.map(q=>[q.ware.id,q])), asks=new Map(s.sellOffers.map(q=>[q.ware.id,q]));
    return {
      cc:s.cc,code:s.idcode,area:s.sector.name,owner:s.sector.owner?.name||'中立星区',
      hp:Math.round(s.hullpercentage),staff:s.workforce.amount,beds:s.workforce.capacity,ideal:s.workforce.optimal,
      bonus:s.workforce.bonus,running:s.productions.filter(m=>m.isproducing).length,capacity:s.productions.length,
      busy:s.builds?.inprogress?.length,queue:s.builds?.queued?.length,
      lines:s.cargo.list.map(({id})=>[id,s.cargo[id].count,s.cargo[id].target,bids.get(id)?.amount||0,bids.get(id)?.unitprice||0,
        asks.get(id)?.amount||0,asks.get(id)?.unitprice||0,sales[id]?.$bought||0,sales[id]?.$sold||0])
    };
  }
  function snapshot(w,base,t,c){
    const x=w.x,areas={},regs=x.$Regions.map((r,i)=>{
      const rr=base.x.$Regions[i],rivals=r.$rivals.map(id=>x.$Regions[id-1].$info.$code);
      const data={cc:r.$info.$code,nation:r.$info.$title,open:r.$open&&r.$halt<=x.$Minute,
        halt:Math.max(0,r.$halt-x.$Minute),scheduled:r.$scheduled,capital:r.$cap,
        index:r.$indexid,currency:r.$currency,pressure:r.$panic,alert:r.$alert,prior:r.$priorAlert,
        surprise:r.$surprise,weight:r.$intensity,heat:r.$heat,visible:r.$exposed,shipCount:r.$shipCount,
        land:r.$land,workers:r.$staff,ideal:r.$ideal,running:r.$working,capacity:r.$capacity,
        fires:r.$fire,plants:r.$plants,navy:r.$warLost,transport:r.$tradeLost,made:r.$deliveries,
        loss:r.$killedValue/100,built:r.$builtValue/100,replacement:r.$replacement,burn:r.$burn,foreign:r.$flow,
        yardHp:r.$health,supply:r.$buffer,shortage:r.$shortage,building:r.$building,queued:r.$queued,fx:r.$fxnote,
        rivals,breadth:r.$breadth,baseWorkers:rr.$staff,baseRunning:rr.$working,baseLand:rr.$land};
      return data;
    });
    for(const s of [...w.world.factories,...w.world.yards])areas[s.idcode]=station(w,s);
    const prices=w.book().map((p,i)=>{
      const q=base.book()[i],cc=regs[(p.$venue||p.$country)-1]?.cc||'XSE',v=p.$valuation;
      const rec={id:p.$id,code:p.$code,origin:p.$origCode||p.$code,name:p.$name,cc,
        type:p.$kind,px:p.$price,base:q.$price,ref:p.$ref||null,change:p.$delta,ref0:q.$ref||null,band:p.$band||0,active:p.$active,
        quoteCC:p.$id>=15&&p.$id<=17?regs[x.$QuoteFX[p.$id-15]-1].cc:null,
        valid:p.$valid,why:p.$why,group:p.$sector,product:p.$ware?.id};
      if(p.$kind===1)Object.assign(rec,{
        hq:p.$hq?.idcode,sites:p.$sites.map(s=>s.idcode),host:p.$hostName,owner:p.$ownerName,
        network:p.$network,analogy:p.$meta?.$analogy,details:p.$details,inputs:p.$inputKeys,
        where:p.$hq?.sector?.name,shares:p.$shares,firm:p.$meta?.$name,stress:p.$stress,
        working:p.$running,capacity:p.$modules,gap:p.$blocked,listed:regs[p.$country-1].cc,
        next:regs[p.$proposed-1]?.cc,stable:p.$stable,contested:p.$contested,transfer:p.$transfer,
        stock:p.$stock,ask:p.$ask/Math.max(1,p.$lastN),staff:p.$staff,ratio:p.$ratio,measured:p.$measured,ideal:p.$ideal,
        materials:p.$materials,clients:p.$clients,pressure:p.$drivers,raw:p.$raw,lower:p.$bottom,upper:p.$ceiling,
        ma5:p.$ma5,ma20:p.$ma20,delivery:p.$sold,seen:p.$exposure,yard:p.$yardInput,
        earnings:v?{v:v.$fair,expect:v.$target,premium:v.$premium,bp:v.$pulse,depth:v.$depth,value:v.$value,
          trend:v.$trend,maker:v.$maker,normal:v.$normal,turn:v.$turn,load:v.$load}:null
      });
      return rec;
    });
    const history=x.$History.filter(z=>z.$minute===x.$Minute).map(z=>({category:z.$category,body:z.$text,asset:z.$id}));
    const war=c.kind==='war',sourceAge=war?Math.min(c.length,Math.max(0,t)):0,dayShare=sourceAge/c.length;
    // The private desk sees only what has happened so far, never the hidden future.
    const intel={
      a:Math.round(c.al*dayShare),d:Math.round(c.dl*dayShare),f:Math.round(c.fl*dayShare),
      hp:!war||!c.hq?100:Math.round(100-Math.min(c.damage,98)*clamp((t-1)/4)*clamp(1-Math.max(0,t-c.length)*.022)),
      occupied:war&&c.result==='capture'&&t>=c.length
    };
    return {t,minute:x.$Minute,intel,history,areas,prices,regs,casualties:{...w.world.casualties},
      zone:w.world.zones[c.zone].owner?.name||'中立星区',contest:w.world.zones[c.zone].iscontested};
  }
  function schedule(c){
    const countries=[lookup(c.d),lookup(c.a),lookup(c.third)],score=m=>countries.reduce((n,f,i)=>{
      if(!f)return n;
      const offset=(m+60-f.shift)%60;
      return n+[6,2,2][i]*keys(18,k=>Number((offset+k)%60<45)).reduce((x,y)=>x+y,0);
    },0);
    return keys(60,i=>i+9).sort((x,y)=>score(y)-score(x))[0];
  }
  function run(config,emit,to=26){
    const c={...config},start=schedule(c);
    assert.ok(lookup(c.d)&&lookup(c.third)&&lookup(c.d).zones.some(v=>v.id===c.zone),'星区无效');
    assert.equal(new Set([c.a,c.d,c.third]).size,3,'参战方和转单方不可重合');
    c.al=Math.min(c.af,c.commit,c.al);c.dl=Math.min(c.df,c.dl);c.fl=Math.min(c.fl,20);
    const build=()=>{
      const w=makeWorld(b.tape,false,c.seed,ctx=>prep(ctx,c));
      w.cmd('leave');w.player.age+=(start-8)*60;
      return w;
    };
    const w=build(),base=build();
    for(let t=-7;t<=to;t++){
      const k=t-c.delay;
      condition(base,c,t,k,false);
      condition(w,c,t,k,c.kind!=='quiet');
      w.step();base.step();
      emit(snapshot(w,base,t,c));
    }
  }
  // Replay a separate account on the published quotes. This deliberately
  // exposes a strict subset of Input, with no wallet or world actions.
  function practice(config,frames,orders){
    const allowed=new Set(['buy','long','short','close','increase','reduce','fund','guard','bid','ask','limitlong','limitshort','cancel','autofund','stopfund','atexit','noexit']);
    const w=makeWorld(b.tape,false,config.seed,ctx=>prep(ctx,config));
    w.cmd('leave');
    const x=w.x,states=[];
    // The separate practice sandbox has no wallet or transfer action. Its
    // advertised demo budget is local to this replay, never to a game save.
    x.$Cash=10000000;
    x.$Access.$tier=5;x.$Access.$xp=2160;w.runCue('LeverageAccess'); // Practice-only 100x sandbox.
    assert.ok(orders.length<=150,'本次推演最多保存 150 条操作');
    for(const frame of frames){
      const prices=frame.prices,ordersNow=orders.filter(o=>o.t===frame.t);
      assert.equal(prices.length,w.book().length,'标的数量变化');
      x.$Minute=frame.minute;x.$Open=frame.minute%60<45;
      w.player.age=x.$Epoch+60*x.$Minute;
      for(const p of prices){
        const row=w.book()[p.id-1];assert.equal(row.$kind,p.type,'品种不匹配');
        Object.assign(row,{$price:p.px,$name:p.name,$code:p.code,$active:p.active,$band:p.band,
          $valid:p.valid,$delta:p.change,$ref:p.ref,$ok:p.valid});
        if(p.type===1){
          row.$venue=frame.regs.findIndex(r=>r.cc===p.cc)+1;
          row.$bottom=p.lower;row.$ceiling=p.upper;
        }
      }
      for(const [i,r] of frame.regs.entries())Object.assign(x.$Regions[i],{$open:r.open,$halt:r.halt?x.$Minute+r.halt:-1});
      let last='',ok=false;
      const before=x.$Fills.at(-1);
      w.runCue('SettlePortfolio');
      if(before!==x.$Fills.at(-1))last=x.$Fills.at(-1).$text;
      for(const order of ordersNow){
        const {op,id,qty=1,lev=2,ticket=0,amount=0,limit=0,trigger=0,autocap=0}=order;
        assert.ok(allowed.has(op)&&Number.isInteger(id)&&prices[id-1],'试单类型或标的不合法');
        const previous=x.$Fills.at(-1);
        w.cmd('open');w.cmd('select',id);
        const args={$qty:qty,$lev:lev,$ticket:ticket,$trigger:trigger,$limit:limit,$autocap:autocap};
        if(op==='fund')args.$amount=amount;
        w.request(op,args);
        if(x.$Pending===op)w.request('confirm');
        ok=previous!==x.$Fills.at(-1)||op==='guard'&&x.$Positions.some(p=>p.$ticket===ticket);
        last=x.$Message;
        w.cmd('leave');
      }
      assert.ok(w.world.transfers.length===0,'游戏钱包不可用');
      assert.equal(x.$NAV,x.$Cash+x.$Invested+x.$Float+x.$Frozen+x.$Reserved,'净值核对');
      states.push({t:frame.t,cash:x.$Cash,nav:x.$NAV,open:x.$Invested,float:x.$Float,
        frozen:x.$Frozen,credit:x.$Bank.$limit,grade:x.$Bank.$grade,queued:w.book().filter(p=>p.$order).map(p=>({id:p.$id,when:p.$trigger,px:p.$limit,qty:p.$size,lev:p.$orderlev,cap:p.$ordercap,dir:p.$order})),
        positions:x.$Positions.map(p=>({...p})),fills:x.$Fills.slice(-18).map(f=>({...f,t:frame.t-(x.$Minute-f.$minute)})),
        last,ok});
    }
    return states;
  }
  return {run,practice};
}

'use strict';
// A cross-sectional research screen. Outputs are sensitivities, not reported stock returns.
const Universe=(()=>{
  const houses={
    argon:['ARG','Argon 联邦','星环','主星系联交所','道·琼星工业指'],
    teladi:['TEL','Teladi 公司','泰会赚','大交易所·利润板','泰会赚商业指'],
    paranid:['PAR','Paranid 神界','三眼','三圣殿交易所','三位一体产业指'],
    antigone:['ANT','安提戈涅共和国','安泰','共和复兴板','百废待兴建设指'],
    boron:['BOR','Boron 女王国','潮汐','王国深蓝板','浮力蓝筹指'],
    freesplit:['FRF','自由部族联盟','自由锻炉','自由部族联市','自由船材指'],
    holyorder:['HOP','教皇圣教团','圣谕','圣教公议所','圣谕重工指'],
    loanshark:['VIG','活力辛迪加','有借有还','辛迪加场外市场','补给篮子'],
    pioneers:['PIO','赛格瑞斯先驱者','先驱','先驱科技板','先驱创新指'],
    scaleplate:['SCA','鳞片公约组织','鳞里街坊','灰色场外市场','地下行情观察'],
    split:['ZYA','扎亚斯氏族','氏族尖牙','氏族军工板','尖牙军工指'],
    terran:['TER','Terran 保护国','地月','地球联合交易所','纳硅达克科技指'],
    hatikvah:['HAT','希望之歌自由联盟','希望之歌','自由港小盘板','自由港报价']
  };
  const goods={
    舰船制造:{hullparts:'船体部件',engineparts:'引擎部件',antimatterconverters:'反物质转换器'},
    军工防务:{missilecomponents:'导弹部件',turretcomponents:'炮塔部件',weaponcomponents:'武器部件',dronecomponents:'无人机组件'},
    工业材料:{advancedcomposites:'先进复合材料',graphene:'石墨烯',refinedmetals:'精炼金属',teladianium:'T 材料',plasmaconductors:'等离子导体',superfluidcoolant:'超流体冷却剂',metallicmicrolattice:'金属微晶',siliconcarbide:'碳化硅'},
    电子科技:{advancedelectronics:'先进电子设备',computronicsubstrate:'电子基质',microchips:'微芯片',quantumtubes:'量子管',scanningarrays:'扫描阵列',siliconwafers:'硅晶片',smartchips:'智能芯片'},
    星区建设:{claytronics:'电子黏土'},
    公共事业:{energycells:'能量电池',water:'水'},
    医疗民生:{medicalsupplies:'医疗物资',foodrations:'食品配给',terranmre:'Terran 即食餐',proteinpaste:'蛋白糊',nostropoil:'滋养油'},
    农业食品:{majasnails:'艳耀蜗牛',meat:'食用肉',scruffinfruits:'颈鳍果',sojabeans:'白豆',sojahusk:'白豆荚',spices:'香料',sunriseflowers:'日出花',swampplant:'沼泽植物',wheat:'小麦'},
    特殊消费:{majadust:'艳耀星尘',spacefuel:'太空燃料',spaceweed:'太空烟草'}
  };
  const names=Object.assign({ore:'金属矿石',silicon:'硅',methane:'甲烷',hydrogen:'氢',ice:'冰',scrapmetal:'废金属',helium:'氦',antimattercells:'反物质单元',fieldcoils:'励磁线圈'},...Object.values(goods));
  const titles={'argon/energycells':'曙光电池','argon/hullparts':'星环船材','argon/medicalsupplies':'银湾医疗','argon/microchips':'晨星微芯片',
    'teladi/hullparts':'泰会赚船材','teladi/energycells':'利滚利电池','teladi/medicalsupplies':'保命药业',
    'paranid/hullparts':'三眼船材','paranid/energycells':'圣光电池','paranid/medicalsupplies':'三心医疗'};
  const bias={
    // war procurement, construction, cross-border trade, energy costs, local disruptions
    舰船制造:[1.45,1.1,.55,.7,1.4],军工防务:[1.85,.25,.50,.7,1.35],工业材料:[.75,1.15,.7,.85,1.1],
    电子科技:[.60,.95,1.25,.8,1.40],星区建设:[.15,1.85,.6,.80,1.15],公共事业:[.20,.85,.30,.35,.75],
    医疗民生:[.15,.35,.65,.40,.90],农业食品:[.02,.28,.90,.5,.95],特殊消费:[-.20,.10,1.4,.35,1.25]
  };
  const scenario={
    '边境冲突':[80,-15,-35,20,0,0],
    'Xenon 压境':[80,-15,-35,20,70,0],
    '军舰扩产':[90,0,0,0,0,0],
    '战后重建':[-40,90,45,10,0,0],
    '恢复通商':[-15,20,95,-10,0,0],
    '能源短缺':[0,0,0,95,0,0],
    '本地增供':[0,0,0,0,0,60],
    '清空假设':[0,0,0,0,0,0]
  };
  const prompts=['造舰与军需','扩建与重建','跨境贸易','电池价格','前线风险','玩家同业增供'];
  function recipe(catalog,id,owner){
    const options=catalog.filter(x=>x.id===id);
    const region=owner==='holyorder'?'paranid':owner;
    return options.find(r=>r.method===region)||options.find(r=>r.method==='default')||options[0];
  }
  function firms(world,catalog){
    const universe=[...new Set(catalog.map(p=>p.id))];
    const codes=Object.keys(goods).flatMap(k=>Object.keys(goods[k])).sort();
    return world.listings.map(site=>{
      const {owner,product}=site,house=houses[owner],industry=Object.keys(goods).find(f=>product in goods[f]);
      const title=titles[owner+'/'+product]||house[2]+names[product];
      const code=house[0]+'-'+String(codes.indexOf(product)+1).padStart(2,'0');
      const production=recipe(catalog,product,owner);
      const out=universe.filter(v=>v!==product&&names[v]&&recipe(catalog,v,owner)?.inputs[product]).map(v=>names[v]);
      const ship=catalog.find(x=>x.isShip&&x.owners.includes(owner));
      const direct=!!ship?.inputs[product];
      const beta=[...bias[industry]];
      if(direct)beta[0]+=.35;
      if(product==='energycells')beta[3]=-1.25;
      if(product==='medicalsupplies')beta[0]+=.15;
      const w=world.listings.filter(x=>x.owner===owner).reduce((a,x)=>a+x.n,0);
      return {...site,code,title,house,industry,production,out,ship:direct?ship:null,beta,weight:site.n/w};
    });
  }
  function stress(f,signals,front=false,hq=false,competitor=front){
    const op=f.operating/Math.max(1,f.modules);
    const [mil,build,trade,power,local]=f.beta;
    const [war,construction,commerce,electricity,risk,supply]=signals.map(n=>n/100);
    // A front may affect a region. HQ damage and added supply refer to the selected issuer.
    const losses=front?risk:0;
    const usable=op*(1-.75*losses)*(hq ? .1 : 1);
    const take=v=>v>0?v*usable:v;
    const parts=[take(war*mil),take(construction*build),take(commerce*trade),take(-electricity*power),-losses*local,-(competitor?supply:0)*1.6,hq?-2:0];
    const raw=parts.reduce((a,v)=>a+v,0);
    return {op,parts,raw,value:Math.max(-3,Math.min(hq?0:3,raw))};
  }
  function regions(all,defaults,activity){
    return Object.entries(houses).map(([id,house])=>{
      const members=all.filter(f=>f.owner===id);
      const plants=members.reduce((sum,f)=>sum+f.n,0);
      const breadth=new Set(members.map(f=>f.industry)).size;
      const weights={};
      for(const f of members)weights[f.industry]=(weights[f.industry]||0)+f.n;
      const [top,n]=Object.entries(weights).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0],'zh-CN'))[0];
      const avg=fn=>members.reduce((sum,f)=>sum+f.weight*fn(f),0);
      const sensitivity=[0,1,2].map(k=>avg(f=>stress(f,prompts.map((_,j)=>k===j?100:0)).value));
      return {id,house,members,plants,breadth,top,sectorShare:n/plants,sensitivity,
        cfg:defaults.find(o=>o.id===id),live:activity.byFaction.find(o=>o.id===id)};
    });
  }
  return {houses,goods,names,bias,scenario,prompts,recipe,firms,stress,regions};
})();
if(typeof module!=='undefined')module.exports=Universe;

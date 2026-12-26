// Same interpreter for the game-script fixture suite and the offline scenario lab.
// No dynamic code generation. Unrecognised MD actions and invalid operations fail closed.
// Native object identities, event delivery, timing and callbacks remain fixture inputs.
export function createSandbox(xml,assert,{zeroEqualsNull=false}={}) {
const source=xml.replace(/<!--[\s\S]*?-->/g,'');
const root={kids:[]},stack=[root],blocks={};
for(const [,end,tag,attrs,close] of source.matchAll(/<(\/?)(\w+)\b([^>]*?)(\/?)>/g)){
  if(end){assert.equal(stack.pop().tag,tag);continue}
  const props=Object.fromEntries(Array.from(attrs.matchAll(/([\w:]+)="([^"]*)"/g),x=>[x[1],x[2].replaceAll('&lt;','<').replaceAll('&amp;','&')]));
  const node={tag,...props,kids:[]};
  stack.at(-1).kids.push(node);
  if(tag==='library'||tag==='cue')blocks[node.name]=node;
  if(!close)stack.push(node);
}
assert.equal(stack.length,1);
const trees=Object.fromEntries(Object.entries(blocks).map(([id,b])=>[id,b.kids.find(n=>n.tag==='actions').kids]));
const cache=new Map();
const ops={or:1,and:2,'==':3,'!=':3,lt:3,gt:3,ge:3,le:3,'+':4,'-':4,'*':5,'/':5,'%':5};
// Reproduce X4's observed zero/missing comparison separately from the
// stricter replay model. In both modes a member-presence test is unambiguous.
const same=(a,b)=>a===b||(zeroEqualsNull&&((a===null&&b===0)||(a===0&&b===null)));
const binary={'==':same,'!=':(a,b)=>!same(a,b),lt:(a,b)=>a<b,gt:(a,b)=>a>b,ge:(a,b)=>a>=b,le:(a,b)=>a<=b,
  '+':(a,b)=>a+b,'-':(a,b)=>a-b,'*':(a,b)=>a*b,'/':(a,b)=>a/b,'%':(a,b)=>a%b};
const constant=v=>()=>v;
function keyOf(o,k){return Array.isArray(o)&&typeof k==='number'?k-1:typeof k==='object'&&k?k.id:k}
function get(o,k,optional=false){
  if(k==='indexof'&&Array.isArray(o))return {indexOfValue:o};
  if(o?.indexOfValue)return o.indexOfValue.indexOf(k)+1;
  if(k==='count'&&Array.isArray(o))return o.length;
  if(k==='max'&&Array.isArray(o))return Math.max(...o);
  if(k==='min'&&Array.isArray(o))return Math.min(...o);
  if(k==='formatted'&&typeof o==='number')return {'%cs':(o/100).toFixed(2)};
  if(optional&&(o==null||!Object.hasOwn(o,keyOf(o,k))))return null;
  if(o==null||!Object.hasOwn(o,keyOf(o,k)))throw Error('Missing member '+String(k)+' in '+String(o?.id??typeof o));
  const v=o[keyOf(o,k)];
  return k==='list'&&Array.isArray(v)?v.slice():v;
}
function member(obj,key,dynamic=false){
  const fn=(c,optional)=>get(obj(c,optional),key(c),optional);
  fn.location=c=>{
    const o=obj(c),k=key(c);
    // Engine object keys (ware, faction, component) are distinct from MD strings.
    if(dynamic&&typeof k==='string'&&!k.startsWith('$'))throw Error('Invalid MD string table key '+k);
    return [o,keyOf(o,k)];
  };
  fn.exists=c=>{const o=obj(c,true);return o!=null&&Object.hasOwn(o,keyOf(o,key(c)))};
  return fn;
}
function expression(text){
  if(cache.has(text))return cache.get(text);
  const tokens=text.match(/'[^']*'|\d+(?:\.\d+)?|\$?[A-Za-z_]\w*|==|!=|[^\s]/g)||[];
  let at=0;
  const peek=()=>tokens[at],take=()=>tokens[at++];
  const expect=w=>assert.equal(take(),w,'Expected '+w+' in '+text);
  const test=w=>{if(peek()!==w)return false;at++;return true};
  function list(){
    const items=[];
    if(!test(']')){
      do{items.push(expr())}while(test(','));
      expect(']');
    }
    return c=>items.map(f=>f(c));
  }
  function expr(min=0){
    const t=take();
    let left;
    if(t==='if'){
      const condition=expr();expect('then');const yes=expr();expect('else');const no=expr();
      left=c=>condition(c)?yes(c):no(c);
    }else if(t==='table'){
      expect('[');const entries=[];
      if(!test(']')){
        do{const k=take();expect('=');entries.push([k,expr()])}while(test(','));
        expect(']');
      }
      left=c=>Object.fromEntries(entries.map(([k,f])=>[k,f(c)]));
    }else if(t==='[')left=list();
    else if(t==='('){left=expr();expect(')')}
    else if(t==='typeof'){const child=expr(6);left=c=>({isnumeric:Number.isFinite(child(c))})}
    else if(t==='abs'){expect('(');const child=expr();expect(')');left=c=>Math.abs(child(c))}
    else if(t==='-'||t==='not'||t==='@'){
      const child=expr(6);
      left=c=>{if(t==='@'){try{return child(c,true)}catch{return null}}return t==='-'?-child(c):!child(c)};
    }else if(t==='true'||t==='false'||t==='null')left=constant(t==='null'?null:t==='true');
    else if(t?.startsWith("'"))left=constant(t.slice(1,-1));
    else if(/^\d/.test(t))left=constant(Number(t));
    else if(t?.match(/^\$?[a-zA-Z]/))left=member(c=>c,constant(t));
    else throw Error('Unknown expression '+text+' at '+at);
    while(at<tokens.length){
      const old=left;
      if(test('.')){
        if(test('{')){const key=expr();expect('}');left=member(old,key,true)}
        else if(test('[')){
          const format=list();
          left=c=>{const a=format(c);let n=0;const value=old(c).replace(/%s/g,()=>String(a[n++]));assert.equal(n,a.length,text);return value};
        }else left=member(old,constant(take()));
      }else if(test('?')){
        if(!old.exists)throw Error('Expected member before ? in '+text);
        left=old.exists;
      }else if(['i','L','f','ct','Cr','s'].includes(peek())){
        const unit=take();
        left=c=>unit==='i'||unit==='L'?Math.trunc(old(c)):unit==='Cr'?old(c)*100:old(c);
      }else if(Object.hasOwn(ops,peek())&&ops[peek()]>=min){
        const op=take(),rhs=expr(ops[op]+1);
        left=op==='and'?c=>Boolean(old(c)&&rhs(c)):op==='or'?c=>Boolean(old(c)||rhs(c)):c=>binary[op](old(c),rhs(c));
      }else break;
    }
    return left;
  }
  const fn=expr();
  if(at!==tokens.length)throw Error('Unparsed tokens: '+tokens.slice(at).join(' ')+' in '+text);
  cache.set(text,fn);
  return fn;
}
const ran=new Set();
function run(nodes,ctx){
  let matched=false;
  for(const n of nodes){
    ran.add(n);
    const value=attr=>expression(n[attr])(ctx);
    function store(v){
      const [o,k]=expression(n.name).location(ctx);
      if(typeof v==='number'&&!Number.isFinite(v))throw Error('Nonfinite amount');
      if(n.operation==='add')v=o[k]+v;
      if(n.operation==='subtract')v=o[k]-v;
      assert.notEqual(v,undefined);
      if(typeof v==='number')assert.ok(Number.isFinite(v));
      o[k]=v;
    }
    try{
      if(n.tag==='set_value'&&n.min!=null){
        const lo=value('min'),hi=value('max');
        assert.ok(Number.isInteger(lo)&&Number.isInteger(hi)&&lo<=hi);
        store(lo+Math.floor(ctx.world.draw()*(hi-lo+1)));
      }
      else if(n.tag==='set_value')store(n.exact==null?1:value('exact'));
      else if(n.tag==='sort_list'){
        const list=value('list');
        assert.ok(Array.isArray(list)&&!n.sortdescending);
        const criterion=n.sortbyvalue?expression(n.sortbyvalue):null;
        const by=element=>criterion?criterion({...ctx,loop:{element}}):element;
        list.sort((a,b)=>by(a)<by(b)?-1:by(a)>by(b)?1:0);
      }
      else if(n.tag==='append_to_list')value('name').push(value('exact'));
      else if(n.tag==='remove_value'){
        const [o,k]=expression(n.name).location(ctx);
        if(Array.isArray(o))o.splice(k,1);else delete o[k];
      }
      else if(n.tag==='include_actions')run(trees[n.ref],ctx);
      else if(n.tag==='do_if'||n.tag==='do_elseif'||n.tag==='do_else'){
        if(n.tag==='do_if')matched=false;
        if(!matched&&(n.tag==='do_else'||value('value'))){matched=true;run(n.kids,ctx)}
      }
      else if(n.tag==='do_for_each'||n.tag==='do_all'){
        const members=n.tag==='do_all'?Array(value('exact')).fill(null):value('in');
        assert.ok(Array.isArray(members));
        for(const [idx,m] of members.entries()){
          if(n.counter)ctx[n.counter]=idx+1;
          if(n.name)ctx[n.name]=m;
          run(n.kids,ctx);
        }
      }
      else if(n.tag==='find_station_by_true_owner')store(ctx.world.sites.filter(s=>s.trueowner===value('faction')&&s.exists!==false&&s.isoperational));
      else if(n.tag==='get_ware_reservation'){
        assert.ok(['buy','sell'].includes(n.type));
        const [o,k]=expression(n.result).location(ctx);
        o[k]=value('object').reservations?.[value('ware').id]?.[n.type]??0;
      }
      else if(n.tag==='find_buy_offer'||n.tag==='find_sell_offer'){
        const buy=n.tag==='find_buy_offer';
        const container=value(buy?'buyer':'seller');
        assert.equal(n.multiple,'true');
        const arr=container[buy?'buyOffers':'sellOffers']||[];
        const [o,k]=expression(n.result).location(ctx);
        o[k]=arr.filter(a=>a.amount>0&&(!n.wares||value('wares').includes(a.ware)));
      }
      else if(n.tag==='find_ship'){
        const purpose=n.primarypurpose?.split('.')[1], valid=new Set(n.class.match(/ship_[a-z]+/g).map(t=>t.slice(5)));
        const jobs=n.job?value('job'):null;
        assert.ok((jobs?Array.isArray(jobs):['trade','mine','fight'].includes(purpose))&&valid.size===2);
        store(ctx.world.ships.filter(s=>(jobs?jobs.includes(s.job):(s.primarypurpose||(s.fight?'fight':''))===purpose)&&(!s.docked||!n.docked)&&valid.has(s.class)));
      }
      else if(n.tag==='create_group'){
        const [o,k]=expression(n.groupname).location(ctx);o[k]=new Set();
      }else if(n.tag==='add_to_group'){
        for(const item of n.list?value('list'):[value('object')])value('groupname').add(item);
      }else if(n.tag==='clear_group')value('group').clear();
      else if(n.tag==='find_sector')store(ctx.world.sectors);
      else if(n.tag==='transfer_money'){
        const direction=value('from')===ctx.faction.player?-1:1;
        assert.equal(value('from'),direction<0?ctx.faction.player:ctx.faction.ownerless);
        assert.equal(value('to'),direction<0?ctx.faction.ownerless:ctx.faction.player);
        assert.equal(ctx.event?.param3?.$cmd,'confirm','only an explicit confirmation can access the game wallet');
        assert.equal(ctx.event.param3.$confirmop,direction===-1?'deposit':'withdraw');
        assert.equal(ctx.event.param3.$confirmamount,value('amount'));
        const paid=Math.min(value('amount'),ctx.world.transferCap,direction===-1?ctx.player.money:Infinity);
        assert.ok(Number.isSafeInteger(paid)&&paid>=0);
        // The engine side effect and the optional MD result are independent.
        // Do not let a test double guarantee that the two always agree.
        const delta=direction*paid+(ctx.world.walletOffset??0);
        ctx.player.money+=delta;
        ctx.world.transfers.push(delta);
        if(n.result&&ctx.world.transferResult!==null){
          const [obj,key]=expression(n.result).location(ctx);
          obj[key]=ctx.world.transferResult??paid;
        }
      }
      else if(n.tag==='raise_lua_event'){
        const name=value('name');
        if(name==='X4M_Live')ctx.world.webEvents=(ctx.world.webEvents||0)+1;
        else if(name==='X4M_Live_End')ctx.world.webResets=(ctx.world.webResets||0)+1;
        else {assert.equal(name,'X4M_Snapshot');ctx.world.events++}
      }
      else if(n.tag==='debug_text'){
        if(ctx.world.probe)ctx.world.probe.log.push(value('text'));
      }
      else if(n.tag==='signal_cue_instantly'&&ctx.world.probe){
        assert.equal(n.cue,'ProbeSite');
        const {world,player,faction,ware}=ctx;
        const site={world,player,faction,ware,event:{param:value('param')}};
        run(trees[n.cue],site);
        world.probe.sites.push(site);
      }
      else if(n.tag==='cancel_cue'&&ctx.world.probe){
        assert.equal(n.cue,'parent');ctx.parent.cancelled=true;
      }
      else if(n.tag!=='reset_cue')throw Error('Unhandled MD action '+n.tag);
    }catch(e){throw Error([n.tag,n.ref,n.name,n.value||n.exact,e.message].join(' '))}
  }
}
function validate(a){
  for(const k of ['in','value','exact','min','max','text','param','faction','space','amount','result','from','to','buyer','seller','ware','wares','group','groupname','object','list'])if(a[k])expression(a[k]);
  for(const kid of a.kids)validate(kid);
}
for(const block of Object.values(blocks)){
  for(const child of block.kids)if(child.tag==='conditions'||child.tag==='actions')validate(child);
}
function makeWorld(tape,legacy=false,seed=111,prepare){
  // Deterministic substitute for X4's bounded integer draw in opening-price tests.
  const draw=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const ids=[...new Set(['argon','teladi','paranid','holyorder','antigone','xenon','player',...(tape?.firms.map(f=>f.owner)||[])])];
  const faction=Object.fromEntries(ids.map(id=>[id,{id,name:id,knownname:id,description:'Lore: '+id,isactive:true,relationto:Object.fromEntries(ids.map(k=>[k,0]))}]));
  for(const f of Object.values(faction))f.ishostileto=Object.fromEntries(ids.map(k=>[k,false]));
  const moodlevel=Object.fromEntries(['verylow','low','normal','high','veryhigh'].map(v=>[v,v]));
  for(const f of Object.values(faction))f.mood={aggression:({paranid:'high',teladi:'low',xenon:'veryhigh'})[f.id]||'normal'};
  const ware=Object.fromEntries(['hullparts','energycells','medicalsupplies','microchips'].map(id=>[id,{id,name:id}]));
  const sectors=ids.map(id=>({owner:faction[id],iscontestedby:{xenon:false},iscontested:false,name:id}));
  const sites=[],yards=[];
  for(const [j,region] of ['argon','teladi','paranid','player'].entries()){
    const base={trueowner:faction[region],isoperational:true,isshipyard:false,iswharf:false,istradestation:false,buildstorage:null,isknown:true,hastradesubscription:true,sector:sectors[j===3?0:j],hullpercentage:100,lastattacktime:-1};
    for(const [g,w] of Object.values(ware).entries()){
      if(g===3&&j!==0||j===3&&g>0)continue;
      for(let i=0;i<3;i++){
        const price=[20000,1800,6000,89100][g];
        sites.push({...base,idcode:region+'-'+w.id+'-'+i,originalproduct:w,buyprice:{energycells:1800},sellprice:{[w.id]:price},cargo:{[w.id]:{count:500}},
          productions:[{isproducing:true,iswaitingforresources:false,products:{list:[w],[w.id]:{exists:true}}}]});
      }
    }
    if(j!==3){
      const yard={...base,isshipyard:true,originalproduct:null,buildprocessors:[{}],builds:{inprogress:[],queued:[]},productions:[]};
      sites.push(yard,{...base,istradestation:true,sector:{...base.sector},originalproduct:null});yards.push(yard);
    }
  }
  if(tape){
    const template=sites[0];
    sites.length=0;yards.length=0;
    for(const f of tape.firms){
      const [_,price,total]=f.tape[0];
      const w=ware[f.product]??={id:f.product,name:f.good};
      f.sites.forEach((idcode,i)=>{
        const count=Math.floor(total/f.sites.length)+(i<total%f.sites.length?1:0);
        sites.push({...template,trueowner:faction[f.owner],sector:sectors[ids.indexOf(f.owner)],originalproduct:w,idcode,
          sellprice:{[f.product]:price},cargo:{[f.product]:{count}},
          productions:[{isproducing:true,iswaitingforresources:false,products:{list:[w],[f.product]:{exists:true}}}]});
      });
    }
  }
  for(const id of ['ore','silicon'])ware[id]??={id,name:id};
  for(const w of Object.values(ware))w.averageprice=({hullparts:20000,energycells:1800,medicalsupplies:6000,microchips:89100})[w.id]??0;
  faction.ownerless={id:'ownerless'};
  const lookup={faction:{list:Object.values(faction)}};
  for(const s of sites){
    s.workforce={bonus:0,amount:0,capacity:0,optimal:0,races:[]};s.istraderestricted={};
    s.buyOffers=[];s.sellOffers=[];s.resources={list:[]};s.tradewares={list:[]};
    s.products={list:s.originalproduct?[s.originalproduct]:[]};
    s.cargo??={};s.cargo.list=Object.keys(s.cargo).map(k=>ware[k]).filter(Boolean);
    for(const g of s.cargo.list)s.cargo[g.id].target=0;
    s.id=s.idcode||'station-'+sites.indexOf(s);s.name=s.idcode||s.id;s.idcode??=s.id;
    if(s.originalproduct)s.istraderestricted[s.originalproduct.id]=false;
    s.exists=true;s.iswreck=false;s.macro={id:'station_macro'};
    for(const m of s.productions||[])Object.assign(m,{resources:{list:[]},exists:true,macro:{id:'production_macro'},
      ispaused:false,ispausedmanually:false,iswaitingforstorage:false});
  }
  const purpose={fight:'fight',trade:'trade',mine:'mine'};
  const killmethod=Object.fromEntries('hitbyareadamage hitbybomb hitbybullet hitbymine hitbymissile lowattentionattack removed'.split(' ').map(k=>[k,k]));
  const ctx={lookup,faction,moodlevel,ware,purpose,killmethod,world:{ships:[],sites,yards,sectors,events:0,draw,transfers:[],transferCap:Infinity},Exchange:{},player:{age:1000,money:1025000000,entity:{},galaxy:{}}};
  sectors.forEach((s,i)=>{s.id='sec'+i});
  if(prepare)prepare(ctx,tape);
  const w=resumeWorld(ctx);
  if(legacy)w.runCue('StartBook');
  else {w.runCue('Exchange');w.cmd('open')}
  return w;
}

// Bind a new script revision to the existing fixture graph without replaying
// StartBook. Object identities and table keys must survive a simulated load.
function resumeWorld({lookup,faction,moodlevel,ware,purpose,killmethod,world,Exchange,player}){
  const ctx={lookup,faction,moodlevel,ware,purpose,killmethod,world,Exchange,player};
  const x=ctx.Exchange,book=()=>x.$Book;
  const runCue=(name,event,parent)=>run(trees[name],{...ctx,event,parent});
  // Synchronous dispatch only. Fixture code selects the parent instance,
  // controls game time and supplies any losses in native event delivery.
  const emit=(kind,event,parent)=>{
    const frame={...ctx,event,parent},fired=[];
    if(parent?.cancelled)return fired;
    const matches=n=>{
      if(n.tag==='check_any')return n.kids.some(matches);
      if(n.tag==='check_value')return expression(n.value)(frame);
      if(n.tag!==kind)return false;
      if(n.research==='false'&&(kind==='event_object_production_cancelled'?event.param2:event.param3))return false;
      if(n.space)return expression(n.space)(frame)===ctx.player.galaxy;
      if(n.group)return expression(n.group)(frame,true)?.has(event.object);
      if(n.object)return expression(n.object)(frame)===event.object;
      for(const side of ['buyer','seller'])if(n[side]){
        const site=expression(n[side])(frame);
        return [event.param,event.param2].some(q=>q?.[side]===site);
      }
      if(kind==='event_game_loaded')return true;
      throw Error('Unsupported event source: '+kind);
    };
    for(const b of Object.values(blocks)){
      const conditions=b.kids.find(k=>k.tag==='conditions')?.kids;
      if(!conditions?.some(n=>n.tag===kind||n.tag==='check_any'&&n.kids.some(v=>v.tag===kind)))continue;
      if(!conditions.every(matches))continue;
      fired.push(b.name);
      runCue(b.name,event,parent);
    }
    return fired;
  };
  // An offer and its order have independent lifetimes. Reuse the very same
  // order object for cumulative notifications, including across resumeWorld.
  const tradeOrder=(seller,buyer,ware,overrides={})=>({
    exists:true,isorder:true,isoffer:false,seller,buyer,ware,transferredamount:0,destroyedamount:0,
    unitprice:0,buyfree:false,sellfree:false,iswareexchange:false,iscrewexchange:false,ismission:false,...overrides
  });
  const cmd=(cmd,value=0,rev=x.$Revision)=>runCue('Input',{param3:{$cmd:cmd,$rev:rev,$value:value}});
  const execute=(name)=>{cmd(name);assert.equal(x.$Pending,name);cmd('confirm');assert.equal(x.$Pending,'')};
  const packet=()=>ctx.player.entity.$X4M_Exchange_Snapshot;
  const step=(n=1)=>{
    for(let k=0;k<n;k++){
      ctx.player.age+=60;runCue('Clock');
      assert.ok(x.$Cash>=0&&Number.isSafeInteger(x.$Cash));
      assert.ok(x.$Book.every(s=>s.$price>0&&Number.isSafeInteger(s.$price)&&s.$bars.length<=64&&s.$tape.length<=90&&
        (!s.$periods||s.$periods.every(p=>p.$history.length<=({6:54,15:44,30:96})[p.$minutes]))));
    }
  };
  const request=(cmd,options={})=>runCue('Input',{param3:{$cmd:cmd,$rev:x.$Revision,$symbol:x.$Pick,...options}});
  const trade=(cmd,options={})=>{
    request(cmd,options);assert.equal(x.$Pending,cmd,x.$Message);request('confirm');assert.equal(x.$Pending,'');
    const snap=packet();
    assert.equal(snap.$nav,snap.$cash+snap.$invested+snap.$float+snap.$locked+snap.$frozen-snap.$debt-(snap.$clearing?.$due??0));
    assert.ok(snap.$cash>=0&&Number.isSafeInteger(snap.$cash));
    return snap;
  };
  return {...ctx,x,book,cmd,execute,step,packet,runCue,request,trade,tradeOrder,emit};
}

return {makeWorld,resumeWorld,cache};
}

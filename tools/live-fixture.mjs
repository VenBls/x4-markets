// Run the shipped Lua adapter in a disposable Lua runtime. Only the external pipe
// calls, engine time and UI callbacks are test doubles. Use actual XML actions.
import {readFileSync,openSync,readSync,closeSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {createSandbox} from './md-sandbox.mjs';
import {machineFixture} from './machine-fixture.mjs';

export function fixture(){
  const xml=readFileSync('extension/x4m_exchange/md/x4m_exchange.xml','utf8');
  const {makeWorld}=createSandbox(xml,assert);
  const tape=JSON.parse(readFileSync('evidence/desk-replay.json','utf8')).tapes[2];
  const world=makeWorld(tape,false,111,machineFixture);
  world.x.$Access.$tier=5;world.x.$Access.$xp=2160;world.cmd("open"); // Prequalified 100x account.
  assert.equal(world.x.$Cash,0);
  world.request('deposit',{$amount:10000000});
  world.request('confirm',{$confirmop:'deposit',$confirmamount:10000000});
  assert.deepEqual(world.world.transfers,[-10000000]);
  world.cmd('leave');
  const firms=tape.firms.flatMap(f=>world.book().filter(s=>s.$kind===1&&s.$code.startsWith(f.code)).map(s=>({s,f,i:0})));
  for(let m=1;m<=38;m++){
    // Only change the observed stocks. The XML supplies the XEN news and prices.
    const yard=world.world.machine.yard;
    if(m===4)yard.cargo.ore.count=390;
    if(m===9)yard.cargo.silicon.count=480;
    if(m===15)yard.cargo.ore.count=680;
    if(m===21)yard.cargo.silicon.count=800;
    if(m===29)yard.cargo.ore.count=230;
    if(m===38)yard.cargo.ore.count=820;
    for(const company of firms){
      const {s,f}=company;
      while(f.tape[company.i+1]&&f.tape[company.i+1][0]*tape.step<=m*60)company.i++;
      const [,ask,total]=f.tape[company.i];
      for(const site of s.$sites){
        site.sellprice[f.product]=ask;
        site.cargo[f.product].count=Math.floor(total/f.sites.length)+(f.sites.indexOf(site.idcode)<total%f.sites.length?1:0);
      }
    }
    world.step();
  }
  world.cmd('open');
  const active=world.book().filter(s=>s.$kind===1&&s.$active&&!s.$band&&s.$tape.length>15);
  const selected=active.sort((a,b)=>new Set(b.$tape.map(p=>p.$c)).size-new Set(a.$tape.map(p=>p.$c)).size)[0];
  world.cmd('select',selected.$id);
  world.trade('long',{$qty:100,$lev:10,$autocap:200000});
  world.x.$History.push({$minute:world.x.$Minute,$id:String(selected.$id),$category:2,$asof:'33',$source:'商会传闻',$text:'船厂已出现原料缺口，等待独立核实。'});
  world.x.$History.push({$minute:world.x.$Minute,$category:1,$text:'历史快讯缺少标的编号。'});
  assert.ok(world.x.$History.some(n=>n.$text?.includes('XEN-K 自动造舰')));
  world.x.$History.push({$minute:world.x.$Minute,$category:4,$id:0,$text:'PRIVATE-TRANSFER-MESSAGE'});
  world.cmd('open');
  return world;
}

// Optional check with installed SirNukes 1.95. Read only the five known Lua
// files into the disposable VM. Never load its DLL or copy third-party code.
function supportAPI(game,run){
  const bundle=resolve(game,'extensions/sn_mod_support_apis/ext_01');
  const files=new Map();
  let offset=0;
  for(const line of readFileSync(bundle+'.cat','utf8').trim().split(/\r?\n/)){
    const fields=line.split(' '),size=Number(fields.at(-3));
    files.set(fields.slice(0,-3).join(' '),{offset,size});offset+=size;
  }
  const modules={
    'ui/library.lua':'8b53b8a83aade218c97530bde3cf709d26515eec1a2e7782705ac595d4f809ef',
    'ui/time/interface.lua':'a55fd7d6ff7b4fffca9cd22e1bd2703144fe708ec0fee6f049c9508c20426513',
    'ui/named_pipes/library.lua':'a1daacb7b9113e5b7ca9b3f65b8305163c8ab4f4eb8ce5868b304b241e79af25',
    'ui/named_pipes/pipes.lua':'ea34399609393bdbf0b80392fcd6403addabb7dcca31f9cd2652bc516e79ef04',
    'ui/external_interface.lua':'7d6de2aa2ed1d8489696d7a3978b680d47d17ba005f55b76c5b579ea42e330a1'
  };
  run(String.raw`
    function Register_Require_Response(name,obj) package.loaded[name]=obj end
    function Register_Require_With_Init(name,obj,init) Register_Require_Response(name,obj);init() end
    function SetScript(name,f) assert(name=="onUpdate");pulse=f end
    function CallEventScripts(name,text) assert(name=="directChatMessageReceived" and text:find("Pipe connected")) end
    function collectgarbage() end
    function newproxy() return setmetatable({},{}) end
    package.loaded.ffi.cdef=function() end
    local file={}
    function file:write(s) sendBytes(s);return #s end
    function file:read()
      local line=readLine()
      if line then return line end
      return nil,"empty"
    end
    function file:close() end
    package.loaded["extensions.sn_mod_support_apis.ui.c_library.winpipe"]={
      open_pipe=function(name) assert(name==[[\\.\pipe\X4Markets.Live.v1]]);return file end,
      ERROR_NO_DATA=232,GetLastError=function() return 232 end}
    local sendEvent=AddUITriggeredEvent
    function AddUITriggeredEvent(n,k,v)
      if n~="Time" and n~="Named_Pipes" then sendEvent(n,k,v) end
    end
  `);
  const dat=openSync(bundle+'.dat','r');
  try{
    for(const [name,sha] of Object.entries(modules)){
      const {offset,size}=files.get(name);
      assert.ok(size<200000);
      const bytes=Buffer.alloc(size);
      assert.equal(readSync(dat,bytes,0,size,offset),size);
      const source=bytes.toString('utf8').replaceAll('\r','');
      assert.equal(createHash('sha256').update(source).digest('hex'),sha,'Review installed SirNukes version: '+name);
      run(source);
    }
    console.log('Live test uses installed SirNukes Lua interfaces (time, pipe and external API), substituting only engine and native file operations.');
  }finally{closeSync(dat)}
}

export function engine(prefix,w,forward,game){
  const {lua,lauxlib,lualib,to_luastring:ls}=createRequire(resolve(prefix,'package.json'))('fengari');
  const L=lauxlib.luaL_newstate();lualib.luaL_openlibs(L);
  let fault,reply=null,paused=false,seta=false,safe=false,clock=0;
  const lines=[],requests=[];
  function push(v){
    if(v==null)lua.lua_pushnil(L);
    else if(typeof v==='boolean')lua.lua_pushboolean(L,v);
    else if(typeof v==='number'&&(v|0)===v)lua.lua_pushinteger(L,v);
    else if(typeof v==='number')lua.lua_pushnumber(L,v);
    else if(typeof v==='string')lua.lua_pushstring(L,ls(v));
    else{
      lua.lua_newtable(L);
      if(Array.isArray(v))v.forEach((item,i)=>{push(item);lua.lua_rawseti(L,-2,i+1)});
      else for(const [k,item] of Object.entries(v)){push(item);lua.lua_setfield(L,-2,ls(k))}
    }
  }
  function register(name,fn){
    lua.lua_pushjsfunction(L,()=>{
      try{return fn()}catch(e){fault=e;return lauxlib.luaL_error(L,ls(String(e.message)))}
    });lua.lua_setglobal(L,ls(name));
  }
  function run(script){
    const rc=lauxlib.luaL_dostring(L,ls(script));
    if(fault)throw fault;
    if(rc!==lua.LUA_OK)throw Error(lua.lua_tojsstring(L,-1));
  }
  register('sendBytes',()=>{forward(Buffer.from(lua.lua_tolstring(L,1)));return 0});
  register('readLine',()=>{push(lines.shift());return 1});
  register('GetCurRealTime',()=>{push(clock);return 1});
  register('gameNow',()=>{push(w.player.age);return 1});
  register('isPaused',()=>{push(paused);return 1});
  register('isSeta',()=>{push(seta);return 1});
  register('GetUISafeModeOption',()=>{push(safe);return 1});
  register('GetNPCBlackboard',()=>{
    assert.equal(lua.lua_tojsstring(L,2),'$X4M_Live');push(reply);reply=null;return 1;
  });
  register('AddUITriggeredEvent',()=>{
    assert.equal(lua.lua_tojsstring(L,1),'X4M_Web');assert.equal(lua.lua_tojsstring(L,2),'trade');
    const param3={};
    lua.lua_pushnil(L);
    while(lua.lua_next(L,3)){
      const key=lua.lua_tojsstring(L,-2);
      param3['$'+key]=lua.lua_type(L,-1)===lua.LUA_TNUMBER?lua.lua_tonumber(L,-1):lua.lua_tojsstring(L,-1);
      lua.lua_pop(L,1);
    }
    const n=w.world.webEvents;
    w.runCue('WebInput',{param3});requests.push(param3);
    if(w.world.webEvents!==n)reply=w.player.entity.$X4M_Live;
    return 0;
  });
  run(`
    local api={Pipes={winpipe_loaded=true},Time={}}
    function api.Pipes.Write_Pipe(name,data) assert(name=="X4Markets.Live.v1");sendBytes(data);return true,true end
    function api.Pipes.Read_Pipe(name) return true,readLine() end
    function api.Pipes.Disconnect_Pipe(name) end
    function api.Time.Register_NewFrame_Callback(f) pulse=f end
    function api.Time.Unregister_NewFrame_Callback(f) assert(f==pulse);pulse=nil end
    package.loaded["extensions.sn_mod_support_apis.lua_interface"]=api
    package.loaded.ffi={C={GetCurrentGameTime=gameNow,IsGamePaused=isPaused,IsSetaActive=isSeta,
      GetPlayerID=function() return 43 end,IsGameOver=function() return false end}}
    signals={};Menus={}
    local parent={prepareActions=function() end,insertInteractionContent=function() end}
    Helper={getMenu=function(n) if n=="InteractMenu" then return parent end return desk end,
      registerMenu=function(m) desk=m end}
    function RegisterEvent(n,f) signals[n]=f end
    function DebugError(msg) error(msg) end
  `);
  if(game){
    run('package.loaded["extensions.sn_mod_support_apis.lua_interface"]=nil');
    supportAPI(game,run);
  }
  run(`
    dofile('extension/x4m_exchange/ui/market.lua')
    dofile('extension/x4m_exchange/ui/live.lua')
    desk.active=true;desk.data={selected=${w.x.$Pick},pending=""}
  `);
  safe=true;
  run('assert(not desk.live.open() and not desk.live.active and desk.feedback:find("受保护"))');
  safe=false;
  paused=true;
  run('assert(not desk.live.open() and not desk.live.active and desk.feedback:find("暂停"))');
  paused=false;
  assert.equal(requests.length,0,'Unavailable bridges must never request a live snapshot');
  return {lines,requests,run,
    open:()=>run('desk.live.open();assert(desk.live.active,desk.feedback)'),
    changed:()=>run('desk.live.changed('+w.x.$Revision+')'),
    paused:v=>paused=v,seta:v=>seta=v,
    pulse:t=>{clock=t;run('if pulse then pulse() end');if(reply)run('signals.X4M_Live("X4M_Live",404)')},
    close:()=>run('desk.live.stop()'),
    dispose:()=>lua.lua_close(L)};
}

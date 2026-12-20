-- X4 Markets live desk. This file is optional and only activated by the player.
-- No sockets, game memory access, dynamic code, native library loading or wallet
-- commands. The installed SirNukes API handles its own protected UI checks.
local desk=Helper and Helper.getMenu and Helper.getMenu("X4M_Desk")
if not desk or desk.live or not desk.liveHooks then return end
local ui=desk.liveHooks
local L=Helper.x4mLocale and Helper.x4mLocale.label or function(s) return s end
local M={active=false,ready=false}
desk.live=M
local pipeName="X4Markets.Live.v1"
local okFFI,ffi=pcall(require,"ffi")
-- The help overlay normally registers this declaration, but is optional.
if okFFI and ffi.cdef then pcall(ffi.cdef,"bool IsGamePaused(void);") end
local active,api,tick
local floor,max,min=math.floor,math.max,math.min
local function notify(s) if desk.active then ui.touch(s) end end
-- This query has no side effects. It is also used by the native button.
-- Do not load the third-party interface or try to connect while protected.
function M.restriction()
  local ok,enabled=pcall(GetUISafeModeOption)
  if not ok or type(enabled)~="boolean" then return L("无法确认 X4 界面保护状态，未打开网页管道。") end
  if enabled then return L("X4 已开启「受保护的用户界面模式」，网页管道被禁用。") end
end
local function unavailable(reason)
  M.problem=reason
  notify(reason)
end
local function paused() return not okFFI or ffi.C.IsGamePaused() end
local function nativeReview() return desk.active and (desk.reviewSent or ui.pending(desk.data)) end
local function now() return GetCurRealTime() end
local function uiEvent(q)
  q.channel=active.channel
  AddUITriggeredEvent("X4M_Web","trade",q)
end

-- Serialize only the MD LiveSnapshot. Empty MD lists use the same representation
-- as empty tables on the blackboard, so explicitly preserve the array fields.
local lists={positions=true,fills=true,items=true,news=true,regions=true,tape=true,bars=true,periods=true,history=true,channels=true}
local escapes={['"']='\\"',['\\']='\\\\'}
local function escape(s) return escapes[s] or string.format("\\u%04x",string.byte(s)) end
local function quote(s) return '"'..s:gsub('[%z\1-\31\\"]',escape)..'"' end
local keyCache={}
local function json(v,key,level)
  if level>10 then error("unexpected snapshot depth") end
  local kind=type(v)
  if kind=="cdata" then v=tonumber(v);kind=type(v) end
  if kind=="number" then
    if v~=v or v==math.huge or v==-math.huge then return "null" end
    if v==floor(v) then return string.format("%.0f",v) end
    return (string.format("%.12g",v):gsub(",","."))
  end
  if kind=="boolean" then return v and "true" or "false" end
  if kind=="string" then return quote(v) end
  if kind~="table" then return "null" end
  local parts={}
  if lists[key] then
    for i,item in ipairs(v) do parts[i]=json(item,nil,level+1) end
    return "["..table.concat(parts,",").."]"
  end
  for k,item in pairs(v) do
    if type(k)=="string" and k:match("^[A-Za-z][A-Za-z0-9_]*$") then
      local prefix=keyCache[k]
      if not prefix then prefix=quote(k)..":";keyCache[k]=prefix end
      parts[#parts+1]=prefix..json(item,k,level+1)
    end
  end
  return "{"..table.concat(parts,",").."}"
end
local function shutdown(reason)
  local s=active
  active=nil;M.active=false;M.ready=false;M.refresh=false
  if s and api then
    if s.channel then
      pcall(AddUITriggeredEvent,"X4M_Web","trade",{cmd="disconnect",channel=s.channel})
      pcall(api.Pipes.Write_Pipe,pipeName,"BYE|"..s.channel)
    end
    pcall(api.Time.Unregister_NewFrame_Callback,tick)
    pcall(api.Pipes.Disconnect_Pipe,pipeName)
  end
  notify(reason)
end
function M.stop() shutdown(L("网页连接已关闭。已成交与已挂出的委托仍保留。")) end
RegisterEvent("X4M_Live_End",function()
  if active then shutdown(L("已切换存档。本局需要重新连接网页。")) end
end)
function M.changed(rev)
  if active and rev~=active.rev then M.refresh=true end
end
local function send(line)
  local success,written=api.Pipes.Write_Pipe(pipeName,line)
  if not success or not written then error("pipe write failed") end
end
local function request(q)
  active.waiting=now()
  active.requested=q.symbol
  active.receipt=q.receipt or 0
  uiEvent(q)
end
local function receive(entity)
  if not active or not active.channel or not active.waiting then return end
  if type(entity)=="string" or type(entity)=="cdata" then entity=ConvertStringToLuaID(tostring(entity)) end
  local p=ui.normalize(GetNPCBlackboard(entity,"$X4M_Live"))
  if not p or p.channel~=active.channel or p.receipt~=active.receipt or p.selected~=active.requested then return end
  uiEvent({cmd="received"})
  p.positions=p.positions or {}
  p.fills=p.fills or {}
  p.news=ui.cleanNews(p,true)
  p.channels={}
  for id=0,#ui.channels do
    local c=ui.channels[id]
    p.channels[id+1]={name=c[1],hint=c[2]}
  end
  local time=ui.gameTime()
  active.waiting=nil
  active.rev=p.rev
  active.symbol=p.selected
  active.due=time+max(0.25,tonumber(p.seconds) or 60)
  active.lastSync=now()
  active.busy=(p.busy==true or p.busy==1)
  active.packet=json(p,nil,0)
  active.offset=1
  if #active.packet>2097152 then error("snapshot size limit") end
  active.nextBeat=0
  if not active.first then
    active.first=true
    M.ready=true
    notify(L("已连接本机网页。关闭交易台后仍可交易，点「断开网页」结束。"))
  end
end
RegisterEvent("X4M_Live",function(_,entity)
  local ok,err=pcall(receive,entity)
  if not ok then
    shutdown(L("行情传输异常，已停止共享。游戏内交易仍可用。"))
    DebugError("X4M|LIVE| "..tostring(err))
  end
end)

-- Read only a finite, fixed vocabulary of integers and operation names.
-- Never forward unsanitized text or native controls such as 'confirm'.
local trades={buy=true,sell=true,long=true,short=true,bid=true,ask=true,limitlong=true,limitshort=true,
  cancel=true,increase=true,reduce=true,close=true,fund=true,guard=true,autofund=true,stopfund=true,atexit=true,noexit=true}
local function int(s,lo,hi)
  if not s or not s:match("^%-?%d+$") or #s>12 then return nil end
  local n=tonumber(s)
  if n and n>=lo and n<=hi then return n end
end
local function message(line,t)
  if #line>280 or line:find("[^%w|%-]") or line:find("||",1,true) or line:sub(-1)=="|" then return end
  local v={}
  for value in line:gmatch("[^|]+") do v[#v+1]=value end
  local channel=int(v[2],1,2000000000)
  local s=active
  if not s.channel and v[1]=="READY" and #v==2 and channel then
    if not desk.active or not desk.data then return M.stop() end
    s.channel=channel
    request({cmd="connect",symbol=desk.data.selected})
    return
  end
  if not channel or channel~=s.channel then return end
  local id=int(v[3],1,100000)
  if v[1]=="QUERY" and #v==3 and id and not paused() then
    request({cmd="sync",symbol=id})
    return
  end
  if v[1]~="ORDER" or #v~=15 or not trades[v[4]] then return end
  local q={cmd=v[4],symbol=id,receipt=int(v[5],1,2000000000),rev=int(v[6],0,2000000000),price=int(v[7],1,2000000000),
    qty=int(v[8],1,1000000),lev=int(v[9],2,1000),ticket=int(v[10],0,2000000000),limit=int(v[11],0,10000000),
    trigger=int(v[12],-1,1),amount=int(v[13],0,1000000000),autocap=int(v[14],0,1000000000)}
  local expiry=int(v[15],0,999999999999)
  if not (id and q.receipt and q.rev and q.price and q.qty and q.lev and q.ticket and q.limit and q.trigger and q.amount and q.autocap and expiry) then return end
  if paused() or q.rev~=s.rev or s.busy or nativeReview()
    or t*1000>expiry or expiry>t*1000+5000 then
    send("REFUSED|"..channel.."|"..q.receipt)
    M.refresh=true
    return
  end
  request(q)
end

local function frame(t)
  local s=active
  if not s then return end
  if t<s.lastTime or (s.channel and ui.gameTime()+0.05<s.gameTime) or
    (okFFI and (ffi.C.IsGameOver() or tostring(ffi.C.GetPlayerID())~=s.player)) then
    return shutdown(L("本局已结束，请重新连接网页。"))
  end
  s.lastTime=t
  s.gameTime=ui.gameTime()
  if (not s.channel and t-s.started>5) or (s.waiting and not paused() and t-s.waiting>10) then
    return shutdown(L("连接超时，请检查网页助手并在运行中的游戏里重试。"))
  end
  if s.waiting and paused() then s.waiting=t end
  if s.channel and t>=s.nextBeat then
    s.nextBeat=t+0.5
    send(string.format("TIME|%d|%.0f|%d|%d|%d|%d|%.0f",s.channel,s.gameTime,paused() and 1 or 0,
      ui.seta() and 1 or 0,math.ceil(max(0,(s.due or s.gameTime)-s.gameTime)),(s.busy or nativeReview()) and 1 or 0,floor(t*1000)))
  end
  if s.packet then
    -- Windows message pipe. The host rejoins bytes before decoding UTF-8.
    for _=1,4 do
      local last=min(s.offset+16383,#s.packet)
      local done=last==#s.packet
      send((done and "=" or "+")..s.packet:sub(s.offset,last))
      s.offset=last+1
      if done then s.packet=nil;break end
    end
    return
  end
  if s.waiting or t<s.poll then return end
  s.poll=t+0.09
  local ok,line=api.Pipes.Read_Pipe(pipeName)
  if not ok then error("pipe read failed") end
  if line and line~="" then message(line,t);return end
  if s.first and not paused() and (M.refresh or s.gameTime>=s.due+0.1 or t-s.lastSync>75) then
    M.refresh=false
    request({cmd="sync",symbol=s.symbol})
  end
end
tick=function()
  if not active then return end
  local ok,err=pcall(frame,now())
  if not ok then
    shutdown(L("网页助手已断开，请核对成交记录后重新连接。"))
    DebugError("X4M|LIVE| "..tostring(err))
  end
end
local function start()
  if active then
    if active.channel and active.first then
      send("SHOW|"..active.channel)
      notify(L("已请求重新打开网页。此前的网页授权将失效。"))
    else notify(L("正在连接本机网页助手。")) end
    return
  end
  local restriction=M.restriction()
  if restriction then return unavailable(restriction) end
  local ok,service=pcall(require,"extensions.sn_mod_support_apis.lua_interface")
  if not ok or type(service)~="table" or not service.Pipes or not service.Time then
    return unavailable(L("未加载 SirNukes Mod Support APIs，请在当前账号的扩展列表检查是否已启用。"))
  end
  if not okFFI or not service.Pipes.winpipe_loaded or type(service.Pipes.Write_Pipe)~="function"
    or type(service.Pipes.Read_Pipe)~="function" or type(service.Time.Register_NewFrame_Callback)~="function" then
    return unavailable(L("SirNukes 已加载，但 Windows 管道未就绪。若刚修改界面保护选项，请完整重启 X4。"))
  end
  if paused() then return unavailable(L("游戏已暂停。请先恢复游戏时间，再连接网页。")) end
  api=service
  local t=now()
  active={started=t,lastTime=t,poll=0,nextBeat=0,gameTime=ui.gameTime(),player=tostring(ffi.C.GetPlayerID())}
  M.active=true;M.refresh=false
  send("OPEN|112")
  service.Time.Register_NewFrame_Callback(tick)
  notify(L("正在连接星海交易助手…"))
end
function M.open()
  M.problem=nil
  local ok=pcall(start)
  if not ok then
    M.problem=L("本机助手未响应。请运行「启动网页交易.cmd」并保留窗口，然后重试。")
    shutdown(M.problem)
  end
  return M.active
end

-- X4 Markets. All monetary decisions, scheduled actions and saved state live in MD.
-- The menu owns only navigation, presentation and ephemeral UI handles.
local menu = {name="X4M_Desk", updateInterval=0.06}
-- Widget colors use RGB bytes and alpha percentages (0..100).
local shade = {
  normal = {r=229,g=240,b=252,a=100}, soft = {r=159,g=189,b=211,a=100},
  aqua = {r=109,g=216,b=255,a=100}, gold = {r=255,g=205,b=111,a=100},
  up = {r=255,g=112,b=119,a=100}, down = {r=77,g=224,b=167,a=100},
  alert = {r=255,g=150,b=84,a=100}, confirm = {r=173,g=233,b=168,a=100},
  mute = {r=161,g=163,b=207,a=100}, active = {r=36,g=90,b=125,a=100},
  paper = {r=10,g=24,b=41,a=96}, grid = {r=68,g=90,b=108,a=51}
}
shade.panel = {r=14,g=31,b=49,a=98}
shade.low = {r=19,g=43,b=64,a=100}
shade.focus = {r=22,g=76,b=109,a=100}
shade.action = {r=12,g=99,b=145,a=100}
shade.sell = {r=19,g=94,b=84,a=100}
shade.buy = {r=151,g=53,b=73,a=100}
local tabs = {"交易台","持仓委托","星海新闻","银行上市","使用说明"}
local streams = {"已核实","传闻","风险","账户","复核"}
local colors = {shade.aqua, shade.gold, shade.alert, shade.confirm, shade.mute}
local kinds = {"企业股票","派系股指","模拟外汇","商品期货"}
local shortKinds = {"股票","指数","外汇","期货"}
local aim = {
  buy="买入现货", sell="卖出现货", long="做多", short="做空", close="平仓", reduce="减仓",
  increase="补仓", fund="追加保证金", policy="自动管理", autofund="自动追保",stopfund="关闭追保",atexit="到价平仓",noexit="撤销到价平仓", guard="切换止盈止损", cancel="撤单",
  bid="限价买入",ask="限价卖出",limitlong="限价做多",limitshort="限价做空",
  loan="借款",deposit="钱包转入",withdraw="转回钱包",repay="偿还贷款",
  subscribe="申购新股",unsubscribe="撤回申购",issue="申请增发 20%"
}
local orderName = {[1]="买入",[-1]="卖出",[2]="做多",[-2]="做空"}
local function conditionText(dir) return dir==1 and "涨至 ≥ " or dir==-1 and "跌至 ≤ " or "限价 " end
local leverSteps = {2,5,10,20,50,100}
local function maxLev(d) return d.maxlev or 5 end
local function pausedOrder(s,d) return math.abs(s.order)==2 and s.orderlev>maxLev(d) end
local pctSteps = {10,25,50,75,100}
local min,max,ceil,floor,abs,fmt = math.min, math.max, math.ceil, math.floor, math.abs, string.format
local okFFI,ffi = pcall(require,"ffi")
-- The core Helper registers this clock. It advances with game time, including SETA.
local function gameTime()
  if okFFI then return ffi.C.GetCurrentGameTime() end
  return GetCurTime()
end
local function yes(n) return n == true or n == 1 end
local function clamp(n,a,b) return min(max(n,a),b) end
local function group(n)
  local a = fmt("%.0f",floor(abs(n or 0)))
  local m = a:reverse():gsub("(%d%d%d)","%1,"):reverse():gsub("^,","")
  return ((n or 0) < 0 and "-" or "")..m
end
local function cash(n,sign)
  n = n or 0
  local whole = floor(abs(n)+0.5)
  return (n < 0 and "-" or sign and "+" or "")..group(floor(whole/100))..fmt(".%02d",whole%100)
end
local function ratio(s) return s.kind == 3 and 10000 or 100 end
local function price(s,n) return fmt(s.kind == 3 and "%.4f" or "%.2f",(n or 0)/ratio(s)) end
local function unit(s) return s.kind==1 and "股" or s.kind==3 and "手" or "份" end
local function sideName(p) return p.side==0 and "现货" or (p.side==1 and "多 " or "空 ")..p.lev.."×" end
local function paint(n,d)
  if n == 0 then return shade.soft end
  if (n>0)==yes(d.red) then return shade.up else return shade.down end
end
local function state(s,d)
  if yes(s.retired) then return "已退市" end
  if s.id==10 and d.minute<60 then return d.minute<45 and "申购中" or "待上市" end
  if s.unpriced then return "待报价" end
  if s.kind==1 and not yes(s.ready) then return "暂停报价" end
  local region = d.regions[s.region]
  if s.kind<=2 and region and (region.halt or -1)>d.minute then return "熔断 "..(region.halt-d.minute).."分" end
  if (s.kind==1 or s.kind==2) and region and not yes(region.open) then return "休市" end
  if not yes(s.valid) then return "暂停报价" end
  if s.band==1 then return "涨停" end
  if s.band==-1 then return "跌停" end
  if s.kind==4 then return "到期余 "..max(0,s.expiry-d.minute).." 分" end
  if s.kind==3 or s.region==0 then return "连续交易" end
  return yes(s.open) and "开市" or "休市"
end
local function rate(s)
  if not yes(s.valid) or not s.price or not s.delta or s.price<=s.delta then return nil end
  return 100*s.delta/(s.price-s.delta)
end
local function change(s)
  local pct=rate(s)
  return pct and fmt("%+.2f%%",pct) or "—"
end
local function roi(p) return fmt("%+.2f%%",100*p.pnl/max(p.margin,1)) end
local function stamp(m) return fmt("%02d:%02d",floor(m/60),m%60) end
local function venueTime(region,d)
  if (region.halt or -1)>d.minute then return stamp(region.halt).." 复核" end
  local phase=(d.minute+60-region.offset)%60
  return yes(region.open) and ((45-phase).." 分后休市") or ((60-phase).." 分后开市")
end
local function setaActive()
  if okFFI then return ffi.C.IsSetaActive() end
  return type(GetPlayerActivity)=="function" and GetPlayerActivity()=="seta"
end
local function countdown()
  if not menu.data then return "等待行情" end
  local left=ceil(max(0,menu.data.seconds-max(0,gameTime()-menu.syncTime)))
  if setaActive() then return left>0 and ("SETA · 更新 "..left.." 秒") or "SETA · 更新中" end
  return left>0 and ("下次更新  "..left.." 秒") or "正在更新行情"
end
local function held(d,id,ticket)
  local picks,chosen,index={},nil,1
  for _,p in ipairs(d.positions) do
    if p.symbol==id then
      picks[#picks+1]=p
      if p.ticket==ticket then chosen=p;index=#picks end
    end
  end
  return chosen or picks[1],picks,index
end
local function pending(d) return d and d.pending and d.pending~="" end
local function rerender() menu.dirty=true end
local function send(cmd,n,extra)
  local d=menu.data
  if menu.locked and cmd~="dismiss" and cmd~="confirm" and cmd~="leave" and cmd~="open" then return end
  local payload=extra or {}
  payload.cmd=cmd
  payload.value=n or 0
  payload.rev=payload.rev or (d and d.rev or -1)
  -- Above 2^24 not all cent amounts survive a single-precision UI event.
  -- Both components of a wallet transfer are exact even at the 10M Cr cap.
  local key=(cmd=="deposit" or cmd=="withdraw") and "amount" or (cmd=="confirm" and payload.confirmop and "confirmamount")
  local ct=key and tonumber(payload[key])
  if ct and ct>=16777216 then
    payload.wirecr=floor(ct/100)
    payload.wirect=ct%100
    payload[key]=nil
  end
  AddUITriggeredEvent(menu.name,"action",payload)
end
local function go(page)
    if menu.page==6 and page~=6 then send("scope",0) end
  if page==3 then menu.plainNews=false end
  menu.page=page;menu.subpage=1;menu.feedback=nil;menu.drawFailure=nil
  rerender()
end
local function newDraft(s,d)
  return {side=s.kind==4 and 1 or 0,selling=false,limit=false,price=s.price,qty=d.units or 10,lev=clamp(d.lev or 2,2,maxLev(d)),
    ticket=0,mode="new",amount=50000,trigger=0,enableAuto=false,autoLimit=100000}
end
local function touch(reason)
  menu.feedback=reason
  rerender()
end
local function review(cmd,extra)
  local d=menu.data
  if not d or pending(d) or menu.reviewSent then return end
  extra=extra or {}
  if cmd~="loan" then extra.symbol=d.selected end
  menu.reviewSent=true
  menu.feedback=nil
  send(cmd,0,extra)
end
local adjust, matches
local function choose(id,ticket,mode)
  local d=menu.data
  if not d or pending(d) or not d.items[id] then return end
  menu.page=1
  if not matches(d.items[id],d) then
    menu.group=d.items[id].kind;menu.venue=0;menu.sector="";menu.query="";menu.only="all"
  end
  menu.locate=true
  if id==d.selected then
    menu.draft.ticket=ticket or 0
    menu.draft.mode="new";menu.draft.error=nil
    local pos=held(d,id,ticket)
    if pos and mode then adjust(pos,mode) else touch() end
  else
    menu.wanted={id=id,ticket=ticket,mode=mode}
    send("select",id)
  end
end

-- Native cells use absolute table coordinates and scaled text. Keep the order panel
-- independently scrollable so the current position never falls under the chart.
local function row(t,selectable,bg)
  return t:addRow(selectable or false,bg and {bgColor=bg} or {})
end
local function text(r,x,len,v,col,align,tip,bold)
  local value=type(v)=="function" and v or tostring(v or "")
  local opts={color=col or shade.normal,halign=align or "left",mouseOverText=tip or (type(v)=="string" and v or ""),
    fontsize=menu.fs,height=menu.th}
  if bold then opts.font=Helper.standardFontBold end
  r[x]:setColSpan(len):createText(value,opts)
end
local function line(t,s,col,bg)
  text(row(t,false,bg),1,12,s,col)
end
local function field(t,key,value,col,tip)
  local r=row(t);text(r,1,5,key,shade.soft,"left",tip);text(r,6,7,value,col,"right",tip)
end
local function button(r,x,len,label,fn,active,chosen,hint,col,align)
  local props={active=active~=false and not menu.locked,mouseOverText=hint or label,height=menu.bh}
  if chosen then props.bgColor=type(chosen)=="table" and chosen or shade.focus end
  r[x]:setColSpan(len):createButton(props):setText(label,{halign=align or "center",color=col or shade.normal,fontsize=menu.fs})
  r[x].handlers.onClick=fn
end
local function edit(r,x,len,key,value,placeholder,fn)
  if menu.locked then text(r,x,len,value,shade.soft);return end
  r[x]:setColSpan(len):createEditBox({description=key,defaultText=placeholder,height=menu.bh,
    mouseOverText=placeholder,selectTextOnActivation=true}):setText(tostring(value),{halign="left",fontsize=menu.fs})
  local handlers=r[x].handlers
  handlers.onEditBoxActivated=function() menu.editing=key end
  handlers.onEditBoxDeactivated=function(_,str,changed)
    if menu.editing==key then menu.editing=nil end
    if str and (changed or tostring(value)~=str or (menu.draft and menu.draft.error)) then fn((str:gsub("^%s+",""):gsub("%s+$",""))) end
  end
end
local function dropdown(r,x,len,title,options,current,fn)
  r[x]:setColSpan(len):createDropDown(options,{startOption=tostring(current),active=#options>1 and not menu.locked,
    height=menu.bh,mouseOverText=title}):setTextProperties({fontsize=menu.fs})
  local h=r[x].handlers
  h.onDropDownActivated=function() menu.editing=title end
  h.onDropDownDeactivated=function() if menu.editing==title then menu.editing=nil end end
  h.onDropDownConfirmed=function(_,id)
    menu.editing=nil
    if id then fn(tostring(id)) end
  end
end
local function option(id,label)
  return {id=tostring(id),text=label,icon="",displayremoveoption=false}
end
local function pager(t,key,count,size,always,detail)
  local pages=max(1,ceil(count/size))
  local page=clamp(menu[key] or 1,1,pages)
  menu[key]=page
  if always or pages>1 then
    local r=row(t,true)
    button(r,1,3,detail and "资料上页" or "上一页",function() menu[key]=page-1;rerender() end,page>1)
    text(r,4,6,page.." / "..pages.." · "..count..(detail and " 行" or " 项"),shade.aqua,"center")
    button(r,10,3,detail and "资料下页" or "下一页",function() menu[key]=page+1;rerender() end,page<pages)
  end
  return (page-1)*size+1,min(count,page*size)
end
local function shortName(s)
  return (s.name:gsub("^%u%u%u ",""))
end
local function tipName(s,d)
  local r=d.regions[s.region]
  return s.code.."  "..s.name.."  "..(s.industry or kinds[s.kind]).."  "..(r and r.venue or "全市场").."  "..state(s,d)
end
local function clearScreen()
  menu.group=1;menu.venue=0;menu.sector="";menu.query="";menu.only="all";menu.sort=0;menu.listpage=1
end

local function percent(bp) return fmt("%.2f%%",bp/100) end
local function quoteLoan(bank,principal,term)
  for i,h in ipairs(bank.terms) do
    if h==term then
      local bp=bank.rates[i]+bank.extra
      return bp,ceil(1.0*principal*bp/10000)
    end
  end
  return 0,0
end
local function reviewText(d)
  local s,cmd=d.items[d.selected],d.pending
  local p=held(d,s.id,d.ticket)
  local caption=aim[cmd] or cmd
  if cmd=="subscribe" then return caption.." · 共 "..d.units.." 股，每股 100 Cr" end
  if cmd=="issue" then return caption.." · 创始人保留 80%，开市审核" end
  if cmd=="unsubscribe" then return caption end
  if cmd=="repay" then return "用股票账户偿还 "..cash(min(d.cash,d.debt)).." Cr，剩余 "..cash(max(0,d.debt-d.cash)).." Cr" end
  if cmd=="deposit" or cmd=="withdraw" then
    local path=cmd=="deposit" and "游戏钱包 → 股票账户" or "股票账户 → 游戏钱包"
    return path.."   "..cash(d.amount).." Cr    游戏钱包将"..(cmd=="deposit" and "扣除" or "收到").."这笔资金"
  end
  if cmd=="loan" then
    local bp,interest=quoteLoan(d.bank,d.amount,d.term)
    return "借 "..cash(d.amount).." Cr · "..d.term.." 小时 · "..percent(bp).." · 利息 "..cash(interest).." · "..stamp(d.minute+d.term*60).." 还 "..cash(d.amount+interest)
  end
  if (d.trigger or 0)~=0 then caption=caption:gsub("限价","条件") end
local label=caption.."  "..s.name
  if cmd=="cancel" then return label.."  "..s.size..unit(s).."  @ "..price(s,s.limit) end
  if p and d.ticket==p.ticket then
    label=label.."  #"..p.ticket.."  "..sideName(p)
    if cmd=="guard" then return label..(yes(p.guard) and "  关闭" or "  止损 3% / 止盈 5%") end
    if cmd=="fund" then return label.."  +"..cash(d.amount).." Cr" end
if cmd=="autofund" then return label.."    累计上限 "..cash(d.autocap).." Cr    可自动追加 "..cash(d.autocap-(p.autoUsed or 0)).." Cr" end
if cmd=="stopfund" or cmd=="noexit" then return label end
if cmd=="atexit" then return label.."    "..conditionText(d.trigger)..price(s,d.limit).." 时平掉整笔合约" end
  elseif cmd=="long" or cmd=="short" or cmd=="limitlong" or cmd=="limitshort" then
    label=label.."  "..d.lev.."×"
  end
  local qualifier=(d.trigger or 0)~=0 and ("  "..conditionText(d.trigger)) or "  @ "
return label.."  "..group(cmd=="close" and p and p.qty or d.units)..unit(s)..qualifier..price(s,d.limit>0 and d.limit or s.price)..((d.autocap or 0)>0 and ("    自动追保上限 "..cash(d.autocap).." Cr") or "")
end
-- The web assistant is opt-in. Rendering either page may query the X4 safety
-- flag, but only a player's explicit click may initiate a connection.
local function webProblem()
  local live=menu.live
  if not live then return "网页组件未加载。请检查安装包内的 ui/live.lua，然后完整重启 X4。" end
  return live.restriction() or live.problem
end
local function openWeb()
  if menu.reviewSent or pending(menu.data) then return end
  if menu.live and menu.live.open() then
    if menu.page==8 then
      local msg=menu.feedback
      go(menu.webReturn or 1)
      menu.feedback=msg
    end
  elseif menu.page~=8 then
    menu.webReturn=menu.page==6 and 1 or menu.page
    go(8)
  else rerender() end
end
local function webPage(t)
  local r=row(t,true,shade.low)
  text(r,1,6,"网页交易  /  本机连接",shade.aqua,"left",nil,true)
  button(r,7,3,"重试连接",openWeb,not menu.reviewSent,shade.action)
  button(r,10,3,"返回上一页",function() go(menu.webReturn or 1) end)
  line(t,webProblem() or "请保持游戏运行并启动本机助手，然后点击「重试连接」。",shade.gold)
  line(t,"游戏内交易可以独立使用。开启网页交易前，请依次核对以下条件。",shade.soft)
  line(t,"01    X4 主菜单 → 设置 → 扩展",shade.aqua,shade.low)
  line(t,"确认当前账号已启用 SirNukes Mod Support APIs。扩展列表上方的「受保护的用户界面模式」开启时会禁用网页连接。")
  line(t,"关闭保护会影响所有 UI Mod。仅在信任全部已启用的 UI Mod 时自行决定是否关闭，修改后完整重启 X4。",shade.alert)
  line(t,"02    在 Windows 上启动星海交易助手",shade.aqua,shade.low)
  line(t,"双击项目目录的「启动网页交易.cmd」或独立包中的 X4Markets.Live.exe，保留助手窗口。两种方式任选一种。")
  line(t,"可在本机浏览器打开 http://127.0.0.1:47641 查看连接状态。直接输入地址不会授予交易权限。",shade.soft)
  line(t,"03    在本局授权",shade.aqua,shade.low)
  line(t,"恢复游戏时间，完成待确认操作，再点「网页交易」。助手收到行情后会自动打开已授权的浏览器标签页。")
  line(t,"网页和游戏共用持仓。点「断开网页」可停止共享。钱包划转、借贷和上市只能在游戏内办理。",shade.confirm)
end
local function header(t,d)
  local r=row(t,true,shade.low)
  text(r,1,2,"星海交易所  1.17",shade.aqua,"center",nil,true)
  for i,label in ipairs(tabs) do
    local index=i
    local x=3+(i-1)*2
    local span=i==5 and 1 or 2
    button(r,x,span,menu.narrow and i==5 and "说明" or label,function() go(index) end,not pending(d),i==menu.page)
  end
  button(r,12,1,"关闭",function() menu.onCloseElement("close") end)
  if not d then return end
  r=row(t,false,shade.panel)
  text(r,1,3,"账户净值  "..cash(d.nav),shade.normal,"center","个人权益 "..cash(d.personal).." Cr · 待还含滞纳金 "..cash(d.debt).." Cr",true)
  text(r,4,3,"可用  "..cash(d.cash).." Cr",shade.aqua,"center","委托与申购冻结 "..cash(d.locked+d.frozen).." Cr")
  text(r,7,3,"持仓浮盈  "..cash(d.float,true),paint(d.float,d),"center","按最新价计算，手续费单列",true)
  text(r,10,1,stamp(d.minute),shade.soft,"center","交易所开办后的游戏时长")
  text(r,11,2,countdown,shade.gold,"center","每 60 游戏秒采样。SETA 加快倒计时，暂停游戏时停表。",true)
  if pending(d) then
    r=row(t,true,shade.low)
    text(r,1,8,"请核对  "..reviewText(d),shade.gold)
    local transfer=d.pending=="deposit" or d.pending=="withdraw"
    button(r,9,2,"确认执行",function()
      send("confirm",0,transfer and {confirmop=d.pending,confirmamount=d.amount,rev=d.rev} or {rev=d.rev})
    end,true,transfer and shade.buy or shade.action,transfer and "确认后立即改变游戏钱包余额" or "按本次行情执行，下一轮报价会作废待确认操作")
    button(r,11,2,"取消",function() send("dismiss") end)
  else
    r=row(t,true)
    local live=menu.live
    local linked=live and live.active
    text(r,1,linked and 4 or 6,menu.feedback or d.message,menu.feedback and shade.gold or shade.normal)
    if linked then button(r,5,2,"断开网页",live.stop,true,false,"立即撤销本局网页与分析接口的访问权。已提交的委托仍由游戏处理。") end
    local blocked=live and not linked and live.restriction()
    local caption=linked and (live.ready and "重开网页" or "连接中") or blocked and "网页交易 · 受限" or "网页交易"
    button(r,7,2,caption,openWeb,not menu.reviewSent and (not linked or live.ready),linked and shade.action or shade.focus,
      blocked and (blocked.." 点击查看连接说明。") or "打开本机网页交易台并允许本机只读分析。请先启动星海交易助手。出入金与银行操作仅限游戏内。",blocked and shade.gold or shade.normal)
    if d.debt>0 then
      local wait=d.due-d.minute
      text(r,9,3,(wait>0 and ("还款余 "..wait.." 分") or "逾期").." · "..cash(d.debt),wait<=15 and shade.alert or shade.gold,"right","银行上市 → 星海信贷。仅从股票账户扣款。")
    else
      text(r,9,3,"持仓 "..d.holding.." 笔  ·  挂单 "..d.orders.." 笔",shade.soft,"right")
    end
    button(r,12,1,yes(d.red) and "红涨" or "绿涨",function() send("colors") end,true,false,"切换红涨绿跌 / 绿涨红跌")
  end
end
matches=function(s,d)
  if menu.only=="fav" and not yes(s.fav) then return false end
  if menu.only=="held" and s.qty+s.lots==0 then return false end
  if menu.group~=0 and s.kind~=menu.group then return false end
  if menu.venue>0 and s.region~=menu.venue then return false end
  if menu.sector~="" and menu.group==1 and s.industry~=menu.sector then return false end
  if #menu.query>0 then
    local area=d.regions[s.region]
    local venue=menu.query:upper():match("^%s*(%a%a%a)%-?%s*$")
    if menu.query:upper()=="X族" or menu.query:upper()=="X组" then venue="XEN" end
    if venue then
      for i,v in ipairs(d.regions) do if v.code==venue then return s.region==i end end
    end
    local hay=table.concat({s.code,s.origCode or "",s.name,s.industry or "",s.good or "",s.hq or "",s.analogy or "",area and area.title or "",area and area.venue or "",area and area.currency or ""}," ")
    if not hay:lower():find(menu.query:lower(),1,true) then return false end
  end
  return true
end
local function leftPanel(t,d,height)
  local rows,fields,seen={}, {}, {}
  local options={option(0,"全部交易所")}
  for j,region in ipairs(d.regions) do
    if region.count>0 or region.code=="XEN" then options[#options+1]=option(j,region.code.." · "..region.venue) end
  end
  for _,s in ipairs(d.items) do
    if s.industry and not seen[s.industry] and (menu.venue==0 or menu.venue==s.region) then
      seen[s.industry]=true;fields[#fields+1]=s.industry
    end
    if matches(s,d) then rows[#rows+1]=s end
  end
  table.sort(fields)
  local sectors={option(0,"全部行业")}
  if menu.group==1 then
    for i,f in ipairs(fields) do sectors[#sectors+1]=option(i,f) end
  end
  local current=0
  for i,v in ipairs(fields) do if v==menu.sector then current=i end end
  if menu.sort~=0 then
    table.sort(rows,function(a,b)
      if yes(a.valid)~=yes(b.valid) then return yes(a.valid) end
      local av=abs(menu.sort)==1 and (rate(a) or 0) or a.price
      local bv=abs(menu.sort)==1 and (rate(b) or 0) or b.price
      if av==bv then return a.id<b.id end
      return (menu.sort>0 and av>bv) or (menu.sort<0 and av<bv)
    end)
  end
  local function filter()
    menu.listpage=1;touch()
  end
  local r=row(t,true)
  edit(r,1,10,"检索",menu.query,"代码 / 公司 / 产品 / 总部",function(v) menu.query=v;filter() end)
  button(r,11,2,"清空",function() clearScreen();touch() end,true,false,"恢复股票列表并清除全部筛选")
  r=row(t,true)
  for j,label in ipairs(shortKinds) do
    local k=j
    button(r,j*3-2,3,label,function()
      menu.group=k;menu.sector="";menu.only="all"
      if k==4 then menu.venue=0 end
      filter()
    end,true,menu.group==k)
  end
  r=row(t,true)
  dropdown(r,1,7,"交易所",options,menu.venue,function(id)
    menu.venue=tonumber(id) or 0;menu.sector=""
    if menu.group==4 and menu.venue>0 then menu.group=1 end
    filter()
  end)
  if menu.group==1 then
    dropdown(r,8,5,"行业",sectors,current,function(id) menu.sector=fields[tonumber(id)] or "";filter() end)
  else
    button(r,8,5,"全部品种",function() menu.group=0;menu.sector="";filter() end,true,menu.group==0)
  end
  r=row(t,true)
  for j,mode in ipairs({"all","fav","held"}) do
    local m=mode
    button(r,j*4-3,4,({"全品种","自选","持仓"})[j],function()
      menu.only=m;menu.group=0;menu.sector=""
      filter()
    end,true,menu.only==m and menu.group==0)
  end
  r=row(t,true)
  local function sort(key) menu.sort=menu.sort==key and -key or key;filter() end
  local function marker(key) return menu.sort==key and "↓" or menu.sort==-key and "↑" or "" end
  button(r,1,6,"名称 · "..#rows,function() menu.sort=0;filter() end,true,false,"恢复挂牌顺序。点星号加入自选",shade.soft,"left")
  button(r,7,3,"现价"..marker(2),function() sort(2) end,true,abs(menu.sort)==2,"按现价排序")
  button(r,10,3,"涨跌"..marker(1),function() sort(1) end,true,abs(menu.sort)==1,"股票与派系指数相对前收，其他品种相对上一笔报价")
  local count=clamp(floor((height-t:getFullHeight())/menu.step)-1,4,30)
  local page=clamp(menu.listpage,1,max(1,ceil(#rows/count)))
  if menu.locate then
    for j,s in ipairs(rows) do if s.id==d.selected then page=ceil(j/count) end end
    menu.locate=nil
  end
  menu.listpage=page
  local first=(page-1)*count+1
  for j=first,min(#rows,page*count) do
    local s=rows[j]
    local id=s.id
    local chosen=d.selected==id
    local hint=tipName(s,d)
    local fav=yes(s.fav)
    local col=yes(s.valid) and paint(s.delta,d) or shade.soft
    local bg=chosen and shade.focus or j%2==0 and shade.panel or shade.paper
    local title=menu.venue==0 and s.name or shortName(s)
    if menu.narrow and s.kind==1 and #title>23 then
      title=(menu.venue==0 and (d.regions[s.region].code.." ") or "")..s.good
    end
    r=row(t,true,bg)
    button(r,1,1,fav and "★" or "☆",function() send("fav",id) end,true,bg,fav and "移出自选" or "加入自选",fav and shade.gold or shade.soft)
    local function open() choose(id) end
    button(r,2,5,title,open,true,bg,hint,s.qty+s.lots>0 and shade.gold or chosen and shade.aqua or shade.normal,"left")
    button(r,7,3,yes(s.valid) and price(s,s.price) or "—",open,true,bg,hint,col,"right")
    button(r,10,3,yes(s.open) and (s.band or 0)==0 and change(s) or state(s,d),open,true,bg,hint,yes(s.open) and col or shade.soft,"right")
  end
  if #rows==0 then
    line(t,"没有匹配的标的。",shade.soft)
    button(row(t,true),1,12,"重置筛选",function() clearScreen();touch() end)
  end
  pager(t,"listpage",#rows,count,true)
end

-- The 1-minute tape and the 3-minute OHLC history are populated by the game clock.
-- Larger bars are reductions of real bars. An empty interval contributes no samples.
local function candles(s)
  local series={}
  if not menu.kline then
    for _,p in ipairs(s.tape or {}) do
      series[#series+1]={t=p.t,o=p.c,h=p.c,l=p.c,c=p.c}
    end
  else
    local source=s.bars or {}
    for _,window in ipairs(s.periods or {}) do
      if window.minutes==menu.period and #(window.history or {})>0 then source=window.history;break end
    end
    for _,b in ipairs(source) do
      local at=b.t-b.t%menu.period
      local a=series[#series]
      if a and a.t==at then
        a.l=min(a.l,b.l);a.h=max(a.h,b.h);a.c=b.c
      else
        series[#series+1]={t=at,o=b.o,h=b.h,l=b.l,c=b.c}
      end
    end
  end
  return series
end
local function indicator(bars)
  local fast,slow,signal,sum5,sum20=nil,nil,0,0,0
  for i,b in ipairs(bars) do
    fast=fast and fast+2*(b.c-fast)/13 or b.c
    slow=slow and slow+2*(b.c-slow)/27 or b.c
    b.dif=fast-slow
    signal=signal+0.2*(b.dif-signal)
    b.dea=signal
    b.macd=2*(b.dif-signal)
    sum5=sum5+b.c-(i>5 and bars[i-5].c or 0)
    sum20=sum20+b.c-(i>20 and bars[i-20].c or 0)
    if i>=5 then b.ma5=sum5/5 end
    if i>=20 then b.ma20=sum20/20 end
  end
end
local function barTip(s,b)
  return stamp(b.t).."  开 "..price(s,b.o).."   高 "..price(s,b.h).."   低 "..price(s,b.l).."   收 "..price(s,b.c)
end
-- X4 only emits numeric ticks on axes with non-empty labels. Keep sub-unit
-- intervals binary-exact. The widget derives precision from granularity, so
-- 0.01 and 0.0001 would both be rounded to one decimal in native tick text.
local function tickSize(want)
  if want<=0.125 then return 0.125,3 end
  if want<=0.25 then return 0.25,2 end
  if want<=0.5 then return 0.5,1 end
  local power=1
  while want>10*power do power=power*10 end
  for _,step in ipairs({1,2,5,10}) do
    if want<=step*power then return step*power,0 end
  end
end
local function measure(str,font,size)
  if okFFI then return ffi.C.GetTextWidth(str,font,size),ffi.C.GetTextHeight(str,font,size,0) end
  return #str*size*0.7,size*1.6
end
local function axes(graph,p,s,lo,hi,div,caption,units)
  local n=#p.bars
  local font=Helper.standardFont
  local size=Helper.scaleFont(font,menu.fs)
  local style={font=font,fontsize=size,color=shade.soft}
  local label=menu.kline and ("K 线序号 · "..menu.period.." 分钟") or "报价序号 · 每游戏分钟"
  local xstep=max(1,ceil(n/7))
  local xoffset=xstep>1 and 1 or 0
  graph:setXAxis({startvalue=0,endvalue=n+1,granularity=xstep,offset=xoffset,
    grid=true,gridcolor=shade.grid,color=shade.soft,unittext=""})
  graph:setXAxisLabel(label,style)
  local _,th=measure("0",font,size)
  local ticks=clamp(floor((p.height-2.5*th-15)/max(1,th*1.7)),2,6)
  lo,hi=lo/div,hi/div
  local pad=max(0.001,(hi-lo)*0.06)
  local step,decimals=tickSize((hi-lo+2*pad)/ticks)
  local a,b=floor((lo-pad)/step),ceil((hi+pad)/step)
  if b-a<2 then
    if (lo+hi)<(a+b)*step then a=a-1 else b=b+1 end
  end
  graph:setYAxis({startvalue=a*step,endvalue=b*step,granularity=step,offset=0,
    grid=true,gridcolor=shade.grid,color=shade.soft,unittext=units})
  graph:setYAxisLabel(caption,style)
  -- Match the native full-screen graph's five-pixel border and tick gutters.
  local width=0
  for i=a,b do
    local v=i*step
    local labelText=(v<0 and "-" or "")..group(floor(abs(v)))
    if decimals>0 then labelText=labelText..fmt("%."..decimals.."f",abs(v)%1):sub(2) end
    local w=measure(labelText,font,size)
    width=max(width,w)
  end
  local xwidth=measure(tostring(xoffset+floor((n+1-xoffset)/xstep)*xstep),font,size)
  local _,yh=measure(caption,font,size)
  local _,xh=measure(label,font,size)
  p.left=p.x+10+yh+width
  p.right=p.x+graph:getWidth()-5-xwidth/2
  p.top=p.y+5+th/2
  p.bottom=p.y+p.height-10-xh-th
end
-- Follow the nearest observation anywhere in the plot. No order event or
-- table rebuild is needed. A missing selection API only hides the crosshair.
local function pollChart()
  local p=menu.probe
  if not p or type(GetLocalMousePosition)~="function" then return end
  local x,y=GetLocalMousePosition()
  local index
  if x and y and not menu.editing and p.right>p.left then
    x,y=x+Helper.viewWidth/2,Helper.viewHeight/2-y
    if x>=p.left and x<=p.right and y>=p.top and y<=p.bottom then
      index=clamp(floor((x-p.left)*(#p.bars+1)/(p.right-p.left)+0.5),1,#p.bars)
    end
  end
  if index==p.index then return end
  local target=p.points[index or p.index]
  p.index=index
  if target and p.graph.id and type(SelectGraphDataPoint)=="function" then
    pcall(SelectGraphDataPoint,p.graph.id,target[1],target[2],index~=nil)
  end
end
local function drawGraph(t,p,s,d,height)
  local n=#p.bars
  local frame,panel=menu.frame.properties,t.properties
  p.height=height
  p.x=frame.x+panel.x
  p.y=frame.y+panel.y+t:getFullHeight()+Helper.borderSize
  local graph=row(t)[1]:setColSpan(12):createGraph({height=height,scaling=false,bgColor=shade.paper})
  p.graph=graph
  p.points={}
  local count=0
  local function record(col,width,tip,marker)
    count=count+1
    return graph:addDataRecord({linetype="normal",linewidth=width,linecolor=col,markertype="square",
      markersize=marker or 2,markercolor=col,mouseOverText=tip})
  end
  local bars=p.bars
  local div=ratio(s)
  local caption,units="价格","Cr"
  if s.kind==3 then div=1;caption="汇率 ×10000";units=""
  elseif s.kind==2 then caption="指数";units="点" end
  if menu.macd then
    local bound=0
    for _,b in ipairs(bars) do bound=max(bound,abs(b.dif),abs(b.dea),abs(b.macd)) end
    caption,units="MACD",""
    if bound/ratio(s)<0.3 then
      div=ratio(s)/10000;caption="MACD ×10000"
    else
      div=ratio(s)
    end
    local zero=record(shade.grid,2,"零轴")
    zero:addData(1,0);zero:addData(n,0)
    local dif=record(shade.aqua,2,"DIF 12 / 26",3)
    local dea=record(shade.gold,2,"DEA 9",3)
    local hist=record(shade.mute,2,"MACD",5)
    for j,b in ipairs(bars) do
      dif:addData(j,b.dif/div)
      dea:addData(j,b.dea/div)
      hist:addData(j,b.macd/div)
      p.points[j]={count,j}
    end
    axes(graph,p,s,-bound,bound,div,caption,units)
  else
    local low,high=bars[1].l,bars[1].h
    local trend=not menu.kline and record(shade.aqua,2,s.name.." · 报价",5)
    local ma5=menu.ma and bars[n-1].ma5 and record(shade.gold,2,"MA5")
    local ma20=menu.ma and bars[n-1].ma20 and record(shade.mute,2,"MA20")
    for j,b in ipairs(bars) do
      low=min(low,b.l);high=max(high,b.h)
      if trend then
        trend:addData(j,b.c/div)
        p.points[j]={1,j}
      else
        local tip=barTip(s,b)
        local c=paint(b.c-b.o,d)
        if b.h>b.l then
          local wick=record(c,2,tip)
          wick:addData(j,b.l/div);wick:addData(j,b.h/div)
        end
        local dx=b.o==b.c and 0.17 or 0
        local body=record(c,dx==0 and 8 or 2,tip,4)
        body:addData(j-dx,b.o/div);body:addData(j+dx,b.c/div)
        p.points[j]={count,2}
      end
      if ma5 and b.ma5 then
        low=min(low,b.ma5);high=max(high,b.ma5)
        ma5:addData(j,b.ma5/div)
      end
      if ma20 and b.ma20 then
        low=min(low,b.ma20);high=max(high,b.ma20)
        ma20:addData(j,b.ma20/div)
      end
    end
    for _,mark in ipairs(p.levels) do
      local guide=record(mark.color,2,mark.label)
      guide:addData(1,mark.value/div);guide:addData(n,mark.value/div)
      low=min(low,mark.value);high=max(high,mark.value)
    end
    axes(graph,p,s,low,high,div,caption,units)
  end
  menu.probe=p
end
-- A permanent position strip doubles as the legend. Distant levels remain
-- visible as labelled arrows without flattening an intraday chart.
local function chartPositions(t,s,d,bars)
  local levels={}
  local p,all,index=held(d,s.id,menu.draft.ticket)
  local mark=s.unpriced and #bars>0 and bars[#bars].c or s.price
  local lo,hi=mark,mark
  for _,b in ipairs(bars) do lo=min(lo,b.l);hi=max(hi,b.h) end
  local slack=max(2,(hi-lo)*0.6,mark*0.002)
  local function level(label,value,color)
    if not value or value<=0 then return label.." —" end
    local tag=label.." "..price(s,value)
    if not menu.macd and #bars>=2 then
      if value<lo-slack then return tag.." ↓" end
      if value>hi+slack then return tag.." ↑" end
      levels[#levels+1]={value=value,label=tag,color=color}
    end
    return tag
  end
  if p then
    local r=row(t,#all>1,shade.low)
    local name="#"..p.ticket.."  "..sideName(p)
    if #all>1 then
      button(r,1,4,name.." · "..index.."/"..#all.." ›",function()
        menu.draft.ticket=all[index%#all+1].ticket
        menu.draft.mode="new";menu.draft.error=nil;touch()
      end,true,shade.focus,"切换本标的下一笔持仓，与右侧操作同步",shade.aqua)
    else text(r,1,4,name,shade.aqua,"left",nil,true) end
    text(r,5,3,group(p.qty).." "..unit(s),shade.normal,"center")
    text(r,8,5,"浮盈 "..cash(p.pnl,true).."  "..roi(p),paint(p.pnl,d),"right",nil,true)
    r=row(t,false,shade.paper)
    text(r,1,4,level("均价",p.entry,shade.confirm),shade.confirm)
    if p.side==0 then
      text(r,5,4,"现货 · 无强平",shade.soft,"center")
    else
      text(r,5,4,level("强平",p.liq,shade.alert),shade.alert,"center")
    end
    text(r,9,4,(p.side==0 and "成本 " or "保证金 ")..cash(p.margin),shade.normal,"right")
    if p.side~=0 and ((p.exitWhen or 0)~=0 or (p.autoCap or 0)>0) then
r=row(t)
text(r,1,6,(p.exitWhen or 0)~=0 and level("平仓 "..conditionText(p.exitWhen),p.exitPrice,shade.aqua) or "未设到价平仓",shade.aqua)
text(r,7,6,(p.autoCap or 0)>0 and ("自动追保余 "..cash(p.autoCap-(p.autoUsed or 0))) or "自动追保关闭",shade.gold,"right")
end
if p.side~=0 and yes(p.guard) then
      local sign=p.side
      local sl=p.entry*(1-0.03*sign)
      local tp=p.entry*(1+0.05*sign)
      text(row(t),1,12,"止损 "..price(s,sign==1 and floor(sl+1e-6) or ceil(sl-1e-6)).."    止盈 "..price(s,sign==1 and ceil(tp-1e-6) or floor(tp+1e-6)).."    追加保证金 "..cash(p.extra),shade.soft,"center")
    end
  end
  if s.order~=0 then
    local side=orderName[s.order]..(abs(s.order)==2 and (" "..s.orderlev.."×") or "")
    local r=row(t,false,shade.panel)
    text(r,1,4,"挂单 · "..side,shade.gold)
    text(r,5,4,level((s.trigger or 0)==0 and "限价" or conditionText(s.trigger),s.limit,shade.gold),shade.gold,"center")
    text(r,9,4,group(s.size).." "..unit(s)..(pausedOrder(s,d) and " 超上限暂停" or " 待成交"),shade.gold,"right")
  end
  return levels
end
local function openRelated()
  menu.newsReturn=menu.page==7 and 7 or 1
  menu.relationScope=0;menu.plainNews=false
  go(9)
end
local function headline(n)
  if not n then return "暂时没有相关消息" end
  return stamp(n.minute).."  "..n.reason.."  "..n.text
end
local function chartPanel(t,s,d,height)
  local region=d.regions[s.region]
  local col=yes(s.valid) and paint(s.delta,d) or shade.soft
  local r=row(t,false,shade.low)
  text(r,1,6,s.name.."  "..s.code,shade.normal,"left",tipName(s,d),true)
  text(r,7,3,yes(s.valid) and price(s,s.price) or "—",col,"right",nil,true)
  text(r,10,3,change(s),col,"right",nil,true)
  r=row(t,true)
  local sub = (region and region.venue or "星海交易所").."  /  "..(s.industry or kinds[s.kind])
  if s.kind==1 and region then
    local size=s.network=="haul" and ((region.tradeCount or "—").." 艘矿运船") or ((s.plants or "—").." 座基地")
    sub=region.code.." · "..size.." · "..(s.good or "主营待采样")
  end
  text(r,1,4,sub,shade.aqua,"left",sub.."  "..tipName(s,d))
  button(r,5,2,"相关消息 "..#d.related,openRelated,true,shade.focus,headline(d.related[1]),shade.gold)
  button(r,7,2,s.kind==1 and "公司详情" or "品种详情",function()
    menu.detailPage=1;go(7)
  end,true,shade.focus,"在独立页面查看 "..s.code.." 的完整资料。返回后保留筛选、图表和下单草稿。",shade.aqua)
  local clock=region and s.kind<=2 and (" · "..venueTime(region,d)) or ""
  text(r,9,4,state(s,d)..clock,yes(s.open) and shade.confirm or shade.gold,"right")
  r=row(t,true)
  button(r,1,2,"分时",function() menu.kline=false;menu.macd=false;touch() end,true,not menu.kline and not menu.macd,"每游戏分钟一次成交参考价")
  button(r,3,2,"K 线",function() menu.kline=true;menu.macd=false;touch() end,true,menu.kline and not menu.macd)
  local opts={option(3,"3 分钟"),option(6,"6 分钟"),option(15,"15 分钟"),option(30,"30 分钟")}
  dropdown(r,5,3,"K 线周期",opts,menu.period,function(id) menu.period=tonumber(id) or 3;menu.kline=true;menu.macd=false;touch() end)
  button(r,8,2,"MA",function() menu.ma=menu.macd or not menu.ma;menu.macd=false;touch() end,true,menu.ma and not menu.macd,"显示 MA5 和 MA20 均线")
  button(r,10,3,"MACD",function() menu.macd=not menu.macd;touch() end,true,menu.macd,"切换价格与 MACD 图。12 / 26 / 9，以首价初始化。")
  local bars=candles(s)
  local n=#bars
  if n==0 then
    chartPositions(t,s,d,bars)
    line(t,state(s,d).." · 暂无有效成交参考价。收到有效行情后开始记录。",shade.gold)
    line(t,s.why,shade.soft)
    if s.hint then line(t,s.hint) end
    return
  end
  indicator(bars)
  -- One native graph, 200 points in total. Compute indicators before cropping.
  local samples=n
  local limit=menu.kline and 24 or (menu.macd and 64 or 72)
  while #bars>limit do table.remove(bars,1) end
  n=#bars
  local p={bars=bars,levels=chartPositions(t,s,d,bars)}
  local last=bars[n]
  local low,high=last.l,last.h
  for _,b in ipairs(bars) do low=min(low,b.l);high=max(high,b.h) end
  local span=stamp(bars[1].t).." — "..stamp(last.t).."    高 "..price(s,high).."    低 "..price(s,low).."    "..n.." 个报价"
  local function reading()
    local b=bars[p.index or n]
    if menu.kline then return barTip(s,b) end
    if not p.index then return span end
    return stamp(b.t).."    报价 "..price(s,b.c).."    区间高 "..price(s,high).."    区间低 "..price(s,low)
  end
  if n<2 then
    line(t,reading(),shade.soft)
    line(t,menu.kline and "首根 K 线形成中。下个周期起显示走势。" or "已收到首笔报价。下次有效采样后显示折线。",shade.gold)
    line(t,s.why,shade.aqua)
    if s.hint then line(t,s.hint) end
    return
  end
  local function info()
    local b=bars[p.index or n]
    local label=p.index and ("第 "..p.index.." / "..n) or "悬停读数"
    if menu.macd then
      local div=ratio(s)
      local prefix=menu.kline and (menu.period.." 分") or "分时"
      if samples<26 then prefix=prefix.." 预热 "..samples.."/26" end
      return prefix..fmt("   DIF %+.4f   DEA %+.4f   MACD %+.4f",b.dif/div,b.dea/div,b.macd/div)
    end
    if menu.ma then
      label=label.."   MA5 "..(b.ma5 and price(s,b.ma5) or "—").."   MA20 "..(b.ma20 and price(s,b.ma20) or "—")
    end
    return label
  end
  if menu.simple then
    line(t,reading(),shade.soft)
    for j=max(1,n-4),n do line(t,barTip(s,bars[j]),paint(bars[j].c-bars[j].o,d)) end
  else
    text(row(t,false,shade.low),1,12,reading,shade.normal,"center","移到图内，查看对应的时间和报价")
    text(row(t),1,12,info,shade.gold,"center","移出图表恢复最新数据。横轴按有效报价排列，跳过休市和缺价。")
    drawGraph(t,p,s,d,max(118,height-t:getFullHeight()-2*Helper.borderSize-3))
  end
end

-- Display-only estimates. The MD script checks the submitted symbol and revision and
-- recomputes all fees, margin and liquidation thresholds from the saved position.
local function fee(gross) return ceil(gross/1000) end
local function liquidation(side,lev,basis,qty,extra)
  if side==0 or qty<=0 then return 0 end
  local loss=ceil(basis*3.0/(4*lev))+(extra or 0)
  if side==1 then return max(0,floor((basis-loss)/qty)) end
  return ceil((basis+loss)/qty)
end
local function liqText(s,n)
  return n>0 and price(s,n) or "—"
end
local function freeStock(s) return max(0,s.qty-(s.order==-1 and s.size or 0)) end
local function budget(cashAvailable,cap,cost)
  local lo,hi=0,max(0,cap)
  while lo<hi do
    local mid=floor((lo+hi+1)/2)
    if cost(mid)<=cashAvailable then lo=mid else hi=mid-1 end
  end
  return lo
end
local function estimate(s,d,q,p)
  local op=q.mode
  local adjust=op~="new"
  local side=adjust and p.side or q.side
  local lev=adjust and p.lev or (side==0 and 1 or q.lev)
  local limit=not adjust and q.limit
  local sell=not adjust and side==0 and q.selling
  local units=op=="close" and p.qty or q.qty
  local quote=limit and q.price or s.price
  local atBand=not sell and (op=="new" or op=="increase") and ((s.band==1 and side~=-1) or (s.band==-1 and side==-1))
  local marketable=not atBand and q.trigger==0 and limit and yes(s.open) and ((not sell and side~=-1 and s.price<=quote) or ((sell or side==-1) and s.price>=quote))
  if marketable then quote=s.price end
  local gross=1.0*quote*units
  local e={qty=units,price=quote,lev=lev,side=side,gross=gross,fee=fee(gross),limit=limit,marketable=marketable,
    cmd=op,cap=0,occupy=0}
  local high=side==0 and 1000000-s.qty or 1000000
  if op=="fund" then
    e.occupy=q.amount;e.fee=0;e.cap=min(1000000000,d.cash)
    e.left=p.qty;e.basis=p.basis;e.margin=p.margin+q.amount;e.extra=p.extra+q.amount
  elseif op=="reduce" or op=="close" then
    e.cap=side==0 and min(freeStock(s),p.qty) or p.qty
    e.left=max(0,p.qty-units)
    local cutBasis=floor(1.0*p.basis*units/p.qty+0.5)
    e.basis=p.basis-cutBasis
    e.extra=p.extra-floor(1.0*p.extra*units/p.qty+0.5)
    e.margin=ceil(e.basis/lev)+e.extra
    e.release=p.margin-e.margin
    local pl=(gross-cutBasis)*(side==-1 and -1 or 1)
    e.credit=max(0,e.release+pl-e.fee)
    e.net=e.credit-e.release-floor(1.0*p.paid*units/p.qty+0.5)
  elseif op=="increase" then
    e.left=p.qty+units
    e.basis=p.basis+gross
    e.extra=p.extra
    e.margin=ceil(e.basis/lev)+e.extra
    e.occupy=e.margin-p.margin+e.fee
    e.cap=budget(d.cash,min(high,1000000-p.qty),function(n)
      local notional=1.0*quote*n
      return ceil((p.basis+notional)/lev)+p.extra-p.margin+fee(notional)
    end)
  elseif sell then
    e.cmd=limit and "ask" or "sell"
    e.cap=freeStock(s);e.credit=gross-e.fee
  else
    if limit then e.cmd=side==0 and "bid" or side==1 and "limitlong" or "limitshort"
    else e.cmd=side==0 and "buy" or side==1 and "long" or "short" end
    e.left=units;e.basis=gross;e.extra=0
    e.margin=ceil(gross/lev)
    e.occupy=e.margin+e.fee
    e.cap=budget(d.cash,high,function(n)
      local notional=1.0*quote*n
      return ceil(notional/lev)+fee(notional)
    end)
  end
  if e.left and e.left>0 then
    e.avg=e.basis/e.left
    e.liq=liquidation(side,lev,e.basis,e.left,e.extra)
  end
  if q.error then e.error=q.error
  elseif (op=="new" or op=="increase") and side~=0 and lev>maxLev(d) then e.error="当前最高 "..maxLev(d).."×，请到银行 → 交易员等级调整。"
  elseif atBand and not limit then e.error="触及涨跌停，暂停同方向开仓或补仓"
  elseif op~="fund" and not yes(s.open) and not (limit and yes(s.valid) and (s.kind~=1 or yes(s.ready))) then e.error=state(s,d).." · 当前不能成交"
  elseif d.debt>0 and d.minute>=d.due and not sell and op~="close" and op~="reduce" then e.error="贷款逾期，请先还款或减仓"
  elseif limit and s.order~=0 then e.error="已有委托，请先撤单"
  elseif limit and (q.price<1 or q.price>10000000) then e.error="请检查限价"
  elseif op=="fund" and (q.amount<1 or q.amount>e.cap) then e.error="请检查追加金额和可用资金"
  elseif op~="fund" and (units<1 or units>e.cap) then
    e.error=e.credit and "数量不足，请检查冻结或减仓数量" or "可用资金不足或数量超出上限"
  end
  return e
end
local function numeric(r,x,len,key,value,mult,high,fn)
  local q=menu.draft
  local digits=mult==10000 and 4 or mult==100 and 2 or 0
  local shown=fmt("%."..digits.."f",value/mult)
  edit(r,x,len,key,shown,key.." · 输入后回车",function(raw)
    local clean=raw:gsub(",","")
    local frac=clean:match("%.(%d+)$")
    local n=tonumber(clean)
    if not n or not clean:match("^%d+%.?%d*$") or (frac and #frac>digits) or n*mult<0.99999 or n*mult>high+0.00001 then
      q.error=key.."无效，请重新填写"
      touch(q.error)
    else
      q.error=nil;fn(floor(n*mult+0.5));touch()
    end
  end)
end
local function stepper(t,key,value,mult,high,fn)
  local r=row(t,true)
  text(r,1,3,key,shade.soft)
  local function put(n) menu.draft.error=nil;fn(clamp(n,1,high));touch() end
  local step=key=="数量" and (menu.qtyStep or 1) or 1
  button(r,4,2,"−",function() put(value-step) end,value>1,false,"减少 "..step)
  numeric(r,6,5,key,value,mult,high,fn)
  button(r,11,2,"+",function() put(value+step) end,value<high,false,"增加 "..step)
  if key=="数量" then
    r=row(t,true)
    local units=unit(menu.data.items[menu.data.selected])
    for j,n in ipairs({10,100,1000}) do
      local amount=n
      button(r,2*j-1,2,group(n)..units,function() put(amount) end,n<=high,n==value,"填写 "..group(n).." "..units)
    end
    local choices={}
    for _,n in ipairs({1,10,100,1000}) do choices[#choices+1]=option(n,"步长 "..group(n)) end
    dropdown(r,7,6,"数量步长",choices,step,function(id) menu.qtyStep=tonumber(id) or 1;touch() end)
  end
end
local function percents(t,total,fn)
  local r=row(t,true)
  for j,x in ipairs(pctSteps) do
    local pct=x
    button(r,2*j-1,j==5 and 4 or 2,pct==100 and "全部" or pct.."%",function()
      menu.draft.error=nil
      fn(max(1,floor(1.0*total*pct/100)))
      touch()
    end,total>0)
  end
end
local function leverage(t,q)
  local top=maxLev(menu.data)
  local r=row(t,true)
  -- X4 validates the entire row in UpdateFrame. Keep other controls off the slider row.
  text(r,1,3,"杠杆",shade.soft)
  if not menu.simple then
    r[4]:setColSpan(9):createSliderCell({min=2,max=top,step=1,start=q.lev,suffix="×",hideMaxValue=true,
      height=menu.bh,readOnly=menu.locked,forceArrows=true,mouseOverText="2 至 "..top.." 倍逐仓杠杆"})
    local h=r[4].handlers
    h.onSliderCellActivated=function() menu.editing="lev" end
    h.onSliderCellChanged=function(_,value)
      if tonumber(value) then q.lev=clamp(floor(tonumber(value)+0.5),2,top);touch() end
    end
    h.onSliderCellDeactivated=function() menu.editing=nil;rerender() end
  else
    text(r,4,9,q.lev.."×",shade.gold,"right")
  end
  r=row(t,true)
  for j,v in ipairs(leverSteps) do
    local lev=v
    button(r,j*2-1,2,v.."×",function() q.lev=lev;touch() end,v<=top,q.lev==lev,v>top and "到银行 → 交易员等级查看" or nil)
  end
  if top>100 then
    r=row(t,true)
    for j,v in ipairs({200,500,1000}) do
      local lev=v
      button(r,j*4-3,4,v.."×",function() q.lev=lev;touch() end,v<=top,q.lev==lev)
    end
  end
end
adjust=function(p,op)
  local q=menu.draft
  q.ticket=p.ticket;q.mode=op;q.error=nil
  if op=="reduce" then q.qty=max(1,floor(p.qty/2)) end
  if op=="increase" then q.qty=p.qty end
  if op=="fund" then q.amount=min(50000,max(1,menu.data.cash)) end
if op=="policy" then
  q.fundCap=(p.autoCap or 0)>0 and p.autoCap or min(1000000000,(p.autoUsed or 0)+100000)
  q.exitWhen=(p.exitWhen or 0)~=0 and p.exitWhen or p.side
  local s=menu.data.items[p.symbol]
  q.exitPrice=(p.exitPrice or 0)>0 and p.exitPrice or max(1,floor(s.price*(1+q.exitWhen*0.03)+0.5))
end
  touch()
end
local function positionCard(t,s,d,p,picks,index)
  local q=menu.draft
  local r=row(t,p and #picks>1 or false,shade.low)
  if not p then
    text(r,1,12,"当前持仓  ·  暂无",shade.soft);return
  end
  text(r,1,7,"当前持仓  #"..p.ticket.."  "..sideName(p),shade.aqua,"left","按持仓编号独立结算",true)
  if #picks>1 then
    local function switch(delta)
      local target=picks[(index+delta-1)%#picks+1]
      q.ticket=target.ticket;q.mode="new";q.error=nil;touch()
    end
    button(r,8,1,"‹",function() switch(-1) end,true,false,"上一笔")
    text(r,9,3,index.."/"..#picks,shade.soft,"center")
    button(r,12,1,"›",function() switch(1) end,true,false,"下一笔")
  else text(r,8,5,"1 笔",shade.soft,"right") end
  r=row(t)
  text(r,1,7,"浮盈  "..cash(p.pnl,true),paint(p.pnl,d),"left","未扣平仓费",true)
  text(r,8,5,roi(p),paint(p.pnl,d),"right","浮盈除以占用资金",true)
  r=row(t)
  text(r,1,6,group(p.qty).." "..unit(s),shade.normal,"left","持有数量")
  text(r,7,6,"均价 "..price(s,p.entry),shade.normal,"right")
  if p.side~=0 then
    r=row(t)
    text(r,1,6,"保证金 "..cash(p.margin),shade.normal)
    text(r,7,6,"强平 "..liqText(s,p.liq),shade.gold,"right")
  end
  r=row(t,true)
  local blocked=p.side~=0 and p.lev>maxLev(d)
  button(r,1,4,"补仓",function() adjust(p,"increase") end,yes(s.open) and not blocked,q.mode=="increase" and shade.action or shade.focus,blocked and "超过当前杠杆上限，仍可追保、减仓或平仓" or "按市价买入更多，合入本笔并重算均价")
  button(r,5,4,"减仓",function() adjust(p,"reduce") end,yes(s.open),q.mode=="reduce","指定本笔数量，按比例释放资金")
  button(r,9,4,"平仓",function() adjust(p,"close") end,yes(s.open),q.mode=="close","一次卖出或平掉本笔全部数量")
  if p.side~=0 then
    r=row(t,true)
    button(r,1,6,"追加保证金",function() adjust(p,"fund") end,true,q.mode=="fund","只增加本笔保证金，数量和均价不变")
    button(r,7,6,yes(p.guard) and "止盈损 · 开" or "止盈损 · 关",function() review("guard",{ticket=p.ticket}) end,true,yes(p.guard),"按本笔均价设置 3% 止损、5% 止盈")
if q.mode~="policy" then
button(row(t,true),1,12,"自动追保 / 到价平仓",function() adjust(p,"policy") end,true,q.mode=="policy" or (p.autoCap or 0)>0 or (p.exitWhen or 0)~=0,"本笔合约独立设置，只有股票账户可用现金参与追保")
end
  end
end

local function protectionPanel(t,s,d,q,p)
  local used,cap=p.autoUsed or 0,p.autoCap or 0
  local function submit(cmd,args)
    if menu.data~=d or menu.editing or menu.dirty or q.error then
      touch("行情或输入已改变，请核对设置。");return
    end
    args=args or {};args.ticket=p.ticket;review(cmd,args)
  end
  line(t,"自动追保 · 仅限本合约",shade.aqua,shade.low)
  field(t,"累计已追",cash(used).." Cr")
  field(t,"当前剩余",cap>0 and (cash(max(0,cap-used)).." Cr") or "关闭",shade.gold)
  field(t,"股票现金可用",cash(max(0,d.cash-d.debt)).." Cr")
  local r=row(t,true)
  text(r,1,5,"累计上限 Cr",shade.soft)
  numeric(r,6,7,"累计上限",q.fundCap,100,1000000000,function(n) q.fundCap=n end)
  if q.error then line(t,q.error,shade.alert)
  elseif q.fundCap<=used then line(t,"上限须超过已追金额。",shade.alert)
  else field(t,"设置后可追",cash(q.fundCap-used).." Cr",shade.aqua) end
  r=row(t,true)
  button(r,1,7,"预览自动追保",function() submit("autofund",{autocap=q.fundCap}) end,
      not q.error and q.fundCap>used and (d.debt==0 or d.minute<d.due),shade.action,"确认后，从下一笔有效报价起检查；设置时不冻结资金。")
  button(r,8,5,"关闭追保",function() submit("stopfund") end,cap>0 and not q.error)
  line(t,"剩余权益 ≤ 基础保证金的一半时",shade.soft)
  line(t,"尝试补回基础额，保留还贷款项。",shade.soft)
  line(t,"补后仍会强平时不扣。",shade.soft)
  line(t,"到价平仓 · 整笔合约",shade.aqua,shade.low)
  field(t,"当前条件",(p.exitWhen or 0)~=0 and (conditionText(p.exitWhen)..price(s,p.exitPrice)) or "关闭",shade.gold)
  r=row(t,true)
  button(r,1,6,"涨至平仓",function() q.exitWhen=1;touch() end,true,q.exitWhen==1)
  button(r,7,6,"跌至平仓",function() q.exitWhen=-1;touch() end,true,q.exitWhen==-1)
  stepper(t,"平仓价",q.exitPrice,ratio(s),10000000,function(v) q.exitPrice=v end)
  if (q.exitWhen==1 and s.price>=q.exitPrice) or (q.exitWhen==-1 and s.price<=q.exitPrice) then line(t,"现价已满足，下次报价可能触发。",shade.gold) end
  r=row(t,true)
  button(r,1,7,"预览到价平仓",function() submit("atexit",{trigger=q.exitWhen,limit=q.exitPrice}) end,not q.error,shade.action,"触发时以当期价格平掉该编号的全部剩余数量")
  button(r,8,5,"撤销平仓",function() submit("noexit") end,(p.exitWhen or 0)~=0 and not q.error)
end

local function ticketPanel(t,s,d)
  if s.unpriced then
    line(t,"待报价  ·  "..shortName(s),shade.gold,shade.low)
    line(t,"当前没有有效价格，已暂停下单。",shade.gold)
    line(t,"下次采样后自动更新，可先查看其他标的。",shade.soft)
    if s.order~=0 then button(row(t,true),1,12,"撤单",function() review("cancel") end) end
    return
  end
  local q=menu.draft
  local p,picks,index=held(d,s.id,q.ticket)
  if q.mode~="new" and (not p or p.ticket~=q.ticket) then
    q.mode="new";q.ticket=0;q.error=nil
  end
  local op=q.mode
  local editing=op~="new"
  local e=op~="policy" and estimate(s,d,q,p) or nil
  local hasAction=editing or q.side~=0
  local r=row(t,hasAction,shade.low)
  text(r,1,hasAction and 8 or 12,(editing and aim[op] or "下单").."  ·  "..shortName(s),shade.aqua,"left",tipName(s,d),true)
  if not editing and q.side~=0 then
    button(r,9,4,"上限 "..maxLev(d).."×",function() menu.banking=5;go(4) end,true,shade.focus,"前往银行 · 交易员等级")
  end
  if editing then
    button(r,9,4,"开新仓",function() q.mode="new";q.error=nil;touch() end,true,false,"退出持仓调整")
    positionCard(t,s,d,p,picks,index)
    if op=="policy" then protectionPanel(t,s,d,q,p);return end
    if op=="fund" then
      r=row(t,true)
      text(r,1,5,"追加金额 Cr",shade.soft)
      numeric(r,6,7,"追加金额",q.amount,100,1000000000,function(v) q.amount=v end)
      percents(t,e.cap,function(v) q.amount=v end)
      line(t,"只调保证金，数量和均价不变。",shade.soft)
    else
      if op~="close" then
        stepper(t,"数量",q.qty,1,1000000,function(v) q.qty=v end)
        percents(t,p.qty,function(v) q.qty=v end)
        field(t,op=="increase" and "最多可补" or "最多可减",group(e.cap).." "..unit(s))
      end
      field(t,"当前价格",price(s,s.price))
      field(t,"成交金额",cash(e.gross).." Cr")
      field(t,"手续费 0.1%",cash(e.fee).." Cr",shade.soft)
    end
    if not e.error then
      if op~="fund" then field(t,"持有数量",group(p.qty).." → "..group(e.left),shade.aqua) end
      if e.avg and op=="increase" then field(t,"持仓均价",price(s,p.entry).." → "..price(s,e.avg),shade.aqua) end
      if p.side~=0 and e.left>0 then
        field(t,"保证金",cash(p.margin).." → "..cash(e.margin))
        field(t,"强平价",liqText(s,p.liq).." → "..liqText(s,e.liq),shade.gold)
      end
      if e.credit then
        field(t,"释放资金",cash(e.release).." Cr")
        field(t,"扣费净损益",cash(e.net,true).." Cr",paint(e.net,d),"含本次平仓费和分摊的开仓费。已付的费用不会重复扣除")
        field(t,"预计到账",cash(e.credit).." Cr",shade.aqua)
      else
        field(t,"新增占用",cash(e.occupy).." Cr",shade.aqua)
      end
    end
  else
    r=row(t,true)
    button(r,1,6,"现货",function() q.side=0;q.selling=false;touch() end,s.kind~=4,q.side==0,"全额买入，卖出按先买先卖")
    button(r,7,6,"合约",function() q.side=1;q.selling=false;touch() end,true,q.side~=0,"多空合约，当前最高 "..maxLev(d).."×")
    r=row(t,true)
    local spot=q.side==0
    local up=not q.selling and q.side~=-1
    local upBG=yes(d.red) and shade.buy or shade.sell
    local downBG=yes(d.red) and shade.sell or shade.buy
    button(r,1,6,spot and "买入" or "做多",function() q.side=spot and 0 or 1;q.selling=false;touch() end,true,up and upBG)
    button(r,7,6,spot and "卖出" or "做空",function() q.side=spot and 0 or -1;q.selling=spot;touch() end,true,not up and downBG)
    r=row(t,true)
    button(r,1,4,"市价",function() q.limit=false;q.trigger=0;q.error=nil;touch() end,true,not q.limit,"按当前参考价整笔成交")
    button(r,5,4,"限价",function() q.limit=true;q.trigger=0;q.price=s.price;q.error=nil;touch() end,true,q.limit and q.trigger==0,"买入不高于限价，卖出不低于限价")
    button(r,9,4,"条件单",function()
      q.limit=true;q.trigger=up and -1 or 1;q.price=clamp(floor(s.price*(1+0.01*q.trigger)+.5),1,10000000);q.error=nil;touch()
    end,true,q.limit and q.trigger~=0,"自行选择涨至或跌至，收盘时继续保留")
    if q.limit and q.trigger~=0 then
      r=row(t,true)
      button(r,1,6,"涨至 ≥",function() q.trigger=1;touch() end,true,q.trigger==1,"价格大于等于触发价")
      button(r,7,6,"跌至 ≤",function() q.trigger=-1;touch() end,true,q.trigger==-1,"价格小于等于触发价")
    end
    if not spot then leverage(t,q) end
    if q.limit then
      stepper(t,q.trigger~=0 and "触发价" or "限价",q.price,ratio(s),10000000,function(v) q.price=v end)
    else field(t,"价格",price(s,s.price).." Cr",shade.normal) end
    stepper(t,"数量",q.qty,1,1000000,function(v) q.qty=v end)
    percents(t,e.cap,function(v) q.qty=v end)
    field(t,q.selling and "最多可卖" or "最多可开",group(e.cap).." "..unit(s))
    if not spot then
      button(row(t,true),1,12,q.enableAuto and "开仓自动追保 · 开" or "开仓自动追保 · 关",function()
        q.enableAuto=not q.enableAuto;q.error=nil;touch()
      end,true,q.enableAuto,"成交后按本笔累计上限自动追加保证金，默认关闭。不会动用游戏钱包。")
      if q.enableAuto then
        r=row(t,true)
        text(r,1,5,"追保上限 Cr",shade.gold)
        numeric(r,6,7,"追保上限",q.autoLimit,100,1000000000,function(n) q.autoLimit=n end)
        line(t,"权益剩一半时补，不预扣。",shade.soft)
      end
    end
    field(t,"委托金额",cash(e.gross).." Cr")
    if not spot then field(t,"所需保证金",cash(e.margin).." Cr") end
    field(t,"手续费 0.1%",cash(e.fee).." Cr",shade.soft)
    if not spot then field(t,"预估强平价",liqText(s,e.liq),shade.gold) end
    field(t,e.credit and "预计到账" or (q.limit and not e.marketable and "预计冻结" or "预计占用"),cash(e.credit or e.occupy).." Cr",shade.aqua)
    if not e.error then
      if q.limit and q.trigger~=0 then
        local satisfied=q.trigger==1 and s.price>=q.price or q.trigger==-1 and s.price<=q.price
        line(t,satisfied and "现价满足，下次报价可能触发。" or "到价按当期市价成交，可能跳价。",shade.gold)
      elseif e.marketable then line(t,"限价已满足，按当前参考价成交。",shade.gold)
      elseif not spot then line(t,fmt("逆向约 %.3f%% 强平，开仓费约为保证金的 %.1f%%。",75/q.lev,q.lev/10),shade.alert)
      elseif s.kind==3 then line(t,"每手 100 单位，按汇率折合 Cr。",shade.soft)
      elseif q.selling then line(t,"优先卖出本标的最早买入的现货。",shade.soft)
      elseif p then line(t,"下方「补仓」可加到已有持仓。",shade.soft) end
    end
  end
  if e.error then line(t,e.error,shade.alert) end
  local label=aim[e.cmd]
  if e.limit and q.trigger~=0 then label=label:gsub("限价","条件") end
  if editing then label="预览"..label.."  #"..p.ticket
  elseif not q.selling then label=label.." · 开新仓" end
  local function submit()
    -- A deactivation and a click can arrive on the same frame. Do not submit
    -- the old preview when a text edit or a newer quote has yet to be drawn.
    if menu.data~=d or menu.editing or menu.dirty or q.error then
      touch("行情或输入已变化，请核对最新预览。")
      return
    end
    review(e.cmd,{qty=e.qty,lev=max(2,e.lev),ticket=editing and p.ticket or 0,
      limit=e.limit and q.price or 0,amount=op=="fund" and q.amount or 50000,
      trigger=e.limit and q.trigger or 0,autocap=not editing and q.side~=0 and q.enableAuto and q.autoLimit or 0})
  end
  local primary=editing and shade.action or (q.selling or q.side<0)==yes(d.red) and shade.sell or shade.buy
  button(row(t,true),1,12,label,submit,not e.error,primary,"提交预览后，在顶部核对并确认")
  if d.cash==0 and not editing and not q.selling then
    button(row(t,true),1,12,"前往入金",function()
      menu.banking=1;menu.wire.op="deposit";go(4)
    end,true,shade.action,"前往银行上市 → 资金划转。需手动输入金额并再次确认。")
  end
  if not editing then positionCard(t,s,d,p,picks,index) end
  if s.order~=0 then
    r=row(t,true)
    text(r,1,8,(pausedOrder(s,d) and "暂停 " or "")..orderName[s.order].." "..group(s.size).." "..conditionText(s.trigger)..price(s,s.limit),shade.gold)
    button(r,9,4,"撤单",function() review("cancel") end)
  end
end

-- The X4 map uses GetSectorPopulation separately from station workforce.
-- Pass the sector through its own blackboard so packet normalisation never
-- traverses a native component handle. Missing native data is shown as unknown.
local function sectorStats(entity,survey)
    if not okFFI or not survey or (survey.count or 0)==0 then return end
    local ok,n,bonus=pcall(function()
        local ref=GetNPCBlackboard(entity,"$X4M_Area")
        if not ref then return end
        local id=ConvertStringTo64Bit(tostring(ref))
        if not id or tostring(id)=="0" then return end
        local total=tonumber(ffi.C.GetSectorPopulation(id))
        local extra=tonumber(GetComponentData(id,"populationworkforcefactor"))
        return total,extra
    end)
    if ok then survey.population=n;survey.recruitment=bonus end
end
local function readPlaces(scope)
  if menu.page~=6 then menu.placeReturn=menu.page end
    menu.placepage=1
    go(6)
    send("scope",scope)
end
local function placePanel(t,d,s,h)
    local a=d.survey
    local r=row(t,true)
    local mode=a and a.scope or 0
    button(r,1,3,"公司基地",function() readPlaces(1) end,s.kind==1,mode==1)
    button(r,4,3,"本地船厂",function() readPlaces(2) end,true,mode==2)
    button(r,7,3,"全境空间站",function() readPlaces(3) end,true,mode==3)
  local back=menu.placeReturn==7 and 7 or 1
  button(r,10,3,back==7 and "返回资料" or "返回交易台",function() go(back) end)
    if not a then line(t,"读取已发现的空间站…",shade.gold);return end
    local area=d.regions[a.region]
    line(t,(area and area.title or "").."  ·  "..s.code.."   /   仅列出玩家已发现且可运转的站点。公司基地按实体站主取样，船厂按当前上市地取样。",shade.soft)
    if (a.count or 0)==0 then line(t,"暂无已发现的同类空间站。可以切换上面的范围。",shade.gold);return end
    local function jump(v)
        menu.placepage=1
        send("place",clamp(v,1,a.count))
    end
    r=row(t,true,shade.low)
    button(r,1,1,"−10",function() jump(a.number-10) end,a.number>1)
    button(r,2,1,"上一站",function() jump(a.number-1) end,a.number>1)
    text(r,3,8,a.number.." / "..a.count.."    "..a.title.."    "..a.code.."    "..a.area..(yes(a.head) and "   [总部]" or ""),shade.aqua,"center")
    button(r,11,1,"下一站",function() jump(a.number+1) end,a.number<a.count)
    button(r,12,1,"+10",function() jump(a.number+10) end,a.number<a.count)
    line(t,"站主 "..a.owner.."    结构 "..(a.health or 0).."%    在岗 "..group(a.workers).." 人    住宿 "..group(a.beds).." 人    满产需 "..group(a.ideal).." 人    劳动力加成 "..fmt("%.1f%%",(a.bonus or 0)*100))
    line(t,"星区人口 "..(a.population and group(a.population) or "未取得").."    当地招工加成 "..(a.recruitment and fmt("%+.1f%%",a.recruitment*100) or "未取得").."    统计口径与站内劳动力分开。",shade.soft)
    if a.crew and #a.crew>0 then
        local list={}
        for _,race in ipairs(a.crew) do list[#list+1]=(race.name or "其他").." "..group(race.n).." / "..group(race.cap) end
        line(t,"各族在岗 / 床位    "..table.concat(list,"    "),shade.soft)
    end
    line(t,"挂买、挂卖为当下可交易的物资量。实收、实发统计上个 "..(a.span or 0).." 游戏分钟窗口中观测到的交付，不用库存差反推成交。",shade.gold)
    local lines=a.rows or {}
    if #lines==0 then line(t,"暂无货物或交易数据。",shade.soft);return end
    local first,last=pager(t,"placepage",#lines,max(3,floor((h-t:getFullHeight())/menu.step)-3))
    r=row(t,false,shade.low)
    text(r,1,2,"物资",shade.aqua)
    text(r,3,2,"在库 / 目标",shade.aqua,"right")
    text(r,5,1,"水位",shade.aqua,"right")
    text(r,6,1,"挂买",shade.aqua,"right")
    text(r,7,1,"买价 Cr",shade.aqua,"right")
    text(r,8,1,"挂卖",shade.aqua,"right")
    text(r,9,1,"卖价 Cr",shade.aqua,"right")
    text(r,10,1,"实收",shade.aqua,"right")
    text(r,11,1,"实发",shade.aqua,"right")
    text(r,12,1,"缺口",shade.aqua,"right")
    for i=first,last do
        local v=lines[i]
        local q=v.quote or {}
        local f=v.trade or {}
        local target=v.target or 0
        local fill=target>0 and v.count/target or nil
        r=row(t,false,(i%2==0) and shade.paper or shade.panel)
        text(r,1,2,v.name)
        text(r,3,2,group(v.count).." / "..(fill and group(target) or "—"),shade.normal,"right")
        text(r,5,1,fill and fmt("%.1f%%",100*fill) or "—",fill and fill<0.2 and shade.alert or shade.soft,"right")
        text(r,6,1,group(q.bid),shade.aqua,"right")
        text(r,7,1,(q.bp or 0)>0 and cash(q.bp) or "—",shade.normal,"right")
        text(r,8,1,group(q.ask),shade.gold,"right")
        text(r,9,1,(q.ap or 0)>0 and cash(q.ap) or "—",shade.normal,"right")
        text(r,10,1,(a.span or 0)>0 and group(f.bought) or "—",shade.aqua,"right")
        text(r,11,1,(a.span or 0)>0 and group(f.sold) or "—",shade.gold,"right")
        text(r,12,1,fill and group(max(0,target-v.count)) or "—",shade.soft,"right")
    end
end
-- Build the complete set of observations before touching the native table.
-- This keeps the navigation and the station actions available even when a
-- newly selected issuer has an incomplete snapshot. Missing is not zero.
local function fact(rows,label,col,bg)
  if label and label~="" then rows[#rows+1]={label=label,col=col,bg=bg} end
end
local function observed(n) return tonumber(n) and group(tonumber(n)) or "—" end
local function sovereign(rows,r)
  if not r then return end
  fact(rows,(r.title or "派系待确认").."  /  "..(r.venue or "交易所待确认").."  ·  "..(r.currency or "Cr"),shade.aqua,shade.low)
  fact(rows,"控制星区 "..observed(r.land).."    在航主力舰 "..observed(r.military).."    船厂 "..observed(r.yards).." 座    在建 / 排队 "..observed(r.building).." / "..observed(r.queued))
  fact(rows,"上市基地 "..observed(r.plants).."    开工 "..observed(r.running).." / "..observed(r.capacity).." 模块    在岗 "..observed(r.staff).." 人    满产需 "..observed(r.ideal).." 人")
  fact(rows,"原料目标覆盖 "..((r.links or 0)>0 and r.buffer and fmt("%.1f%%",r.buffer*100) or "—").."    造船物资缺口 "..((r.parts or 0)>0 and r.shortage and fmt("%.1f%%",r.shortage*100) or "—").."    战事烈度 "..(r.intensity and fmt("%.1f%%",r.intensity*100) or "—"),shade.soft)
  fact(rows,"近一游戏小时主力舰被毁 "..observed(r.warLost).."    运输及采矿船被毁 "..observed(r.tradeLost).."    同类新造 "..observed(r.deliveries).."    损失 / 交付估值 "..((r.replacement or -1)>=0 and fmt("%.2f×",r.replacement) or "无交付样本"),shade.soft)
  fact(rows,"监测样本中对外来承运商净售出估值 "..(r.flow and cash(r.flow,true) or "—").." Cr。非完整进出口额。",shade.soft)
  fact(rows,r.fxnote,shade.gold)
end

-- Components are game-state signals in approximate basis points before caps.
local factors={{"bid","出厂报价"},{"inventory","库存"},{"opening","开盘校正"},{"run","开工缺料"},{"fleet","造舰军需"},{"construction","建站"},
  {"front","战线"},{"diplomacy","外交商路"},{"competition","玩家竞争"},{"energy","电价"},{"attack","舰队与受袭"},
  {"hq","总部"},{"input","原料成本"},{"clients","下游需求"},{"operations","劳力与仓储"},{"peers","同业"},{"mood","市场情绪"},{"flag","属地变化"},{"war","战事预期"},{"freight","物流损失"},
    {"yard","造船缺料"},{"news","消息溢价"},{"value","估值回归"},{"trend","趋势"},{"maker","流动性"},
    {"network","运营规模"},{"territory","XEN 扩张"},{"supply","矿硅补给"}}
local function drivers(s)
  local values=type(s.drivers)=="table" and s.drivers or {}
  local hits={}
  for _,pair in ipairs(factors) do
    local v=tonumber(values[pair[1]]) or 0
    if v~=0 then hits[#hits+1]={val=v,name=pair[2]} end
  end
  table.sort(hits,function(a,b) return abs(a.val)>abs(b.val) or (abs(a.val)==abs(b.val) and a.name<b.name) end)
  return hits
end
local function showFactors(rows,s,d)
  local hits=drivers(s)
  if #hits==0 then fact(rows,"本轮没有足够的可比变化。",shade.soft);return end
  fact(rows,"本轮影响   /   限幅前估算，100 基点约为 1%。价格还受估值、溢价衰减与限幅影响。",shade.aqua,shade.low)
  for i=1,#hits,3 do
    local cells={}
    for j=i,min(#hits,i+2) do
      local v=hits[j]
      cells[#cells+1]={label=v.name.." "..fmt("%+d",v.val),col=paint(v.val,d)}
    end
    rows[#rows+1]={cells=cells}
  end
end
local function issuerFacts(rows,s,d,region)
  local quoted=(s.samples or 0)>0
  if s.network then
    local basis=s.network=="haul" and ("中大型矿运船 "..observed(region and region.tradeCount).." 艘") or ("船厂及码头 "..observed(s.plants).." 座")
    fact(rows,"主营  "..(s.good or "待采样").."   ·   "..basis.."   ·   按运营数据估值")
    fact(rows,"上市地  "..(region and region.title or "待核实").."    模拟股本 "..observed(s.shares).." 股",shade.aqua)
    fact(rows,s.detail,shade.aqua)
  else
    fact(rows,"主营  "..(s.good or "待采样").."   ·   "..observed(s.samples).." 座报价站   ·   工厂均价 "..(quoted and s.ask and cash(s.ask) or "—").." Cr   ·   库存 "..(quoted and observed(s.stock) or "—"))
    fact(rows,"上市地  "..(region and region.title or "待核实").."    基地 "..observed(s.plants).." 座    模拟股本 "..observed(s.shares).." 股",shade.aqua)
  end
  fact(rows,s.hq and s.hq~="" and s.hq or "总部待核实，暂用汇总数据。",(s.stress or 0)>0 and shade.alert or shade.soft)
  if not s.network then fact(rows,"属地 "..(s.hostName or "待定").."    站主 "..(s.ownerName or "待核实")..(yes(s.contested) and "    争夺中" or "")) end
  if (s.proposed or 0)>0 and d.regions[s.proposed] then
    fact(rows,"拟转至 "..(d.regions[s.proposed].venue or "待确认交易所").."   稳定复核 "..(s.stable or 0).." / 3",shade.gold)
  else fact(rows,s.transfer,shade.gold) end
  if s.analogy then fact(rows,"现实类比  "..s.analogy,shade.gold) end
  if not quoted and not s.network then fact(rows,"暂未取得有效工厂报价，均价与库存留空。逐站账本只列出你已发现的运营站点。",shade.gold) end
  if yes(s.small) then fact(rows,"小盘板  /  样本较少，单站停产可能直接停牌。",shade.alert) end
  local v=s.valuation
  if type(v)=="table" and v.fair and v.target then
    fact(rows,"经营估值 "..cash(v.fair).."    预期溢价 "..(v.premium and fmt("%+.2f%%",v.premium/100) or "—").."    预期价 "..cash(v.target).."    虚拟深度 "..observed(v.depth),shade.gold)
    fact(rows,"按产能、开工与供需平滑估算。资金池依据估值差与均线调节。",shade.soft)
  else fact(rows,"经营估值  —  等待有效的生产与供需样本。",shade.soft) end
  if s.network then
    showFactors(rows,s,d)
    fact(rows,s.network=="yard" and "上游  能量电池、矿石、硅" or "下游  XEN 自动造舰",shade.aqua)
    fact(rows,s.hint,shade.gold)
    return
  end
  local fg=(s.ratio or -1)>=0 and fmt("%.1f%%",s.ratio*100) or "未取得"
  fact(rows,"物资目标水位 "..fg.."    在岗 "..observed(s.staff).."    床位 "..observed(s.homes).."    满产需 "..observed(s.ideal),shade.soft)
  if (d.span or 0)>0 then fact(rows,"主营物资 · 上个 "..d.span.." 游戏分钟窗口监测    实收 "..observed(s.bought).."    实发 "..observed(s.sold),shade.soft) end
  local y=s.yardInput
  if type(y)=="table" then
    fact(rows,"本地船厂采购 "..(s.good or "主营物资").."    在库 "..observed(y.stored).." / "..observed(y.target).."    挂买 "..observed(y.requested).."    实收 "..observed(y.received),shade.aqua)
  end
  showFactors(rows,s,d)
  fact(rows,"上游  "..(s.materials and s.materials~="" and s.materials or "暂无可识别的模块原料"))
  fact(rows,"下游  "..(s.clients and s.clients~="" and (s.clients.." 等 "..observed(s.clientCount).." 家本地企业") or "暂无可比的本地上市客户"))
  fact(rows,"敌方主力覆盖 "..observed(s.exposure).." 站   停机 "..observed(s.paused).." 模块   仓满 "..observed(s.storage).." 模块",shade.soft)
  fact(rows,s.hint,shade.gold)
end
local function profileRows(s,d,region)
  local rows={}
  if d.related[1] then fact(rows,headline(d.related[1]),colors[d.related[1].category] or shade.soft) end
  if s.ref then
    local band=s.ceiling and s.bottom and ("      涨停  "..price(s,s.ceiling).."      跌停  "..price(s,s.bottom)) or ""
    if s.kind==2 and region then band="      指数较前收下跌 7% 时本所熔断" end
    fact(rows,"前收  "..price(s,s.ref)..band,shade.gold)
  end
  if s.kind==1 then issuerFacts(rows,s,d,region) end
  fact(rows,s.why or "等待该品种的报价依据。")
  if not s.network then fact(rows,s.detail,shade.soft) end
  if region then
    fact(rows,(region.code or "").."  "..(region.report or "等待交易所报告"),shade.soft)
    fact(rows,"本所最新报价  上涨 "..observed(region.up).." 家   下跌 "..observed(region.down).." 家   敌对贸易派系 "..observed(region.enemies).." 个",shade.soft)
  end
  if s.kind==4 then fact(rows,"到期自动现金结算，未成交委托同时撤回。无实物交割。",shade.gold) end
  if s.kind==2 or s.kind==3 then sovereign(rows,region) end
  if s.kind==3 then
    fact(rows,"1 手等于 100 单位。成交金额按每手折算，汇率保留四位小数。",shade.soft)
    if s.quoteCountry then sovereign(rows,d.regions[s.quoteCountry]) end
  end
  return rows
end
local function company(t,s,d,h,expanded)
  local region=d.regions[s.region]
  local r=row(t,true,shade.low)
  text(r,1,6,tipName(s,d),shade.aqua)
  button(r,7,3,"相关消息 "..#d.related,openRelated,true,shade.focus,headline(d.related[1]),shade.gold)
  button(r,10,3,expanded and "返回交易台" or "展开资料",function()
    if expanded then go(1) else menu.detailPage=1;go(7) end
  end,true,shade.focus)
  if region and s.kind<=3 then
    r=row(t,true)
    button(r,1,4,"逐站账本",function() readPlaces(1) end,s.kind==1 and s.network~="haul",false,"查看已发现基地的目标库存、买卖盘、实际交付和劳动力")
    button(r,5,4,"本地船厂",function() readPlaces(2) end)
    button(r,9,4,"全境空间站",function() readPlaces(3) end)
  end
  local ok,rows=pcall(profileRows,s,d,region)
  if not ok then
    DebugError("X4M|PROFILE| "..s.code.." "..tostring(rows))
    line(t,"本轮资料有缺项，等待下一次采样。仍可切换标的或查看站点。",shade.gold)
    return
  end
  -- One candle leaves most of the column free. As soon as a graph is created
  -- the same profile must fit under it without depending on native scrolling.
  local room=h-t:getFullHeight()
  local step=Helper.scaleY(menu.th)+(Helper.borderSize or 2)
  local size=max(1,floor(room/step))
  if #rows>size then size=max(1,floor((room-menu.step)/step)) end
  local first,last=pager(t,expanded and "detailPage" or "profilePage",#rows,size,false,true)
  for i=first,last do
    local item=rows[i]
    if item.cells then
      r=row(t)
      for j,c in ipairs(item.cells) do text(r,1+(j-1)*4,4,c.label,c.col,"center") end
    else line(t,item.label,item.col,item.bg) end
  end
end
-- One matching policy for both the desk and the optional local bridge. A
-- linked story is context for the player. It never feeds a price a second time.
local function relatedBy(s,topic,market)
  if s.id==topic.id then return "直接" end
  local here=market>0 and market==s.region
  local origin=market>0 and market==s.origin
  local same=s.product and s.product==topic.product
  local function consumes(client,good)
    return type(good)=="string" and type(client.inputKeys)=="string" and client.inputKeys:find("|"..good.."|",1,true)
  end
  if s.kind==1 then
    if topic.kind==2 then
      if here then return "本所" end
      if origin then return "原属市场" end
      if s.sector and topic.sector==s.sector then return "行业" end
    elseif topic.kind==4 then
      if same then return "产品期货" end
      if consumes(s,topic.product) then return "原料期货" end
    elseif topic.kind==1 then
      if here or origin or (s.origin and s.origin==topic.origin) then
        if (s.network=="yard" and topic.network=="haul") or consumes(s,topic.product) then return "上游" end
        if (s.network=="haul" and topic.network=="yard") or consumes(topic,s.product) then return "下游" end
      end
      if same then return "同品种" end
    elseif topic.kind==3 and (here or topic.quoteCountry==s.region) then return "本币" end
  elseif s.kind==2 then
    if s.sector then
      if topic.kind==1 and topic.sector==s.sector then return "行业成分" end
    elseif (s.region or 0)>0 then
      if here then return topic.kind==1 and "成分股" or "本所" end
    elseif s.code=="XSE-ALL" then
      if topic.kind==1 then return "成分股" elseif topic.kind==2 then return "市场" end
    end
  elseif s.kind==3 and market>0 then
    if here then return s.quoteCountry and "基准币" or "本币" end
    if s.quoteCountry==market then return "计价币" end
  elseif s.kind==4 and topic.kind==1 then
    if same then return "生产商" end
    if consumes(topic,s.product) then return "下游" end
  end
end
-- History is persisted across versions. A station or instrument can vanish, and
-- an unresolvable MD field may not even arrive in the Lua table. Decode each
-- story once, before either the compact feed or the full page draws a row.
local function cleanNews(d,web)
  local feed,keys,cache={},{},{}
  if not web then d.related={} end
  local source=type(d.news)=="table" and d.news or {}
  for k,v in pairs(source) do
    if type(k)=="number" and type(v)=="table" then keys[#keys+1]=k end
  end
  table.sort(keys)
  local function integer(value,default)
    local n=tonumber(value)
    return n and n>=0 and n<=2147483647 and floor(n)==n and n or default
  end
  local function field(v,default)
    if type(v)~="string" or v=="" then return default end
    return (v:gsub("[%c]"," "))
  end
  for i=max(1,#keys-89),#keys do
    local n=source[keys[i]]
    local id=integer(n.id,0)
    local minute=integer(n.minute,d.minute or 0)
    local category=integer(n.category,0)
    local story={id=d.items[id] and id or 0,minute=minute,asof=integer(n.asof,minute),
      category=streams[category] and category or 0,source=field(n.source,""),key=field(n.key,""),
      text=field(n.text,"此条快讯的正文不可用。")}
    local topic=d.items[story.id]
    if yes(n.personal) then story.personal=true end
    if topic and story.category~=4 and not story.personal then
      story.market=integer(n.market,topic.region or 0)
      if web then
        -- A snapshot supports browsing every quote without additional pipe
        -- traffic. Repeated reports on the same subject share a single lookup.
        local key=story.id.."/"..story.market
        if not cache[key] then
          local links={}
          for _,s in ipairs(d.items) do
            local tag=relatedBy(s,topic,story.market)
            if tag then links["s"..s.id]=tag end
          end
          cache[key]=links
        end
        story.links=cache[key]
      elseif d.items[d.selected] then
        story.reason=relatedBy(d.items[d.selected],topic,story.market)
        if story.reason then table.insert(d.related,1,story) end
      end
    end
    feed[#feed+1]=story
  end
  return feed
end
local function newsSource(n)
    if n.source and n.source~="" then return n.source end
    return streams[n.category] or "交易所"
end
local function showNews(t,d,narrow,rows,expanded)
  local items={}
  local related=expanded or (narrow and not menu.allFeed)
  for j=#d.news,1,-1 do
    local n=d.news[j]
    local match
    if related then
      match=n.reason and (not expanded or menu.relationScope==0 or (menu.relationScope==1 and n.reason=="直接") or (menu.relationScope==2 and n.reason~="直接"))
    elseif narrow then match=n.category~=4
    else match=menu.channel==0 or menu.channel==n.category end
    if match then
      items[#items+1]=n
    end
  end
  if #items==0 then
    line(t,related and "此范围暂无相关消息，其他消息可在「星海新闻」查看。" or narrow and "暂无市场快讯。账户消息请到「星海新闻 → 账户」查看。" or "此频道暂无消息。",shade.soft)
    return
  end
  local first,last=pager(t,narrow and "feedpage" or "subpage",#items,rows)
  for j=first,last do
    local n=items[j]
    local id=n.id
    local c=colors[n.category] or shade.soft
    local label=stamp(n.minute).."  "..newsSource(n)
    local prefix=n.asof<n.minute and ("[发生 "..stamp(n.asof).."] ") or ""
    if related then prefix="["..n.reason.." · "..d.items[id].code.."]  "..prefix end
    if menu.plainNews then
      line(t,label.."   "..prefix..n.text,c)
    else
      local linked=id>0 and d.items[id]~=nil and (not related or id~=d.selected)
      local r=row(t,linked)
      if linked then
        button(r,1,2,label,function() choose(id) end,true,false,n.key.."   "..n.text,c)
      else text(r,1,2,label,c) end
      text(r,3,10,prefix..n.text,c,"left",n.key.."   "..prefix..n.text)
    end
  end
end
local function relatedPage(t,s,d,h)
  local r=row(t,true,shade.low)
  text(r,1,9,s.code.."  "..s.name.."   /   相关消息 "..#d.related.." 条",shade.aqua,"left",nil,true)
  local back=menu.newsReturn==7 and 7 or 1
  button(r,10,3,back==7 and "返回资料" or "返回交易台",function() go(back) end,true,shade.focus)
  r=row(t,true)
  for i,label in ipairs({"全部相关","直接报道","关联动态"}) do
    local channel=i-1
    button(r,1+channel*3,3,label,function() menu.relationScope=channel;menu.subpage=1;rerender() end,true,menu.relationScope==channel)
  end
  button(r,10,3,"全市场新闻",function() menu.channel=0;go(3) end)
  line(t,"点左侧消息来源可切换到关联品种。关联标签仅标记信息来源，传闻与战报仍需核验。",shade.soft)
  showNews(t,d,false,max(1,floor((h-t:getFullHeight())/menu.step)-1),true)
end
local function positions(t,d,small,rows)
  if #d.positions==0 then
    line(t,"暂无持仓。右侧下单后在顶部确认，成交后可在这里逐笔管理。",shade.soft)
    return
  end
  local r=row(t)
  text(r,1,3,"标的 · 仓位",shade.soft);text(r,4,2,"持有数量",shade.soft,"right")
  text(r,6,2,"持仓均价",shade.soft,"right");text(r,8,3,"浮盈 / 收益率",shade.soft,"right")
  text(r,11,2,"操作",shade.soft,"center")
  local first,last=pager(t,small and "pospage" or "subpage",#d.positions,rows)
  for i=first,last do
    local p=d.positions[i]
    local s=d.items[p.symbol]
    local hint=s.name.." #"..p.ticket.."  "..sideName(p).."  现价 "..(s.unpriced and "待报价" or price(s,s.price))..
      "  占用 "..cash(p.margin).." Cr"..(p.side~=0 and "  强平价 "..liqText(s,p.liq) or "")
    local selected=s.id==d.selected and menu.draft.ticket==p.ticket
    r=row(t,true,selected and shade.low or nil)
    button(r,1,3,(small and s.code or s.name).."  "..sideName(p),function() choose(p.symbol,p.ticket) end,true,selected,hint,nil,"left")
    text(r,4,2,group(p.qty).." "..unit(s),shade.normal,"right",hint)
    text(r,6,2,price(s,p.entry),shade.normal,"right",hint)
    text(r,8,3,cash(p.pnl,true).."  "..roi(p),paint(p.pnl,d),"right",hint)
    button(r,11,1,"补仓",function() choose(p.symbol,p.ticket,"increase") end,yes(s.open),false,hint,shade.aqua)
    button(r,12,1,"平仓",function() choose(p.symbol,p.ticket,"close") end,yes(s.open),false,hint)
  end
end
local function orders(t,d,small,rows)
  local items={}
  for _,s in ipairs(d.items) do if s.order~=0 then items[#items+1]=s end end
  if #items==0 then line(t,"没有未成交的委托。每个标的同时保留一张限价单。",shade.soft);return end
  local first,last=pager(t,small and "orderpage" or "subpage",#items,rows)
  for j=first,last do
    local s=items[j]
    local r=row(t,true)
    button(r,1,3,s.name,function() choose(s.id) end,true,d.selected==s.id,tipName(s,d),nil,"left")
    text(r,4,2,(pausedOrder(s,d) and "暂停 " or "")..orderName[s.order]..(s.orderlev>1 and (" "..s.orderlev.."×") or ""),pausedOrder(s,d) and shade.gold or shade.aqua)
    text(r,6,3,group(s.size).." "..conditionText(s.trigger)..price(s,s.limit),shade.normal,"left",(s.autocap or 0)>0 and ("成交后自动追保上限 "..cash(s.autocap).." Cr") or nil)
    text(r,9,2,s.order==-1 and ("冻结 "..group(s.size)..unit(s)) or ("冻结 "..cash(s.locked)),shade.gold,"right")
    button(r,11,2,"撤单",function()
      if d.selected==s.id then review("cancel") else choose(s.id,nil,"cancel") end
    end)
  end
end
local function fills(t,d,small,rows)
  if #d.fills==0 then line(t,"尚无成交记录。仅保留最近 60 笔。",shade.soft);return end
  local first,last=pager(t,small and "fillpage" or "subpage",#d.fills,rows)
  for i=first,last do
    local f=d.fills[#d.fills-i+1]
    local r=row(t,true)
    button(r,1,2,stamp(f.minute),function() choose(f.id) end,true,false,"查看 "..d.items[f.id].name,shade.aqua)
    text(r,3,10,f.text)
  end
end
-- Use spare rows under a short portfolio for the selected company's observation
-- and related events. Do not consume space needed by positions or pagination.
local function contextLines(t,s,d,h)
  local available=floor((h-t:getFullHeight())/menu.step)
  if available<3 then return end
  local r=row(t,false,shade.low)
  text(r,1,7,"报价依据   /   "..s.code,shade.aqua,"left",nil,true)
  local signal=s.kind==1 and ((s.network and "运营样本" or (s.samples or "—").." 站").." · "..(s.good or "主营待采样")) or kinds[s.kind]
  text(r,8,5,signal,shade.soft,"right")
  line(t,s.why,shade.normal)
  available=available-2
  if s.kind==1 and available>0 then
    local hits=drivers(s)
    if #hits>0 then
      local tags={}
      for j=1,min(3,#hits) do tags[j]=hits[j].name.." "..fmt("%+d",hits[j].val) end
      line(t,"影响估算（基点）  "..table.concat(tags,"    "),shade.gold)
      available=available-1
    end
  end
  if s.hint and available>0 then line(t,s.hint,shade.soft);available=available-1 end
  if (s.stress or 0)>0 and s.hq and available>0 then line(t,s.hq,shade.alert);available=available-1 end
  if d.related[2] and available>0 then line(t,headline(d.related[2]),colors[d.related[2].category]);available=available-1 end
  if available>=1 and s.detail then line(t,s.detail,shade.soft) end
end
local function lowerPanel(t,s,d,h,small)
  local key=small and "panel" or "ledger"
  local active=menu[key]
  local r=row(t,true)
  local titles={"持仓 "..d.holding,"委托 "..d.orders,"成交","新闻","公司资料"}
  if s.kind~=1 then titles[5]="品种资料" end
  for i=1,small and 5 or 3 do
    local j=i
    local x=small and (j-1)*2+1 or (j-1)*4+1
    button(r,x,small and j<5 and 2 or 4,titles[j],function()
      menu[key]=j;menu.subpage=1
      if small and j==4 then menu.feedpage=1;menu.plainNews=false end
      if small and j==5 then menu.profilePage=1 end
      rerender()
    end,true,active==j)
  end
  if not small then
    local wallet=d.wallet or {}
    local profit=d.personal-(wallet.opening or 0)-(wallet.deposited or 0)+(wallet.withdrawn or 0)
    line(t,"总占用 "..cash(d.invested).." Cr    委托冻结 "..cash(d.locked).."    申购冻结 "..cash(d.frozen).."    个人权益 "..cash(d.personal).."    累计盈亏 "..cash(profit,true),shade.aqua)
    line(t,"点击持仓名称可回到交易台，逐笔补仓、减仓、追加保证金或平仓。",shade.soft)
  end
  if small and active==1 and d.related[1] then
    local n=d.related[1]
    button(row(t,true),1,12,headline(n),openRelated,true,shade.low,newsSource(n).."  "..n.text,colors[n.category] or shade.aqua,"left")
  elseif small and active==4 then
    r=row(t,true)
    button(r,1,5,"当前标的 "..#d.related,function() menu.allFeed=false;menu.feedpage=1;rerender() end,true,not menu.allFeed)
    button(r,6,3,"全市场",function() menu.allFeed=true;menu.feedpage=1;rerender() end,true,menu.allFeed)
    button(r,9,4,"展开关联",openRelated,true,shade.focus)
  end
  local count=max(1,floor((h-t:getFullHeight())/menu.step)-2)
  if active==1 then
    positions(t,d,small,count)
    if small and #(s.tape or {})>=2 then contextLines(t,s,d,h) end
  elseif active==2 then orders(t,d,small,count)
  elseif active==3 then fills(t,d,small,count)
  elseif active==4 then showNews(t,d,true,count)
  else company(t,s,d,h,false) end
end
local function news(t,d,h)
  line(t,d.xen,shade.gold)
  line(t,d.report,shade.alert)
    line(t,"雷达直报与单方战报归入传闻，需等待独立核验。时间为收到消息的交易所时刻，延迟消息另列发生时间。",shade.soft)
  local r=row(t,true)
  for i=0,5 do
    local channel=i
    button(r,2*i+1,2,i==0 and "全部" or streams[i],function() menu.channel=channel;menu.subpage=1;rerender() end,true,menu.channel==channel)
  end
  showNews(t,d,false,max(3,floor((h-t:getFullHeight())/menu.step)-1))
end
-- Keep the transfer and loan drafts independent of the current trade ticket.
local function amountEdit(r,x,len,label,q,whole)
  edit(r,x,len,label,q.raw,whole and "输入整额 Cr，回车生效" or "输入 Cr，最多两位小数，回车生效",function(raw)
    local digits=raw:gsub(",","")
    local decimal=digits:match("%.(%d+)$")
    local amount=tonumber(digits)
    q.raw=raw
    if not amount or not digits:match("^%d+%.?%d*$") or (decimal and (whole or #decimal>2)) or amount<(whole and 1 or 0.01) or amount>(whole and 2147483647 or 10000000) then
      q.amount=0
    else
      q.amount=floor(amount*100.0+0.5)
    end
    touch()
  end)
end
local function putAmount(q,n)
  q.amount=n
  q.raw=fmt(n%100==0 and "%.0f" or "%.2f",n/100)
  touch()
end
local function submitBank(q,op,amount,term)
  if q.amount~=amount or (term and q.term~=term) or (q.op and q.op~=op) or menu.editing then
    touch("金额或期限已变，请核对最新预览。")
    return
  end
  if op=="loan" then
    -- Keep each part exact over a single-precision event, even for a
    -- 2,147,483,647 Cr line of credit. The banker rebuilds cents in MD.
    local credits=tonumber(amount)/100
    if credits~=floor(credits) or credits<1 or credits>2147483647 then
      touch("请重新输入整数 Cr 的借款金额。")
      return
    end
    review("loan",{loanhi=floor(credits/10000),loanlo=credits%10000,term=tonumber(term)})
  else
    review(op,{amount=amount})
  end
end
local function wireReceipt(t,w)
  local v=w.last
  if not v or not v.before or not v.cashBefore then return end
  local posted=(v.amount or 0)>0
  local status=yes(v.unexpected) and "钱包变动异常，请核对，勿重复划转" or
    not posted and "未检测到钱包变动，未记账" or v.amount<v.requested and "部分到账" or "已到账"
  local col=posted and v.amount==v.requested and shade.confirm or shade.alert
  line(t,"上笔回执  "..stamp(v.t).."  "..(yes(v.incoming) and "入金" or "出金").."  ·  "..status..
    "    申请 "..cash(v.requested).." Cr    实际记账 "..cash(v.amount).." Cr",col,shade.low)
  local r=row(t)
  text(r,1,6,"游戏钱包  "..cash(v.before).." → "..cash(v.balance).." Cr",shade.aqua)
  text(r,7,6,"股票可用  "..cash(v.cashBefore).." → "..cash(v.cash).." Cr",shade.aqua)
end
local function wirePanel(t,d)
  local w,q=d.wallet,menu.wire
  local incoming=q.op=="deposit"
  local cap=min(incoming and w.balance or w.available,1000000000)
  local amount=q.amount
  local ok=amount>0 and amount<=cap
  local r=row(t,false,shade.low)
  text(r,1,4,"游戏钱包    "..cash(w.balance).." Cr",shade.normal,"center",nil,true)
  text(r,5,4,"股票可用    "..cash(d.cash).." Cr",shade.aqua,"center",nil,true)
  text(r,9,4,"可转出    "..cash(w.available).." Cr",shade.confirm,"center",nil,true)
  r=row(t,true)
  button(r,1,6,"入金 · 游戏钱包 → 股票账户",function() q.op="deposit";touch() end,true,incoming and shade.action)
  button(r,7,6,"出金 · 股票账户 → 游戏钱包",function() q.op="withdraw";touch() end,true,not incoming and shade.action)
  r=row(t,true)
  text(r,1,2,"转账金额  Cr",shade.soft)
  amountEdit(r,3,3,"转账金额",q,false)
  button(r,6,2,"1,000",function() putAmount(q,100000) end,cap>=100000)
  button(r,8,2,"10,000",function() putAmount(q,1000000) end,cap>=1000000)
  button(r,10,3,"转入 / 转出上限",function() putAmount(q,cap) end,cap>0,false,"取当前方向可用金额，单笔最多 1,000 万 Cr")
  r=row(t,true)
  local diff=incoming and amount or -amount
  local why=amount==0 and "请填写大于零的金额，最多两位小数。" or "本次最多 "..cash(cap).." Cr"
  text(r,1,8,ok and ("预计划转后   游戏钱包  "..cash(w.balance-diff).." Cr      股票可用  "..cash(d.cash+diff).." Cr") or why,ok and shade.normal or (q.raw=="" and shade.soft or shade.alert))
  local op=q.op
  button(r,9,4,incoming and "预览入金" or "预览出金",function() submitBank(q,op,amount) end,ok,ok and shade.action,"顶部核对后才会转账")
  wireReceipt(t,w)
  local legacy=(w.opening or 0)>0
  local gift=legacy and ("旧档受限赠金 "..cash(w.gift).."    ") or ""
  line(t,gift.."受限募集款 "..cash(w.public).."    待偿 "..cash(d.debt).."    冻结 "..cash(d.locked+d.frozen).." Cr",shade.gold)
  line(t,"可提自有本金和已结算收益。保留受限资金与应还款，浮盈平仓后可取。每笔转账最多 1,000 万 Cr。",shade.soft)
  if d.debt>0 and d.minute>=d.due then
    line(t,"逾期暂停出金。入金会增加股票账户现金，下一次扣款将用于偿还欠款。",shade.alert)
  else
    line(t,"游戏钱包仅在你确认入金或出金时变动。股票交易、还款和滞纳金只动股票账户。",shade.confirm)
  end
  line(t,"资金流水   /   累计转入 "..cash(w.deposited).." Cr      累计转出 "..cash(w.withdrawn).." Cr",shade.aqua,shade.low)
  local history=w.history or {}
  if #history==0 then
    line(t,legacy and "暂无已记账的划转。旧档赠金可以交易，不能转回游戏钱包。" or "新户从 0 Cr 开始。选择入金，输入金额后回车，再预览并确认。",shade.soft)
    return
  end
  local first,last=pager(t,"transferPage",#history,7)
  r=row(t)
  for j,k in ipairs({"游戏时长","方向","转账金额","游戏钱包余额","股票可用余额"}) do text(r,({1,3,5,7,10})[j],j>3 and 3 or 2,k,shade.soft,"center") end
  for j=first,last do
    local v=history[#history-j+1]
    r=row(t,false,j%2==1 and shade.panel or shade.paper)
    text(r,1,2,stamp(v.t),shade.soft,"center")
    text(r,3,2,yes(v.incoming) and "转入股票" or "转回钱包",yes(v.incoming) and shade.aqua or shade.gold,"center")
    text(r,5,2,cash(v.amount),shade.normal,"center")
    text(r,7,3,cash(v.balance),shade.normal,"center")
    text(r,10,3,cash(v.cash),shade.normal,"center")
  end
end
local function creditStatus(t,d)
  local b=d.bank
  local r=row(t,false,shade.low)
  text(r,1,3,"评级  "..b.grade.."  ·  守约 "..b.score.." / 100",b.score>=90 and shade.confirm or shade.gold,"center",nil,true)
  text(r,4,3,"授信上限  "..group(b.limit/100).." Cr",shade.normal,"center")
  text(r,7,3,b.ratio>0 and ("信用加息  +"..percent(b.extra)) or "暂停授信",shade.gold,"center")
  text(r,10,3,yes(b.eligible) and "上市信用达标" or "上市需 90 分",yes(b.eligible) and shade.confirm or shade.alert,"center")
end
local function loans(t,d)
  local b,q=d.bank,menu.loan
  creditStatus(t,d)
  if d.debt>0 then
    local remaining=d.due-d.minute
    line(t,remaining>0 and ("还款倒计时  "..floor(remaining/60).." 小时 "..(remaining%60).." 分     到期 "..stamp(d.due)) or
      ("已逾期 "..-remaining.." 分钟    暂停开仓和出金    "..(b.nextFee>=0 and ("下次计费检查 "..stamp(b.nextFee)) or "等待扣款")),remaining<=15 and shade.alert or shade.aqua)
    line(t,(yes(b.legacy) and "旧版借款 · 沿用原合同" or ("借款 "..cash(b.principal).." Cr    期限 "..b.hours.." 小时    整期利率 "..percent(b.bp).."    利息 "..cash(b.interest).." Cr")))
    line(t,"已还 "..cash(b.paid).." Cr    累计滞纳金 "..cash(b.fees).." Cr    待还滞纳金 "..cash(b.lateDue).." Cr",shade.gold)
    local r=row(t,true)
    text(r,1,4,"合计待还  "..cash(d.debt).." Cr",shade.normal,"left",nil,true)
    text(r,5,4,d.cash<d.debt and ("还款缺口  "..cash(d.debt-d.cash).." Cr") or "股票账户余额足够",d.cash<d.debt and shade.alert or shade.confirm)
    button(r,9,4,aim.repay,function() review("repay") end,d.cash>0,shade.action,"用股票可用资金还款，不足时部分还款")
  else
    local a,available=b.profile,b.available or 0
    if a then
      line(t,"个人授信    /    资金基础  "..cash(a.base).."    操盘加成  +"..cash(a.tradePlus).."    还款加成  +"..cash(a.payPlus).."    评级比例  "..b.ratio.."%",shade.aqua,shade.low)
      line(t,"当前可借 "..group(available/100).." Cr    历史资金规模 "..cash(a.high).." Cr    同时限一笔，详见「信用报告」。",shade.soft)
      if a.now>a.high then
        line(t,"净资金连续高于历史规模 "..(a.rising or 0).."/15 个游戏分钟。满 15 分钟按期间最低值更新，现有额度可先用。",shade.soft)
      end
    end
    local r=row(t,true)
    text(r,1,2,"借款金额  Cr",shade.normal)
    amountEdit(r,3,4,"借款金额",q,true)
    button(r,7,2,"20,000",function() putAmount(q,2000000) end,available>=2000000)
    button(r,9,2,"50,000",function() putAmount(q,5000000) end,available>=5000000)
    button(r,11,2,"全部额度",function() putAmount(q,available) end,available>0)
    r=row(t,true)
    for i,h in ipairs(b.terms) do
      local hours=h
      button(r,3*i-2,3,hours.." 小时 · "..percent(b.rates[i]+b.extra),function() q.term=hours;touch() end,true,q.term==hours and shade.action,"按游戏时间计算，显示整期利率")
    end
    local amount,term=q.amount,q.term
    local bp,interest=quoteLoan(b,amount,term)
    local why
    if d.apply>=0 then why="发行审核期间暂停借款。"
    elseif b.ratio==0 then why="守约分不足 40，暂停授信。"
    elseif available<=0 then why="尚无可借额度，请先入金或查看信用报告。"
    elseif amount<=0 or amount>available then why="请输入 1 至 "..group(available/100).." 的整数 Cr。"
    elseif bp<=0 then why="请重新选择借款期限。" end
    line(t,"整期利率 "..percent(bp).."    利息 "..cash(interest).." Cr    本息合计 "..cash(amount+interest).." Cr    到期 "..stamp(d.minute+term*60),shade.gold,shade.panel)
    r=row(t,true)
    text(r,1,8,why or ("到账后股票可用  "..cash(d.cash+amount).." Cr    下一步在顶部核对"),why and shade.alert or shade.normal)
    button(r,9,4,"预览借款",function() submitBank(q,"loan",amount,term) end,not why,not why and shade.action)
  end
  line(t,"还款与逾期",shade.aqua,shade.low)
  line(t,"利息按整期收取，提前还款不减息。到期只扣股票账户可用现金。不会卖仓、撤单或从游戏钱包自动扣钱。")
  line(t,"扣款不足先收未还本息的 1%，信用扣 25 分。每满一小时再收剩余本息的 0.5%，扣 2 分。滞纳金不复利。",shade.gold)
  line(t,"滞纳金累计上限为首次欠款的 20%。每游戏分钟重试，优先抵扣滞纳金。还清后每满一小时恢复 2 分。",shade.soft)
  line(t,"逾期时暂停开仓和出金。可减仓、平仓、撤单或手动入金还款。",shade.soft)
end
local function reportCard(t,d)
  local b=d.bank
  creditStatus(t,d)
  local a=b.profile
if a then
line(t,"授信依据    /    自 "..stamp(a.from).." 开始记录，按游戏分钟更新。已采样 "..a.observed.." / 15。",shade.aqua,shade.low)
line(t,"历史资金规模  "..cash(a.high).." Cr    当前净资金  "..cash(a.now).."    当前认可  "..cash(a.accepted).."    资金基础  "..cash(a.base))
line(t,"连续 15 分钟都达到的最高金额才计入历史。资金基础按历史与当前较高者的 60% 加当前认可的 40% 计算。",shade.soft)
line(t,"新户无本金时授信为 0。首次入金按实际净资金计算，最多认可 10 万 Cr，历史规模上升后放宽。",shade.soft)
line(t,"有效操盘  "..group(a.tickets).." 笔    累计实际本金  "..cash(a.turnover).."    操盘加成  +"..cash(a.tradePlus).." Cr",shade.normal)
line(t,"无借款时持仓满 5 分钟，按本金计 6%，加成最多为基础的 50%。同一笔补仓只计新增部分，杠杆不放大记录。",shade.soft)
line(t,"履约入档  "..group(a.good).." 笔    累计合格本金  "..cash(a.repaid).."    还款加成  +"..cash(a.payPlus).." Cr")
line(t,"借满 30 分钟，按时结清时偿还至少 1,000 Cr 本金可入档。加成按本金的 20% 计算，最多为基础的 40%。",shade.soft)
line(t,"授信上限  "..group(b.limit/100).." Cr  =  ( "..cash(a.base).." + "..cash(a.tradePlus).." + "..cash(a.payPlus).." ) × "..b.ratio.."%    当前可借  "..group(b.available/100).." Cr",shade.confirm,shade.low)
end
local recovery=b.score==100 and "守约分已满"  or d.debt>0 and "还清后开始恢复" or ("下次恢复 "..stamp(b.recoverAt))
  line(t,"正常结清 "..b.settled.." 笔    逾期 "..b.misses.." 笔    逾期结清 "..b.cured.." 笔    扣款不足 "..b.failures.." 次    "..recovery,shade.normal)
  line(t,"最近扣款不足  "..(b.lastMiss>=0 and stamp(b.lastMiss) or "无").."    累计滞纳金  "..cash(b.totalFees).." Cr    无欠款每满一小时 +2 分，上限 100。",shade.soft)
  line(t,"评级    /    守约分  ·  授信比例  ·  整期加息    履约入档 +4 分，守约分最高 100。",shade.aqua,shade.low)
line(t,"AAA+   95 分起 · 55% · +0%    还需合格还款达资金基础的 10%，或有 3 笔有效操盘且累计本金达到资金基础。",shade.aqua)
  line(t,"AAA   90 起 · 50% · +0%      AA   75 起 · 40% · +0.75%      A   60 起 · 25% · +2%      B   40 起 · 10% · +4%      C   40 以下暂停借款")
  line(t,"信用流水    /    最近 32 条。到期重试按次数统计，同一笔逾期只登记一次。",shade.aqua,shade.low)
  local log=b.log or {}
  if #log==0 then line(t,"暂无借还款记录。",shade.soft);return end
  local start,stop=pager(t,"creditPage",#log,menu.narrow and 4 or 6)
  local r=row(t)
  text(r,1,2,"游戏时长",shade.soft);text(r,3,4,"事件",shade.soft)
  text(r,7,2,"本次金额",shade.soft,"right");text(r,9,2,"剩余欠款",shade.soft,"right");text(r,11,2,"信用分",shade.soft,"right")
  for i=start,stop do
    local v=log[#log+1-i]
    r=row(t,false,i%2==1 and shade.panel or shade.paper)
    text(r,1,2,stamp(v.t),shade.soft);text(r,3,4,v.label,v.label:find("滞纳金") and shade.alert or shade.normal)
    text(r,7,2,cash(v.amount),shade.normal,"right");text(r,9,2,cash(v.balance),shade.gold,"right");text(r,11,2,v.score,shade.aqua,"right")
  end
end
local function accessPage(t,d)
  local a=d.access
  if not a or not a.levels then line(t,"请完全重启 X4 以加载交易员等级。",shade.alert);return end
  local r=row(t,false,shade.low)
  text(r,1,3,"Lv."..a.tier.."  "..a.names[a.tier],shade.aqua,"center",nil,true)
  text(r,4,3,"等级权益 "..a.owned.."×",shade.normal,"center")
  text(r,7,3,"个人上限 "..a.cap.."×",shade.soft,"center")
  text(r,10,3,"当前可用 "..a.allowed.."×",shade.confirm,"center",nil,true)
  r=row(t)
  if a.next>0 then
    local left=a.target-a.xp
    local wait=a.rate>0 and ("按当前速度约 "..group(ceil(left/a.rate)).." 游戏分钟") or "有自有资金后自动积累"
    text(r,1,4,"经验  "..group(a.xp).." / "..group(a.target).."    +"..a.rate.." / 分钟",shade.gold)
    text(r,5,4,"还差 "..group(left).." 点解锁 "..a.next.."×",shade.aqua,"center")
    text(r,9,4,wait,shade.soft,"right")
  else
    text(r,1,12,"已达到最高等级，全部杠杆档位已解锁。个人上限仍然生效。",shade.confirm,"center")
  end
  r=row(t,true)
  local choices={}
  for _,n in ipairs(a.tiers) do choices[#choices+1]=option(n,"上限 "..n.."×") end
  dropdown(r,1,3,"个人杠杆上限",choices,a.cap,function(id) send("levcap",tonumber(id)) end)
  button(r,4,3,"恢复默认 100×",function() send("levcap",100) end,a.cap~=100)
  button(r,7,3,"使用等级上限",function() send("levcap",a.owned) end,a.cap~=a.owned)
  button(r,10,3,"返回交易台",function() go(1) end,true,shade.action)
  line(t,"升级免费且永久。调低上限会暂停超限挂单，原仓位仍可追保、减仓或平仓。",shade.soft)
  line(t,"本局战绩    /    从交易所第 "..group(a.from).." 分钟起统计    ·    同一分钟的平仓按扣费后净损益合并",shade.aqua,shade.panel)
  r=row(t)
  text(r,1,4,"已实现净损益  "..cash(a.net).." Cr",a.net==0 and shade.normal or paint(a.net,d))
  text(r,5,5,"结算 "..group(a.rounds).." 轮    盈 "..group(a.wins).."    亏 "..group(a.losses).."    平 "..group(a.rounds-a.wins-a.losses),shade.normal,"center")
  text(r,10,3,"强平 "..group(a.forced).." 笔    "..(a.rounds>0 and fmt("胜率 %.1f%%",100*a.wins/a.rounds) or "暂无胜率"),shade.soft,"right")
  local p=d.bank.profile
  line(t,"认可自有资金 "..cash(a.stable).." Cr    ·    信用 "..d.bank.grade.."    ·    有效操盘 "..group(p.tickets).." 笔    ·    累计实缴 "..cash(p.turnover).." Cr",shade.normal)
  line(t,"每分钟经验  /  基础 +1    资产 +"..a.capital.."    信用 +"..a.credit.."    操盘 +"..a.volume.."    战绩 "..fmt("%+d",a.record).."    ·    有自有资金时保底 +1，逾期仅保底。",shade.soft)
  line(t,"资产按持续 15 分钟的资金记录评估。有效操盘按自有资金连续持仓 5 次采样计算，借款和浮盈不加分。",shade.soft)
  r=row(t,false,shade.panel)
  text(r,1,3,"交易员等级",shade.aqua)
  text(r,4,2,"累计经验",shade.aqua,"right")
  text(r,6,2,"最高杠杆",shade.aqua,"center")
  text(r,8,3,"估计逆向强平幅度",shade.aqua,"center")
  text(r,11,2,"状态",shade.aqua,"right")
  for i,n in ipairs(a.tiers) do
    r=row(t,false,i==a.tier and shade.low or nil)
    local col=i==a.tier and shade.aqua or i<a.tier and shade.confirm or shade.soft
    text(r,1,3,"Lv."..i.."  "..a.names[i],col)
    text(r,4,2,group(a.levels[i]),col,"right")
    text(r,6,2,n.."×",col,"center")
    text(r,8,3,fmt("%.3f%%",75/n),n>100 and shade.alert or shade.soft,"center")
    text(r,11,2,i<=a.tier and (n<=a.cap and "已解锁" or "个人限制") or i==a.tier+1 and "下一等级" or "未解锁",col,"right")
  end
  line(t,"风险  /  1000× 初始保证金仅占名义金额的 0.1%。单边手续费已相当于一份初始保证金，平仓另计。",shade.alert)
end

local function bank(t,d)
  if not d.bank or not d.wallet then
    line(t,"请完全退出 X4 后重新启动，以载入新版账户服务。",shade.alert)
    return
  end
  local r=row(t,true)
  for i,name in ipairs({"资金划转","星海信贷","信用报告","申购与上市","交易员等级"}) do
    local dest=i
    button(r,({1,4,6,8,11})[i],({3,2,2,3,2})[i],name,function() menu.banking=dest;menu.transferPage=1;menu.creditPage=1;touch() end,true,menu.banking==i and shade.focus)
  end
  if menu.banking==1 then wirePanel(t,d);return end
  if menu.banking==2 then loans(t,d);return end
  if menu.banking==3 then reportCard(t,d);return end
  if menu.banking==5 then accessPage(t,d);return end
  creditStatus(t,d)
  line(t,"新股申购  /  "..d.items[10].name.." · 微芯片",shade.aqua,shade.low)
  line(t,"交易所启动后的前 45 分钟可申购，最多 200 股。第 60 分钟按每股 100 Cr 配售，样本不足则退款。",shade.soft)
  line(t,"申购已冻结 "..cash(d.frozen).." Cr    "..state(d.items[10],d))
  r=row(t,true)
  for i,k in ipairs({1,10,50,100,150,200}) do
    local qty=k
    button(r,2*i-1,2,qty.." 股",function() menu.ipo=qty;touch() end,d.minute<45,menu.ipo==qty)
  end
  r=row(t,true)
  button(r,1,4,aim.subscribe,function() review("subscribe",{qty=menu.ipo}) end,d.minute<45 and d.cash+d.frozen>=menu.ipo*10000 and (d.debt==0 or d.minute<d.due))
  button(r,5,4,aim.unsubscribe,function() review("unsubscribe") end,d.minute<45 and d.frozen>0)
  button(r,9,4,"查看报价",function() choose(10) end)
  line(t,"玩家企业上市  /  创始人持股 "..d.founder.."%",shade.aqua,shade.low)
  line(t,"当前开工模块 "..d.owned.." / 3    连续达标 "..d.streak.." / 60 次    账户净值 "..cash(d.nav).." / 80,000 Cr    借款需还清，信用须达到 90 分")
  line(t,"审核通过后募集净值的 25%，模拟公司获得现金。创始人保留 80%，仅可发行一次。",shade.soft)
  r=row(t,true)
  button(r,1,4,aim.issue,function() review("issue") end,yes(d.bank.eligible) and d.streak>=60 and d.debt==0 and d.nav>=8000000 and d.founder==100 and d.apply<0)
  text(r,5,8,d.founder<100 and "已完成发行" or (d.apply>=0 and ("第 "..d.apply.." 分钟复核") or "下一次联邦开盘时复核"),shade.gold)
end
local function help(t,d)
  local intro=row(t,true,shade.low)
  text(intro,1,9,"网页交易  /  运行「启动网页交易.cmd」，再点顶部「网页交易」。点「断开网页」停止共享。",shade.aqua)
  button(intro,10,3,"连接说明",function() menu.webReturn=5;go(8) end)
  line(t,"需要 SirNukes 的管道接口。主菜单 → 设置 → 扩展中的「受保护的用户界面模式」会禁用管道。普通交易不需要助手。")
  line(t,"网页和游戏共用仓位。只读分析接口可查行情和持仓。资金划转、借贷和上市只能在游戏内办理。",shade.gold)
  line(t,"交易设置  /  星海交易所 1.17",shade.aqua,shade.low)
  local r=row(t,true)
  button(r,1,3,yes(d.red) and "红涨绿跌" or "绿涨红跌",function() send("colors") end)
  text(r,4,4,"上涨 +1.00%",paint(1,d));text(r,8,5,"下跌 -1.00%",paint(-1,d))
  line(t,"行情每 60 游戏秒采样。游戏暂停时停表，SETA 下加快。开市 45 分钟，休市 15 分钟，各交易所错峰。")
  line(t,"资金  /  新户从 0 Cr 开始。银行上市 → 资金划转，手动确认后才会改变游戏钱包。旧档赠金和借款不能直接提走。")
  line(t,"贷款  /  银行只扣股票账户可用现金，逾期会加收滞纳金、降低评级并暂停开仓。信用报告可查明细。",shade.soft)
  line(t,"授信  /  历史资金规模、持仓实际本金和合格还款共同决定个人额度。银行上市 → 信用报告中可以查看计算过程。",shade.soft)
  line(t,"入口  /  顶部飞船或泊位交互页的「星海交易所」、地图旁的行情图标、地图右键飞船或空间站。",shade.soft)
  line(t,"检索  /  输入代码、公司、商品或已发现的总部，回车生效。点击星号加入自选，点击现价或涨跌排序。",shade.soft)
  line(t,"资料  /  图表上方点「公司详情」查看完整资料，也可在下方「公司资料」翻页。逐站账本只显示你已发现的运营站点。",shade.soft)
  line(t,"消息  /  在图表或详情点「相关消息」，可筛选直接报道和关联动态。搜 XEN 可查看零号节点交易所的股票、指数和外汇。",shade.soft)
  line(t,"下单  /  买入、做多和做空都开一笔新仓。点击提交后，在顶部再次确认。换价时撤销未确认操作。")
  line(t,"持仓  /  同一标的可有多笔仓位。选择持仓编号，再按补仓、减仓或平仓。现货普通卖出使用先进先出。",shade.soft)
  line(t,"补仓  /  市价合入原仓，沿用方向和杠杆，按数量计算新均价。追加保证金只改变抵押资金和强平价。")
  line(t,"盈亏  /  浮盈按最新报价计算，收益率按持仓占用资金计算。每次买卖各收 0.1% 手续费。外汇每手 100 单位。",shade.soft)
  line(t,"条件单  /  每个标的可挂一张限价或条件单。选涨至或跌至，输入目标价与数量。条件单从下个有效报价开始检查。")
line(t,"触发  /  冻结预计资金或现货。触发时按当期价格整笔执行，实际价格可能越过目标价，资金不足则撤单。",shade.soft)
line(t,"自动管理  /  可按合约设置到价平仓与自动追保。追保默认关闭，剩余权益不高于基础保证金一半时才会尝试补足。")
line(t,"追保  /  仅使用预留贷款本息后的股票现金。累计上限独立于手动追保，减仓或关闭后重新开启都不会重置。",shade.soft)
  line(t,"风险  /  逐仓亏损达到基础保证金约 75% 加追加额时强平。100 倍逆向约 0.75% 即可触发。止损 3%、止盈 5% 按均价计算。",shade.alert)
  line(t,"行情  /  分时保留最近 72 个有效报价。各周期保留 32 根 K 线，显示最近 24 根。悬停图内，在图上方查看时间和价格。")
  line(t,"图中仓位  /  绿色为持仓均价，橙色为强平线，金色为限价单。箭头标注超出画面的价位，点持仓编号切换。")
  line(t,"指标  /  点击 MACD 切换指标图，再点一次返回。分时指标最多显示 64 点，不足 26 个样本显示预热。",shade.soft)
  line(t,"数量  /  可直接输入或选 10、100、1,000。下拉框设置每次加减的步长，买卖和调仓共用。")
  line(t,"杠杆  /  从 5 倍开始，经验达标自动解锁到 1,000 倍。在银行上市 → 交易员等级查看。另有个人上限，默认 100 倍。")
  line(t,"首价  /  新宇宙前 15 分钟降低工厂集中调价和铺货的影响，到 45 分钟逐渐恢复。期货按折算后的合约价格结算。")
  line(t,"限幅  /  个股每轮最多变动 3%，每段以前收为基准限 ±10%。涨停暂停追多，跌停暂停追空，允许减仓和平仓。")
  line(t,"熔断  /  派系股指较前收下跌 7%，本所股指和股票暂停交易最多 5 分钟。每段只触发一次，外汇期货照常。",shade.soft)
  line(t,"上市  /  原则上同派系同商品至少三站，薄市可拆分独立基地。失去全部报价后停牌一小时再清算，连续恢复三次再复牌。",shade.soft)
  line(t,"期货  /  仅支持做多或做空。每两小时按合约价现金结算，缺价顺延，不自动续仓。")
  line(t,"交易时段",shade.aqua,shade.low)
  for _,rgn in ipairs(d.regions) do
    if rgn.count>0 then line(t,rgn.code.."   "..rgn.venue.."   ·   "..rgn.count.." 家   ·   "..venueTime(rgn,d),yes(rgn.open) and shade.confirm or shade.gold) end
  end
end

local function render()
  menu.probe=nil
  Helper.clearDataForRefresh(menu)
  local w=floor(Helper.viewWidth*0.968)
  local h=floor(Helper.viewHeight*0.946)
  local pad=max(3,Helper.frameBorder or 3)
  local gap=max(5,2*pad)
  local logical=Helper.scaleY(100)/100
  menu.narrow=w/logical<1460
  menu.fs=Helper.standardFontSize or 9
  menu.bh=clamp(floor(h/logical/34),18,Helper.standardButtonHeight or 25)
  menu.th=max(Helper.standardTextHeight or 16,menu.bh-3)
  menu.step=Helper.scaleY(menu.bh)+(Helper.borderSize or 2)
  local frame=Helper.createFrameHandle(menu,{layer=5,width=w,height=h,x=floor((Helper.viewWidth-w)/2),
    y=floor((Helper.viewHeight-h)/2),startAnimation=false,standardButtons={close=false,back=false,minimize=false}})
  menu.frame=frame
  local function pane(index,x,y,width,height,bg,scroll)
    return frame:addTable(12,{tabOrder=index,width=width,x=x,y=y,maxVisibleHeight=height,backgroundID="solid",
      backgroundColor=bg or shade.paper,reserveScrollBar=scroll~=false})
  end
  local d=menu.data
  local full=w-2*pad
  menu.locked=false
  local head=pane(1,pad,pad,full,h-2*pad,shade.panel,false)
  if menu.drawFailure then d=nil end
  header(head,d)
  if not d or not d.items or not d.items[d.selected] then
    line(head,menu.drawFailure or menu.waitMessage or "正在连接星海交易所。首次采样后会自动读取行情。",shade.gold)
    button(row(head,true),1,4,"重新读取行情",function()
      menu.drawFailure=nil;menu.waitMessage=nil;menu.simple=false
      send("open")
    end)
  else
    local y=pad+head:getFullHeight()+gap
    local space=h-y-pad
    menu.locked=pending(d) and true or false
    local s=d.items[d.selected]
    if menu.page==1 then
      local left=floor(full*(menu.narrow and 0.273 or 0.255))
      local right=floor(full*(menu.narrow and 0.271 or 0.249))
      local middle=full-left-right-2*gap
      local midX=pad+left+gap
      local chartH=floor(space*0.59)
      local a=pane(2,pad,y,left,space)
      local b=pane(3,midX,y,middle,chartH,shade.panel)
      local c=pane(4,pad+full-right,y,right,space)
      leftPanel(a,d,space)
      chartPanel(b,s,d,chartH)
      ticketPanel(c,s,d)
      local underY=y+min(b:getFullHeight(),chartH)+gap
      local underH=h-pad-underY
      local lower=pane(5,midX,underY,middle,underH)
      lowerPanel(lower,s,d,underH,true)
    else
      local t=pane(2,pad,y,full,space)
      if menu.page==2 then lowerPanel(t,s,d,space,false)
      elseif menu.page==3 then news(t,d,space)
      elseif menu.page==4 then bank(t,d)
            elseif menu.page==6 then placePanel(t,d,s,space)
    elseif menu.page==7 then company(t,s,d,space,true)
    elseif menu.page==8 then webPage(t)
    elseif menu.page==9 then relatedPage(t,s,d,space)
      else help(t,d) end
    end
  end
  frame:display()
end
local function update()
  if not menu.active then return end
  if not menu.data and menu.retryAt and gameTime()>=menu.retryAt then
    menu.retries=menu.retries+1
    menu.retryAt=menu.retries<3 and gameTime()+3 or nil
    if not menu.retryAt then
      menu.waitMessage="尚未收到行情。请确认游戏时间正在推进，然后重新读取行情。"
      menu.dirty=true
    end
    send("open")
  end
  if menu.dirty and not menu.editing then
    menu.dirty=false
    local ok,err=pcall(render)
    if not ok then
      if not menu.plainNews and (menu.page==3 or menu.page==9 or (menu.page==1 and menu.panel==4)) then
        menu.plainNews=true
        menu.feedback="快讯已切换为纯文本。重新点击新闻可重试跳转按钮。"
        menu.dirty=true
      elseif not menu.simple then
        menu.simple=true
        menu.feedback="当前图表不可用，显示最近的开高低收。"
        menu.dirty=true
      elseif not menu.drawFailure then
        menu.drawFailure="行情页面绘制失败。请重新读取行情，或切换其他页面。"
        menu.dirty=true
      end
      DebugError("X4M|DRAW| "..tostring(err))
    end
  elseif menu.frame and menu.frame.update then
    pollChart()
    menu.frame:update()
  end
end
function menu.onShowMenu()
  menu.active=true;menu.data=nil;menu.dirty=true;menu.page=1;menu.simple=false
  menu.drawFailure=nil;menu.waitMessage=nil;menu.retryAt=gameTime()+3;menu.retries=0
  menu.locked=false;menu.editing=nil;menu.wanted=nil;menu.feedback=nil
  menu.reviewSent=false;menu.draft=nil;menu.locate=true
  clearScreen()
  menu.subpage=1;menu.feedpage=1;menu.pospage=1;menu.orderpage=1;menu.fillpage=1
  menu.panel=1;menu.ledger=1;menu.channel=0;menu.ipo=10;menu.plainNews=false
  menu.allFeed=false;menu.relationScope=0;menu.newsReturn=1
  menu.banking=1;menu.transferPage=1;menu.creditPage=1
  menu.profilePage=1;menu.detailPage=1;menu.placeReturn=1
  menu.webReturn=1
  menu.wire={raw="",amount=0,op="deposit"}
  menu.loan={raw="20000",amount=2000000,term=2}
  menu.period=menu.period or 3
  if menu.ma==nil then menu.ma=true end
  update()
  send("open")
end
function menu.onUpdate() update() end
function menu.viewCreated(_,...) menu.tables={...} end
function menu.cleanup()
  if menu.active then send("leave") end
  if menu.live and menu.live.active then menu.live.refresh=true end
  menu.probe=nil
  menu.active=false;menu.editing=nil;menu.frame=nil;menu.data=nil;menu.draft=nil;menu.wanted=nil;menu.tables=nil
end
function menu.onCloseElement(why)
  menu.cleanup()
  Helper.closeMenu(menu,why or "close")
end
-- Native blackboard keys are normally stripped of their MD $ prefix. Accept either form.
local function normalize(x)
  if type(x)~="table" then return x end
  local out={}
  for k,v in pairs(x) do
    if type(k)=="string" and k:sub(1,1)=="$" then k=k:sub(2) end
    out[k]=normalize(v)
  end
  return out
end
-- Blackboard nulls disappear from Lua tables. Discard incomplete observations
-- before charting or serialising them, without replacing a missing print by 0.
local function finite(value)
  local n=tonumber(value)
  if n and n==n and abs(n)<math.huge then return n end
end
local function cleanSeries(rows,ohlc)
  local out={}
  if type(rows)~="table" then return out end
  for i,b in pairs(rows) do
    if type(i)=="number" and type(b)=="table" then
      b.t,b.c=finite(b.t),finite(b.c)
      local ok=b.t and b.t>=0 and b.c and b.c>0
      if ok and ohlc then
        b.o,b.h,b.l=finite(b.o),finite(b.h),finite(b.l)
        ok=b.o and b.h and b.l and b.l>0 and b.l<=min(b.o,b.c) and b.h>=max(b.o,b.c)
      end
      if ok then out[#out+1]=b end
    end
  end
  table.sort(out,function(a,b) return a.t<b.t end)
  return out
end
local function packetValues(raw)
  local d=normalize(raw)
  if type(d)~="table" or type(d.items)~="table" then return nil end
  for _,s in ipairs(d.items) do
    local mark,delta,ref=finite(s.price),finite(s.delta),finite(s.ref)
    if not mark or mark<=0 then
      s.unpriced=true
      s.price,s.delta,s.open,s.valid,s.ready=0,0,false,false,false
    else
      s.price=mark
      s.delta=delta or (ref and ref>0 and mark-ref or 0)
    end
    if s.tape then s.tape=cleanSeries(s.tape,false) end
    if s.bars then s.bars=cleanSeries(s.bars,true) end
    for _,window in ipairs(s.periods or {}) do window.history=cleanSeries(window.history,true) end
  end
  return d
end
local function onPacket(_,entity)
  if not menu.active then return end
  local ok,packet=pcall(function()
    local id=entity
    if type(id)=="string" or type(id)=="cdata" then id=ConvertStringToLuaID(tostring(id)) end
    local data=packetValues(GetNPCBlackboard(id,"$X4M_Exchange_Snapshot"))
        if data and data.survey then sectorStats(id,data.survey) end
        return data
  end)
  if not ok or not packet or not packet.items[packet.selected] or not packet.items[packet.selected].kind then
    menu.waitMessage="行情数据不完整，请重新读取行情。"
    menu.feedback=menu.waitMessage
    rerender()
    DebugError("X4M|DATA| "..(ok and "exchange snapshot not available" or tostring(packet)))
    return
  end
  if menu.data and packet.rev<menu.data.rev then return end
  -- Snapshots carry only values. Preserve a live ticket and active filters on a new
  -- price, but never silently transfer an adjustment to a different position.
  local s=packet.items[packet.selected]
  menu.retryAt=nil;menu.waitMessage=nil;menu.drawFailure=nil
  packet.positions=packet.positions or {}
  packet.fills=packet.fills or {}
  packet.news=cleanNews(packet)
  local before=menu.data
  menu.data=packet
  if menu.live and menu.live.active then menu.live.changed(packet.rev) end
  menu.syncTime=gameTime()
  menu.reviewSent=false
  menu.feedback=nil
  if not before or before.selected~=packet.selected then
    menu.profilePage=1;menu.detailPage=1
    menu.allFeed=false;menu.feedpage=1;menu.relationScope=0;menu.subpage=1
    menu.locate=true
    menu.draft=newDraft(s,packet)
    local target=menu.wanted
    if target and target.id==s.id then
      menu.draft.ticket=target.ticket or 0
      local p=held(packet,s.id,target.ticket)
      if target.mode=="cancel" and s.order~=0 then review("cancel")
      elseif p and p.ticket==target.ticket and target.mode then adjust(p,target.mode) end
    end
    if not before then menu.group=s.kind end
    menu.wanted=nil
  elseif pending(before) and not pending(packet) then
    menu.draft.mode="new";menu.draft.error=nil
    local receipt=packet.wallet and packet.wallet.last
    if (before.pending=="deposit" or before.pending=="withdraw") and receipt and receipt.rev==before.rev then
      menu.wire.amount=0;menu.wire.raw="";menu.transferPage=1
    end
if before.pending=="long" or before.pending=="short" or before.pending=="limitlong" or before.pending=="limitshort" then
  menu.draft.enableAuto=false
end
    if packet.fills and #packet.fills>0 and (before.pending=="buy" or before.pending=="long" or before.pending=="short") then
      local last=packet.positions[#packet.positions]
      local prior=before.positions[#before.positions]
      if last and last.symbol==s.id and (not prior or last.ticket~=prior.ticket) then menu.draft.ticket=last.ticket end
    end
  end
  local q=menu.draft
  q.lev=clamp(q.lev or 2,2,maxLev(packet))
  if not s.unpriced and (not q.price or q.price<=0) then q.price=s.price end
  if q.ticket>0 then
    local pos=held(packet,s.id,q.ticket)
    if not pos or pos.ticket~=q.ticket then
      q.ticket=0;q.mode="new";q.error=nil
      if not pending(before) then menu.feedback="所选仓位已结算，请核对持仓和成交记录。" end
    end
  end
  rerender()
end
-- The cockpit, dock, map and expandable top bar share the same native tab list.
-- Keep the host's lock rules and menu hand-off, including controller navigation.
local function attachTab()
  local list=Helper.topLevelMenus
  if type(list)~="table" then return end
  local slot=#list+1
  for i,entry in ipairs(list) do
    if entry.id=="x4m_exchange" or entry.menu==menu.name then return end
    if entry.id=="map" then slot=i+1 end
  end
  table.insert(list,slot,{id="x4m_exchange",name="星海交易所",icon="pi_statistics",shortcut="",
    menu=menu.name,param={0,0},helpOverlayID="x4m_exchange_top",helpOverlayText="查看行情、交易和持仓"})
end
-- Re-check at build time. Some menus finish initialising after the extension,
-- or replace the tab list on a UI reload. Keep the native tab table and its
-- position in viewCreated intact, including when docked or running SETA.
local function attachNavigation()
  attachTab()
  local parent=Helper.getMenu("DockedMenu")
  if not parent or type(parent.createTopLevel)~="function" or parent.x4mTop then return end
  local original=parent.createTopLevel
  parent.createTopLevel=function(frame,...)
    attachTab()
    local first=frame.content and #frame.content or 0
    local result=original(frame,...)
    local t=frame.content and frame.content[first+1]
    if t and t.type=="table" and t.numcolumns and t.numcolumns>=3 and t.properties.tabOrder==20
       and parent.topLevelOffsetY and parent.topLevelOffsetY>0 and (parent.mode=="docked" or parent.mode=="cockpit") then
      local r=t:addRow(true,{fixed=true,borderBelow=false,scaling=true})
      r[2]:setColSpan(t.numcolumns-2):createButton({bgColor=shade.action,mouseOverText="打开交易台、持仓与星海新闻"}):setText("星海交易所",{halign="center",color=shade.normal})
      r[2].handlers.onClick=function()
        Helper.closeMenuAndOpenNewMenu(parent,menu.name,{0,0},parent.mode=="cockpit" or parent.currentplayership==0)
        parent.cleanup()
      end
      parent.topLevelOffsetY=t:getFullHeight()+t.properties.y
    end
    return result
  end
  parent.x4mTop=true
end
local function attach()
  local parent=Helper.getMenu("InteractMenu")
  if not parent or not parent.prepareActions or not parent.insertInteractionContent then
    DebugError("X4M|ENTRY| InteractMenu not present")
    return
  end
  if parent.x4mExchangeHook then return end
  local original=parent.prepareActions
  parent.prepareActions=function(...)
    local result=original(...)
    local ok,added=pcall(function()
      local id=parent.data and parent.data.convertedComponent
      if not result or not id or id==0 then return false end
      if not (IsComponentClass(id,"ship") or IsComponentClass(id,"station")) then return false end
      parent.insertInteractionContent("main",{
        text="星海交易所", active=true, mouseOverText="股票、指数、外汇、期货与企业新闻",
        script=function()
          parent.onCloseElement("close",nil,false)
          OpenMenu(menu.name,{0,0},nil,true)
        end
      })
      return true
    end)
    if not ok then DebugError("X4M|ENTRY| "..tostring(added)) end
    return result or (ok and added)
  end
  parent.x4mExchangeHook=true
end
if Helper and Menus and not Helper.getMenu(menu.name) then
  menu.liveHooks={normalize=packetValues,cleanNews=cleanNews,gameTime=gameTime,seta=setaActive,touch=touch,pending=pending}
  table.insert(Menus,menu)
  Helper.registerMenu(menu)
  RegisterEvent("X4M_Snapshot",onPacket)
  attachNavigation()
  if Helper.addDelayedOneTimeCallbackOnUpdate then Helper.addDelayedOneTimeCallbackOnUpdate(attachNavigation,false,0) end
  attach()
end

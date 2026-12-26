-- X4 Markets. All monetary decisions, scheduled actions and saved state live in MD.
-- The menu owns only navigation, presentation and ephemeral UI handles.
local menu = {name="X4M_Desk", updateInterval=0.06}
local locale=Helper and Helper.x4mLocale
local L=locale and locale.label or function(s) return s end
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
local tabs = {L("交易台"),L("持仓委托"),L("星海新闻"),L("银行上市"),L("使用说明")}
local streams = {L("已核实"),L("传闻"),L("风险"),L("账户"),L("复核")}
local wire={}
local kinds = {L("企业股票"),L("派系股指"),L("模拟外汇"),L("商品期货")}
local shortKinds = {L("股票"),L("指数"),L("外汇"),L("期货")}
local aim = {
  buy=L("买入现货"), sell=L("卖出现货"), long=L("做多"), short=L("做空"), close=L("平仓"), reduce=L("减仓"),
  increase=L("补仓"), fund=L("追加保证金"), policy=L("自动管理"), autofund=L("自动追保"),stopfund=L("关闭追保"),atexit=L("到价平仓"),noexit=L("撤销到价平仓"), guard=L("切换止盈止损"), cancel=L("撤单"),
  bid=L("限价买入"),ask=L("限价卖出"),limitlong=L("限价做多"),limitshort=L("限价做空"),
  loan=L("借款"),deposit=L("钱包转入"),withdraw=L("转回钱包"),repay=L("偿还贷款"),
  subscribe=L("申购新股"),unsubscribe=L("撤回申购"),issue=L("申请增发 20%")
}
local orderName = {[1]=L("买入"),[-1]=L("卖出"),[2]=L("做多"),[-2]=L("做空")}
local function conditionText(dir) return dir==1 and L("涨至 ≥ ") or dir==-1 and L("跌至 ≤ ") or L("限价 ") end
local leverSteps = {2,5,10,20,50,100}
local function maxLev(d) return d.maxlev or 5 end
local function pausedOrder(s,d) return math.abs(s.order)==2 and (s.legacyhold==true or s.legacyhold==1 or s.orderlev>maxLev(d)) end
local pctSteps = {10,25,50,75,100}
local min,max,ceil,floor,abs,fmt = math.min, math.max, math.ceil, math.floor, math.abs, string.format
local okFFI,ffi = pcall(require,"ffi")
if okFFI then
  -- These may already be declared by a native X4 menu.
  pcall(ffi.cdef,"bool IsComponentOperational(UniverseID componentid);")
  pcall(ffi.cdef,"bool IsKnownToPlayer(UniverseID componentid);")
  pcall(ffi.cdef,"bool IsStoryFeatureUnlocked(const char* featureid);")
end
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
local function unit(s) return s.kind==1 and L("股") or s.kind==3 and L("手") or L("份") end
local function sideName(p) return p.side==0 and L("现货") or (p.side==1 and L("多 ") or L("空 "))..p.lev.."×" end
local function paint(n,d)
  if n == 0 then return shade.soft end
  if (n>0)==yes(d.red) then return shade.up else return shade.down end
end
local function state(s,d)
  if yes(s.retired) then return L("已退市") end
  if s.id==10 and d.minute<60 then return d.minute<45 and L("申购中") or L("待上市") end
  if s.unpriced then return L("待报价") end
  if s.kind==1 and not yes(s.ready) then return L("暂停报价") end
  local region = d.regions[s.region]
  if s.kind<=2 and region and (region.halt or -1)>d.minute then return L("熔断 ")..(region.halt-d.minute)..L("分") end
  if (s.kind==1 or s.kind==2) and region and not yes(region.open) then return L("休市") end
  if not yes(s.valid) then return L("暂停报价") end
  if s.band==1 then return L("涨停") end
  if s.band==-1 then return L("跌停") end
  if s.kind==4 then return L("到期余 ")..max(0,s.expiry-d.minute)..L(" 分") end
  if s.kind==3 or s.region==0 then return L("连续交易") end
  return yes(s.open) and L("开市") or L("休市")
end
local function rate(s)
  if not yes(s.valid) or not s.price or not s.delta or s.price<=s.delta then return nil end
  return 100*s.delta/(s.price-s.delta)
end
local function change(s)
  local pct=rate(s)
  return pct and fmt("%+.2f%%",pct) or L("—")
end
local function roi(p) return fmt("%+.2f%%",100*p.pnl/max(p.margin,1)) end
local function stamp(m) return fmt("%02d:%02d",floor(m/60),m%60) end
local function venueTime(region,d)
  local now,offset,halt=tonumber(d.minute),tonumber(region.offset),tonumber(region.halt)
  if not now or not offset then return L("时段待更新") end
  if halt and halt>now then return stamp(halt)..L(" 复核") end
  local phase=(now+60-offset)%60
  return yes(region.open) and ((45-phase)..L(" 分后休市")) or ((60-phase)..L(" 分后开市"))
end
local function setaActive()
  if okFFI then return ffi.C.IsSetaActive() end
  return type(GetPlayerActivity)=="function" and GetPlayerActivity()=="seta"
end
local function countdown()
  if not menu.data then return L("等待行情") end
  local left=ceil(max(0,menu.data.seconds-max(0,gameTime()-menu.syncTime)))
  if setaActive() then return left>0 and (L("SETA · 更新 ")..left..L(" 秒")) or L("SETA · 更新中") end
  return left>0 and (L("下次更新  ")..left..L(" 秒")) or L("正在更新行情")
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
  -- Split whole credits into seven-digit groups so each event field stays exact.
  local key=(cmd=="deposit" or cmd=="withdraw") and "amount" or (cmd=="confirm" and payload.confirmop and "confirmamount")
  local ct=key and tonumber(payload[key])
  if ct and ct>=16777216 then
    local cr=floor(ct/100)
    payload.wirehi=floor(cr/10000000)
    payload.wirecr=cr%10000000
    payload.wirect=ct%100
    payload[key]=nil
  end
  AddUITriggeredEvent(menu.name,"action",payload)
end
local function go(page)
  menu.editing=nil
  menu.chartWide=false
  if page==5 then menu.guide=1;menu.guidePage=1 end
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
local function text(r,x,len,v,col,align,tip,bold,height)
  local value=type(v)=="function" and v or tostring(v or "")
  local opts={color=col or shade.normal,halign=align or "left",mouseOverText=tip or (type(v)=="string" and v or ""),
    fontsize=menu.fs,height=height or menu.th}
  if bold then opts.font=Helper.standardFontBold end
  r[x]:setColSpan(len):createText(value,opts)
end
local function line(t,s,col,bg)
  text(row(t,false,bg),1,12,s,col)
end
local function field(t,key,value,col,tip)
  local r=row(t);text(r,1,5,key,shade.soft,"left",tip);text(r,6,7,value,col,"right",tip)
end
local function button(r,x,len,label,fn,active,chosen,hint,col,align,stepKey)
  local props={active=active~=false and not menu.locked,mouseOverText=hint or label,height=menu.bh}
  if chosen then props.bgColor=type(chosen)=="table" and chosen or shade.focus end
  local style={halign=align or "center",color=col or shade.normal,fontsize=menu.fs}
  if stepKey then
    style.x,style.y=0,0
    style.font,style.fontsize=Helper.standardFontBold,menu.fs+2
  end
  r[x]:setColSpan(len):createButton(props):setText(label,style)
  r[x].handlers.onClick=fn
end
local function edit(r,x,len,key,value,placeholder,fn,centered)
  local align=centered and "center" or "left"
  if menu.locked then text(r,x,len,value,shade.soft,align,nil,false,menu.bh);return end
  local style={halign=align,fontsize=menu.fs}
  if centered then style.x,style.y=0,0 end
  r[x]:setColSpan(len):createEditBox({description=key,defaultText=placeholder,height=menu.bh,
    mouseOverText=placeholder,selectTextOnActivation=true}):setText(tostring(value),style)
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
    button(r,1,3,detail and L("资料上页") or L("上一页"),function() menu[key]=page-1;rerender() end,page>1)
    text(r,4,6,page.." / "..pages.." · "..count..(detail and L(" 行") or L(" 项")),shade.aqua,"center")
    button(r,10,3,detail and L("资料下页") or L("下一页"),function() menu[key]=page+1;rerender() end,page<pages)
  end
  return (page-1)*size+1,min(count,page*size)
end
local function shortName(s)
  return (s.name:gsub("^%u%u%u ",""))
end
local function tipName(s,d)
  local r=d.regions[s.region]
  return s.code.."  "..s.name.."  "..(s.industry or kinds[s.kind]).."  "..(r and r.venue or L("全市场")).."  "..state(s,d)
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
  if cmd=="subscribe" then return caption..L(" · 共 ")..d.units..L(" 股，每股 100 Cr") end
  if cmd=="issue" then return caption..L(" · 创始人保留 80%，开市审核") end
  if cmd=="unsubscribe" then return caption end
  if cmd=="repay" then return L("用股票账户偿还 ")..cash(min(d.cash,d.debt))..L(" Cr，剩余 ")..cash(max(0,d.debt-d.cash)).." Cr" end
  if cmd=="deposit" or cmd=="withdraw" then
    local path=cmd=="deposit" and L("游戏钱包 → 股票账户") or L("股票账户 → 游戏钱包")
    return path.."   "..cash(d.amount)..L(" Cr    游戏钱包将")..(cmd=="deposit" and L("扣除") or L("收到"))..L("这笔资金")
  end
  if cmd=="loan" then
    local bp,interest=quoteLoan(d.bank,d.amount,d.term)
    return L("借 ")..cash(d.amount).." Cr · "..d.term..L(" 小时 · ")..percent(bp)..L(" · 利息 ")..cash(interest).." · "..stamp(d.minute+d.term*60)..L(" 还 ")..cash(d.amount+interest)
  end
  if (d.trigger or 0)~=0 then caption=caption:gsub(L("限价"),L("条件")) end
local label=caption.."  "..s.name
  if cmd=="cancel" then return label.."  "..s.size..unit(s).."  @ "..price(s,s.limit) end
  if p and d.ticket==p.ticket then
    label=label.."  #"..p.ticket.."  "..sideName(p)
    if cmd=="guard" then return label..(yes(p.guard) and L("  关闭") or L("  止损 3% / 止盈 5%")) end
    if cmd=="fund" then return label.."  +"..cash(d.amount).." Cr" end
if cmd=="autofund" then return label..L("    累计上限 ")..cash(d.autocap)..L(" Cr    可自动追加 ")..cash(d.autocap-(p.autoUsed or 0)).." Cr" end
if cmd=="stopfund" or cmd=="noexit" then return label end
if cmd=="atexit" then return label.."    "..conditionText(d.trigger)..price(s,d.limit)..L(" 时平掉整笔合约") end
  elseif cmd=="long" or cmd=="short" or cmd=="limitlong" or cmd=="limitshort" then
    label=label.."  "..d.lev.."×"
  end
  local qualifier=(d.trigger or 0)~=0 and ("  "..conditionText(d.trigger)) or "  @ "
return label.."  "..group(cmd=="close" and p and p.qty or d.units)..unit(s)..qualifier..price(s,d.limit>0 and d.limit or s.price)..((d.autocap or 0)>0 and (L("    自动追保上限 ")..cash(d.autocap).." Cr") or "")
end
-- The web assistant is opt-in. Rendering either page may query the X4 safety
-- flag, but only a player's explicit click may initiate a connection.
local function webProblem()
  local live=menu.live
  if not live then return L("网页组件未加载。请检查安装包内的 ui/live.lua，然后完整重启 X4。") end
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
  text(r,1,6,L("网页交易  /  本机连接"),shade.aqua,"left",nil,true)
  button(r,7,3,L("重试连接"),openWeb,not menu.reviewSent,shade.action)
  button(r,10,3,L("返回上一页"),function() go(menu.webReturn or 1) end)
  line(t,webProblem() or L("请保持游戏运行并启动本机助手，然后点击「重试连接」。"),shade.gold)
  line(t,L("游戏内交易可以独立使用。开启网页交易前，请依次核对以下条件。"),shade.soft)
  line(t,L("01    X4 主菜单 → 设置 → 扩展"),shade.aqua,shade.low)
  line(t,L("确认当前账号已启用 SirNukes Mod Support APIs。扩展列表上方的「受保护的用户界面模式」开启时会禁用网页连接。"))
  line(t,L("关闭保护会影响所有 UI Mod。仅在信任全部已启用的 UI Mod 时自行决定是否关闭，修改后完整重启 X4。"),shade.alert)
  line(t,L("02    在 Windows 上启动星海交易助手"),shade.aqua,shade.low)
  line(t,L("双击项目目录的「启动网页交易.cmd」或独立包中的 X4Markets.Live.exe，保留助手窗口。两种方式任选一种。"))
  line(t,L("可在本机浏览器打开 http://127.0.0.1:47641 查看连接状态。直接输入地址不会授予交易权限。"),shade.soft)
  line(t,L("03    在本局授权"),shade.aqua,shade.low)
  line(t,L("恢复游戏时间，完成待确认操作，再点「网页交易」。助手收到行情后会自动打开已授权的浏览器标签页。"))
  line(t,L("网页和游戏共用持仓。点「断开网页」可停止共享。钱包划转、借贷和上市只能在游戏内办理。"),shade.confirm)
end
local function board(d,region,seat)
  local s=d.items[d.selected]
  menu.rankRegion=region or (s and s.region or 1)
  menu.rankGroup=region and 5 or 0
  menu.metric="nav";menu.lowFirst=false;menu.rankPage=1;menu.rankFocus=seat;menu.rankLocate=seat~=nil
  go(11)
end
local function header(t,d)
  local r=row(t,true,shade.low)
  text(r,1,2,L("星海交易所  2.02"),shade.aqua,"center",nil,true)
  for i,label in ipairs(tabs) do
    local index=i
    local x=3+(i-1)*2
    local span=i==5 and 1 or 2
    button(r,x,span,menu.narrow and i==5 and L("说明") or label,function() go(index) end,not pending(d),i==menu.page)
  end
  button(r,12,1,L("关闭"),function() menu.onCloseElement("close") end)
  if not d then return end
  r=row(t,false,shade.panel)
  text(r,1,3,L("账户净值  ")..cash(d.nav),shade.normal,"center",L("个人权益 ")..cash(d.personal)..L(" Cr · 待还含滞纳金 ")..cash(d.debt).." Cr",true)
  text(r,4,3,L("可用  ")..cash(d.cash).." Cr",shade.aqua,"center",L("冻结合计 ")..cash(d.locked+d.frozen).." Cr")
  text(r,7,3,L("持仓浮盈  ")..cash(d.float,true),paint(d.float,d),"center",L("按最新价计算，手续费单列"),true)
  text(r,10,1,stamp(d.minute),shade.soft,"center",L("交易所开办后的游戏时长"))
  text(r,11,2,countdown,shade.gold,"center",L("每 60 游戏秒采样。SETA 加快倒计时，暂停游戏时停表。"),true)
  if pending(d) then
    r=row(t,true,shade.low)
    text(r,1,8,L("请核对  ")..reviewText(d),shade.gold)
    local transfer=d.pending=="deposit" or d.pending=="withdraw"
    button(r,9,2,L("确认执行"),function()
      send("confirm",0,transfer and {confirmop=d.pending,confirmamount=d.amount,rev=d.rev} or {rev=d.rev})
    end,true,transfer and shade.buy or shade.action,transfer and L("确认后立即改变游戏钱包余额") or L("按本次行情执行，下一轮报价会作废待确认操作"))
    button(r,11,2,L("取消"),function() send("dismiss") end)
  else
    r=row(t,true)
    local live=menu.live
    local linked=live and live.active
    text(r,1,live and not linked and 6 or 4,menu.feedback or d.message,menu.feedback and shade.gold or shade.normal)
    if live then
      if linked then button(r,5,2,L("断开网页"),live.stop,true,false,L("立即撤销本局网页与分析接口的访问权。已提交的委托仍由游戏处理。")) end
      local blocked=not linked and live.restriction()
      local caption=linked and (live.ready and L("重开网页") or L("连接中")) or blocked and L("网页交易 · 受限") or L("网页交易")
      button(r,7,2,caption,openWeb,not menu.reviewSent and (not linked or live.ready),linked and shade.action or shade.focus,
        blocked and (blocked..L(" 点击查看连接说明。")) or L("打开本机网页交易台并允许本机只读分析。请先启动星海交易助手。出入金与银行操作仅限游戏内。"),blocked and shade.gold or shade.normal)
    else
      button(r,5,2,L("资金排行"),function() board(d) end,true,menu.page==11 and shade.action or shade.focus)
      button(r,7,2,L("势力档案"),function()
        local pick=d.items[d.selected]
        menu.country=pick and d.regions[pick.region] and pick.region or 1
        menu.lorePage=1;menu.compare=false;go(10)
      end,true,menu.page==10 and shade.action or shade.focus,L("原版介绍、市场偏好、经济数据和挂牌品种"),shade.aqua)
    end
    if d.debt>0 then
      local wait=d.due-d.minute
      text(r,9,3,(wait>0 and (L("还款余 ")..wait..L(" 分")) or L("逾期")).." · "..cash(d.debt),wait<=15 and shade.alert or shade.gold,"right",L("银行上市 → 星海信贷。仅从股票账户扣款。"))
    else
      text(r,9,3,L("持仓 ")..d.holding..L(" 笔  ·  挂单 ")..d.orders..L(" 笔"),shade.soft,"right")
    end
    button(r,12,1,yes(d.red) and L("红涨") or L("绿涨"),function() send("colors") end,true,false,L("切换红涨绿跌 / 绿涨红跌"))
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
    if menu.query:upper()=="X族" or menu.query:upper()=="X组" or menu.query:upper()=="XENON" then venue="XEN" end
    if venue then
      for i,v in ipairs(d.regions) do if v.code==venue then return s.region==i end end
    end
    local hay=table.concat({s.code,s.origCode or "",s.name,s.industry or "",s.good or "",s.hq or "",s.analogy or "",area and area.title or "",area and area.official or "",area and area.venue or "",area and area.currency or ""}," ")
    if not hay:lower():find(menu.query:lower(),1,true) then return false end
  end
  return true
end
local function leftPanel(t,d,height)
  local rows,fields,seen={}, {}, {}
  local options={option(0,L("全部交易所"))}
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
  local sectors={option(0,L("全部行业"))}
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
  edit(r,1,10,L("检索"),menu.query,L("代码 / 公司 / 产品 / 总部"),function(v) menu.query=v;filter() end)
  button(r,11,2,L("清空"),function() clearScreen();touch() end,true,false,L("恢复股票列表并清除全部筛选"))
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
  dropdown(r,1,7,L("交易所"),options,menu.venue,function(id)
    menu.venue=tonumber(id) or 0;menu.sector=""
    if menu.group==4 and menu.venue>0 then menu.group=1 end
    filter()
  end)
  if menu.group==1 then
    dropdown(r,8,5,L("行业"),sectors,current,function(id) menu.sector=fields[tonumber(id)] or "";filter() end)
  else
    button(r,8,5,L("全部品种"),function() menu.group=0;menu.sector="";filter() end,true,menu.group==0)
  end
  r=row(t,true)
  for j,mode in ipairs({"all","fav","held"}) do
    local m=mode
    button(r,j*4-3,4,({L("全品种"),L("自选"),L("持仓")})[j],function()
      menu.only=m;menu.group=0;menu.sector=""
      filter()
    end,true,menu.only==m and menu.group==0)
  end
  r=row(t,true)
  local heading=r.index
  local function sort(key) menu.sort=menu.sort==key and -key or key;filter() end
  local function marker(key) return menu.sort==key and L("↓") or menu.sort==-key and L("↑") or "" end
  button(r,1,6,L("名称 · ")..#rows,function() menu.sort=0;filter() end,true,false,L("点击恢复挂牌顺序。选中列表后用 ↑ ↓ 切换标的，星号加入自选。"),shade.soft,"left")
  button(r,7,3,L("现价")..marker(2),function() sort(2) end,true,abs(menu.sort)==2,L("按现价排序"))
  button(r,10,3,L("涨跌")..marker(1),function() sort(1) end,true,abs(menu.sort)==1,L("股票与派系指数相对前收，其他品种相对上一笔报价"))
  local count=clamp(floor((height-t:getFullHeight())/menu.step)-1,4,30)
  local page=clamp(menu.listpage,1,max(1,ceil(#rows/count)))
  if menu.locate then
    for j,s in ipairs(rows) do if s.id==d.selected then page=ceil(j/count) end end
    menu.locate=nil
  end
  menu.listpage=page
  local first=(page-1)*count+1
  local nav={above=heading}
  menu.quoteNav=nav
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
    r=row(t,{quote=id},bg)
    if chosen then
      nav.current=r.index
      if j==first and j>1 then nav.prev=rows[j-1].id end
      if j==page*count and j<#rows then nav.next=rows[j+1].id end
      t:setSelectedRow(r.index)
      t:setSelectedCol(2)
      if menu.focusQuotes and not menu.locked then t.properties.defaultInteractiveObject=true end
    end
    button(r,1,1,fav and L("★") or L("☆"),function() send("fav",id) end,true,bg,fav and L("移出自选") or L("加入自选"),fav and shade.gold or shade.soft)
    local function open() menu.focusQuotes=true;choose(id) end
    button(r,2,5,title,open,true,bg,hint,s.qty+s.lots>0 and shade.gold or chosen and shade.aqua or shade.normal,"left")
    button(r,7,3,yes(s.valid) and price(s,s.price) or L("—"),open,true,bg,hint,col,"right")
    button(r,10,3,yes(s.open) and (s.band or 0)==0 and change(s) or state(s,d),open,true,bg,hint,yes(s.open) and col or shade.soft,"right")
  end
  if #rows==0 then
    line(t,L("没有匹配的标的。"),shade.soft)
    button(row(t,true),1,12,L("重置筛选"),function() clearScreen();touch() end)
  end
  pager(t,"listpage",#rows,count,true)
  nav.below=#t.rows
  menu.focusQuotes=nil
end

-- One time window for both views. Its two intervals use the same saved OHLC
-- lists; the hourly view folds pairs of half hours without persisting a copy.
local ranges={
  {span=90,line=1,bar=3},{span=180,line=3,bar=6},{span=300,line=6,bar=15},
  {span=600,line=15,bar=30},{span=1800,line=30,bar=60}
}
local function candles(s,period)
  local series={}
  if period==1 then
    for _,p in ipairs(s.tape or {}) do
      series[#series+1]={t=p.t,o=p.c,h=p.c,l=p.c,c=p.c}
    end
  else
    local source,step=s.bars or {},3
    for _,window in ipairs(s.periods or {}) do
      if window.minutes>step and period%window.minutes==0 and #(window.history or {})>0 then
        source,step=window.history,window.minutes
      end
    end
    for _,b in ipairs(source) do
      local at=b.t-b.t%period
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
    if i>1 then b.change=100*(b.c/bars[i-1].c-1) end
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
  return stamp(b.t)..L("  开 ")..price(s,b.o)..L("   高 ")..price(s,b.h)..L("   低 ")..price(s,b.l)..L("   收 ")..price(s,b.c)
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
  local font=Helper.standardFont
  local size=Helper.scaleFont(font,menu.fs)
  local style={font=font,fontsize=size,color=shade.soft}
  local label=L("交易所分钟 · 间隔 ")..p.step..L(" 分钟")
  local xstep=max(1,ceil((p.finish-p.start)/p.step/7))*p.step
  local xoffset=0
  graph:setXAxis({startvalue=p.start,endvalue=p.finish,granularity=xstep,offset=xoffset,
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
  local xwidth=measure(tostring(p.finish),font,size)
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
      local minute=p.start+(x-p.left)*(p.finish-p.start)/(p.right-p.left)
      local lo,hi=1,#p.bars
      while lo<hi do
        local mid=floor((lo+hi)/2)
        if minute>(p.bars[mid].t+p.bars[mid+1].t)/2 then lo=mid+1 else hi=mid end
      end
      index=lo
      p.gap=abs(p.bars[index].t-minute)>p.step
    else
      p.gap=false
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
  local first,last=bars[1].t,bars[n].t
  p.start=max(0,first-p.step)
  p.finish=last+p.step
  -- Native graphs allow 200 points across all records. Keep all selectable
  -- marks. Thin only the drawing of auxiliary curves, always keeping both ends.
  local function curve(rec,key,limit)
    if not rec then return end
    local from=1
    while from<=n and not bars[from][key] do from=from+1 end
    local count=min(n-from+1,limit)
    for i=0,count-1 do
      local b=bars[from+floor((n-from)*i/(count-1)+0.5)]
      rec:addData(b.t,b[key]/div)
    end
  end
  local caption,units=L("价格"),"Cr"
  if s.kind==3 then div=1;caption=L("汇率 ×10000");units=""
  elseif s.kind==2 then caption=L("指数");units=L("点") end
  if menu.macd then
    local bound=0
    for _,b in ipairs(bars) do bound=max(bound,abs(b.dif),abs(b.dea),abs(b.macd)) end
    caption,units="MACD",""
    if bound/ratio(s)<0.3 then
      div=ratio(s)/10000;caption="MACD ×10000"
    else
      div=ratio(s)
    end
    local zero=record(shade.grid,2,L("零轴"))
    zero:addData(first,0);zero:addData(last,0)
    local dif=record(shade.aqua,2,"DIF 12 / 26",3)
    local dea=record(shade.gold,2,"DEA 9",3)
    local hist=record(shade.mute,2,"MACD",5)
    local budget=floor((198-n)/2)
    curve(dif,"dif",budget)
    curve(dea,"dea",budget)
    for j,b in ipairs(bars) do
      hist:addData(b.t,b.macd/div)
      p.points[j]={count,j}
    end
    axes(graph,p,s,-bound,bound,div,caption,units)
  else
    local low,high=bars[1].l,bars[1].h
    local trend=not menu.kline and record(shade.aqua,2,s.name..L(" · 报价"),5)
    local ma5=menu.ma and bars[n-1].ma5 and record(shade.gold,2,"MA5")
    local ma20=menu.ma and bars[n-1].ma20 and record(shade.mute,2,"MA20")
    local budget=floor((200-2*#p.levels-n*(trend and 1 or 4))/2)
    curve(ma5,"ma5",budget)
    curve(ma20,"ma20",budget)
    for j,b in ipairs(bars) do
      low=min(low,b.l);high=max(high,b.h)
      if trend then
        trend:addData(b.t,b.c/div)
        p.points[j]={1,j}
      else
        local tip=barTip(s,b)
        local c=paint(b.c-b.o,d)
        if b.h>b.l then
          local wick=record(c,2,tip)
          wick:addData(b.t,b.l/div);wick:addData(b.t,b.h/div)
        end
        local dx=b.o==b.c and min(b.t,0.17*p.step) or 0
        local body=record(c,dx==0 and 8 or 2,tip,4)
        body:addData(b.t-dx,b.o/div);body:addData(b.t+dx,b.c/div)
        p.points[j]={count,2}
      end
      if ma5 and b.ma5 then
        low=min(low,b.ma5);high=max(high,b.ma5)
      end
      if ma20 and b.ma20 then
        low=min(low,b.ma20);high=max(high,b.ma20)
      end
    end
    for _,mark in ipairs(p.levels) do
      local guide=record(mark.color,2,mark.label)
      guide:addData(first,mark.value/div);guide:addData(last,mark.value/div)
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
    if not value or value<=0 then return label.." "..L("—") end
    local tag=label.." "..price(s,value)
    if not menu.macd and #bars>=2 then
      if value<lo-slack then return tag.." "..L("↓") end
      if value>hi+slack then return tag.." "..L("↑") end
      levels[#levels+1]={value=value,label=tag,color=color}
    end
    return tag
  end
  if p then
    local r=row(t,#all>1,shade.low)
    local name="#"..p.ticket.."  "..sideName(p)
    if #all>1 then
      button(r,1,4,name.." · "..index.."/"..#all.." "..L("›"),function()
        menu.draft.ticket=all[index%#all+1].ticket
        menu.draft.mode="new";menu.draft.error=nil;touch()
      end,true,shade.focus,L("切换本标的下一笔持仓，与右侧操作同步"),shade.aqua)
    else text(r,1,4,name,shade.aqua,"left",nil,true) end
    text(r,5,3,group(p.qty).." "..unit(s),shade.normal,"center")
    text(r,8,5,L("浮盈 ")..cash(p.pnl,true).."  "..roi(p),paint(p.pnl,d),"right",nil,true)
    r=row(t,false,shade.paper)
    text(r,1,4,level(L("均价"),p.entry,shade.confirm),shade.confirm)
    if p.side==0 then
      text(r,5,4,L("现货 · 无强平"),shade.soft,"center")
    else
      text(r,5,4,level(L("强平"),p.liq,shade.alert),shade.alert,"center")
    end
    text(r,9,4,(p.side==0 and L("成本 ") or L("保证金 "))..cash(p.margin),shade.normal,"right")
    if p.side~=0 and ((p.exitWhen or 0)~=0 or (p.autoCap or 0)>0) then
r=row(t)
text(r,1,6,(p.exitWhen or 0)~=0 and level(L("平仓 ")..conditionText(p.exitWhen),p.exitPrice,shade.aqua) or L("未设到价平仓"),shade.aqua)
text(r,7,6,(p.autoCap or 0)>0 and (L("自动追保余 ")..cash(p.autoCap-(p.autoUsed or 0))) or L("自动追保关闭"),shade.gold,"right")
end
if p.side~=0 and yes(p.guard) then
      local sign=p.side
      local sl=p.entry*(1-0.03*sign)
      local tp=p.entry*(1+0.05*sign)
      text(row(t),1,12,L("止损 ")..price(s,sign==1 and floor(sl+1e-6) or ceil(sl-1e-6))..L("    止盈 ")..price(s,sign==1 and ceil(tp-1e-6) or floor(tp+1e-6))..L("    追加保证金 ")..cash(p.extra),shade.soft,"center")
    end
  end
  if s.order~=0 then
    local side=orderName[s.order]..(abs(s.order)==2 and (" "..s.orderlev.."×") or "")
    local r=row(t,false,shade.panel)
    text(r,1,4,L("挂单 · ")..side,shade.gold)
    text(r,5,4,level((s.trigger or 0)==0 and L("限价") or conditionText(s.trigger),s.limit,shade.gold),shade.gold,"center")
    text(r,9,4,group(s.size).." "..unit(s)..(yes(s.legacyhold) and L(" 旧单暂停，请撤单后重挂") or pausedOrder(s,d) and L(" 超上限暂停") or L(" 待成交")),shade.gold,"right")
  end
  return levels
end
local function inspectAsset(tab)
  menu.chartWide=false
  if tab==2 then menu.allFeed=false;menu.plainNews=false;menu.feedpage=1 end
  if tab==3 and menu.research~=3 then menu.profilePage=1 end
  menu.research=tab
  rerender()
end
local function openRelated()
  menu.newsReturn=menu.page==7 and 7 or 1
  menu.relationScope=0;menu.plainNews=false
  go(9)
end
local function headline(n)
  if not n then return L("暂时没有相关消息") end
  local impact=wire.impact(n,menu.data)
  return stamp(n.minute).."  "..wire.status(n).."  "..impact.." · "..n.why.."  ["..n.reason.."] "..n.text
end
local function hqButton(r,x,width,d)
  local state=d.mapstate
  local ready=state=="known" and d.mapcode and d.mapcode~=""
  local label=ready and L("定位总部") or state=="network" and L("无单一总部") or state=="unknown" and L("总部未发现") or L("总部待定")
  local tip=ready and (L("在星图上查看总部 ")..d.mapcode..L("，不会设置导航目标。")) or state=="network" and L("该公司跟踪联合网络，没有唯一的总部空间站。")
    or state=="unknown" and L("先在游戏中发现总部空间站，再从这里打开地图。") or L("等待总部选定或重建，退市企业不能定位。")
  button(r,x,width,label,function()
    if not ready or not menu.active or menu.data~=d or menu.wanted or menu.reviewSent or pending(d) then return end
    local ok,reason=pcall(function()
      if not okFFI or not ffi.C.IsStoryFeatureUnlocked("x4ep1_map") then return L("当前游戏尚未开放地图。") end
      local ref=GetNPCBlackboard(menu.playerEntity,"$X4M_HQ")
      local native=ref and ConvertStringTo64Bit(tostring(ref))
      if not native or not ffi.C.IsComponentOperational(native) or not ffi.C.IsKnownToPlayer(native) then
        return L("总部已失效或未知，请等待下一轮采样。")
      end
      local id=ConvertStringToLuaID(tostring(ref))
      if not id or GetComponentData(id,"idcode")~=d.mapcode then return L("总部已变更，请刷新后再定位。") end
      Helper.closeMenuAndOpenNewMenu(menu,"MapMenu",{0,0,true,id})
      menu.cleanup()
    end)
    if menu.active and (not ok or reason) then
      menu.feedback=ok and reason or L("暂时无法打开地图，请重新读取行情。")
      rerender()
    end
  end,not not ready and not menu.wanted,ready and shade.action or false,tip,ready and shade.aqua or shade.soft)
end
local function chartPanel(t,s,d,height)
  local region=d.regions[s.region]
  local col=yes(s.valid) and paint(s.delta,d) or shade.soft
  local r=row(t,s.kind==1,shade.low)
  text(r,1,6,s.name.."  "..s.code,shade.normal,"left",tipName(s,d),true)
  if s.kind==1 then hqButton(r,7,2,d) end
  text(r,s.kind==1 and 9 or 7,s.kind==1 and 2 or 3,yes(s.valid) and price(s,s.price) or L("—"),col,"right",nil,true)
  text(r,s.kind==1 and 11 or 10,s.kind==1 and 2 or 3,change(s),col,"right",nil,true)
  r=row(t,true)
  local sub = (region and region.venue or L("星海交易所")).."  /  "..(s.industry or kinds[s.kind])
  if s.kind==1 and region then
    local size=s.network=="haul" and ((region.tradeCount or L("—"))..L(" 艘矿运船")) or ((s.plants or L("—"))..L(" 座基地"))
    sub=region.code.." · "..size.." · "..(s.good or L("主营待采样"))
  end
  text(r,1,4,sub,shade.aqua,"left",sub.."  "..tipName(s,d))
  button(r,5,2,L("相关消息 ")..#d.related,function() inspectAsset(2) end,true,menu.research==2 and shade.action or shade.focus,headline(d.related[1]),shade.gold)
  button(r,7,2,s.kind==1 and L("公司详情") or L("品种详情"),function()
    inspectAsset(3)
  end,true,menu.research==3 and shade.action or shade.focus,L("在图表下方查看资料，点「展开资料」查看完整页面。"),shade.aqua)
  local clock=region and s.kind<=2 and (" · "..venueTime(region,d)) or ""
  text(r,9,4,state(s,d)..clock,yes(s.open) and shade.confirm or shade.gold,"right")
  r=row(t,true)
  local range=ranges[menu.range]
  button(r,1,2,L("分时"),function() menu.kline=false;menu.macd=false;touch() end,true,not menu.kline and not menu.macd,L("按所选范围显示每个区间的最后报价"))
  button(r,3,2,L("K 线"),function() menu.kline=true;menu.macd=false;touch() end,true,menu.kline and not menu.macd)
  local opts={}
  for _,v in ipairs(ranges) do
    if v.bar>=range.bar then opts[#opts+1]=option(v.bar,v.bar..L(" 分钟")) end
  end
  dropdown(r,5,3,L("K 线周期"),opts,menu.period,function(id) menu.period=max(range.bar,tonumber(id) or range.bar);menu.kline=true;menu.macd=false;touch() end)
  button(r,8,2,"MA",function() menu.ma=menu.macd or not menu.ma;menu.macd=false;touch() end,true,menu.ma and not menu.macd,L("显示 MA5 和 MA20 均线"))
  button(r,10,3,"MACD",function() menu.macd=not menu.macd;touch() end,true,menu.macd,L("切换价格与 MACD 图。12 / 26 / 9，以首价初始化。"))
  r=row(t,true)
  for i,v in ipairs(ranges) do
    button(r,2*i-1,2,v.span..L(" 分钟"),function()
      menu.range=i;menu.period=v.bar;touch()
    end,true,menu.range==i and shade.action,L("分时间隔 ")..v.line..L(" 分钟").."   "..L("K 线周期").." "..v.bar..L(" 分钟"))
  end
  button(r,11,2,menu.chartWide and L("还原图表") or L("放大图表"),function()
    menu.chartWide=not menu.chartWide;touch()
  end,true,menu.chartWide)
  local step=menu.kline and menu.period or range.line
  local bars=candles(s,step)
  indicator(bars)
  local samples=#bars
  -- Use exchange time, not the number of trades. Include the bucket straddling
  -- the left edge. A closed session or a missing sample never becomes a quote.
  local now=max(d.minute,bars[samples] and bars[samples].t or 0)
  local cutoff=floor((now-range.span+1)/step)*step
  local visible={}
  for _,b in ipairs(bars) do
    if b.t>=cutoff then visible[#visible+1]=b end
  end
  bars=visible
  local n=#bars
  if n==0 then
    chartPositions(t,s,d,bars)
    line(t,state(s,d)..(samples>0 and L(" · 此范围内没有报价，请切换至更长时段。") or L(" · 暂无有效成交参考价。收到有效行情后开始记录。")),shade.gold)
    line(t,s.why,shade.soft)
    if s.hint then line(t,s.hint) end
    return
  end
  local p={bars=bars,step=step,levels=chartPositions(t,s,d,bars)}
  local last=bars[n]
  local low,high=last.l,last.h
  for _,b in ipairs(bars) do low=min(low,b.l);high=max(high,b.h) end
  local span=stamp(bars[1].t)..L(" — ")..stamp(last.t)..L("    高 ")..price(s,high)..L("    低 ")..price(s,low).."    "..n..L(" 个报价")
  local function reading()
    local b=bars[p.index or n]
    local delta=b.change and fmt("   %+.2f%%",b.change) or ""
    if p.index and p.gap then return L("休市或缺价 · 最近报价 ")..stamp(b.t).."  "..price(s,b.c) end
    if menu.kline then return barTip(s,b)..delta end
    if not p.index then return span end
    return stamp(b.t)..L("    报价 ")..price(s,b.c)..delta..L("    区间高 ")..price(s,b.h)..L("    区间低 ")..price(s,b.l)
  end
  if n<2 then
    line(t,reading(),shade.soft)
    line(t,menu.kline and L("首根 K 线形成中。下个周期起显示走势。") or L("已收到首笔报价。下次有效采样后显示折线。"),shade.gold)
    line(t,s.why,shade.aqua)
    if s.hint then line(t,s.hint) end
    return
  end
  local function info()
    local b=bars[p.index or n]
    local label=p.index and (L("第 ")..p.index.." / "..n) or L("悬停读数")
    if menu.macd then
      local div=ratio(s)
      local prefix=step..L(" 分")
      if samples<26 then prefix=prefix..L(" 预热 ")..samples.."/26" end
      return prefix..fmt("   DIF %+.4f   DEA %+.4f   MACD %+.4f",b.dif/div,b.dea/div,b.macd/div)
    end
    if menu.ma then
      label=label.."   MA5 "..(b.ma5 and price(s,b.ma5) or L("—")).."   MA20 "..(b.ma20 and price(s,b.ma20) or L("—"))
    end
    return step..L(" 分钟").."   "..label
  end
  if menu.simple then
    line(t,reading(),shade.soft)
    for j=max(1,n-4),n do line(t,barTip(s,bars[j]),paint(bars[j].c-bars[j].o,d)) end
  else
    text(row(t,false,shade.low),1,12,reading,shade.normal,"center",L("移到图内，查看对应的时间和报价"))
    text(row(t),1,12,info,shade.gold,"center",L("横轴为交易所累计分钟。悬停查看区间起点及较前次收价的涨跌。休市不补价。"))
    drawGraph(t,p,s,d,max(118,height-t:getFullHeight()-2*Helper.borderSize-3))
  end
end

-- Display-only estimates. The MD script checks the submitted symbol and revision and
-- recomputes all fees, margin and liquidation thresholds from the saved position.
-- Match MD ExecutionCost. Depth is consumed only by completed fills.
local function fee(s,quote,units)
  local base=ceil(1.0*quote*units/2000)
  local depth=s.bookDepth or 0
  if depth<=0 or yes(s.retired) then return base end
  local function beyond(level) return max(0,units-max(0,floor(level)-(s.swept or 0))) end
  local weighted=units*(s.spreadBP or 0)+2*beyond(depth/10)+6*beyond(depth/2)+12*beyond(depth)
  return base+ceil(1.0*quote*weighted/10000)
end
local function liquidation(side,lev,basis,qty,extra)
  if side==0 or qty<=0 then return 0 end
  local loss=ceil(basis*3.0/(4*lev))+(extra or 0)
  if side==1 then return max(0,floor((basis-loss)/qty)) end
  return ceil((basis+loss)/qty)
end
local function liqText(s,n)
  return n>0 and price(s,n) or L("—")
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
  local e={qty=units,price=quote,lev=lev,side=side,gross=gross,fee=fee(s,quote,units),limit=limit,marketable=marketable,
    cmd=op,cap=0,occupy=0}
  local high=side==0 and 1000000-s.qty or 1000000
  if s.kind==1 and side==0 and s.shares then high=min(high,max(0,s.shares-(s.registered or 0)-s.qty)) end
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
    e.risk=(p.risk or 0)>0 and max(0,ceil(e.basis/8)-ceil(e.basis/lev)) or 0
    e.release=p.margin-e.margin+(p.risk or 0)-e.risk
    local pl=(gross-cutBasis)*(side==-1 and -1 or 1)
    e.credit=max(0,e.release+pl-e.fee)
    e.net=e.credit-e.release-floor(1.0*p.paid*units/p.qty+0.5)
  elseif op=="increase" then
    e.left=p.qty+units
    e.basis=p.basis+gross
    e.extra=p.extra
    e.margin=ceil(e.basis/lev)+e.extra
    e.risk=max(0,ceil(e.basis/8)-ceil(e.basis/lev))
    e.occupy=e.margin-p.margin+e.fee+e.risk-(p.risk or 0)
    e.cap=budget(d.cash,min(high,1000000-p.qty),function(n)
      local notional=1.0*quote*n
      return ceil((p.basis+notional)/min(8,lev))+p.extra-p.margin-(p.risk or 0)+fee(s,quote,n)
    end)
  elseif sell then
    e.cmd=limit and "ask" or "sell"
    e.cap=freeStock(s);e.credit=gross-e.fee
  else
    if limit then e.cmd=side==0 and "bid" or side==1 and "limitlong" or "limitshort"
    else e.cmd=side==0 and "buy" or side==1 and "long" or "short" end
    local opposite=0
    if side~=0 then
      for _,lot in ipairs(d.positions) do
        if lot.symbol==s.id and lot.side==-side then opposite=opposite+lot.qty end
      end
    end
    e.offset=min(units,opposite)
    local immediate=not limit or marketable
    e.left=units-(immediate and e.offset or 0)
    e.basis=quote*e.left;e.extra=0
    e.margin=ceil(e.basis/lev)
    e.risk=max(0,ceil(e.basis/8)-e.margin)
    e.occupy=e.margin+e.risk+e.fee
    e.cap=budget(d.cash,high,function(n)
      local notional=1.0*quote*(immediate and max(0,n-opposite) or n)
      return ceil(notional/min(8,lev))+fee(s,quote,n)
    end)
  end
  if e.offset and (not limit or marketable) then e.cap=max(e.cap,e.offset) end
  if e.left and e.left>0 then
    e.avg=e.basis/e.left
    e.liq=liquidation(side,lev,e.basis,e.left,e.extra)
  end
  if q.error then e.error=q.error
  elseif (op=="new" or op=="increase") and side~=0 and lev>maxLev(d) then e.error=L("当前最高 ")..maxLev(d)..L("×，升级后自动解锁。")
  elseif atBand and not limit then e.error=L("触及涨跌停，暂停同方向开仓或补仓")
  elseif op~="fund" and not yes(s.open) and not (limit and yes(s.valid) and (s.kind~=1 or yes(s.ready))) then e.error=state(s,d)..L(" · 当前不能成交")
  elseif d.debt>0 and d.minute>=d.due and not sell and op~="close" and op~="reduce" then e.error=L("贷款逾期，请先还款或减仓")
  elseif limit and s.order~=0 then e.error=L("已有委托，请先撤单")
  elseif limit and (q.price<1 or q.price>10000000) then e.error=L("请检查限价")
  elseif op=="fund" and (q.amount<1 or q.amount>e.cap) then e.error=L("请检查追加金额和可用资金")
  elseif op~="fund" and (units<1 or units>e.cap) then
    e.error=e.credit and L("数量不足，请检查冻结或减仓数量") or L("可用资金不足或数量超出上限")
  end
  return e
end
local function numeric(r,x,len,key,value,mult,high,fn,centered)
  local q=menu.draft
  local digits=mult==10000 and 4 or mult==100 and 2 or 0
  local shown=fmt("%."..digits.."f",value/mult)
  edit(r,x,len,key,shown,key..L(" · 输入后回车"),function(raw)
    local clean=raw:gsub(",","")
    local frac=clean:match("%.(%d+)$")
    local n=tonumber(clean)
    if not n or not clean:match("^%d+%.?%d*$") or (frac and #frac>digits) or n*mult<0.99999 or n*mult>high+0.00001 then
      q.error=key..L("无效，请重新填写")
      touch(q.error)
    else
      q.error=nil;fn(floor(n*mult+0.5));touch()
    end
  end,centered)
end
local function stepper(t,key,value,mult,high,fn)
  local r=row(t,true)
  text(r,1,3,key,shade.soft,"left",nil,false,menu.bh)
  local function put(n) menu.draft.error=nil;fn(clamp(n,1,high));touch() end
  local step=key==L("数量") and (menu.qtyStep or 1) or 1
  -- The X4 font may omit U+2212. Keep both controls in the ASCII glyph set.
  local tick=mult==1 and group(step) or fmt(mult==10000 and "%.4f" or "%.2f",step/mult)
  button(r,4,2,"-",function() put(value-step) end,value>1,shade.focus,L("减少 ")..tick,nil,"center",true)
  numeric(r,6,5,key,value,mult,high,fn,true)
  button(r,11,2,"+",function() put(value+step) end,value<high,shade.focus,L("增加 ")..tick,nil,"center",true)
  if key==L("数量") then
    r=row(t,true)
    local units=unit(menu.data.items[menu.data.selected])
    for j,n in ipairs({10,100,1000}) do
      local amount=n
      button(r,2*j-1,2,group(n)..units,function() put(amount) end,n<=high,n==value,L("填写 ")..group(n).." "..units)
    end
    local choices={}
    for _,n in ipairs({1,10,100,1000}) do choices[#choices+1]=option(n,L("步长 ")..group(n)) end
    dropdown(r,7,6,L("数量步长"),choices,step,function(id) menu.qtyStep=tonumber(id) or 1;touch() end)
  end
end
local function percents(t,total,fn)
  local r=row(t,true)
  for j,x in ipairs(pctSteps) do
    local pct=x
    button(r,2*j-1,j==5 and 4 or 2,pct==100 and L("全部") or pct.."%",function()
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
  text(r,1,3,L("杠杆"),shade.soft)
  if not menu.simple then
    r[4]:setColSpan(9):createSliderCell({min=2,max=top,step=1,start=q.lev,suffix="×",hideMaxValue=true,
      height=menu.bh,readOnly=menu.locked,forceArrows=true,mouseOverText=L("2 至 ")..top..L(" 倍逐仓杠杆")})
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
    button(r,j*2-1,2,v.."×",function() q.lev=lev;touch() end,v<=top,q.lev==lev,v>top and L("到银行 → 交易员等级查看") or nil)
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
  -- The chart already shows P/L, entry, amount, margin and liquidation.
  -- Keep the ticket ID next to actions, even when the quote is off screen.
  if not p then return end
  local r
  if #picks>1 then
    r=row(t,true,shade.low)
    text(r,1,7,L("当前持仓  #")..p.ticket.."  "..sideName(p),shade.aqua,"left",L("按持仓编号独立结算"),true)
    local function switch(delta)
      local target=picks[(index+delta-1)%#picks+1]
      q.ticket=target.ticket;q.mode="new";q.error=nil;touch()
    end
    button(r,8,1,L("‹"),function() switch(-1) end,true,false,L("上一笔"))
    text(r,9,3,index.."/"..#picks,shade.soft,"center")
    button(r,12,1,L("›"),function() switch(1) end,true,false,L("下一笔"))
  end
  r=row(t,true,shade.low)
  text(r,1,3,#picks>1 and sideName(p) or "#"..p.ticket.." "..sideName(p),shade.aqua,"left","#"..p.ticket.."  "..sideName(p).."  "..group(p.qty).." "..unit(s),true)
  local blocked=p.side~=0 and p.lev>maxLev(d)
  button(r,4,3,L("补仓"),function() adjust(p,"increase") end,yes(s.open) and not blocked,q.mode=="increase" and shade.action or shade.focus,blocked and L("超过当前杠杆上限，仍可追保、减仓或平仓") or L("按市价买入更多，合入本笔并重算均价"))
  button(r,7,3,L("减仓"),function() adjust(p,"reduce") end,yes(s.open),q.mode=="reduce",L("指定本笔数量，按比例释放资金"))
  button(r,10,3,L("平仓"),function() adjust(p,"close") end,yes(s.open),q.mode=="close",L("一次卖出或平掉本笔全部数量"))
  if p.side~=0 then
    r=row(t,true)
    button(r,1,3,L("追加保证金"),function() adjust(p,"fund") end,true,q.mode=="fund",L("只增加本笔保证金，数量和均价不变"))
    button(r,4,3,yes(p.guard) and L("止盈损 · 开") or L("止盈损 · 关"),function() review("guard",{ticket=p.ticket}) end,true,yes(p.guard),L("按本笔均价设置 3% 止损、5% 止盈"))
    button(r,7,6,L("自动追保 / 到价平仓"),function() adjust(p,"policy") end,q.mode~="policy",q.mode=="policy" or (p.autoCap or 0)>0 or (p.exitWhen or 0)~=0,L("本笔合约独立设置，只有股票账户可用现金参与追保"))
  end
end

local function protectionPanel(t,s,d,q,p)
  local used,cap=p.autoUsed or 0,p.autoCap or 0
  local function submit(cmd,args)
    if menu.data~=d or menu.editing or menu.dirty or q.error then
      touch(L("行情或输入已改变，请核对设置。"));return
    end
    args=args or {};args.ticket=p.ticket;review(cmd,args)
  end
  line(t,L("自动追保 · 仅限本合约"),shade.aqua,shade.low)
  field(t,L("累计已追"),cash(used).." Cr")
  field(t,L("当前剩余"),cap>0 and (cash(max(0,cap-used)).." Cr") or L("关闭"),shade.gold)
  field(t,L("股票现金可用"),cash(max(0,d.cash-d.debt)).." Cr")
  local r=row(t,true)
  text(r,1,5,L("累计上限 Cr"),shade.soft)
  numeric(r,6,7,L("累计上限"),q.fundCap,100,1000000000,function(n) q.fundCap=n end)
  if q.error then line(t,q.error,shade.alert)
  elseif q.fundCap<=used then line(t,L("上限须超过已追金额。"),shade.alert)
  else field(t,L("设置后可追"),cash(q.fundCap-used).." Cr",shade.aqua) end
  r=row(t,true)
  button(r,1,7,L("预览自动追保"),function() submit("autofund",{autocap=q.fundCap}) end,
      not q.error and q.fundCap>used and (d.debt==0 or d.minute<d.due),shade.action,L("确认后，从下一笔有效报价起检查；设置时不冻结资金。"))
  button(r,8,5,L("关闭追保"),function() submit("stopfund") end,cap>0 and not q.error)
  line(t,L("剩余权益 ≤ 基础保证金的一半时"),shade.soft)
  line(t,L("尝试补回基础额，保留还贷款项。"),shade.soft)
  line(t,L("补后仍会强平时不扣。"),shade.soft)
  line(t,L("到价平仓 · 整笔合约"),shade.aqua,shade.low)
  field(t,L("当前条件"),(p.exitWhen or 0)~=0 and (conditionText(p.exitWhen)..price(s,p.exitPrice)) or L("关闭"),shade.gold)
  r=row(t,true)
  button(r,1,6,L("涨至平仓"),function() q.exitWhen=1;touch() end,true,q.exitWhen==1)
  button(r,7,6,L("跌至平仓"),function() q.exitWhen=-1;touch() end,true,q.exitWhen==-1)
  stepper(t,L("平仓价"),q.exitPrice,ratio(s),10000000,function(v) q.exitPrice=v end)
  if (q.exitWhen==1 and s.price>=q.exitPrice) or (q.exitWhen==-1 and s.price<=q.exitPrice) then line(t,L("现价已满足，下次报价可能触发。"),shade.gold) end
  r=row(t,true)
  button(r,1,7,L("预览到价平仓"),function() submit("atexit",{trigger=q.exitWhen,limit=q.exitPrice}) end,not q.error,shade.action,L("触发时以当期价格平掉该编号的全部剩余数量"))
  button(r,8,5,L("撤销平仓"),function() submit("noexit") end,(p.exitWhen or 0)~=0 and not q.error)
end

local function ticketPanel(t,s,d)
  if s.unpriced then
    line(t,L("待报价  ·  ")..shortName(s),shade.gold,shade.low)
    line(t,L("当前没有有效价格，已暂停下单。"),shade.gold)
    line(t,L("下次采样后自动更新，可先查看其他标的。"),shade.soft)
    if s.order~=0 then button(row(t,true),1,12,L("撤单"),function() review("cancel") end) end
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
  text(r,1,hasAction and 8 or 12,(editing and aim[op] or L("下单")).."  ·  "..shortName(s),shade.aqua,"left",tipName(s,d),true)
  if not editing and q.side~=0 then
    button(r,9,4,L("上限 ")..maxLev(d).."×",function() menu.banking=5;go(4) end,true,shade.focus,L("前往银行 · 交易员等级"))
  end
  if editing then
    button(r,9,4,L("开新仓"),function() q.mode="new";q.error=nil;touch() end,true,false,L("退出持仓调整"))
    positionCard(t,s,d,p,picks,index)
    if op=="policy" then protectionPanel(t,s,d,q,p);return end
    if op=="fund" then
      r=row(t,true)
      text(r,1,5,L("追加金额 Cr"),shade.soft)
      numeric(r,6,7,L("追加金额"),q.amount,100,1000000000,function(v) q.amount=v end)
      percents(t,e.cap,function(v) q.amount=v end)
      line(t,L("只调保证金，数量和均价不变。"),shade.soft)
    else
      if op~="close" then
        stepper(t,L("数量"),q.qty,1,1000000,function(v) q.qty=v end)
        percents(t,p.qty,function(v) q.qty=v end)
        field(t,op=="increase" and L("最多可补") or L("最多可减"),group(e.cap).." "..unit(s))
      end
      field(t,L("当前价格"),price(s,s.price))
      field(t,L("成交金额"),cash(e.gross).." Cr")
      field(t,L("预计交易费用"),cash(e.fee).." Cr",shade.soft,L("手续费 0.05%").."  "..cash(ceil(e.gross/2000)).." Cr    "..L("价差与冲击").."  "..cash(max(0,e.fee-ceil(e.gross/2000))).." Cr")
    end
    if not e.error then
      if op~="fund" then field(t,L("持有数量"),group(p.qty)..L(" → ")..group(e.left),shade.aqua) end
      if e.avg and op=="increase" then field(t,L("持仓均价"),price(s,p.entry)..L(" → ")..price(s,e.avg),shade.aqua) end
      if p.side~=0 and e.left>0 then
        field(t,L("保证金"),cash(p.margin)..L(" → ")..cash(e.margin))
        field(t,L("强平价"),liqText(s,p.liq)..L(" → ")..liqText(s,e.liq),shade.gold)
      end
      if e.credit then
        field(t,L("释放资金"),cash(e.release).." Cr")
        field(t,L("扣费净损益"),cash(e.net,true).." Cr",paint(e.net,d),L("含本次平仓费和分摊的开仓费。已付的费用不会重复扣除"))
        field(t,L("预计到账"),cash(e.credit).." Cr",shade.aqua)
      else
        field(t,L("新增占用"),cash(e.occupy).." Cr",shade.aqua)
      end
    end
  else
    r=row(t,true)
    button(r,1,6,L("现货"),function() q.side=0;q.selling=false;touch() end,s.kind~=4,q.side==0,L("全额买入，卖出按先买先卖"))
    button(r,7,6,L("合约"),function() q.side=1;q.selling=false;touch() end,true,q.side~=0,L("多空合约，当前最高 ")..maxLev(d).."×")
    r=row(t,true)
    local spot=q.side==0
    local up=not q.selling and q.side~=-1
    local upBG=yes(d.red) and shade.buy or shade.sell
    local downBG=yes(d.red) and shade.sell or shade.buy
    button(r,1,6,spot and L("买入") or L("做多"),function() q.side=spot and 0 or 1;q.selling=false;touch() end,true,up and upBG)
    button(r,7,6,spot and L("卖出") or L("做空"),function() q.side=spot and 0 or -1;q.selling=spot;touch() end,true,not up and downBG)
    r=row(t,true)
    button(r,1,4,L("市价"),function() q.limit=false;q.trigger=0;q.error=nil;touch() end,true,not q.limit,L("按当前参考价整笔成交"))
    button(r,5,4,L("限价"),function() q.limit=true;q.trigger=0;q.price=s.price;q.error=nil;touch() end,true,q.limit and q.trigger==0,L("买入不高于限价，卖出不低于限价"))
    button(r,9,4,L("条件单"),function()
      q.limit=true;q.trigger=up and -1 or 1;q.price=clamp(floor(s.price*(1+0.01*q.trigger)+.5),1,10000000);q.error=nil;touch()
    end,true,q.limit and q.trigger~=0,L("自行选择涨至或跌至，收盘时继续保留"))
    if q.limit and q.trigger~=0 then
      r=row(t,true)
      button(r,1,6,L("涨至 ≥"),function() q.trigger=1;touch() end,true,q.trigger==1,L("价格大于等于触发价"))
      button(r,7,6,L("跌至 ≤"),function() q.trigger=-1;touch() end,true,q.trigger==-1,L("价格小于等于触发价"))
    end
    if not spot then leverage(t,q) end
    if q.limit then
      stepper(t,q.trigger~=0 and L("触发价") or L("限价"),q.price,ratio(s),10000000,function(v) q.price=v end)
    else field(t,L("价格"),price(s,s.price).." Cr",shade.normal) end
    stepper(t,L("数量"),q.qty,1,1000000,function(v) q.qty=v end)
    percents(t,e.cap,function(v) q.qty=v end)
    field(t,q.selling and L("最多可卖") or L("最多可开"),group(e.cap).." "..unit(s))
    if not spot then
      button(row(t,true),1,12,q.enableAuto and L("开仓自动追保 · 开") or L("开仓自动追保 · 关"),function()
        q.enableAuto=not q.enableAuto;q.error=nil;touch()
      end,true,q.enableAuto,L("成交后按本笔累计上限自动追加保证金，默认关闭。不会动用游戏钱包。"))
      if q.enableAuto then
        r=row(t,true)
        text(r,1,5,L("追保上限 Cr"),shade.gold)
        numeric(r,6,7,L("追保上限"),q.autoLimit,100,1000000000,function(n) q.autoLimit=n end)
        line(t,L("权益剩一半时补，不预扣。"),shade.soft)
      end
    end
    if spot then
      field(t,L("委托金额"),cash(e.gross).." Cr")
    else
      r=row(t,false,shade.low)
      text(r,1,6,L("委托金额").."  "..cash(e.gross),shade.soft)
      text(r,7,6,L("保证金 ")..cash(e.margin).." Cr",shade.normal,"right")
    end
    if (e.offset or 0)>0 then line(t,L("先抵反向仓，预计抵减 ")..group(e.offset)..L(" 份，余量再验资"),shade.gold) end
    field(t,L("预计交易费用"),cash(e.fee).." Cr",shade.soft,L("手续费 0.05%").."  "..cash(ceil(e.gross/2000)).." Cr    "..L("价差与冲击").."  "..cash(max(0,e.fee-ceil(e.gross/2000))).." Cr")
    if not spot and (e.liq or (e.risk or 0)>0) then
      r=row(t)
      text(r,1,6,L("预估强平价").."  "..liqText(s,e.liq or 0),shade.gold)
      text(r,7,6,L("风险准备金").."  "..cash(e.risk or 0).." Cr",shade.gold,"right")
    end
    field(t,e.credit and L("预计到账") or (q.limit and not e.marketable and L("预计冻结") or L("预计占用")),cash(e.credit or e.occupy).." Cr",shade.aqua)
    if not e.error then
      if q.limit and q.trigger~=0 then
        local satisfied=q.trigger==1 and s.price>=q.price or q.trigger==-1 and s.price<=q.price
        line(t,satisfied and L("现价满足，下次报价可能触发。") or L("到价按当期市价成交，可能跳价。"),shade.gold)
      elseif e.marketable then line(t,L("限价已满足，按当前参考价成交。"),shade.gold)
      elseif not spot and e.margin>0 and (e.offset or 0)==0 then line(t,fmt(L("逆向约 %.3f%% 强平，开仓费约为保证金的 %.1f%%。"),75/q.lev,100*e.fee/max(1,e.margin)),shade.alert)
      elseif s.kind==3 then line(t,L("每手 100 单位，按汇率折合 Cr。"),shade.soft)
      elseif q.selling then line(t,L("优先卖出本标的最早买入的现货。"),shade.soft)
      elseif p then line(t,L("下方「补仓」可加到已有持仓。"),shade.soft) end
    end
  end
  if editing and (e.risk or 0)>0 then field(t,L("风险准备金"),cash(e.risk).." Cr",shade.gold) end
  if e.error then line(t,e.error,shade.alert) end
  local label=aim[e.cmd]
  if e.limit and q.trigger~=0 then label=label:gsub(L("限价"),L("条件")) end
  if editing then label=L("预览")..label.."  #"..p.ticket
  elseif (e.offset or 0)>0 then label=label..L(" · 先抵仓")
  elseif not q.selling then label=label..L(" · 开新仓") end
  local function submit()
    -- A deactivation and a click can arrive on the same frame. Do not submit
    -- the old preview when a text edit or a newer quote has yet to be drawn.
    if menu.data~=d or menu.editing or menu.dirty or q.error then
      touch(L("行情或输入已变化，请核对最新预览。"))
      return
    end
    review(e.cmd,{qty=e.qty,lev=max(2,e.lev),ticket=editing and p.ticket or 0,
      limit=e.limit and q.price or 0,amount=op=="fund" and q.amount or 50000,
      trigger=e.limit and q.trigger or 0,autocap=not editing and q.side~=0 and q.enableAuto and q.autoLimit or 0})
  end
  local primary=editing and shade.action or (q.selling or q.side<0)==yes(d.red) and shade.sell or shade.buy
  button(row(t,true),1,12,label,submit,not e.error,primary,L("提交预览后，在顶部核对并确认"))
  if d.cash==0 and not editing and not q.selling then
    button(row(t,true),1,12,L("前往入金"),function()
      if menu.wire.op~="deposit" then menu.wire={raw="",amount=0,op="deposit"} end
      menu.banking=1;go(4)
    end,true,shade.action,L("前往银行上市 → 资金划转。需手动输入金额并再次确认。"))
  end
  if not editing then positionCard(t,s,d,p,picks,index) end
  if s.order~=0 then
    r=row(t,true)
    text(r,1,8,(pausedOrder(s,d) and L("暂停 ") or "")..orderName[s.order].." "..group(s.size).." "..conditionText(s.trigger)..price(s,s.limit),shade.gold)
    button(r,9,4,L("撤单"),function() review("cancel") end)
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
    menu.placepage=1;menu.assetPage=1;menu.showAssets=false
    go(6)
    send("scope",scope)
end
-- With no independently verified delivery feed, a silent window has no
-- quantity estimate. A measured stock or inventory residual can still be zero.
local function observed(n) return tonumber(n) and group(tonumber(n)) or L("—") end
local function pieces(n) return (tonumber(n) or 0)>0 and group(n) or L("—") end
-- Station-only details. Paging and switching do not request a fresh sample.
-- Only scalar summaries and a single visible station reach this renderer.
function menu.statementRows(add,r,company)
  if not r or r.schema~=1 then return end
  local function amount(ct) return ct and cash(ct) or L("—") end
  local elapsed=max(0,r.finish-r.start)
  local label=r.publishedAt and L("已披露") or L("本期累计")
  add(fmt(L("%s    %s 至 %s    可见样本 %s 站"),label,stamp(floor(r.start/60)),stamp(floor(r.finish/60)),observed(r.sites)),shade.aqua)
  if yes(r.invalid) then add(L("超出核算范围，本期金额和数量暂停披露。"),shade.gold);return end
  if (r.skipped or 0)>0 then add(fmt(L("另有 %s 站观测不连续，本期合并暂不计入。"),observed(r.skipped)),shade.gold) end
  if elapsed==0 then add(L("正在建立期初库存，等待下一次采样。"),shade.soft);return end
  local sold,priced,est=r.sold or 0,r.sellPriced or 0,r.sellEstimated or 0
  local full=sold>0 and sold==priced+est
  local revenue=full and ((r.soldCt or 0)+(r.sellEstCt or 0))
  local margin=full and sold==r.costed and r.materialsCt and revenue-r.materialsCt
  if sold>0 then
    add(fmt(L("主营外销 %s 件    有价 %s 件    目录补估 %s 件    缺价 %s 件"),
      observed(sold),observed(priced),observed(est),observed(sold-priced-est)))
    add(fmt(L("外销名义额 %s Cr    补估 %s Cr    合计含估算 %s Cr"),amount(r.soldCt),amount(r.sellEstCt),amount(revenue)))
    if margin then
      add(fmt(L("按交付前配方估计    材料费 %s Cr    材料贡献 %s Cr"),amount(r.materialsCt),amount(margin)),shade.soft)
    else add(L("价格或同口径配方成本不全，材料贡献待核。"),shade.gold) end
  else add(L("没有可核对的外销交付，有价覆盖率未知。"),shade.soft) end
  if (r.purchased or 0)>0 then
    add(fmt(L("主营外购 %s 件    有价 %s 件    名义额 %s Cr    补估 %s Cr"),
      observed(r.purchased),observed(r.buyPriced or 0),amount(r.buyCt),amount(r.buyEstCt)))
  end
  local incoming,outgoing=r.transferIn or 0,r.transferOut or 0
  if company then
    if incoming==outgoing and outgoing==(r.paired or 0) then
      add(fmt(L("内部调拨抵销 %s 件    不计入外销和外购。"),observed(incoming)),shade.soft)
    else add(L("内部收发未完整配对，已排除在外销和外购之外。"),shade.gold) end
  else add(fmt(L("内部调入 %s 件    调出 %s 件"),observed(incoming),observed(outgoing)),shade.soft) end
  if r.balanced==r.sites and r.opening and r.closing and r.unexplained then
    local residual=r.unexplained
    add(fmt(L("库存 %s 至 %s 件    总收 %s    总发 %s    未解释变动 %s 件"),
      observed(r.opening),observed(r.closing),observed(r.received or 0),observed(r.sent or 0),observed(residual)),residual~=0 and shade.gold or shade.soft)
  else add(L("库存端点不完整，无法核对收发差额。"),shade.gold) end
  if (r.unlinked or 0)>0 then add(fmt(L("待核通知 %s 条，未计入交付金额。"),observed(r.unlinked)),shade.gold) end
  add(fmt(L("营运资金参考 %s Cr（%s 站）    经营资产参考 %s Cr（%s 站）"),
    amount(r.capitalCt),observed(r.funded or 0),amount(r.proxyCt),observed(r.valued or 0)),shade.aqua)
end
function menu.forecastPanel(t,f,h)
  local rows={}
  local function add(s,c) rows[#rows+1]={s,c or shade.normal} end
  local function qty(n) return n and fmt("%.1f",n) or L("—") end
  local function amount(ct) return ct and cash(ct) or L("—") end
  if not f or f.schema~=1 then line(t,L("等待试点站采样。"),shade.soft);return end
  add(fmt(L("未来一游戏小时 · 试算    截至 %s    连续样本 %.1f / %s 分钟    同工艺参照 %s 站"),
    stamp(floor(f.asOf/60)),(f.seconds or 0)/60,observed(f.window and f.window/60),observed(f.peers)),shade.aqua)
  if f.status=="ready" then
    add(fmt(L("本站延续（件/时）    产出 %s    外销 %s    可持续交付 %s"),qty(f.p),qty(f.sales),qty(f.q)))
    add(fmt(L("受限情景（件/时）    产出 %s    可持续交付 %s    材料贡献 %s Cr/时"),
      qty(f.pHat),qty(f.qCore),amount(f.marginCt)),shade.gold)
    local source=({fills=L("外销加权价"),ask=L("本站挂卖"),catalog=L("目录均价")})[f.source] or L("缺价")
    add(fmt(L("%s %s Cr    单位材料费 %s Cr    成本按当前配方估算。"),source,amount(f.priceCt),amount(f.unitCt)))
  else
    local reason=({method=L("缺少单一、完整的生产配方。"),gap=L("正在建立连续样本，缺测或产线变动会重计。"),
      balance=L("库存收发与完工批量不符，暂停外推。"),cycles=L("开工期间未取得配对的完工通知。")})[f.status]
    add(reason or L("样本不足，暂不外推本站产销。"),shade.gold)
  end
  if f.capacity then
    add(fmt(L("基础配方与原料上限 %s 件/时    成品空位 %s 件    现货可售 %s 件"),
      observed(f.capacity),observed(f.space),observed(f.onOffer)),shade.soft)
    if f.space==nil then add(L("成品空间未知，未施加仓储上限。"),shade.soft) end
    if f.peerP then add(fmt(L("按本站规模折算同行中位数    产出 %s    持续交付 %s 件/时"),qty(f.peerP),qty(f.peerQ)),shade.soft) end
  end
  if f.yard then add(fmt(L("船厂分配情景 %s 件    与常规外销可能重合，未另加到预测。"),observed(f.yard)),shade.aqua) end
  add(L("完工批量按基础配方与收发核对。可持续交付取产出与外销较小值。"),shade.soft)
  add(L("仅供比较。清库存不持续计入，材料贡献未扣其他费用，不影响股价或钱包。"),shade.soft)
  local first,last=pager(t,"assetPage",#rows,max(1,floor((h-t:getFullHeight())/menu.step)-2))
  for i=first,last do line(t,rows[i][1],rows[i][2]) end
end
function menu.reportPanel(t,o,h,financial)
  local rows={}
  local function add(s,c) rows[#rows+1]={s,c or shade.normal} end
  local company=menu.showAssets=="issuer"
  local current,latest=o.statement,o.latest
  if company then current=financial and financial.current;latest=financial and financial.latest end
  add(L("每游戏小时披露。营运资金按可核算产线满产一小时的外购材料费估计。"),shade.soft)
  add(L("无独立收付款依据。现金、应收、负债及净利润未知，不分红。"),shade.gold)
  if latest then menu.statementRows(add,latest,company)
  else add(L("尚无可披露的上期报表。"),shade.soft) end
  if current and not current.publishedAt then menu.statementRows(add,current,company) end
  local first,last=pager(t,"assetPage",#rows,max(1,floor((h-t:getFullHeight())/menu.step)-2))
  for i=first,last do line(t,rows[i][1],rows[i][2]) end
end
function menu.assetPanel(t,o,h)
  local a,p=o.assets,o.plan
  local rows={}
  local function add(s,c) rows[#rows+1]={s,c or shade.normal} end
  local function money(ct) return ct and cash(ct) or L("—") end
  if a then
    local basis=a.source=="build" and L("建造资源含升级与附属单位") or a.source=="value" and L("对象估价，范围待核") or L("设施估价缺失")
    add(fmt(L("设施 %s Cr    变动 %s Cr    %s"),money(a.facilityCt),money(a.changeCt),basis),shade.aqua)
    if (a.added or 0)+(a.removed or 0)>0 then
      add(fmt(L("主营模块新增 %s    退出 %s    资金来源和退出原因待核。"),observed(a.added),observed(a.removed)),shade.gold)
    end
    add(fmt(L("存货目录估价 %s Cr    期初参考 %s Cr    偏差 %s Cr"),money(a.missing==0 and a.inventoryCt),money(a.referenceCt),money(a.deviationCt)))
    if a.missing>0 then add(L("缺少完整库存或有效价格，暂不合计当期库存。"),shade.gold) end
    add(fmt(L("经营资产参考 %s Cr    建造资源加期初存货，不含施工仓和现金。"),money(a.proxyCt)),shade.soft)
  end
  if not p then add(L("缺少生产模块读数。"),shade.gold)
  else
    if yes(p.cycleConflict) then add(L("实测周期与目录不符，暂停该线试算，等待下一次完整周期。"),shade.gold) end
    add(L("9.00 基础配方试算，不含光照和劳动力修正。实产和收付款未核验。"),shade.soft)
    if (p.unknown or 0)>0 then add(fmt(L("有 %s 条线的版本、模块或投入不匹配，仅显示开工状态。"),observed(p.unknown)),shade.gold) end
    if p.hours then
      add(fmt(L("最先耗尽 %s    满产约 %.2f 游戏小时    按实存估算，未扣待核预留。"),p.bottleneck,p.hours),shade.gold)
    elseif not yes(p.complete) then
      add(L("存在其他生产线或缺少库存，无法分配原料。"),shade.gold)
    end
    for _,r in ipairs(p.routes or {}) do
      local name=({default=L("通用"),teladi=L("泰拉迪合金"),recycling=L("回收轮换"),solar=L("太阳能")})[r.method]
      add(fmt(L("%s × %s 条    每条单产上限 %s 件/时    按队列合计 %s 件/时"),name,observed(r.lines),observed(r.single),observed(r.base)),shade.aqua)
      if r.spreadCt then
        add(fmt(L("主产品每批报价减材料费 %s Cr    未扣其他费用，不代表实际利润。"),money(r.spreadCt)),shade.soft)
      end
      if r.method=="solar" and r.sunlight then add(fmt(L("星区光照读数 %.2f    劳动力产量系数 %.2f"),r.sunlight,r.work),shade.soft) end
      if r.method=="solar" then add(L("无主要原料，材料成本为零，不设缺料时限。"))
      else
        add(fmt(L("每轮 %s 秒    主产品 %s 件    库存约可开 %s 轮    主产品材料费 %s Cr/批    %s Cr/件"),
          observed(r.cycle),observed(r.out),observed(r.batches),money(r.batchCt),money(r.batchCt and r.batchCt/r.out)))
        for _,m in ipairs(r.inputs) do
          local weight=r.batchCt and r.batchCt>0 and fmt("%.2f%%",100*m.ct/r.batchCt) or L("—")
          local source=m.source=="bid" and L("本站挂买") or m.source=="catalog" and L("目录均价") or L("缺价")
          add(fmt(L("%s    主产品用 %s 件    全轮用 %s 件    %s    %s Cr    成本占比 %s"),
            m.name,observed(m.n),observed(m.queue),source,money(m.ct),weight),shade.soft)
          if m.sensitivity then
            add(fmt(L("满产一小时，%s 补货价每涨 1 Cr，主产品单位成本约增 %.3f Cr。"),m.name,m.sensitivity),shade.soft)
          end
        end
      end
    end
  end
  local first,last=pager(t,"assetPage",#rows,max(1,floor((h-t:getFullHeight())/menu.step)-2))
  for i=first,last do line(t,rows[i][1],rows[i][2]) end
end
local function placePanel(t,d,s,h)
    local a=d.survey
    local r=row(t,true)
    local mode=a and a.scope or 0
    button(r,1,3,L("公司基地"),function() readPlaces(1) end,s.kind==1,mode==1)
    button(r,4,3,L("本地船厂"),function() readPlaces(2) end,true,mode==2)
    button(r,7,3,L("全境空间站"),function() readPlaces(3) end,true,mode==3)
  local back=menu.placeReturn==7 and 7 or 1
  button(r,10,3,back==7 and L("返回资料") or L("返回交易台"),function() go(back) end)
    if not a then line(t,L("读取已发现的空间站…"),shade.gold);return end
    local area=d.regions[a.region]
    line(t,(area and area.title or "").."  ·  "..s.code..L("   /   仅列出玩家已发现且可运转的站点。公司基地按实体站主取样，船厂按当前上市地取样。"),shade.soft)
    if (a.count or 0)==0 then line(t,L("暂无已发现的同类空间站。可以切换上面的范围。"),shade.gold);return end
    local function jump(v)
        menu.placepage=1;menu.assetPage=1
        send("place",clamp(v,1,a.count))
    end
    r=row(t,true,shade.low)
    button(r,1,1,"-10",function() jump(a.number-10) end,a.number>1)
    button(r,2,1,L("上一站"),function() jump(a.number-1) end,a.number>1)
    text(r,3,8,a.number.." / "..a.count.."    "..a.title.."    "..a.code.."    "..a.area..(yes(a.head) and L("   [总部]") or ""),shade.aqua,"center")
    button(r,11,1,L("下一站"),function() jump(a.number+1) end,a.number<a.count)
    button(r,12,1,"+10",function() jump(a.number+10) end,a.number<a.count)
    line(t,L("站主 ")..a.owner..L("    结构 ")..observed(a.health)..L("%    在岗 ")..group(a.workers)..L(" 人    住宿 ")..group(a.beds)..L(" 人    满产需 ")..group(a.ideal)..L(" 人    劳动力加成 ")..fmt("%.1f%%",(a.bonus or 0)*100))
    line(t,L("星区人口 ")..(a.population and group(a.population) or L("未取得"))..L("    当地招工加成 ")..(a.recruitment and fmt("%+.1f%%",a.recruitment*100) or L("未取得"))..L("    统计口径与站内劳动力分开。"),shade.soft)
    if a.crew and #a.crew>0 then
        local list={}
        for _,race in ipairs(a.crew) do list[#list+1]=(race.name or L("其他")).." "..group(race.n).." / "..group(race.cap) end
        line(t,L("各族在岗 / 床位    ")..table.concat(list,"    "),shade.soft)
    end
    if a.pilot then
      local v=a.supply
      if v and yes(v.valid) then
        line(t,fmt(L("%s · 造舰队列 %s 单    剩余用料 %s    共享库存 %s    账面缺口 %s"),
          a.pilot,observed(v.jobs),observed(v.required),observed(v.stock),observed(v.gap)),shade.aqua)
        line(t,fmt(L("到货预约 %s，时点未核。若全部按时入库，缺口约 %s。"),
          observed(v.reserved),observed(v.reserved and max(0,v.gap-v.reserved))),shade.soft)
        if v.candidates>0 then
          line(t,fmt(L("按账面缺口 · 挂买封顶 %s    候选 %s 站    可覆盖 %s    仍缺 %s"),
            observed(v.cap),observed(v.candidates),observed(v.matched),observed(v.gap-v.matched)),shade.gold)
          if v.top then
            line(t,fmt(L("主要供方 %s · %s 跳 · 约 %s 件    按出厂价、履约中性试算，未计成交。"),
              v.code,observed(v.hops),observed(v.top)),shade.soft)
          end
        elseif v.gap>0 then
          line(t,L("缺少可核验的双边报价或可达供方，仅列用料缺口。"),shade.gold)
        end
      else
        line(t,L("造舰队列或库存资料不全，暂不估算缺口。"),shade.gold)
      end
    end
    local o=a.observation
    if type(o)=="table" and o.schema==1 then
        line(t,fmt(L("主营实物对照 · 采样 %s/%s 秒    收 %s    发 %s    重复通知 %s    待核 %s    库存变动扣除收发后 %s 件"),
          observed(o.covered),observed(o.seconds),pieces(o.received),pieces(o.sent),observed(o.duplicates),observed(o.unlinked),observed(o.residual)),shade.aqua)
    end
    if o and (o.assets or o.plan or o.statement) then
      r=row(t,true)
      local function tab(kind) return function() menu.showAssets=kind;menu.assetPage=1;rerender() end end
      button(r,1,2,L("库存与报价"),tab(false),true,not menu.showAssets)
      button(r,3,3,L("资产与配方"),tab(true),true,menu.showAssets==true)
      button(r,6,2,L("本站报表"),tab("site"),o.statement~=nil,menu.showAssets=="site")
      button(r,8,3,L("企业合并表"),tab("issuer"),d.financial~=nil,menu.showAssets=="issuer")
      button(r,11,2,L("经营预测"),tab("forecast"),o.forecast~=nil,menu.showAssets=="forecast")
      if menu.showAssets=="forecast" then return menu.forecastPanel(t,o.forecast,h) end
      if menu.showAssets==true then return menu.assetPanel(t,o,h) end
      if menu.showAssets then return menu.reportPanel(t,o,h,d.financial) end
    end
    line(t,L("挂买、挂卖为当下可交易的物资量。表内实收、实发沿用行情统计，上个 ")..(a.span or 0)..L(" 游戏分钟的通知可能重复或缺失。"),shade.gold)
    local lines=a.rows or {}
    if #lines==0 then line(t,L("暂无货物或交易数据。"),shade.soft);return end
    local first,last=pager(t,"placepage",#lines,max(3,floor((h-t:getFullHeight())/menu.step)-3))
    r=row(t,false,shade.low)
    text(r,1,2,L("物资"),shade.aqua)
    text(r,3,2,L("在库 / 目标"),shade.aqua,"right")
    text(r,5,1,L("水位"),shade.aqua,"right")
    text(r,6,1,L("挂买"),shade.aqua,"right")
    text(r,7,1,L("买价 Cr"),shade.aqua,"right")
    text(r,8,1,L("挂卖"),shade.aqua,"right")
    text(r,9,1,L("卖价 Cr"),shade.aqua,"right")
    text(r,10,1,L("实收"),shade.aqua,"right")
    text(r,11,1,L("实发"),shade.aqua,"right")
    text(r,12,1,L("缺口"),shade.aqua,"right")
    for i=first,last do
        local v=lines[i]
        local q=v.quote or {}
        local f=v.trade or {}
        local target=v.target or 0
        local fill=target>0 and v.count and v.count/target or nil
        r=row(t,false,(i%2==0) and shade.paper or shade.panel)
        text(r,1,2,v.name)
        text(r,3,2,observed(v.count).." / "..(target>0 and group(target) or L("—")),shade.normal,"right")
        text(r,5,1,fill and fmt("%.1f%%",100*fill) or L("—"),fill and fill<0.2 and shade.alert or shade.soft,"right")
        text(r,6,1,group(q.bid),shade.aqua,"right")
        text(r,7,1,(q.bp or 0)>0 and cash(q.bp) or L("—"),shade.normal,"right")
        text(r,8,1,group(q.ask),shade.gold,"right")
        text(r,9,1,(q.ap or 0)>0 and cash(q.ap) or L("—"),shade.normal,"right")
        text(r,10,1,(a.span or 0)>0 and group(f.bought) or L("—"),shade.aqua,"right")
        text(r,11,1,(a.span or 0)>0 and group(f.sold) or L("—"),shade.gold,"right")
        text(r,12,1,fill and group(max(0,target-v.count)) or L("—"),shade.soft,"right")
    end
end
-- Build the complete set of observations before touching the native table.
-- This keeps the navigation and the station actions available even when a
-- newly selected issuer has an incomplete snapshot. Missing is not zero.
local function fact(rows,label,col,bg)
  if label and label~="" then rows[#rows+1]={label=label,col=col,bg=bg} end
end
local function sovereign(rows,r)
  if not r then return end
  fact(rows,(r.title or L("派系待确认")).."  /  "..(r.venue or L("交易所待确认")).."  ·  "..(r.currency or "Cr"),shade.aqua,shade.low)
  fact(rows,L("控制星区 ")..observed(r.land)..L("    在航主力舰 ")..observed(r.military)..L("    船厂 ")..observed(r.yards)..L(" 座    在建 / 排队 ")..observed(r.building).." / "..observed(r.queued))
  fact(rows,L("上市基地 ")..observed(r.plants)..L("    开工 ")..observed(r.running).." / "..observed(r.capacity)..L(" 模块    在岗 ")..observed(r.staff)..L(" 人    满产需 ")..observed(r.ideal)..L(" 人"))
  fact(rows,L("原料目标覆盖 ")..((r.links or 0)>0 and r.buffer and fmt("%.1f%%",r.buffer*100) or L("—"))..L("    造船物资缺口 ")..((r.parts or 0)>0 and r.shortage and fmt("%.1f%%",r.shortage*100) or L("—"))..L("    战事烈度 ")..(r.intensity and fmt("%.1f%%",r.intensity*100) or L("—")),shade.soft)
  fact(rows,L("近一游戏小时主力舰被毁 ")..observed(r.warLost)..L("    运输及采矿船被毁 ")..observed(r.tradeLost)..L("    同类新造 ")..observed(r.deliveries)..L("    损失 / 交付估值 ")..((r.replacement or -1)>=0 and fmt("%.2f×",r.replacement) or L("无交付样本")),shade.soft)
  fact(rows,L("监测样本中对外来承运商净售出估值 ")..(r.flow and cash(r.flow,true) or L("—"))..L(" Cr。非完整进出口额。"),shade.soft)
  fact(rows,r.fxnote,shade.gold)
end

-- Components are game-state signals in approximate basis points before caps.
local factors={{"bid",L("出厂报价")},{"inventory",L("库存")},{"opening",L("产销校正")},{"run",L("开工缺料")},{"fleet",L("造舰军需")},{"construction",L("建站")},
  {"front",L("战线")},{"diplomacy",L("外交商路")},{"competition",L("玩家竞争")},{"energy",L("电价")},{"attack",L("舰队与受袭")},
  {"cycle",L("区域景气")},{"hq",L("总部")},{"input",L("原料成本")},{"clients",L("下游需求")},{"operations",L("劳力与仓储")},{"peers",L("同业")},{"mood",L("市场情绪")},{"flag",L("属地变化")},{"war",L("战事预期")},{"freight",L("物流损失")},
    {"yard",L("造船缺料")},{"news",L("消息溢价")},{"value",L("估值回归")},{"trend",L("趋势")},{"maker",L("流动性")},
    {"network",L("运营规模")},{"territory",L("XEN 扩张")},{"supply",L("矿硅补给")},{"funds",L("席位净买卖")},{"lanes",L("航路遇险")},{"launch",L("船坞交付")}}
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
  if #hits==0 then fact(rows,L("本轮没有足够的可比变化。"),shade.soft);return end
  fact(rows,L("本轮影响   /   限幅前估算，100 基点约为 1%。价格还受估值、溢价衰减与限幅影响。"),shade.aqua,shade.low)
  for i=1,#hits,3 do
    local cells={}
    for j=i,min(#hits,i+2) do
      local v=hits[j]
      cells[#cells+1]={label=v.name.." "..fmt("%+d",v.val),col=paint(v.val,d)}
    end
    rows[#rows+1]={cells=cells}
  end
end
local function observationFacts(rows,o,financial)
  fact(rows,fmt(L("实物观测 · 已发现的试点站    截至 %s 秒    窗口 %s 秒"),observed(o.asOf),observed(o.seconds)),shade.aqua,shade.low)
  if (o.sites or 0)==0 then
    fact(rows,L("—  暂无可见的试点样本。"),shade.soft)
    return
  end
  fact(rows,fmt(L("运营 %s/%s 站    有卖价 %s    实存 %s 件（%s 站）    有目标 %s 站"),
    observed(o.active),observed(o.sites),observed(o.quoted),(o.stored or 0)>0 and observed(o.stock) or L("—"),observed(o.stored),observed(o.targets)))
  if (o.production or 0)>0 then
    local other=(o.modules or 0)-(o.running or 0)-(o.waiting or 0)-(o.full or 0)-(o.paused or 0)
    fact(rows,fmt(L("运行模块 %s/%s    等原料 %s    等仓位 %s    暂停 %s    其他或未知 %s    有读数 %s 站"),
      observed(o.running),observed(o.modules),observed(o.waiting),observed(o.full),observed(o.paused),observed(other),observed(o.production)))
  else fact(rows,L("运行模块 —  没有可用的生产读数。"),shade.soft) end
  if o.quoted and (o.active or 0)>o.quoted then
    local noAsk=o.active-o.quoted-(o.restricted or 0)-(o.unreadable or 0)
    fact(rows,fmt(L("缺报价：无正卖价 %s 站    限贸 %s 站    读数缺失 %s 站"),
      observed(noAsk),observed(o.restricted),observed(o.unreadable)),shade.gold)
  end
  if (o.recipeSites or 0)>0 then
    fact(rows,fmt(L("9.00 配方    匹配 %s 条    未知 %s 条    匹配产能 %s 件/时"),observed(o.matched),observed(o.unmatched),observed(o.matched>0 and o.capacity or nil)),shade.aqua)
    if (o.potential or 0)>0 then
      fact(rows,fmt(L("按产能加权开工 %.1f%%    本窗口折算 %.2f 件    仅连续观测的产线"),100*o.used/o.potential,o.used/3600),shade.soft)
    end
    fact(rows,L("在逐站账本中选择「资产与配方」查看成本与缺料估计。"),shade.soft)
  end
  if financial then
    local last=financial.latest
    if last and not yes(last.invalid) then
      fact(rows,fmt(L("最近披露 %s    外销 %s 件    有价名义额 %s Cr    目录补估 %s Cr"),
        stamp(floor(last.finish/60)),pieces(last.sold),last.soldCt and cash(last.soldCt) or L("—"),last.sellEstCt and cash(last.sellEstCt) or L("—")),shade.aqua)
    end
    fact(rows,L("每游戏小时出表，详见逐站账本中的「本站报表」和「企业合并表」。"),shade.soft)
  end
  if (o.seconds or 0)==0 then
    fact(rows,L("首次采样，等待下一次观察收发。"),shade.soft)
    return
  end
  fact(rows,fmt(L("站点采样 %s/%s 秒    停运 %s    缺报 %s    归属待核 %s"),
    observed(o.covered),observed(o.seconds*o.sites),observed(o.offline),observed(o.missing),observed(o.boundary)),shade.soft)
  if yes(o.gap) then fact(rows,L("时钟跳跃，缺失时段未估算开工或交付。"),shade.gold) end
  fact(rows,fmt(L("主营交付    收 %s    发 %s    重复通知 %s    待核 %s"),
    pieces(o.received),pieces(o.sent),observed(o.duplicates),observed(o.unlinked)),shade.aqua)
  local coverage=(o.eligible or 0)>0 and (observed(o.priced).."/"..observed(o.eligible)) or L("— 无合格样本")
  fact(rows,fmt(L("外部交付有价件数 %s    金额 — 收付款未核验"),coverage),shade.soft)
  if (o.received or 0)+(o.sent or 0)>0 then
    fact(rows,fmt(L("免费 %s    交换 %s    任务 %s    内部收发合计 %s    性质不明 %s 件"),
      observed(o.free),observed(o.exchange),observed(o.mission),observed(o.internal),observed(o.unknown)),shade.soft)
  end
  fact(rows,L("仅供对照，不参与定价。收发留空表示未观测到可核对的交付。"),shade.soft)
end
local function issuerFacts(rows,s,d,region)
  local quoted=(s.samples or 0)>0
  if s.network then
    local basis=s.network=="haul" and (L("中大型矿运船 ")..observed(region and region.tradeCount)..L(" 艘")) or (L("船厂及码头 ")..observed(s.plants)..L(" 座"))
    fact(rows,L("主营  ")..(s.good or L("待采样")).."   ·   "..basis..L("   ·   按运营数据估值"))
    fact(rows,L("上市地  ")..(region and region.title or L("待核实"))..L("    模拟股本 ")..observed(s.shares)..L(" 股"),shade.aqua)
    fact(rows,s.detail,shade.aqua)
  else
    fact(rows,L("主营  ")..(s.good or L("待采样")).."   ·   "..observed(s.samples)..L(" 座报价站   ·   工厂均价 ")..(quoted and s.ask and cash(s.ask) or L("—"))..L(" Cr   ·   库存 ")..(quoted and observed(s.stock) or L("—")))
    fact(rows,L("上市地  ")..(region and region.title or L("待核实"))..L("    基地 ")..observed(s.plants)..L(" 座    模拟股本 ")..observed(s.shares)..L(" 股"),shade.aqua)
  end
  fact(rows,s.hq and s.hq~="" and s.hq or L("总部待核实，暂用汇总数据。"),(s.stress or 0)>0 and shade.alert or shade.soft)
  if not s.network then fact(rows,L("属地 ")..(s.hostName or L("待定"))..L("    站主 ")..(s.ownerName or L("待核实"))..(yes(s.contested) and L("    争夺中") or "")) end
  if not s.network and s.offshore~=nil then
    local home=d.regions[s.origin]
    fact(rows,L("原属 ")..(home and home.title or L("待核实"))..L("    境外站 ")..observed(s.offshore)..L("    敌境站 ")..observed(s.sanctions), (s.sanctions or 0)>0 and shade.alert or shade.soft)
    if (s.inferred or 0)>0 then fact(rows,L("按实际生产线识别的站点 ")..s.inferred,shade.aqua) end
    if (s.reviewLeft or -1)>=0 then
      fact(rows,L("全厂毁损 · 重组复核剩余 ")..s.reviewLeft..L(" 分钟"),shade.alert)
    elseif yes(s.retired) then
      fact(rows,L("已按估算残值清算。重建后连续生产报价 ")..(s.proven or 0).." / 30",shade.alert)
    elseif yes(s.restart) then
      fact(rows,L("重组中 · 连续生产报价 ")..(s.proven or 0).." / 3",shade.gold)
    else
      if (s.impairment or 0)>0 then fact(rows,L("未恢复产能的估值折减 ")..s.impairment.."%",shade.alert) end
      if yes(s.commissioning) then fact(rows,L("新增产能 · 等待交付核验"),shade.gold) end
    end
  end
  if (s.proposed or 0)>0 and d.regions[s.proposed] then
    fact(rows,L("拟转至 ")..(d.regions[s.proposed].venue or L("待确认交易所"))..L("   稳定复核 ")..(s.stable or 0).." / 3",shade.gold)
  else fact(rows,s.transfer,shade.gold) end
  if s.analogy then fact(rows,L("现实类比  ")..s.analogy,shade.gold) end
  if not quoted and not s.network then fact(rows,L("暂未取得有效工厂报价，报价样本的均价与库存留空。"),shade.gold) end
  if yes(s.small) then fact(rows,L("小盘板  /  样本较少，单站停产可能直接停牌。"),shade.alert) end
  local v=s.valuation
  if type(v)=="table" and v.fair and v.target then
    fact(rows,L("经营估值 ")..cash(v.fair)..L("    预期溢价 ")..(v.premium and fmt("%+.2f%%",v.premium/100) or L("—"))..L("    预期价 ")..cash(v.target)..L("    虚拟深度 ")..observed(v.depth),shade.gold)
    fact(rows,L("按产能、开工与供需平滑估算。资金池依据估值差与均线调节。"),shade.soft)
  else fact(rows,L("经营估值  —  等待有效的生产与供需样本。"),shade.soft) end
  if s.registered then
    fact(rows,L("机构实股 ")..group(s.registered)..L("   可转让 ")..group(max(0,s.shares-s.registered-s.qty)),shade.aqua)
    fact(rows,s.qty>s.shares and L("超额旧股待核，暂停新增实股与派息。") or L("未核实净利与自由现金，暂停派息。"),shade.soft)
  end
  local trial=d.shadow
  if type(trial)=="table" then
    if trial.status=="review" then fact(rows,L("权益非正，试算暂停。"),shade.alert)
    elseif trial.trial then
      local label=trial.status=="stale" and L("沿用上次估值") or trial.status=="assets" and L("仅资产") or L("材料情景")
      fact(rows,label.."  "..L("试算价 ")..cash(trial.trial)..L("   参考值 ")..cash(trial.fair).." Cr",shade.aqua)
      if trial.minute then
        local spread=(trial.fair or 0)>0 and fmt("%+.2f%%",100*(s.price/trial.fair-1)) or L("—")
        fact(rows,L("估值截至 ")..stamp(trial.minute)..L("    市价偏离参考值 ")..spread,shade.soft)
      end
      if trial.issueUnits then
        fact(rows,L("假设新发 ")..group(trial.issueUnits)..L(" 股    发行价 ")..cash(trial.issuePrice).." Cr",shade.soft)
        fact(rows,L("同股本当前价值 ")..cash(trial.intrinsic)..L(" Cr    仅计已发现样本"),shade.soft)
      end
      if trial.assetMove then
        fact(rows,L("资产变动 ")..cash(trial.assetMove,true)..L("   经营 ")..cash(trial.earnMove,true)..L("   市场 ")..cash(trial.otherMove,true),shade.soft)
      end
      if trial.phase=="paused" then
        fact(rows,L("休市或停牌，参考值更新，试算价不动。"),shade.gold)
      elseif trial.prior and trial.aim then
        fact(rows,L("试算变动 ")..cash(trial.trial-trial.prior,true)..L("    其中限幅与取整 ")..cash(trial.limitMove,true),shade.soft)
      end
      fact(rows,L("试算不参与成交。未计入未核实的事件溢价。"),shade.soft)
    end
  end
  local review=d.distribution
  if type(review)=="table" then
    local reasons={boundary=L("成员或时间不连续"),inventory=L("库存或内部交付未核平"),
      pricing=L("成交价或成本缺失"),loss=L("材料贡献非正"),shares=L("股本待核"),
      cash=L("净利和现金待核"),rounding=L("每股不足一分"),review=L("除息价格待核")}
    fact(rows,L("派息试算  ")..group(review.reports).."/4  "..(reasons[review.status] or L("等待连续四份小时报表")),shade.gold)
    if review.margin then
      fact(rows,L("四期材料贡献 ")..cash(review.margin,true)..L(" Cr    未扣其他费用"),shade.soft)
    end
    if review.ex then
      fact(rows,L("假设分配贡献的 30%    每股 ")..cash(review.per).." Cr",shade.aqua)
      fact(rows,L("当前持股试算 ")..cash(review.mine)..L("    理论除息价 ")..cash(review.ex).." Cr",shade.soft)
      fact(rows,L("仅按可见样本推算，不入账、不调整委托。"),shade.gold)
    end
  end
  if s.network then
    showFactors(rows,s,d)
    fact(rows,s.network=="yard" and L("上游  能量电池、矿石、硅") or L("下游  XEN 自动造舰"),shade.aqua)
    fact(rows,s.hint,shade.gold)
    return
  end
  local fg=(s.ratio or -1)>=0 and fmt("%.1f%%",s.ratio*100) or L("未取得")
  fact(rows,L("物资目标水位 ")..fg..L("    在岗 ")..observed(s.staff)..L("    床位 ")..observed(s.homes)..L("    满产需 ")..observed(s.ideal),shade.soft)
  if type(d.observation)=="table" and d.observation.schema==1 then observationFacts(rows,d.observation,d.financial)
  elseif (d.span or 0)>0 then fact(rows,L("主营物资 · 上个 ")..d.span..L(" 游戏分钟窗口监测    实收 ")..observed(s.bought)..L("    实发 ")..observed(s.sold),shade.soft) end
  local y=s.yardInput
  if type(y)=="table" then
    fact(rows,L("本地船厂采购 ")..(s.good or L("主营物资"))..L("    在库 ")..observed(y.stored).." / "..observed(y.target)..L("    挂买 ")..observed(y.requested)..L("    实收 ")..observed(y.received),shade.aqua)
  end
  fact(rows,L("上游  ")..(s.materials and s.materials~="" and s.materials or L("暂无可识别的模块原料")))
  fact(rows,L("下游  ")..(s.clients and s.clients~="" and (s.clients..L(" 等 ")..observed(s.clientCount)..L(" 家本地企业")) or L("暂无可比的本地上市客户")))
  showFactors(rows,s,d)
  fact(rows,L("敌方主力覆盖 ")..observed(s.exposure)..L(" 站   停机 ")..observed(s.paused)..L(" 模块   仓满 ")..observed(s.storage)..L(" 模块"),shade.soft)
  fact(rows,s.hint,shade.gold)
end
local function profileRows(s,d,region)
  local rows={}
  if d.related[1] then
    local _,ink=wire.impact(d.related[1],d)
    fact(rows,headline(d.related[1]),ink)
  end
  if s.ref then
    local band=s.ceiling and s.bottom and (L("      涨停  ")..price(s,s.ceiling)..L("      跌停  ")..price(s,s.bottom)) or ""
    if s.kind==2 and region then band=L("      指数较前收下跌 7% 时本所熔断") end
    fact(rows,L("前收  ")..price(s,s.ref)..band,shade.gold)
  end
  if s.kind==1 then issuerFacts(rows,s,d,region) end
  if region and region.lens then fact(rows,region.code.." · "..region.lens.note,shade.aqua) end
  fact(rows,s.why or L("等待该品种的报价依据。"))
  if not s.network then fact(rows,s.detail,shade.soft) end
  if region then
    fact(rows,(region.code or "").."  "..(region.report or L("等待交易所报告")),shade.soft)
    fact(rows,L("本所最新报价  上涨 ")..observed(region.up)..L(" 家   下跌 ")..observed(region.down)..L(" 家   敌对贸易派系 ")..observed(region.enemies)..L(" 个"),shade.soft)
  end
  if s.kind==4 then fact(rows,L("到期自动现金结算，未成交委托同时撤回。无实物交割。"),shade.gold) end
  if s.kind==2 or s.kind==3 then sovereign(rows,region) end
  if s.kind==3 then
    fact(rows,L("1 手等于 100 单位。成交金额按每手折算，汇率保留四位小数。"),shade.soft)
    if s.quoteCountry then sovereign(rows,d.regions[s.quoteCountry]) end
  end
  return rows
end
local function company(t,s,d,h,expanded)
  local region=d.regions[s.region]
  local r=row(t,true,shade.low)
  text(r,1,expanded and 6 or 8,expanded and tipName(s,d) or s.code.."  "..shortName(s),shade.aqua,"left",tipName(s,d))
  if expanded then button(r,7,3,L("相关消息 ")..#d.related,openRelated,true,shade.focus,headline(d.related[1]),shade.gold) end
  button(r,expanded and 10 or 9,expanded and 3 or 4,expanded and L("返回交易台") or L("展开资料"),function()
    if expanded then go(1) else menu.detailPage=1;go(7) end
  end,true,shade.focus)
  if region and s.kind<=3 then
    r=row(t,true)
    button(r,1,3,L("逐站账本"),function() readPlaces(1) end,s.kind==1 and s.network~="haul",false,L("查看已发现基地的目标库存、买卖盘、实际交付和劳动力"))
    button(r,4,3,L("本地船厂"),function() readPlaces(2) end)
    button(r,7,3,L("全境空间站"),function() readPlaces(3) end)
    button(r,10,3,L("势力资料"),function() menu.country=s.region;menu.lorePage=1;menu.compare=false;go(10) end,true,shade.focus)
    if expanded and s.kind==1 then
      r=row(t,true);hqButton(r,1,3,d)
      text(r,4,9,s.hq or "",shade.aqua)
    end
  end
  local ok,rows=pcall(profileRows,s,d,region)
  if not ok then
    DebugError("X4M|PROFILE| "..s.code.." "..tostring(rows))
    line(t,L("本轮资料有缺项，等待下一次采样。仍可切换标的或查看站点。"),shade.gold)
    return
  end
  -- The profile shares the width of the chart, with its own page cursor.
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
-- Facts come from MD. Only the interpretation depends on the instrument being viewed.
-- Codes stay independent of translated company names, article text and current returns.
do
  local neutral={r=189,g=197,b=207,a=100}
  local violet={r=204,g=175,b=255,a=100}
  local slate={r=172,g=192,b=231,a=100}
  local statuses={
    verified={L("已核实"),shade.aqua},confirmed={L("已证实"),shade.aqua},
    rumour={L("传闻"),shade.gold},claim={L("单方"),violet},
    early={L("待核"),shade.gold},warning={L("预警"),shade.alert},
    unresolved={L("未证实"),violet},review={L("复核"),violet},
    account={L("账户"),slate},notice={L("公告"),slate},position={L("披露"),slate},
    cleared={L("已缓解"),shade.aqua}
  }
  local labels={[-1]=L("利空"),[0]=L("中性"),[1]=L("利好")}
  function wire.status(n)
    local status=statuses[n.status] or statuses.notice
    return status[1],status[2]
  end
  function wire.impact(n,d)
    local side=n.impact or 0
    return labels[side],side==0 and neutral or paint(side,d)
  end
  -- Pre-1.19 history has no event field. Only accept known event keys or
  -- exact legacy endings. A report without evidence keeps a neutral reading.
  local oldEndings={
    {L(" 库存继续下降，紧俏迹象延续"),"tight"},{L(" 缺货传闻未获证实"),"unconfirmed"},
    {L(" 货商称货源吃紧，五分钟后核验"),"tight"},
    {L(" 触及涨停，暂停追多。"),"limit_up"},{L(" 触及跌停，暂停追空。"),"limit_down"}
  }
  local function legacy(n)
    local k=n.key
    if k:find("%-claim%-") then return "claim" end
    -- An old damage key can mean civilian or military losses. Keep it neutral.
    if k:find("%-damage%-") then return "notice" end
    if k:find("%-invasion%-") or k:find("%-sensor%-") then return "invasion" end
    if k:find("%-clear%-") then return "clear" end
    if k:find("%-LANE%-") then return "lane" end
    if k:find("%-BUILD%-") then return "deliveries" end
    if k:find("%-orders%-") then return "orders" end
    if k:find("^HQ%-") then return (n.category==5 or n.category==1) and "relief" or "damage" end
    if k:find("^INT%-EXIT%-") then return "drain" end
    if k:find("^INT%-EASE%-") and n.category==2 then return "easing" end
    if k:find("^ECO%-CORE%-") then return "leadership" end
    for _,v in ipairs(oldEndings) do if n.text:sub(-#v[1])==v[1] then return v[2] end end
    return "notice"
  end
  function wire.classify(n,event)
    n.event=type(event)=="string" and event:match("^[a-z_]+$") or legacy(n)
    local e=n.event
    if n.category==4 or n.personal then n.status=n.category==3 and "warning" or "account"
    elseif e=="unconfirmed" then n.status="unresolved"
    elseif n.category==2 then
      if e=="tight" or e=="easing" then n.rumour=true end
      n.status=n.rumour and "rumour" or e=="claim" and "claim" or "early"
    elseif n.category==5 then
      n.status=(e=="tight" or e=="easing") and "confirmed" or (e=="relief" or e=="clear") and "cleared" or "review"
    elseif n.category==3 then n.status="warning"
    elseif n.beat==10 then n.status="position"
    elseif n.category==1 and (e~="notice" or n.beat) then n.status="verified"
    else n.status="notice" end
  end
  local roles={
    direct=L("直接"),venue=L("本所"),origin=L("原属市场"),industry=L("行业"),
    output=L("产品期货"),input=L("原料期货"),supplier=L("上游"),client=L("下游"),
    peer=L("同品种"),localfx=L("本币"),component=L("成分股"),sector=L("行业成分"),
    market=L("市场"),base=L("基准币"),quote=L("计价币"),producer=L("生产商")
  }
  local function consumes(client,good)
    return type(good)=="string" and good~="" and type(client.inputKeys)=="string" and client.inputKeys:find("|"..good.."|",1,true)
  end
  local function relatedBy(s,topic,market,other)
    if s.id==topic.id then return "direct" end
    local here=(market>0 and market==s.region) or (other>0 and other==s.region)
    local origin=(market>0 and market==s.origin) or (other>0 and other==s.origin)
    local same=s.product and s.product~="" and s.product==topic.product
    if s.kind==1 then
      if topic.kind==2 then
        if here then return "venue" end
        if origin then return "origin" end
        if s.sector and topic.sector==s.sector then return "industry" end
      elseif topic.kind==4 then
        if same then return "output" end
        if consumes(s,topic.product) then return "input" end
      elseif topic.kind==1 then
        if here or origin or (s.origin and s.origin==topic.origin) then
          if (s.network=="yard" and topic.network=="haul") or consumes(s,topic.product) then return "supplier" end
          if (s.network=="haul" and topic.network=="yard") or consumes(topic,s.product) then return "client" end
        end
        if same then return "peer" end
      elseif topic.kind==3 and (here or topic.quoteCountry==s.region) then return "localfx" end
    elseif s.kind==2 then
      if s.sector then
        if topic.kind==1 and topic.sector==s.sector then return "sector" end
      elseif (s.region or 0)>0 then
        if here then return topic.kind==1 and "component" or "venue" end
      elseif s.code=="XSE-ALL" then
        if topic.kind==1 then return "component" elseif topic.kind==2 then return "market" end
      end
    elseif s.kind==3 and market>0 then
      if here then return s.quoteCountry and "base" or "localfx" end
      if s.quoteCountry==market or (other>0 and s.quoteCountry==other) then return "quote" end
    elseif s.kind==4 and topic.kind==1 then
      if same then return "producer" end
      if consumes(topic,s.product) then return "client" end
    end
  end
  function wire.role(s,topic,n)
    local role=relatedBy(s,topic,n.market,n.other)
    if role then return role,roles[role] end
  end
  -- Interpret a single observation. A neutral result is deliberate when the
  -- report concerns a customer, another currency, or a sector with mixed exposure.
  local fx={
    easing={-1,L("本币稀释")},drain={1,L("流动性回收")},
    freight_losses={-1,L("运力损失")},capital_losses={-1,L("军力受损")},mixed_losses={-1,L("军民船损失")},
    invasion={-1,L("本土风险")},clear={1,L("本土风险缓解")},lane={-1,L("航运受阻")},
    expansion={1,L("控制力增强")},retreat={-1,L("控制力减弱")},
    activity_up={1,L("开工率回升")},activity_down={-1,L("开工率下滑")}
  }
  local flow={
    network_up={1,L("产能改善")},network_down={-1,L("产能承压")},
    limit_up={1,L("触及涨停")},limit_down={-1,L("触及跌停")},
    accumulation={1,L("席位增持")},reduction={-1,L("席位减持")},
    leadership={1,L("产业领先")},resume={1,L("恢复挂牌")},
    delist={-1,L("退市清算")},suspend={-1,L("交易暂停")}
  }
  local function reading(s,role,n)
    local e=n.event
    if n.superseded then return 0,L("以复核为准") end
    if e=="unconfirmed" then return 0,L("证据不足") end
    if e=="claim" then return 0,L("战果待核") end
    if e=="tight" or e=="outage" then
      if role=="supplier" or role=="input" then return -1,L("原料承压") end
      if role=="producer" or role=="output" then return 1,L("供给收紧") end
      if role=="peer" then return 1,L("替代需求") end
      if role=="direct" then
        if e=="outage" or n.impaired then return -1,L("交付受阻") end
        return 1,L("议价增强")
      end
      if role=="client" then
        if e=="outage" then return -1,L("客户停工") end
        return 0,L("补库待定")
      end
      return 0,L("传导不明")
    end
    if e=="border" or e=="control" or e=="move_hq" or e=="transfer" then
      return 0,L("经营归属待评估")
    end
    if e=="commission" or e=="delivery" or e=="rebuild" then
      if role=="peer" or role=="output" then return -1,L("新增供给") end
      if role=="direct" and e=="commission" then return 0,L("交付待核") end
      if role=="direct" or role=="supplier" or role=="client" then return 1,L("产能改善") end
      return 0,L("个股消息")
    end
    if e=="damage" or e=="relief" or e=="plant_loss" or e=="restructure" then
      local loss=e~="relief"
      if role=="direct" or role=="component" or role=="sector" then
        return loss and -1 or 1,loss and L("运营受损") or L("风险回落")
      end
      if role=="supplier" then return loss and -1 or 1,loss and L("供货风险") or L("供货恢复") end
      if role=="client" then return loss and -1 or 1,loss and L("订单风险") or L("订单恢复") end
      if role=="producer" then return loss and 1 or -1,loss and L("供给收紧") or L("供应回升") end
      if role=="peer" and loss then return 1,L("替代需求") end
    end
    local f=flow[e]
    if f then
      if role=="direct" then return f[1],f[2] end
      if (role=="component" or role=="sector") and (e=="limit_up" or e=="limit_down") then
        return f[1],L("成分股异动")
      end
      if (role=="supplier" or role=="client") and (e=="network_up" or e=="network_down") then return f[1],f[2] end
      return 0,L("个股消息")
    end
    if s.kind==3 then
      -- A shock to the quoted currency reverses the direction of the pair.
      if n.other>0 and (s.region==n.market or s.region==n.other) and (s.quoteCountry==n.market or s.quoteCountry==n.other) then
        return 0,L("双方受影响")
      end
      local move=fx[e]
      if move and (role=="base" or role=="quote" or role=="localfx") then
        if role=="quote" then return -move[1],move[1]<0 and L("计价币承压") or L("计价币走强") end
        return move[1],move[2]
      end
      return 0,L("汇率影响不明")
    end
    if (s.kind==1 and role=="venue") or (s.kind==2 and (role=="direct" or role=="venue")) then
      if e=="easing" then return 1,L("流动性支持") end
      if e=="drain" then return -1,L("流动性回收") end
      if e=="breaker" then return -1,L("市场熔断") end
      if e=="invasion" then return -1,L("本土风险") end
      if e=="clear" then return 1,L("本土风险缓解") end
      if e=="lane" or e=="freight_losses" then return -1,L("航运受阻") end
      if e=="expansion" or e=="retreat" or e=="activity_up" or e=="activity_down" then
        return fx[e][1],fx[e][2]
      end
      local ship=s.network=="yard" or s.sector==1 or s.sector==5
      if e=="deliveries" and (ship or s.kind==2) then return 1,L("船厂交付") end
      if e=="orders" and ship and s.network~="yard" then return 1,L("造舰需求") end
      if e=="conflict" or e=="truce" or e=="capital_losses" or e=="mixed_losses" then
        local war=e~="truce"
        local loss=e=="capital_losses" or e=="mixed_losses"
        if s.kind==2 then
          if loss then return -1,L("军力受损") end
          return 0,L("行业分化")
        end
        -- warTilt is the same faction-adjusted industry sensitivity as ClearEquity.
        local tilt=tonumber(s.warTilt) or (ship and 125 or (s.sector==8 or s.sector==9 or s.network=="haul") and -100 or 0)
        if tilt>=50 then return war and 1 or -1,war and L("军需预期") or L("军需降温") end
        if tilt<=-40 or e=="mixed_losses" then return war and -1 or 1,war and L("贸易受阻") or L("通商恢复") end
        return 0,L("影响相抵")
      end
    end
    return 0,L("方向未明")
  end
  function wire.read(s,role,n)
    local side,why=reading(s,role,n)
    -- Do not advertise a demand windfall to a company with no operating capacity.
    if side==1 and s.kind==1 and (role=="peer" or role=="venue") and (yes(s.retired) or s.ready==false or s.ready==0) then
      return 0,L("履约待定")
    end
    return side,why
  end
end
-- History is persisted across versions. A station or instrument can vanish, and
-- an unresolvable MD field may not even arrive in the Lua table. Decode each
-- story once, before either the compact feed or the full page draws a row.
local function seatKey(v)
  if v.key then return v.key end
  if not v.role or not v.home or v.role==0 then return 0 end
  return v.role>=9 and (100000+v.home*100+v.role) or (v.home*10+v.role)
end
local function privateSeat(k) return k==11 or (k>=4 and k<=8) end
-- Display identities only. Stable faction codes survive sorting and different DLC orders.
-- Five individual mandates per faction: trader, industrialist, haulier, miner, escort.
wire.roster={
  HOF={L("尼克斯·索尔"),L("安德·希洛"),L("加伦·维奥"),L("塔拉·暮岩"),L("伊诺·铁卫")},
  CUB={L("索雅·图昂"),L("德鲁·提卡"),L("莱萨·图云"),L("洛克·提坦"),L("希尔·图雅")},
  TRI={L("迈隆·三环"),L("赫塔·洛斯"),L("奥伦·星舟"),L("帕拉·金岩"),L("戴伦·圣盾")},
  ARG={L("林恩·沃德"),L("米拉·陈"),L("诺亚·里德"),L("凯拉·斯通"),L("伊恩·格兰特")},
  ANT={L("艾达·韦尔"),L("雷奥·唐"),L("奥斯卡·贝尔"),L("菲奥娜·吴"),L("柯林·海斯")},
  TER={L("桐生直树"),L("林知夏"),L("星野凛"),L("周远山"),L("安藤一真")},
  PIO={L("沈星野"),L("叶月航"),L("江川澪"),L("顾北辰"),L("久世隼人")},
  TEL={L("伊兹拉·图明三世"),L("塔西斯·辛德二世"),L("赛琳·耶诺四世"),L("法索·乌拉七世"),L("穆西·塔罗五世")},
  MIN={L("尼萨·泽明二世"),L("瓦兹·希尔三世"),L("席拉·欧曼六世"),L("拉西·图兰四世"),L("伊诺·维萨九世")},
  PAR={L("泰欧斯·帕修斯"),L("伊奥·纳西斯"),L("米特拉·索图斯"),L("安提斯·图赫尔"),L("赫利昂·戴莫斯")},
  HOP={L("阿克西昂·托尔"),L("欧西斯·普罗"),L("提蒙·赫利斯"),L("泽诺·卡托斯"),L("帕修·迪奥斯")},
  ZYA={L("拉克·图赞"),L("凯特·提索"),L("塔尔·图卡"),L("维克·提兰"),L("科拉·图雷")},
  FRF={L("艾拉·图辛"),L("赞克·提尔"),L("莫克·图夏"),L("德拉·提沃"),L("里特·图安")},
  FAF={L("乌拉·提纳"),L("托克·图苏"),L("拉什·提莫"),L("塞拉·图瓦"),L("扎克·提罗")},
  BOR={L("拉诺·静湾"),L("米洛·潮心"),L("珂雅·远帆"),L("艾露·深泉"),L("诺拉·银礁")},
  HAT={L("利亚·霍普"),L("泰勒·梅森"),L("萨米尔·克莱"),L("奥拉·布莱克"),L("海伦·凯恩")},
  VIG={L("卢卡·费罗"),L("尼科·罗西"),L("恩佐·马里诺"),L("罗莎·维拉"),L("达里奥·科斯塔")},
  RIP={L("安雅·尘港"),L("艾文·焊钳"),L("梅尔·逆潮"),L("卢克·赤砂"),L("蒂娜·火花")},
  SCA={L("西尔·暗鳞"),L("索拉·裂齿"),L("威斯·夜航"),L("纳拉·灰爪"),L("洛兹·黑帆")},
  YAK={L("藤原启"),L("水野莲"),L("森川真央"),L("赤羽武"),L("黑泽绫")},
  ALI={L("阿伦·科恩"),L("伊薇·罗伊"),L("阿莎·雷恩"),L("卡伊·兰德"),L("艾琳·弗罗斯特")},
  BUC={L("西奥·雾眼"),L("塔尼斯·断环"),L("莱托·潜帆"),L("菲洛·青岩"),L("卡斯·暮刃")},
  KHK={L("棱核一号"),L("晶巢二号"),L("迁群三号"),L("采晶四号"),L("卫巢五号")},
  XEN={L("评估节点甲"),L("装配节点乙"),L("中继节点丙"),L("采集节点丁"),L("防御节点戊")},
}
wire.legacySeats={L("国资长线"),L("国家队"),L("储备管理局"),L("仓位不菲特"),L("车间股东会"),L("一路长虹货运"),L("矿里有股"),L("护航值班室"),L("国防采购局"),L("保供储备局"),L("首席创始人")}
wire.founders={
    XEN=L("源初节点"),
    HOF=L("阿尔托·新星"),
    CUB=L("塔娅·提岚"),
    TRI=L("希洛·三辉"),
    ARG=L("沃伦·巴菲舱"),
    TEL=L("伊隆·马斯克鳞"),
    PAR=L("蒂姆·库克眼"),
    ANT=L("雷军团长"),
    BOR=L("黄仁鳃"),
    FRF=L("张一刀"),
    HOP=L("圣乔布斯"),
    VIG=L("杰夫·贝索债"),
    PIO=L("马化星"),
    SCA=L("杰克·马甲"),
    ZYA=L("比尔·星门"),
    TER=L("黄仁舰"),
    HAT=L("刘强东港"),
    MIN=L("查理·芒格鳞"),
    RIP=L("王传浮"),
    YAK=L("山本算力"),
    ALI=L("孙正舱"),
    FAF=L("罗永锤"),
    BUC=L("巴菲盗"),
    KHK=L("蜂巢一号")
  }
function wire.operator(v)
  local raw=type(v.operator)=="string" and v.operator:match("^%s*(.-)%s*$") or ""
  local key=raw:lower():gsub("[_%-]+"," "):gsub("%s+"," ")
  if key=="" or key=="computer" or key:match(" computer$") or key=="default" or key:match("^default ") or key=="unknown" then return end
  return raw
end

function wire.alias(code,v)
  local k=v.role
  if code=="XEN" and k and k>=1 and k<=3 then return ({L("矩阵资本"),L("冗余节点"),L("算力储备")})[k] end
  local list=wire.roster[code]
  return wire.operator(v) or (k==11 and wire.founders[code]) or
    (list and k and list[k-3]) or wire.legacySeats[k] or L("—")
end
local function cleanNews(d,web)
  local feed,keys,cache,pendingReviews={},{},{},{}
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
      text=field(n.text,L("此条快讯的正文不可用。"))}
    local topic=d.items[story.id]
    -- Route new and saved reports by their stable event key. Keep a fallback
    -- for pre-key station reports. The web desk receives this same classification.
    local key=story.key
    if key:find("^INT%-") or key:find("^DIP%-") then story.beat=6
    elseif key:find("^ECO%-") or key:find("^ops%-") or key:find("%-BUILD%-") or key:find("%-stock%-") or
           key:find("%-orders%-") or key:find("%-brief%-") or story.source==L("产业监测") or story.source==L("商业电讯") or
           story.source==L("船厂采购") or story.source==L("产能监测") then story.beat=7
    elseif key:find("%-LANE%-") or key:find("%-claim%-") or key:find("%-damage%-") or key:find("%-invasion%-") or
           key:find("%-sensor%-") or key:find("%-clear%-") or key:find("^F%-") or story.source==L("雷达直报") or
           story.source==L("战损核验") or story.source==L("星区通讯") or story.source:find(L(" 单方战报"),1,true) then story.beat=8
    elseif key:find("^TAPE%-") then story.beat=10 end
    if story.category==2 and (key:find("^INT%-EASE") or story.source==L("商会传闻") or story.source==L("道听途说")) then story.rumour=true end
    if not web and story.key:find("^TAPE%-") then
      local key=integer(n.seat,0)
      if key>0 then
        for _,v in ipairs(d.league or {}) do
          if seatKey(v)==key then
            story.seat=key
            -- Replace only the saved role token, never arbitrary text or an NPC name.
            local area=d.regions and d.regions[v.home]
            local token=wire.legacySeats[v.role]
            if area and token then
              local a,b=story.text:find(token,1,true)
              if a then story.text=story.text:sub(1,a-1)..wire.alias(area.code,v)..story.text:sub(b+1) end
            end
            break
          end
        end
      end
    end
    if yes(n.personal) then story.personal=true end
    story.market=integer(n.market,topic and topic.region or 0)
    story.other=integer(n.other,0)
    if yes(n.impaired) then story.impaired=true end
    wire.classify(story,n.event)
    -- Only supersede a specific earlier rumour on a public review. This is
    -- keyed by issue time, subject and topic so distinct reports cannot merge.
    if topic and story.category~=4 and not story.personal then
      local series=story.id.."/"..(story.key:find("^INT%-EASE%-") and "policy" or "inventory").."/"
      if story.rumour then pendingReviews[series..minute]=story end
      if story.category==5 and (story.event=="tight" or story.event=="unconfirmed" or story.event=="easing") then
        local earlier=pendingReviews[series..integer(n.reviewOf,story.asof<minute and story.asof or minute-5)]
        if earlier then earlier.superseded=true end
      end
    end
    feed[#feed+1]=story
  end
  -- Scores depend on the event as well as the relationship. Cache only the
  -- network, so opposite news on the same issuer never reuses the first signal.
  for _,story in ipairs(feed) do
    local topic=d.items[story.id]
    if topic and story.category~=4 and not story.personal then
      if web then
        local key=story.id.."/"..story.market.."/"..story.other
        if not cache[key] then
          local links,roles={},{}
          for _,s in ipairs(d.items) do
            local role,tag=wire.role(s,topic,story)
            if role then
              links["s"..s.id]=tag
              roles[s.id]=role
            end
          end
          cache[key]={links=links,roles=roles}
        end
        story.links=cache[key].links
        story.effects={}
        for id,role in pairs(cache[key].roles) do
          local side,why=wire.read(d.items[id],role,story)
          story.effects["s"..id]={side=side,why=why}
        end
      elseif d.items[d.selected] then
        local target=d.items[d.selected]
        local role,tag=wire.role(target,topic,story)
        if role then
          story.reason=tag
          story.impact,story.why=wire.read(target,role,story)
          table.insert(d.related,1,story)
        end
      end
    end
  end
  return feed
end
local function newsSource(n)
    if n.source and n.source~="" then return n.source end
    return streams[n.category] or L("交易所")
end
local function channelMatch(n,channel)
  if channel==0 then return true end
  if channel==2 then return n.category==2 and not n.rumour end
  if channel==9 then return n.rumour end
  return channel==n.category or channel==n.beat or (channel==4 and n.personal)
end
local function showNews(t,d,narrow,rows,expanded)
  local items={}
  local related=expanded or (narrow and not menu.allFeed)
  for j=#d.news,1,-1 do
    local n=d.news[j]
    local match
    if related then
      match=n.reason and (not expanded or menu.relationScope==0 or (menu.relationScope==1 and n.reason==L("直接")) or (menu.relationScope==2 and n.reason~=L("直接")))
    elseif narrow then match=n.category~=4 and not n.personal
    else match=channelMatch(n,menu.channel) end
    if match then
      items[#items+1]=n
    end
  end
  if #items==0 then
    line(t,related and L("此范围暂无相关消息，其他消息可在「星海新闻」查看。") or narrow and L("暂无市场快讯。账户消息请到「星海新闻 → 钱包有话说」查看。") or L("此频道暂无消息。"),shade.soft)
    return
  end
  local first,last=pager(t,narrow and "feedpage" or "subpage",#items,rows)
  for j=first,last do
    local n=items[j]
    local id=n.id
    local status,c=wire.status(n)
    local direction,ink=wire.impact(n,d)
    local source=newsSource(n)
    local label=stamp(n.minute).."  "..(narrow and related and status or source)
    local delay=n.asof<n.minute and (L("[发生 ")..stamp(n.asof).."] ") or ""
    local prefix=delay
    local assessment=""
    if related then
      prefix="["..n.reason.." · "..d.items[id].code.."]  "..n.why.."  "..prefix
      assessment=d.items[d.selected].code.."  "..direction.."    "
    end
    local tip=stamp(n.minute).."  "..source.." · "..status.."    "..assessment..prefix..n.text
    if menu.plainNews then
      line(t,stamp(n.minute).."  "..status.."  "..(related and (direction.."  ") or "")..source.."  "..prefix..n.text,related and ink or c)
    else
      local linked=id>0 and d.items[id]~=nil and (not related or id~=d.selected)
      local focus=not narrow and n.seat or nil
      local r=row(t,linked or focus~=nil)
      if narrow then
        if linked then button(r,1,5,label,function() choose(id) end,true,false,tip,c)
        else text(r,1,5,label,c,"left",tip,false,menu.bh) end
        if related then
          text(r,6,3,direction,ink,"center",tip,true,menu.bh)
          text(r,9,4,n.why,shade.soft,"right",tip,false,menu.bh)
        else text(r,6,7,status,c,"right",tip,false,menu.bh) end
        text(row(t),1,12,(related and (d.items[id].code.."  ") or "")..delay..n.text,related and ink or shade.normal,"left",tip)
      else
        if linked then
          button(r,1,2,label,function() choose(id) end,true,false,tip,c)
        else text(r,1,2,label,c,"center",tip,false,menu.bh) end
        local x=3
        text(r,x,1,status,c,"center",tip,true,menu.bh)
        x=x+1
        if related then
          text(r,x,1,direction,ink,"center",tip,true,menu.bh)
          x=x+1
        end
        text(r,x,(focus and 11 or 13)-x,prefix..n.text,related and ink or shade.normal,"left",tip,false,menu.bh)
        if focus then
          button(r,11,2,L("看席位"),function() board(d,nil,focus) end,true,shade.focus,L("查看该席位最新披露，当前持仓可能已变化。"))
        end
      end
    end
  end
end
local function relatedPage(t,s,d,h)
  local r=row(t,true,shade.low)
  text(r,1,9,s.code.."  "..s.name..L("   /   相关消息 ")..#d.related..L(" 条"),shade.aqua,"left",nil,true)
  local back=menu.newsReturn==7 and 7 or 1
  button(r,10,3,back==7 and L("返回资料") or L("返回交易台"),function() go(back) end,true,shade.focus)
  r=row(t,true)
  for i,label in ipairs({L("全部相关"),L("直接报道"),L("关联动态")}) do
    local channel=i-1
    button(r,1+channel*3,3,label,function() menu.relationScope=channel;menu.subpage=1;rerender() end,true,menu.relationScope==channel)
  end
  button(r,10,3,L("全市场新闻"),function() menu.channel=0;go(3) end)
  line(t,L("点来源切换品种。利好和利空按当前标的解读，颜色跟随涨跌设置。灰色代表中性或证据不足。"),shade.soft)
  showNews(t,d,false,max(1,floor((h-t:getFullHeight())/menu.step)-1),true)
end
local function positions(t,d,small,rows)
  if #d.positions==0 then
    line(t,L("暂无持仓。成交后可在这里逐笔管理。"),shade.soft)
    return
  end
  local r
  if not small then
    r=row(t)
    text(r,1,3,L("标的 · 仓位"),shade.soft);text(r,4,2,L("持有数量"),shade.soft,"right")
    text(r,6,2,L("持仓均价"),shade.soft,"right");text(r,8,3,L("浮盈 / 收益率"),shade.soft,"right")
    text(r,11,2,L("操作"),shade.soft,"center")
  end
  local current=held(d,d.selected,menu.draft.ticket)
  local first,last=pager(t,small and "pospage" or "subpage",#d.positions,rows)
  for i=first,last do
    local p=d.positions[i]
    local s=d.items[p.symbol]
    local hint=s.name.." #"..p.ticket.."  "..sideName(p)..L("  现价 ")..(s.unpriced and L("待报价") or price(s,s.price))..
      L("  占用 ")..cash(p.margin).." Cr"..(p.side~=0 and L("  强平价 ")..liqText(s,p.liq) or "")
    local selected=current==p
    if small then
      local bg=selected and shade.focus or i%2==0 and shade.low or shade.paper
      r=row(t,true,bg)
      button(r,1,7,s.code.."  "..sideName(p).."  #"..p.ticket,function() choose(p.symbol,p.ticket) end,true,bg,hint,shade.aqua,"left")
      text(r,8,5,cash(p.pnl,true),paint(p.pnl,d),"right",hint,true)
      r=row(t,true,shade.paper)
      text(r,1,5,group(p.qty).." @ "..price(s,p.entry),shade.normal,"left",hint)
      text(r,6,3,roi(p),paint(p.pnl,d),"right",hint)
      local blocked=p.side~=0 and p.lev>maxLev(d)
      button(r,9,2,L("补仓"),function() choose(p.symbol,p.ticket,"increase") end,yes(s.open) and not blocked,false,hint,shade.aqua)
      button(r,11,2,L("平仓"),function() choose(p.symbol,p.ticket,"close") end,yes(s.open),false,hint)
    else
      r=row(t,true,selected and shade.low or nil)
      button(r,1,3,s.name.."  "..sideName(p),function() choose(p.symbol,p.ticket) end,true,selected,hint,nil,"left")
      text(r,4,2,group(p.qty).." "..unit(s),shade.normal,"right",hint)
      text(r,6,2,price(s,p.entry),shade.normal,"right",hint)
      text(r,8,3,cash(p.pnl,true).."  "..roi(p),paint(p.pnl,d),"right",hint)
      button(r,11,1,L("补仓"),function() choose(p.symbol,p.ticket,"increase") end,yes(s.open),false,hint,shade.aqua)
      button(r,12,1,L("平仓"),function() choose(p.symbol,p.ticket,"close") end,yes(s.open),false,hint)
    end
  end
end
local function orders(t,d,small,rows)
  local items={}
  for _,s in ipairs(d.items) do if s.order~=0 then items[#items+1]=s end end
  if #items==0 then line(t,L("没有未成交的委托。每个标的同时保留一张限价单。"),shade.soft);return end
  local first,last=pager(t,small and "orderpage" or "subpage",#items,rows)
  for j=first,last do
    local s=items[j]
    local r=row(t,true)
    local side=(pausedOrder(s,d) and L("暂停 ") or "")..orderName[s.order]..(s.orderlev>1 and (" "..s.orderlev.."×") or "")
    local detail=group(s.size).." "..conditionText(s.trigger)..price(s,s.limit)
    local cap=(s.autocap or 0)>0 and (L("成交后自动追保上限 ")..cash(s.autocap).." Cr") or nil
    local frozen=s.order==-1 and (L("冻结 ")..group(s.size)..unit(s)) or (L("冻结 ")..cash(s.locked))
    if small then
      button(r,1,5,s.code,function() choose(s.id) end,true,d.selected==s.id,tipName(s,d),nil,"left")
      text(r,6,5,side,pausedOrder(s,d) and shade.gold or shade.aqua,"center",cap)
    else
      button(r,1,3,s.name,function() choose(s.id) end,true,d.selected==s.id,tipName(s,d),nil,"left")
      text(r,4,2,side,pausedOrder(s,d) and shade.gold or shade.aqua)
      text(r,6,3,detail,shade.normal,"left",cap)
      text(r,9,2,frozen,shade.gold,"right")
    end
    button(r,11,2,L("撤单"),function()
      if d.selected==s.id then review("cancel") else choose(s.id,nil,"cancel") end
    end)
    if small then
      r=row(t,false,shade.low)
      text(r,1,6,detail,shade.normal,"left",cap)
      text(r,7,6,frozen,shade.gold,"right")
    end
  end
end
local function fills(t,d,small,rows)
  if #d.fills==0 then line(t,L("尚无成交记录。仅保留最近 60 笔。"),shade.soft);return end
  local first,last=pager(t,small and "fillpage" or "subpage",#d.fills,rows)
  for i=first,last do
    local f=d.fills[#d.fills-i+1]
    local r=row(t,true)
    button(r,1,small and 3 or 2,stamp(f.minute),function() choose(f.id) end,true,false,L("查看 ")..d.items[f.id].name,shade.aqua)
    text(r,small and 4 or 3,small and 9 or 10,f.text)
  end
end
-- This table has its own page cursors. Reading a story or a profile must
-- never displace a position, a working order or a draft on the desk.
local function researchPanel(t,s,d,h)
  local r=row(t,true)
  local labels={L("报价依据"),L("新闻"),s.kind==1 and L("公司资料") or L("品种资料")}
  for i,title in ipairs(labels) do
    local j=i
    button(r,1+(i-1)*4,4,title,function()
      menu.research=j
      if j==2 then menu.feedpage=1;menu.plainNews=false end
      if j==3 then menu.profilePage=1 end
      rerender()
    end,true,menu.research==i)
  end
  if menu.research==3 then company(t,s,d,h,false);return end
  if menu.research==2 then
    r=row(t,true)
    button(r,1,5,L("当前标的 ")..#d.related,function() menu.allFeed=false;menu.feedpage=1;rerender() end,true,not menu.allFeed)
    button(r,6,3,L("全市场"),function() menu.allFeed=true;menu.feedpage=1;rerender() end,true,menu.allFeed)
    button(r,9,4,L("展开关联"),openRelated,true,shade.focus)
    local room=floor((h-t:getFullHeight())/menu.step)
    showNews(t,d,true,max(1,floor((room-1)/2)))
    return
  end
  r=row(t,false,shade.low)
  text(r,1,5,s.code,shade.aqua,"left",tipName(s,d),true)
  local signal=s.kind==1 and ((s.network and L("运营样本") or (s.samples or L("—"))..L(" 站")).." · "..(s.good or L("主营待采样"))) or kinds[s.kind]
  text(r,6,7,signal,shade.soft,"right")
  line(t,s.why or L("等待该品种的报价依据。"),shade.normal)
  local available=floor((h-t:getFullHeight())/menu.step)
  if s.kind==1 and available>1 then
    local tags={}
    local hits=drivers(s)
    for j=1,min(3,#hits) do tags[j]=hits[j].name.." "..fmt("%+d",hits[j].val) end
    if #tags>0 then line(t,table.concat(tags,"    ")..L(" 基点"),shade.gold);available=available-1 end
  end
  if available>1 and (s.stress or 0)>0 and s.hq then line(t,s.hq,shade.alert);available=available-1 end
  for j=1,min(2,available) do
    local n=d.related[j]
    if not n then
      if j==1 then line(t,L("暂时没有相关消息"),shade.soft);available=available-1 end
      break
    end
    local direction,ink=wire.impact(n,d)
    local label=stamp(n.minute).."  "..direction.."  "..n.text
    button(row(t,true),1,12,label,function() inspectAsset(2) end,true,shade.low,newsSource(n).."  "..headline(n),ink,"left")
    available=available-1
  end
  if available>0 and s.hint then line(t,s.hint,shade.soft);available=available-1 end
  if available>0 and s.detail then line(t,s.detail,shade.soft) end
end

local function lowerPanel(t,d,h,small)
  local key=small and "panel" or "ledger"
  local active=menu[key]
  local r=row(t,true)
  for i,title in ipairs({L("持仓 ")..d.holding,L("委托 ")..d.orders,L("成交")}) do
    local j=i
    button(r,1+(j-1)*4,4,title,function()
      menu[key]=j;menu.subpage=1;rerender()
    end,true,active==j)
  end
  if not small then
    local wallet=d.wallet or {}
    local profit=d.personal-(wallet.opening or 0)-(wallet.deposited or 0)+(wallet.withdrawn or 0)
    line(t,L("总占用 ")..cash(d.invested)..L(" Cr    其他冻结 ")..cash(d.locked)..L("    申购冻结 ")..cash(d.frozen)..L("    个人权益 ")..cash(d.personal)..L("    累计盈亏 ")..cash(profit,true),shade.aqua)
    line(t,L("点击持仓名称可回到交易台，逐笔补仓、减仓、追加保证金或平仓。"),shade.soft)
  end
  local room=floor((h-t:getFullHeight())/menu.step)
  local count
  if small then
    local perItem=active==3 and 1 or 2
    local total=active==1 and #d.positions or active==2 and d.orders or #d.fills
    count=max(1,floor((room-(total*perItem>room and 1 or 0))/perItem))
  else
    count=max(1,room-(active==1 and 2 or 1))
  end
  if active==1 then positions(t,d,small,count)
  elseif active==2 then orders(t,d,small,count)
  else fills(t,d,small,count) end
end
local channels={
  [0]={L("星闻总汇"),L("市场全频道。左侧为收讯时刻，延迟报道另列事发时刻。")},
  [1]={L("实锤财经"),L("已核实的经营信息、市场公告和公开披露。")},
  [2]={L("各执一舰"),L("雷达直报和单方战果。两方都可能报捷，等待独立核验。")},
  [3]={L("舱位告急"),L("交易风险、战损预警、熔断和强平提醒。")},
  [4]={L("钱包有话说"),L("仅本人可见的成交、借款与资金往来。")},
  [5]={L("谣言粉碎舰"),L("核验台复查战果、传闻和临时政策，结论可能推翻首报。")},
  [6]={L("星门联播"),L("国际关系和模拟货币政策。模拟增发只影响交易所。")},
  [7]={L("造舰有财"),L("船厂交付、订单积压、物资缺口和优势产业变化。")},
  [8]={L("舰闻前线"),L("战损、星区战况和航路遇险。遇袭不等于货物被劫。")},
  [9]={L("道听途赚"),L("商会风声与政策猜测，尚未核实。")},
  [10]={L("股海名舰"),L("模拟交易员的大额调仓和业绩异动。每十个游戏分钟披露一次。")},
}
local function news(t,d,h)
  line(t,d.xen,shade.gold)
  line(t,d.report,shade.alert)
  local function channelButton(r,x,i)
    local channel=channels[i]
    button(r,x,2,channel[1],function() menu.channel=i;menu.subpage=1;rerender() end,true,menu.channel==i,channel[2])
  end
  local r=row(t,true)
  for i=0,5 do channelButton(r,2*i+1,i) end
  r=row(t,true)
  for i=6,10 do channelButton(r,2*(i-6)+1,i) end
  button(r,11,2,L("资金排行"),function() board(d) end,true,shade.focus)
  line(t,(channels[menu.channel] or channels[0])[2],shade.aqua,shade.low)
  showNews(t,d,false,max(3,floor((h-t:getFullHeight())/menu.step)-1))
end
-- Keep the transfer and loan drafts independent of the current trade ticket.
local function amountEdit(r,x,len,label,q,whole)
  edit(r,x,len,label,q.raw,whole and L("输入整额 Cr，回车生效") or L("输入 Cr，最多两位小数，回车生效"),function(raw)
    local digits=raw:gsub(",","")
    local credits,decimal=digits:match("^(%d+)%.?(%d*)$")
    -- Parse the two decimal digits as cents without rounding large Cr floats.
    local cents=credits and tonumber(credits..(decimal.."00"):sub(1,2))
    q.raw=raw
    if not cents or cents<1 or #decimal>2 or (whole and (#decimal>0 or cents>214748364700.0)) then
      q.amount=0
    else
      q.amount=cents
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
    touch(L("金额或期限已变，请核对最新预览。"))
    return
  end
  if op=="loan" then
    -- Keep each part exact over a single-precision event, even for a
    -- 2,147,483,647 Cr line of credit. The banker rebuilds cents in MD.
    local credits=tonumber(amount)/100
    if credits~=floor(credits) or credits<1 or credits>2147483647 then
      touch(L("请重新输入整数 Cr 的借款金额。"))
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
  local status=yes(v.unexpected) and L("钱包变动异常，请核对，勿重复划转") or
    not posted and L("未检测到钱包变动，未记账") or v.amount<v.requested and L("部分到账") or L("已到账")
  local col=posted and v.amount==v.requested and shade.confirm or shade.alert
  line(t,L("上笔回执  ")..stamp(v.t).."  "..(yes(v.incoming) and L("入金") or L("出金")).."  ·  "..status..
    L("    申请 ")..cash(v.requested)..L(" Cr    实际记账 ")..cash(v.amount).." Cr",col,shade.low)
  local r=row(t)
  text(r,1,6,L("游戏钱包  ")..cash(v.before)..L(" → ")..cash(v.balance).." Cr",shade.aqua)
  text(r,7,6,L("股票可用  ")..cash(v.cashBefore)..L(" → ")..cash(v.cash).." Cr",shade.aqua)
end
local function wirePanel(t,d)
  local w,q=d.wallet,menu.wire
  local incoming=q.op=="deposit"
  local base=max(0,incoming and w.balance or w.available)
  local function direction(op)
    if q.op~=op then q.op=op;q.amount=0;q.raw="";touch() end
  end
  local amount=q.amount
  local ok=amount>0 and amount<=base
  local r=row(t,false,shade.low)
  text(r,1,4,L("游戏钱包    ")..cash(w.balance).." Cr",shade.normal,"center",nil,true)
  text(r,5,4,L("股票可用    ")..cash(d.cash).." Cr",shade.aqua,"center",nil,true)
  text(r,9,4,L("可转出    ")..cash(w.available).." Cr",shade.confirm,"center",nil,true)
  r=row(t,true)
  button(r,1,6,L("入金 · 游戏钱包 → 股票账户"),function() direction("deposit") end,true,incoming and shade.action)
  button(r,7,6,L("出金 · 股票账户 → 游戏钱包"),function() direction("withdraw") end,true,not incoming and shade.action)
  r=row(t,true)
  text(r,1,2,L("转账金额  Cr"),shade.soft)
  amountEdit(r,3,2,L("转账金额"),q,false)
  -- Divide the source balance in cents, rounding down for partial transfers.
  for i,pct in ipairs({5,20,50,100}) do
    local value=floor(base/(100/pct))
    local label=pct==100 and L("全部") or (pct.."%")
    local tip=(incoming and L("游戏钱包    ") or L("可转出    "))..cash(base).." Cr  × "..pct.."%  "..L(" → ")..cash(value).." Cr"
    button(r,5+(i-1)*2,2,label,function() putAmount(q,value) end,value>0,false,tip)
  end
  r=row(t,true)
  local diff=incoming and amount or -amount
  local why=amount==0 and L("请填写大于零的金额，最多两位小数。") or L("本次最多 ")..cash(base).." Cr"
  text(r,1,8,ok and (L("预计划转后   游戏钱包  ")..cash(w.balance-diff)..L(" Cr      股票可用  ")..cash(d.cash+diff).." Cr") or why,ok and shade.normal or (q.raw=="" and shade.soft or shade.alert))
  local op=q.op
  button(r,9,4,incoming and L("预览入金") or L("预览出金"),function() submitBank(q,op,amount) end,ok,ok and shade.action,L("顶部核对后才会转账"))
  wireReceipt(t,w)
  local legacy=(w.opening or 0)>0
  local gift=legacy and (L("旧档受限赠金 ")..cash(w.gift).."    ") or ""
  if d.clearing and (d.clearing.due>0 or d.clearing.unpaid>0) then
    line(t,L("清算欠款 ")..cash(d.clearing.due)..L("   待收 ")..cash(d.clearing.unpaid)..L("   结清前暂停开仓和出金"),shade.alert)
  end
  line(t,gift..L("受限募集款 ")..cash(w.public)..L("    待偿 ")..cash(d.debt)..L("    冻结 ")..cash(d.locked+d.frozen).." Cr",shade.gold)
  line(t,L("入金可转入全部钱包余额，出金可提取全部可转出金额。受限资金与应还款保留，浮盈平仓后可取。"),shade.soft)
  if d.debt>0 and d.minute>=d.due then
    line(t,L("逾期暂停出金。入金会增加股票账户现金，下一次扣款将用于偿还欠款。"),shade.alert)
  else
    line(t,L("游戏钱包仅在你确认入金或出金时变动。股票交易、还款和滞纳金只动股票账户。"),shade.confirm)
  end
  line(t,L("资金流水   /   累计转入 ")..cash(w.deposited)..L(" Cr      累计转出 ")..cash(w.withdrawn).." Cr",shade.aqua,shade.low)
  local history=w.history or {}
  if #history==0 then
    line(t,legacy and L("暂无已记账的划转。旧档赠金可以交易，不能转回游戏钱包。") or L("新户从 0 Cr 开始。选择入金，输入金额后回车，再预览并确认。"),shade.soft)
    return
  end
  local first,last=pager(t,"transferPage",#history,7)
  r=row(t)
  for j,k in ipairs({L("游戏时长"),L("方向"),L("转账金额"),L("游戏钱包余额"),L("股票可用余额")}) do text(r,({1,3,5,7,10})[j],j>3 and 3 or 2,k,shade.soft,"center") end
  for j=first,last do
    local v=history[#history-j+1]
    r=row(t,false,j%2==1 and shade.panel or shade.paper)
    text(r,1,2,stamp(v.t),shade.soft,"center")
    text(r,3,2,yes(v.incoming) and L("转入股票") or L("转回钱包"),yes(v.incoming) and shade.aqua or shade.gold,"center")
    text(r,5,2,cash(v.amount),shade.normal,"center")
    text(r,7,3,cash(v.balance),shade.normal,"center")
    text(r,10,3,cash(v.cash),shade.normal,"center")
  end
end
local function creditStatus(t,d)
  local b=d.bank
  local r=row(t,false,shade.low)
  text(r,1,3,L("评级  ")..b.grade..L("  ·  守约 ")..b.score.." / 100",b.score>=90 and shade.confirm or shade.gold,"center",nil,true)
  text(r,4,3,L("授信上限  ")..group(b.limit/100).." Cr",shade.normal,"center")
  text(r,7,3,b.ratio>0 and (L("信用加息  +")..percent(b.extra)) or L("暂停授信"),shade.gold,"center")
  text(r,10,3,yes(b.eligible) and L("上市信用达标") or L("上市需 90 分"),yes(b.eligible) and shade.confirm or shade.alert,"center")
end
local function loans(t,d)
  local b,q=d.bank,menu.loan
  creditStatus(t,d)
  if d.debt>0 then
    local remaining=d.due-d.minute
    line(t,remaining>0 and (L("还款倒计时  ")..floor(remaining/60)..L(" 小时 ")..(remaining%60)..L(" 分     到期 ")..stamp(d.due)) or
      (L("已逾期 ")..-remaining..L(" 分钟    暂停开仓和出金    ")..(b.nextFee>=0 and (L("下次计费检查 ")..stamp(b.nextFee)) or L("等待扣款"))),remaining<=15 and shade.alert or shade.aqua)
    line(t,(yes(b.legacy) and L("旧版借款 · 沿用原合同") or (L("借款 ")..cash(b.principal)..L(" Cr    期限 ")..b.hours..L(" 小时    整期利率 ")..percent(b.bp)..L("    利息 ")..cash(b.interest).." Cr")))
    line(t,L("已还 ")..cash(b.paid)..L(" Cr    累计滞纳金 ")..cash(b.fees)..L(" Cr    待还滞纳金 ")..cash(b.lateDue).." Cr",shade.gold)
    local r=row(t,true)
    text(r,1,4,L("合计待还  ")..cash(d.debt).." Cr",shade.normal,"left",nil,true)
    text(r,5,4,d.cash<d.debt and (L("还款缺口  ")..cash(d.debt-d.cash).." Cr") or L("股票账户余额足够"),d.cash<d.debt and shade.alert or shade.confirm)
    button(r,9,4,aim.repay,function() review("repay") end,d.cash>0,shade.action,L("用股票可用资金还款，不足时部分还款"))
  else
    local a,available=b.profile,b.available or 0
    if a then
      line(t,L("个人授信    /    资金基础  ")..cash(a.base)..L("    操盘加成  +")..cash(a.tradePlus)..L("    还款加成  +")..cash(a.payPlus)..L("    评级比例  ")..b.ratio.."%",shade.aqua,shade.low)
      line(t,L("当前可借 ")..group(available/100)..L(" Cr    历史资金规模 ")..cash(a.high)..L(" Cr    同时限一笔，详见「信用报告」。"),shade.soft)
      if a.now>a.high then
        line(t,L("净资金连续高于历史规模 ")..(a.rising or 0)..L("/15 个游戏分钟。满 15 分钟按期间最低值更新，现有额度可先用。"),shade.soft)
      end
    end
    local r=row(t,true)
    text(r,1,2,L("借款金额  Cr"),shade.normal)
    amountEdit(r,3,4,L("借款金额"),q,true)
    button(r,7,2,"20,000",function() putAmount(q,2000000) end,available>=2000000)
    button(r,9,2,"50,000",function() putAmount(q,5000000) end,available>=5000000)
    button(r,11,2,L("全部额度"),function() putAmount(q,available) end,available>0)
    r=row(t,true)
    for i,h in ipairs(b.terms) do
      local hours=h
      button(r,3*i-2,3,hours..L(" 小时 · ")..percent(b.rates[i]+b.extra),function() q.term=hours;touch() end,true,q.term==hours and shade.action,L("按游戏时间计算，显示整期利率"))
    end
    local amount,term=q.amount,q.term
    local bp,interest=quoteLoan(b,amount,term)
    local why
    if d.apply>=0 then why=L("发行审核期间暂停借款。")
    elseif b.ratio==0 then why=L("守约分不足 40，暂停授信。")
    elseif available<=0 then why=L("尚无可借额度，请先入金或查看信用报告。")
    elseif amount<=0 or amount>available then why=L("请输入 1 至 ")..group(available/100)..L(" 的整数 Cr。")
    elseif bp<=0 then why=L("请重新选择借款期限。") end
    line(t,L("整期利率 ")..percent(bp)..L("    利息 ")..cash(interest)..L(" Cr    本息合计 ")..cash(amount+interest)..L(" Cr    到期 ")..stamp(d.minute+term*60),shade.gold,shade.panel)
    r=row(t,true)
    text(r,1,8,why or (L("到账后股票可用  ")..cash(d.cash+amount)..L(" Cr    下一步在顶部核对")),why and shade.alert or shade.normal)
    button(r,9,4,L("预览借款"),function() submitBank(q,"loan",amount,term) end,not why,not why and shade.action)
  end
  line(t,L("还款与逾期"),shade.aqua,shade.low)
  line(t,L("利息按整期收取，提前还款不减息。到期只扣股票账户可用现金。不会卖仓、撤单或从游戏钱包自动扣钱。"))
  line(t,L("扣款不足先收未还本息的 1%，信用扣 25 分。每满一小时再收剩余本息的 0.5%，扣 2 分。滞纳金不复利。"),shade.gold)
  line(t,L("滞纳金累计上限为首次欠款的 20%。每游戏分钟重试，优先抵扣滞纳金。还清后每满一小时恢复 2 分。"),shade.soft)
  line(t,L("逾期时暂停开仓和出金。可减仓、平仓、撤单或手动入金还款。"),shade.soft)
end
local function reportCard(t,d)
  local b=d.bank
  creditStatus(t,d)
  local a=b.profile
if a then
line(t,L("授信依据    /    自 ")..stamp(a.from)..L(" 开始记录，按游戏分钟更新。已采样 ")..a.observed..L(" / 15。"),shade.aqua,shade.low)
line(t,L("历史资金规模  ")..cash(a.high)..L(" Cr    当前净资金  ")..cash(a.now)..L("    当前认可  ")..cash(a.accepted)..L("    资金基础  ")..cash(a.base))
line(t,L("连续 15 分钟都达到的最高金额才计入历史。资金基础按历史与当前较高者的 60% 加当前认可的 40% 计算。"),shade.soft)
line(t,L("新户无本金时授信为 0。首次入金按实际净资金计算，最多认可 10 万 Cr，历史规模上升后放宽。"),shade.soft)
line(t,L("有效操盘  ")..group(a.tickets)..L(" 笔    累计实际本金  ")..cash(a.turnover)..L("    操盘加成  +")..cash(a.tradePlus).." Cr",shade.normal)
line(t,L("无借款时持仓满 5 分钟，按本金计 6%，加成最多为基础的 50%。同一笔补仓只计新增部分，杠杆不放大记录。"),shade.soft)
line(t,L("履约入档  ")..group(a.good)..L(" 笔    累计合格本金  ")..cash(a.repaid)..L("    还款加成  +")..cash(a.payPlus).." Cr")
line(t,L("借满 30 分钟，按时结清时偿还至少 1,000 Cr 本金可入档。加成按本金的 20% 计算，最多为基础的 40%。"),shade.soft)
line(t,L("授信上限  ")..group(b.limit/100).." Cr  =  ( "..cash(a.base).." + "..cash(a.tradePlus).." + "..cash(a.payPlus).." ) × "..b.ratio..L("%    当前可借  ")..group(b.available/100).." Cr",shade.confirm,shade.low)
end
local recovery=b.score==100 and L("守约分已满")  or d.debt>0 and L("还清后开始恢复") or (L("下次恢复 ")..stamp(b.recoverAt))
  line(t,L("正常结清 ")..b.settled..L(" 笔    逾期 ")..b.misses..L(" 笔    逾期结清 ")..b.cured..L(" 笔    扣款不足 ")..b.failures..L(" 次    ")..recovery,shade.normal)
  line(t,L("最近扣款不足  ")..(b.lastMiss>=0 and stamp(b.lastMiss) or L("无"))..L("    累计滞纳金  ")..cash(b.totalFees)..L(" Cr    无欠款每满一小时 +2 分，上限 100。"),shade.soft)
  line(t,L("评级    /    守约分  ·  授信比例  ·  整期加息    履约入档 +4 分，守约分最高 100。"),shade.aqua,shade.low)
line(t,L("AAA+   95 分起 · 55% · +0%    还需合格还款达资金基础的 10%，或有 3 笔有效操盘且累计本金达到资金基础。"),shade.aqua)
  line(t,L("AAA   90 起 · 50% · +0%      AA   75 起 · 40% · +0.75%      A   60 起 · 25% · +2%      B   40 起 · 10% · +4%      C   40 以下暂停借款"))
  line(t,L("信用流水    /    最近 32 条。到期重试按次数统计，同一笔逾期只登记一次。"),shade.aqua,shade.low)
  local log=b.log or {}
  if #log==0 then line(t,L("暂无借还款记录。"),shade.soft);return end
  local start,stop=pager(t,"creditPage",#log,menu.narrow and 4 or 6)
  local r=row(t)
  text(r,1,2,L("游戏时长"),shade.soft);text(r,3,4,L("事件"),shade.soft)
  text(r,7,2,L("本次金额"),shade.soft,"right");text(r,9,2,L("剩余欠款"),shade.soft,"right");text(r,11,2,L("信用分"),shade.soft,"right")
  for i=start,stop do
    local v=log[#log+1-i]
    r=row(t,false,i%2==1 and shade.panel or shade.paper)
    text(r,1,2,stamp(v.t),shade.soft);text(r,3,4,v.label,v.label:find(L("滞纳金")) and shade.alert or shade.normal)
    text(r,7,2,cash(v.amount),shade.normal,"right");text(r,9,2,cash(v.balance),shade.gold,"right");text(r,11,2,v.score,shade.aqua,"right")
  end
end
local function accessPage(t,d)
  local a=d.access
  if not a or not a.levels then line(t,L("请完全重启 X4 以加载交易员等级。"),shade.alert);return end
  local r=row(t,false,shade.low)
  text(r,1,4,"Lv."..a.tier.."  "..a.names[a.tier],shade.aqua,"left",nil,true)
  text(r,5,4,L("当前最高杠杆  ")..a.allowed.."×",shade.confirm,"center",nil,true)
  text(r,9,4,L("累计经验  ")..group(a.xp).." XP",shade.normal,"right")
  local full=a.next==0
  local base=a.levels[a.tier] or 0
  local span=full and 1 or max(1,a.target-base)
  local done=full and 1 or clamp(a.xp-base,0,span)
  local progress=full and L("已满级") or (L("本级经验  ")..group(done).." / "..group(span).." XP")
  r=row(t)
  if full then
    text(r,1,12,L("已满级，全部杠杆档位均已解锁。"),shade.confirm,"center")
  else
    local left=span-done
    local wait=a.rate>0 and ("+"..a.rate..L(" XP / 分钟    约 ")..group(ceil(left/a.rate))..L(" 游戏分钟")) or L("有自有资金后自动积累")
    text(r,1,4,progress,shade.gold)
    text(r,5,4,L("还差 ")..group(left)..L(" XP 解锁 ")..a.next.."×",shade.aqua,"center")
    text(r,9,4,wait,shade.soft,"right")
  end
  -- A native, read-only bar. Show progress within this rank, not lifetime XP.
  r=row(t,false,shade.low)
  if r[1].createStatusBar then
    r[1]:setColSpan(12):createStatusBar({current=done,start=done,max=span,height=menu.th,
      valueColor=full and shade.confirm or shade.aqua,cellBGColor=shade.low,mouseOverText=progress})
  else
    text(r,1,12,progress.."   "..floor(100*done/span).."%",shade.aqua,"center")
  end
  line(t,L("等级权益    /    升级自动解锁，永久保留。下单时自行选择倍数，已有仓位不变。"),shade.aqua,shade.panel)
  r=row(t,false,shade.panel)
  text(r,1,4,L("交易员等级"),shade.aqua)
  text(r,5,3,L("累计经验"),shade.aqua,"right")
  text(r,8,3,L("最高杠杆"),shade.aqua,"center")
  text(r,11,2,L("状态"),shade.aqua,"right")
  for i,n in ipairs(a.tiers) do
    r=row(t,false,i==a.tier and shade.low or nil)
    local col=i==a.tier and shade.aqua or i<a.tier and shade.confirm or shade.soft
    text(r,1,4,"Lv."..i.."  "..a.names[i],col)
    text(r,5,3,group(a.levels[i]).." XP",col,"right")
    text(r,8,3,n.."×",col,"center")
    text(r,11,2,i==a.tier and L("当前等级") or i<a.tier and L("已解锁") or i==a.tier+1 and L("下一等级") or L("未解锁"),col,"right")
  end
  button(row(t,true),1,12,L("返回交易台"),function() go(1) end,true,shade.action)
  line(t,L("本局战绩    /    从交易所第 ")..group(a.from)..L(" 分钟起统计    ·    同一分钟的平仓按扣费后净损益合并"),shade.aqua,shade.panel)
  r=row(t)
  text(r,1,4,L("已实现净损益  ")..cash(a.net).." Cr",a.net==0 and shade.normal or paint(a.net,d))
  text(r,5,5,L("结算 ")..group(a.rounds)..L(" 轮    盈 ")..group(a.wins)..L("    亏 ")..group(a.losses)..L("    平 ")..group(a.rounds-a.wins-a.losses),shade.normal,"center")
  text(r,10,3,L("强平 ")..group(a.forced)..L(" 笔    ")..(a.rounds>0 and fmt(L("胜率 %.1f%%"),100*a.wins/a.rounds) or L("暂无胜率")),shade.soft,"right")
  local p=d.bank.profile
  line(t,L("认可自有资金 ")..cash(a.stable)..L(" Cr    ·    信用 ")..d.bank.grade..L("    ·    有效操盘 ")..group(p.tickets)..L(" 笔    ·    累计实缴 ")..cash(p.turnover).." Cr",shade.normal)
  line(t,L("每分钟经验  /  基础 +1    资产 +")..a.capital..L("    信用 +")..a.credit..L("    操盘 +")..a.volume..L("    战绩 ")..fmt("%+d",a.record)..L("    ·    有自有资金时保底 +1，逾期仅保底。"),shade.soft)
  line(t,L("资产按持续 15 分钟的资金记录评估。有效操盘按自有资金连续持仓 5 次采样计算，借款和浮盈不加分。"),shade.soft)
  line(t,L("合约保证金与准备金合计至少为本金的 12.5%。准备金不延缓强平，穿仓可追索股票现金。反向单先抵仓。"),shade.alert)
end

local function bank(t,d)
  if not d.bank or not d.wallet then
    line(t,L("请完全退出 X4 后重新启动，以载入新版账户服务。"),shade.alert)
    return
  end
  local r=row(t,true)
  for i,name in ipairs({L("资金划转"),L("星海信贷"),L("信用报告"),L("申购与上市"),L("交易员等级")}) do
    local dest=i
    button(r,({1,4,6,8,11})[i],({3,2,2,3,2})[i],name,function() menu.banking=dest;menu.transferPage=1;menu.creditPage=1;touch() end,true,menu.banking==i and shade.focus)
  end
  if menu.banking==1 then wirePanel(t,d);return end
  if menu.banking==2 then loans(t,d);return end
  if menu.banking==3 then reportCard(t,d);return end
  if menu.banking==5 then accessPage(t,d);return end
  creditStatus(t,d)
  line(t,L("新股申购  /  ")..d.items[10].name..L(" · 微芯片"),shade.aqua,shade.low)
  line(t,L("交易所启动后的前 45 分钟可申购，最多 200 股。第 60 分钟按每股 100 Cr 配售，样本不足则退款。"),shade.soft)
  line(t,L("申购已冻结 ")..cash(d.frozen).." Cr    "..state(d.items[10],d))
  r=row(t,true)
  for i,k in ipairs({1,10,50,100,150,200}) do
    local qty=k
    button(r,2*i-1,2,qty..L(" 股"),function() menu.ipo=qty;touch() end,d.minute<45,menu.ipo==qty)
  end
  r=row(t,true)
  button(r,1,4,aim.subscribe,function() review("subscribe",{qty=menu.ipo}) end,d.minute<45 and d.cash+d.frozen>=menu.ipo*10000 and (d.debt==0 or d.minute<d.due))
  button(r,5,4,aim.unsubscribe,function() review("unsubscribe") end,d.minute<45 and d.frozen>0)
  button(r,9,4,L("查看报价"),function() choose(10) end)
  line(t,L("玩家企业上市  /  创始人持股 ")..d.founder.."%",shade.aqua,shade.low)
  line(t,L("当前开工模块 ")..d.owned..L(" / 3    连续达标 ")..d.streak..L(" / 60 次    账户净值 ")..cash(d.nav)..L(" / 80,000 Cr    借款需还清，信用须达到 90 分"))
  line(t,L("一次性募集净值的 25%，存入企业专户，不可用于个人交易或提现。创始人保留 80%。"),shade.soft)
  r=row(t,true)
  button(r,1,4,aim.issue,function() review("issue") end,yes(d.bank.eligible) and d.streak>=60 and d.debt==0 and d.nav>=8000000 and d.founder==100 and d.apply<0)
  text(r,5,8,d.founder<100 and L("已完成发行") or (d.apply>=0 and (L("第 ")..d.apply..L(" 分钟复核")) or L("下一次联邦开盘时复核")),shade.gold)
end
-- The guide is a short, self-contained part of the working header table.
-- Only the hours tab reads market snapshots. It can skip incomplete venues.
local function help(t,d)
  local pages={L("新手入门"),L("看盘与消息"),L("买卖与持仓"),L("合约与风控"),L("银行与上市"),L("交易时段")}
  local section=menu.guide or 1
  local r=row(t,true)
  for j,label in ipairs(pages) do
    local tab=j
    button(r,2*j-1,2,label,function() menu.guide=tab;touch() end,true,section==j)
  end
  local function topic(title)
    line(t,title,shade.aqua,shade.low)
  end
  local function explain(label,body,col)
    local item=row(t,false,shade.paper)
    text(item,1,2,label,shade.aqua)
    text(item,3,10,body,col or shade.normal)
  end
  if section==1 then
    topic(L("第一笔现货交易"))
    explain(L("打开交易所"),L("展开顶部菜单，点地图旁的行情图标。飞船和泊位交互页也有「星海交易所」。"))
    explain(L("地图入口"),L("在地图中右键已知的飞船或空间站，选择「星海交易所」。"))
    explain(L("1  入金"),L("「银行上市 → 资金划转」可手填金额或按比例划转。入金看游戏钱包，出金看可转出余额。"))
    explain(L("2  确认转账"),L("点「预览入金」，核对顶部金额后确认执行。资金从游戏钱包转入股票账户。"),shade.gold)
    explain(L("3  选股"),L("返回交易台，搜 ARG 或 XEN，选择正在交易的股票。点星号可加入自选。"))
    explain(L("4  买入"),L("右侧选「现货 → 买入 → 市价」，输入数量或点 10 股。提交后在顶部确认。"))
    explain(L("5  卖出"),L("在「持仓委托」选中这笔仓位，点「减仓」卖出部分，或点「平仓」全部卖出。"))
    explain(L("6  出金"),L("回到「资金划转」选择出金。平仓后的可取资金可转回游戏钱包。"))
    topic(L("行情设置"))
    if d then
      r=row(t,true)
      button(r,1,3,yes(d.red) and L("红涨绿跌") or L("绿涨红跌"),function() send("colors") end)
      text(r,4,4,L("上涨 +1.00%"),paint(1,d));text(r,8,5,L("下跌 -1.00%"),paint(-1,d))
    end
    if menu.live then
      r=row(t,true)
      text(r,1,9,L("开发版  /  在电脑上启动星海交易助手，再点顶部「网页交易」。"),shade.aqua)
      button(r,10,3,L("连接说明"),function() menu.webReturn=5;go(8) end)
    end
  elseif section==2 then
    topic(L("先看企业，再看走势"))
    explain(L("检索"),L("输入代码、公司、商品或已发现的总部，回车搜索。点现价或涨跌可排序。"))
    explain(L("公司资料"),L("图表下方查报价、新闻和资料，右下角管理持仓、委托和成交。左侧列表用 ↑ ↓ 切换标的。"))
    explain(L("富豪榜"),L("资金排行默认按净值从高到低。富豪榜只比交易员，入金能提高净值，盈利目标只看扣除资金进出后的损益。"))
    explain(L("价格依据"),L("工厂产能、船厂缺料、贸易、战损和控制区会影响估值。市场还会消化预期。"))
    explain(L("新闻"),L("相关消息按当前品种标出利好、利空或中性。颜色跟随涨跌设置。传闻可能被复核推翻。"))
    explain(L("图表"),L("切换分时或 K 线。鼠标指向图表，在上方读取时间、价格和开高低收。"))
    explain(L("持仓线"),L("绿色为持仓均价，橙色为强平价，金色为委托价。点持仓编号切换。"))
    explain(L("技术指标"),L("点 MA 或 MACD 切换指标。MACD 至少需要 26 个样本。"))
    explain(L("样本"),L("分时与 K 线共用 90 至 1800 分钟范围。长时段合并报价，均线和 MACD 跟随间隔。旧档逐步积累历史。"))
  elseif section==3 then
    topic(L("下单与管理仓位"))
    explain(L("现货"),L("普通卖出先进先出。每边收 0.05%，股票、指数和期货另计价差与深度成本。挂单按成交时重算。"))
    explain(L("数量"),L("输入数量后回车，或点 10、100、1,000。步长仅影响数量旁的加减按钮。"))
    explain(L("确认"),L("提交预览后，在顶部再次确认。报价更新会取消未确认的预览。"))
    explain(L("委托"),L("每个标的可挂一张限价或条件单。设置触发价和数量，从下个有效报价起检查。"))
    explain(L("成交"),L("挂单冻结资金或持股。普通现货限价买单可分批成交，触发时资金不足则撤单。"))
    explain(L("加减仓"),L("买入或开合约会新建仓位。「补仓」按市价合并原仓，保留原方向和杠杆并更新均价。"))
    explain(L("浮盈"),L("未平仓的利润随价格变动。收益率按仓位占用资金计算，平仓后计入现金。"))
    explain(L("旧版委托"),L("此前因个人上限暂停的委托不会自动成交。要恢复交易，请先撤单再重挂。"),shade.gold)
  elseif section==4 then
    topic(L("合约、保证金与风险"))
    explain(L("方向"),L("看涨选做多，看跌选做空。外汇每手 100 单位。期货只做合约。"))
    explain(L("交易员等级"),L("从 5 倍升至 1,000 倍。保证金加准备金至少占名义金额的 12.5%，反向单先抵仓。"))
    explain(L("强平"),L("亏损达初始保证金的 75% 加追加额时触发。准备金不延迟强平，穿仓会追扣股票现金。"),shade.alert)
    explain(L("止盈止损"),L("可按仓位开启 3% 止损和 5% 止盈，或设置指定价格自动平仓。跳价会影响结果。"))
    explain(L("手动追保"),L("只增加该笔抵押资金并改变强平价，不改变数量和均价。"))
    explain(L("自动追保"),L("默认关闭。剩余权益不超过基础保证金一半时尝试补足，使用股票账户扣除应还本息后的现金。"))
    explain(L("累计额度"),L("每笔可设自动追加上限，手动追加另计。减仓或重新打开开关都不会重置已用额度。"))
    explain(L("期货到期"),L("每两游戏小时按合约价现金结算。缺价顺延，不会自动续仓。"))
  elseif section==5 then
    topic(L("资金与信用"))
    explain(L("资金划转"),L("只有在游戏内确认入金或出金才会改变游戏钱包。借款、旧档赠金和浮盈不能直接提走。"))
    explain(L("借款"),L("填写金额，选择 2、4、8 或 10 个游戏小时。预览可查看整期利率、本息和到期时间。"))
    explain(L("到期扣款"),L("仅从股票账户可用现金扣款。逾期加收滞纳金、降低信用，并限制开仓和出金。"),shade.gold)
    explain(L("信用报告"),L("额度参考历史自有资金、合格交易和还款记录。结清欠款后信用逐步恢复。"))
    explain(L("成长"),L("净自有资金为正时按游戏分钟累计经验。资产、信用和实盘战绩影响速度，等级不会下降。"))
    explain(L("申购"),L("交易所开办前 45 分钟可申购，最多 200 股。第 60 分钟按每股 100 Cr 配售或退款。"))
    explain(L("玩家上市"),L("维持生产、偿清贷款、积累净值与信用。在「申购与上市」查看具体条件并申请发行。"))
  else
    topic(L("各交易所按游戏时间错峰开市"))
    if d and type(d.audit)=="table" then
      local a=d.audit
      explain(L("采样诊断"),L("累计采样 ")..group(a.samples)..L("    跳时 ")..group(a.gaps)..L("    最近间隔 ")..group(a.last)..L(" 秒    最长 ")..group(a.longest)..L(" 秒"))
    end
    explain(L("刷新"),L("每 60 个游戏秒采样。暂停时停表，SETA 下加快。每小时开市 45 分钟，休市 15 分钟。"))
    explain(L("开局"),L("集中补库按同期市场校正。单独调价、缺料、停工和战损仍会影响行情。"))
    explain(L("涨跌停"),L("个股每轮最多涨跌 3%，每段相对前收限 ±10%。涨停暂停追多，跌停暂停追空。"))
    explain(L("熔断"),L("派系股指较前收下跌 7% 时，本所股票与股指暂停最多 5 分钟。外汇、期货继续交易。"))
    explain(L("停复牌"),L("缺报价一小时撤单，持仓保留。确认全厂毁损才进入两小时重组期，期满仍无基地才按估算残值清算。"))
    explain(L("重组与转板"),L("重组期间恢复生产和报价需连续三分钟，清算后重新挂牌需三十分钟。星区换旗不转板，站主变化另行复核。"))
    local venues={}
    for _,region in ipairs(d and type(d.regions)=="table" and d.regions or {}) do
      if type(region)=="table" and (tonumber(region.count) or 0)>0 and type(region.code)=="string" then
        venues[#venues+1]=region
      end
    end
    if #venues==0 then line(t,L("暂无交易时段数据。其他说明可以正常查看。"),shade.soft) end
    local first,last=pager(t,"guidePage",#venues,6)
    for i=first,last do
      local region=venues[i]
      explain(region.code,(region.venue or "").."   ·   "..venueTime(region,d),yes(region.open) and shade.confirm or shade.gold)
    end
  end
  button(row(t,true),1,12,L("返回交易台"),function() go(1) end,true,shade.action)
end

-- X4's fixed-height table rows do not wrap long Encyclopaedia entries.
-- Break at English words or whole UTF-8 characters, never inside a codepoint.
local function loreLines(rows,body,col)
  local limit=menu.narrow and 96 or 144
  local current,units="",0
  local function flush()
    fact(rows,(current:gsub("%s+$","")),col)
    current,units="",0
  end
  local str=tostring(body or ""):gsub("[\r\n\t]+"," ")
  local i=1
  while i<=#str do
    local c=str:byte(i)
    local n=c<128 and 1 or c<224 and 2 or c<240 and 3 or 4
    if c>32 and c<128 then n=#(str:sub(i,i+limit-1):match("^[!-~]+") or " ") end
    local part=str:sub(i,i+n-1)
    local amount=c<128 and n or 2
    if units+amount>limit then flush() end
    if units>0 or c>32 then current=current..part;units=units+amount end
    i=i+n
  end
  flush()
end
-- Both silhouettes use the same census and the same maximum per axis.
-- A missing sample leaves a gap. Zero, including no territory, is a point.
local function comparisonPanel(t,d,h,options,left)
  local list=d.regions
  local right=menu.peer
  if not list[right] or left==right then
    local best=-1
    for i,v in ipairs(list) do
      local score=(v.macro or {}).wealth or 0
      if i~=left and yes(v.active) and score>best then right=i;best=score end
    end
    if best<0 then right=left==1 and 2 or 1 end
  end
  local function setPair(a,b)
    menu.country=a;menu.peer=b;menu.comparePage=1;menu.lorePage=1;rerender()
  end
  local r=row(t,true,shade.low)
  dropdown(r,1,5,L("左侧势力"),options,left,function(i)
    i=tonumber(i);setPair(i,i==right and left or right)
  end)
  button(r,6,2,L("交换左右"),function() setPair(right,left) end)
  dropdown(r,8,5,L("右侧势力"),options,right,function(i)
    i=tonumber(i);setPair(i==left and right or left,i)
  end)
  local cap={}
  for _,s in ipairs(d.items) do
    if s.kind==1 and s.region and (s.shares or 0)>0 and (s.price or 0)>0 and not yes(s.retired) and (s.id~=10 or d.minute>=60) then
      cap[s.region]=(cap[s.region] or 0)+1.0*s.shares*s.price
    end
  end
  local axes={
    L("主力舰现值"),L("控制星区"),L("在岗劳工"),L("开工模块"),L("船厂与码头"),
    L("商船与矿船"),L("站内储货估值"),L("上市市值"),L("设施估值"),L("综合国力估值")
  }
  local monetary={[1]=true,[7]=true,[8]=true,[9]=true,[10]=true}
  local raw,peak={},{}
  for i,v in ipairs(list) do
    local m=v.macro or {}
    local values={m.navy,v.land,m.workers,v.running,v.yards,v.tradeCount,m.goods,cap[i],m.fixed,m.wealth}
    raw[i]={}
    if yes(v.active) then
      for j=1,#axes do
        if type(values[j])=="number" and values[j]>=0 then
          raw[i][j]=values[j];peak[j]=max(peak[j] or 0,values[j])
        end
      end
    end
  end
  local function score(i,j)
    if raw[i][j] then return peak[j]>0 and math.sqrt(raw[i][j]/peak[j]) or 0 end
  end
  local function value(i,j)
    local n=raw[i][j]
    if not n then return L("—") end
    return monetary[j] and (group(floor(n/100)).." Cr") or group(n)
  end
  r=row(t,true,shade.panel)
  text(r,1,4,list[left].code.."    "..(list[left].official or list[left].title or ""),shade.aqua,"center")
  button(r,5,2,L("返回档案"),function() menu.compare=false;rerender() end)
  button(r,7,2,L("返回交易台"),function() menu.compare=false;go(1) end)
  text(r,9,4,list[right].code.."    "..(list[right].official or list[right].title or ""),shade.gold,"center")
  local step=Helper.scaleY(menu.th)+(Helper.borderSize or 2)
  local free=h-t:getFullHeight()
  local gh=floor(clamp(free-step*13.7,free*0.32,free*0.55))
  -- Native X4 accepts sorted x coordinates. Draw independent edges on
  -- one widget to avoid reverse segments and stay under 200 points.
  if not menu.simple then
    local graph=row(t)[1]:setColSpan(12):createGraph({height=gh,scaling=false,bgColor=shade.paper})
    local clear={r=0,g=0,b=0,a=0}
    local style={font=Helper.standardFont,fontsize=Helper.scaleFont(Helper.standardFont,menu.fs),color=clear}
    graph:setXAxis({startvalue=0,endvalue=100,granularity=100,offset=0,grid=true,gridcolor=clear,color=clear,unittext=""})
    graph:setYAxis({startvalue=0,endvalue=100,granularity=100,offset=0,grid=true,gridcolor=clear,color=clear,unittext=""})
    graph:setXAxisLabel(" ",style)
    local ry=45
    local rx=min(22,ry*max(1,gh-step*2.5)/max(1,t.properties.width-step*2))
    local function plot(i,cx,col)
      local function point(j,len)
        local angle=(j-1)*math.pi*2/#axes
        return {cx+rx*math.sin(angle)*len,50+ry*math.cos(angle)*len}
      end
      local function edge(a,b,c,tip,bold)
        if a[1]>b[1] then a,b=b,a end
        if abs(a[1]-b[1])+abs(a[2]-b[2])<0.0001 then return end
        local rec=graph:addDataRecord({linetype="normal",linewidth=bold and 4 or 2,linecolor=c,
          markertype="square",markersize=bold and 4 or 2,markercolor=c,mouseOverText=tip})
        rec:addData(a[1],a[2]);rec:addData(b[1],b[2])
      end
      for j,label in ipairs(axes) do
        local k=j%#axes+1
        local tip=list[i].code.."   "..label.."   "..value(i,j)
        edge(point(j,0),point(j,1),shade.grid,tip)
        for _,n in ipairs({0.5,1}) do edge(point(j,n),point(k,n),shade.grid,tip) end
      end
      for j,label in ipairs(axes) do
        local k=j%#axes+1
        local a,b=score(i,j),score(i,k)
        if a and b then edge(point(j,a),point(k,b),col,list[i].code.."   "..label.."   "..value(i,j).."    "..axes[k].."   "..value(i,k),true) end
      end
    end
    plot(left,25,shade.aqua);plot(right,75,shade.gold)
    graph:setYAxisLabel(" ",style)
  end
  line(t,L("从正上方顺时针读 1–10。外圈为全局最高值，半径按平方根缩放。缺数据留空，劳工仅统计空间站。"),shade.soft)
  line(t,L("差距达到领先方的 25% 且达到全局最高值的 10% 才标涨跌色。灰色为接近或样本不足。"),shade.soft)
  local count=clamp(floor((h-t:getFullHeight()-step*0.25)/step),1,#axes)
  if count<#axes then count=max(1,count-2) end
  local first,last=pager(t,"comparePage",#axes,count,false,true)
  for j=first,last do
    local a,b=raw[left][j],raw[right][j]
    local gap=a and b and abs(a-b) or 0
    local lead=gap>0 and gap>=0.25*max(a,b) and gap>=0.10*peak[j] and (a>b and 1 or -1) or 0
    r=row(t,false,j%2==1 and shade.low or shade.panel)
    text(r,1,4,value(left,j),paint(lead,d),"center")
    text(r,5,4,fmt("%02d   %s",j,axes[j]),lead==0 and shade.soft or shade.normal,"center")
    text(r,9,4,value(right,j),paint(-lead,d),"center")
  end
end
local function factionPanel(t,d,h)
  local list=d.regions or {}
  local id=clamp(menu.country or 1,1,max(1,#list))
  local area=list[id]
  if not area then line(t,L("等待势力资料。"),shade.gold);return end
  local options,assets,n={}, {},0
  for i,v in ipairs(list) do
    local title=v.official and v.official~="" and v.official or v.title
    options[#options+1]=option(i,v.code.."  "..(title or "").."   ·   "..((v.count or 0)>0 and (v.count..L(" 家")) or L("观察")))
  end
  if menu.compare and #list>1 then return comparisonPanel(t,d,h,options,id) end
  for _,s in ipairs(d.items) do
    if s.region==id and s.kind<=3 and not yes(s.retired) and not s.quoteCountry then
      if s.kind==1 then n=n+1 end
      assets[s.kind]=assets[s.kind] or s.id
      if s.id==d.selected then assets[s.kind]=s.id end
    end
  end
  local function country(i) menu.country=tonumber(i) or 1;menu.lorePage=1;rerender() end
  local r=row(t,true,shade.low)
  button(r,1,2,L("上一势力"),function() country(id-1) end,id>1)
  dropdown(r,3,6,L("选择势力"),options,id,country)
  button(r,9,2,L("下一势力"),function() country(id+1) end,id<#list)
  button(r,11,2,L("返回交易台"),function() go(1) end,true,shade.focus)
  r=row(t,true)
  for j=1,3 do
    local k=j
    local target=assets[k]
    local caption=k==1 and (L("本所股票 ")..n) or k==2 and L("查看本地指数") or L("查看本币 / Cr")
    button(r,1+(k-1)*3,3,caption,function()
      if not target or menu.data~=d then return end
      menu.group=k;menu.venue=id;menu.sector="";menu.only="all";menu.query="";menu.listpage=1
      choose(target)
    end,target~=nil,target and shade.focus or false)
  end
  button(r,10,3,L("国力对比"),function() menu.compare=true;menu.comparePage=1;rerender() end,#list>1,shade.action)
  local rows={}
  if not assets[1] then fact(rows,L("观察名单 · 暂无合格成分股，不生成虚构行情。"),shade.gold) end
  fact(rows,L("市场偏好 · 交易所模型"),shade.aqua,shade.low)
  local w=area.lens
  if w then
    loreLines(rows,w.note,shade.normal)
    fact(rows,fmt(L("军需与军力 %.2f×    通商 %.2f×    生产 %.2f×    补给 %.2f×    战时风险 %.2f×"),
      w.arms or 1,w.routes or 1,w.industry or 1,w.supply or 1,w.alarm or 1),shade.gold)
    loreLines(rows,L("1× 为基准，倍数只放大或减弱对应变化。实际涨跌还看行业、交付和战损，指数按成分股市值加权。"),shade.soft)
  else fact(rows,L("等待势力资料。"),shade.soft) end
  fact(rows,L("原版背景 · 游戏百科"),shade.aqua,shade.low)
  loreLines(rows,area.lore and area.lore~="" and area.lore or L("本局暂无百科介绍。"),shade.normal)
  fact(rows,L("本局经济与战况"),shade.aqua,shade.low)
  local m=area.macro or {}
  if m.budget then
    local foes={}
    for _,key in ipairs(m.enemies or {}) do if list[key] then foes[#foes+1]=list[key].code end end
    local partner=list[m.friend]
    local leader=d.items[m.leader]
    fact(rows,L("优势产业  ")..(m.core~="" and m.core or L("待采样"))..(leader and ("    "..leader.name) or "")..fmt(L("    市场情绪  %+.0f / 100"),100*(m.mood or 0)),shade.gold)
    fact(rows,L("敌对势力  ")..(#foes>0 and table.concat(foes," / ") or L("无"))..L("    参考市场  ")..(partner and (partner.code..(yes(area.positive) and L("（友好）") or L("（中立）"))) or L("无")),shade.normal)
    fact(rows,L("公共资金上限 ")..cash(m.budget).." Cr    "..(yes(m.real) and L("含真实账户权重") or L("按产能、舰队和库存估算"))..L("    临时额度 ")..cash(m.facility).." Cr",shade.aqua)
    fact(rows,L("已部署 ")..cash(m.held)..L(" Cr    现金 ")..cash(m.cash)..L(" Cr    其中央行储备 ")..cash(m.reserve).." Cr",shade.normal)
    if m.wealth then
    fact(rows,fmt(L("综合国力估值 %s Cr    设施 %s Cr    战略站点 %d    站内劳工 %s"),cash(m.wealth),cash(m.fixed),m.strongholds or 0,group(m.workers)),shade.aqua)
    fact(rows,fmt(L("大型船厂 %d    小型码头 %d    本期军舰交付 %d    商矿船交付 %d"),m.big or 0,m.small or 0,m.combatBuilt or 0,m.civilBuilt or 0),shade.normal)
    if m.arms and area.code~="XEN" and (m.budget or 0)>0 then
      fact(rows,fmt(L("预算分配    主权 22%%    平准 16%%    央行 32%%    国防 %.1f%%    保供 %.1f%%"),30*m.arms,30*(1-m.arms)),shade.soft)
    end
  end
  if m.goods then
      fact(rows,fmt(L("舰船样本 %d 艘    现值 %s Cr    船体参考 %s Cr    站内库存 %s Cr"),m.sample or 0,cash(m.fleet),cash(m.hulls),cash(m.goods)),shade.normal)
      fact(rows,fmt(L("有船体报价 %d 艘，缺价用现值。舰船按现值 65%%、船体 35%% 估算，再计入产能和库存。"),m.priced or 0),shade.soft)
    end
    local y=m.ships
    if y then fact(rows,fmt(L("交付窗口 %s  ·  S %s    M %s    L %s    XL %s    航线风险 %.0f/100"),stamp(y.start or 0),y.s or 0,y.m or 0,y.l or 0,y.xl or 0,100*(m.route or 0)),shade.aqua) end
  end
  sovereign(rows,area)
  local count=max(1,floor((h-t:getFullHeight()-menu.step*1.5)/(Helper.scaleY(menu.th)+(Helper.borderSize or 2))))
  local first,last=pager(t,"lorePage",#rows,count,false,true)
  for i=first,last do local v=rows[i];line(t,v.label,v.col,v.bg) end
end
-- Ten-minute disclosures, ranked locally. Browsing never sends a trading command.
local function boardPanel(t,d,h)
  local reports=d.league or {}
  if #reports==0 then line(t,L("等待首次披露。行情采样后会自动更新。"),shade.gold);return end
  local roles={[0]=L("我的账户"),L("主权基金"),L("平准基金"),L("央行储备"),L("专业交易员"),L("工厂合伙人"),L("货运船东"),L("矿业股东"),L("护航承包人"),L("军工专项"),L("战略保供"),L("创始股东")}
  local quotes={
    L("港口和厂房还在开工，我们就有耐心。"),
    L("跌得越急，越要给回程留燃料。"),
    L("保汇率也有预算，储备见底就得收手。"),
    L("隔着星门的报告，我先打个折。"),
    L("看开工灯，比听发布会管用。"),
    L("航线一封，满仓也是压舱石。"),
    L("缺矿我不怕，怕的是矿船回不来。"),
    L("战报喊大捷，我先看补舰速度。"),
    L("订单排到星门外，也得有船坞能交货。"),
    L("货架见底，先保电池和原料。"),
    L("董事会的掌声不算产能。")
  }
  local methods={[0]=L("按净值扣除累计净流入和募集资本。借款已计负债，浮盈亏计入净值。"),
    L("偏好本国优势产业，跟随产能和军力调整本金。"),
    L("指数急跌时逆向买入，复苏时退出。亏损会消耗干预能力。"),
    L("本币快速下跌时动用有限储备买入，回稳后收回流动性。"),
    L("比较估值与成交趋势，机会合适时跨境。境外经营信息滞后一期。"),
    L("关注开工和缺料。已识别的工程师优先研究任职工厂的产品。"),
    L("偏好能源和流通行业，商站封锁、航路遇袭会降低仓位。"),
    L("跟踪材料短缺和矿区风险。断供利好上游，矿船遇袭则削弱预期。"),
    L("关注军工、边境动员与实战损失。高战损可能抵消订单利好。"),
    L("优先配置军工与造船。军舰交付、战况和舰队结构决定预算。"),
    L("优先配置能源或原料。短缺提高保供优先级，航线受阻时减仓。"),
    L("从本国优势行业龙头起家。初始资产约为本国估值的 1/40，此后由交易和持仓盈亏决定。")}
  local categories={L("全部席位"),L("主权与平准"),L("央行"),L("专业"),L("实业资本"),L("本所")}
  local id=menu.rankRegion or (d.items[d.selected] and d.items[d.selected].region) or 1
  local current=menu.rankGroup or 0
  local sort=menu.metric or "nav"
  local rows={}
  local function accept(v)
    local k=v.role
    return current==0 or (current==1 and (k==1 or k==2 or k==9 or k==10)) or (current==2 and k==3) or (current==3 and (k==4 or k==11)) or
      (current==4 and k>=5 and k<=8) or (current==5 and v.home==id) or (current==6 and (privateSeat(k) or k==0))
  end
  local function title(v)
    if v.role==0 then return roles[0] end
    local code=d.regions[v.home] and d.regions[v.home].code or "?"
    return code.." · "..wire.alias(code,v)
  end
  local me,people=nil,{}
  for _,v in ipairs(reports) do
    if v.role~=nil then
      if accept(v) then rows[#rows+1]=v end
      if v.role==0 then me=v elseif privateSeat(v.role) then people[#people+1]=v end
    end
  end
  local function eligible(v)
    if v.role==0 and not yes(v.rated) and (v.nav or 0)<=0 then return false end
    if sort=="pct" then return yes(v.rated) end
    return true
  end
  -- Rank the entire category high to low before changing its display order.
  -- Ties share a rank. Inactive records stay at the bottom in either direction.
  table.sort(rows,function(a,b)
    if eligible(a)~=eligible(b) then return eligible(a) end
    local x,y=a[sort] or 0,b[sort] or 0
    if x==y then return seatKey(a)<seatKey(b) end
    return x>y
  end)
  local ranks,ranked={},0
  for i,v in ipairs(rows) do
    if eligible(v) then
      ranked=i
      ranks[v]=(i>1 and rows[i-1][sort]==v[sort]) and ranks[rows[i-1]] or i
    end
  end
  if menu.lowFirst then
    for i=1,floor(ranked/2) do rows[i],rows[ranked-i+1]=rows[ranked-i+1],rows[i] end
  end
  local pub=d.published or 0
  local r=row(t,true,shade.low)
  text(r,1,6,L("资金排行   ")..stamp(pub).."  ·  "..max(0,pub+10-d.minute)..L(" 分钟后披露  ·  ")..#rows..L(" 席"),shade.aqua)
  button(r,7,2,L("我的排名"),function()
    if current~=6 then menu.rankGroup=0 end
    menu.rankFocus=0;menu.rankLocate=true;rerender()
  end)
  button(r,9,2,menu.lowFirst and L("升序 ↑") or L("降序 ↓"),function() menu.lowFirst=not menu.lowFirst;menu.rankPage=1;menu.rankFocus=nil;rerender() end)
  button(r,11,2,L("返回交易台"),function() go(1) end)
  r=row(t,true)
  for i,title in ipairs(categories) do
    local j=i-1
    button(r,1+j*2,2,j==5 and d.regions[id] and d.regions[id].code or title,function()
      menu.rankGroup=j;menu.rankPage=1;menu.rankFocus=nil;rerender()
    end,j~=5 or d.regions[id]~=nil,j==current)
  end
  if me then
    local pos,nearest=1,nil
    for _,q in ipairs(people) do
      if q.nav>me.nav then
        pos=pos+1
        if not nearest or q.nav<nearest.nav then nearest=q end
      end
    end
    local funded=yes(me.rated) or me.nav>0
    local progress=funded and fmt(L("富豪榜 %d / %d"),pos,#people+1) or L("入金后参加富豪榜")
    local gap=nearest and fmt(L("超过 %s 还差 %s Cr"),title(nearest),cash(nearest.nav-me.nav+1)) or (#people>0 and L("已领跑富豪榜") or L("等待对手入榜"))
    r=row(t,true,shade.low)
    button(r,1,2,L("富豪榜"),function()
      menu.rankGroup=6;menu.rankFocus=0;menu.rankLocate=true;menu.metric="nav";menu.lowFirst=false;rerender()
    end,true,current==6)
    text(r,3,3,progress,shade.gold,"center")
    text(r,6,7,gap,shade.aqua)
    -- Net profit excludes transfers, borrowing and IPO proceeds. It remains a
    -- separate challenge even after a large deposit takes the top equity spot.
    local goalArea,largest
    for _,area in ipairs(d.regions) do
      local wealth=(area.macro or {}).wealth or 0
      if wealth>0 then
        if not largest or wealth>largest.macro.wealth then largest=area end
        if wealth>me.nav and (not goalArea or wealth<goalArea.macro.wealth) then goalArea=area end
      end
    end
    if largest then
      line(t,goalArea and fmt(L("国力挑战    追上 %s 还差 %s Cr    最强 %s 估值 %s Cr"),goalArea.code,cash(goalArea.macro.wealth-me.nav),largest.code,cash(largest.macro.wealth)) or L("已超过最大经济体估值"),shade.aqua)
    end
    local profit=me.net or 0
    local nextGoal
    for _,cr in ipairs({10000,50000,100000,500000,1000000,5000000,10000000,50000000,100000000,500000000,1000000000}) do
      if profit<cr*100.0 then nextGoal=cr;break end
    end
    local goal=nextGoal and fmt(L("下一目标 %s Cr　还差 %s Cr"),group(nextGoal),cash(nextGoal*100.0-profit)) or L("已达成十亿盈利目标")
    line(t,L("累计交易损益 ")..cash(profit,true).." Cr    "..goal..L("   ·   含浮盈亏，入金不计收益。"),shade.gold)
  end
  line(t,L("除本人外均为模拟账户。真实角色只提供岗位和技能参考。点击席位查看公开持仓，点击列名排序。"),shade.soft)
  r=row(t,true,shade.low)
  text(r,1,1,L("名次"),shade.soft,"center")
  text(r,2,3,L("交易员 / 机构"),shade.soft)
  for j,k in ipairs({"nav","size","float","pct"}) do
    local metric=k
    local label=({L("净值 Cr"),L("持仓规模 Cr"),L("浮盈亏 Cr"),L("累计收益率")})[j]
    button(r,3+2*j,2,label..(metric==sort and (menu.lowFirst and L(" ↑") or L(" ↓")) or ""),function()
      if menu.metric==metric then menu.lowFirst=not menu.lowFirst else menu.lowFirst=false end
      menu.metric=metric;menu.rankPage=1;menu.rankFocus=nil;rerender()
    end,true,metric==sort)
  end
  if #rows==0 then line(t,L("当前范围暂无披露。"),shade.gold);return end
  local step=Helper.scaleY(menu.th)+(Helper.borderSize or 2)
  local count=clamp(floor((h-t:getFullHeight()-menu.step*3.6-step*5.5)/menu.step),2,26)
  local index
  for n,v in ipairs(rows) do if seatKey(v)==menu.rankFocus then index=n;break end end
  if menu.rankLocate and index then menu.rankPage=ceil(index/count) end
  menu.rankLocate=nil
  local first,last=pager(t,"rankPage",#rows,count,false)
  if not index or index<first or index>last then index=first end
  for j=first,last do
    local q=rows[j]
    local key=seatKey(q)
    local col=q.role==0 and shade.gold or shade.normal
    r=row(t,true,j==index and shade.focus or (j%2==0 and shade.low or nil))
    text(r,1,1,ranks[q] and tostring(ranks[q]) or L("—"),col,"center")
    button(r,2,3,title(q),function() menu.rankFocus=key;rerender() end,true,j==index,title(q),col,"left")
    text(r,5,2,cash(q.nav),col,"right")
    text(r,7,2,cash(q.size),col,"right")
    text(r,9,2,cash(q.float,true),paint(q.float or 0,d),"right")
    text(r,11,2,yes(q.rated) and fmt("%+.2f%%",q.pct or 0) or L("—"),paint(q.pct or 0,d),"right")
  end
  local v=rows[index]
  local s=d.items[v.id]
  local profession=yes(v.patrol) and L("巡警") or roles[v.role] or L("—")
  if v.role==5 and yes(v.expert) and wire.operator(v) then profession=L("工厂工程师") end
  local who=v.role==0 and L("本人") or yes(v.expert) and wire.operator(v) and (L("角色映射 ")..(v.post or "")) or L("模拟席位")
  local level=v.role==0 and "" or ("  ·  "..profession.."  ·  "..who.."  ·  "..L("研判 ")..(v.skill or 0).."/100")
  r=row(t,true,shade.low)
  text(r,1,8,title(v)..level,shade.aqua)
  button(r,9,2,L("查看持仓标的"),function() if s and menu.data==d then choose(s.id) end end,s~=nil and (v.exposure or v.qty or 0)~=0,shade.focus)
  button(r,11,2,L("势力资料"),function() menu.country=v.home;menu.lorePage=1;menu.compare=false;go(10) end,v.home>0)
  local asset=s and (v.exposure or v.qty or 0)~=0 and (s.code.."  "..s.name.."  × "..group(v.exposure or v.qty)..(v.exposure and s.kind==1 and (L("   登记实股 ")..group(v.qty)) or "")) or L("空仓")
  local delta=v.role==0 and "" or (L("    本轮净买入 ")..fmt("%+d",v.move or 0))
  line(t,L("最大持仓  ")..asset..delta..L("    累计损益 ")..cash(v.net,true)..L(" Cr    可用 ")..cash(v.cash).." Cr",shade.normal)
  local cue=v.role==0 and (L("最大持仓按名义金额，负数为做空。收益率以历史净投入峰值为分母。无本金时不排名。")) or
    ((yes(v.late) and L("境外 · 上期披露") or L("本地 · 本期观测")).."    "..fmt(L("情绪 %+.0f    判断 %+.0f    本期回报变化 %+.2f 个百分点"),100*(v.tone or 0),100*(v.reading or 0),v.delta or 0))
  if privateSeat(v.role) then
    cue=cue..fmt(L("    情绪调仓 %+.1f"),100*(v.mood or 0))
  elseif v.role>0 then
    cue=cue..L("    授权资金 ")..cash(v.budget).." Cr"
  end
  line(t,cue,shade.gold)
  local employer=d.items[v.employer]
  if employer then
    r=row(t,true,shade.low)
    text(r,1,10,L("关联企业  ")..employer.code.."  "..employer.name.."    "..(employer.hq or "").."    "..(yes(v.inside) and L("本企开工核验 · 降低传闻权重") or ""),shade.aqua)
    button(r,11,2,L("企业资料"),function()
      if menu.data==d then menu.research=3;menu.profilePage=1;choose(employer.id) end
    end)
  end
  line(t,methods[v.role] or "",shade.soft)
  if quotes[v.role] then line(t,L("模拟发言  ")..quotes[v.role],shade.aqua) end
end
-- All X4 top-level menus share this list. Check it again on redraw in case
-- another extension rebuilt it. Never drop or reorder another extension's tab.
local function attachTab()
  local list=Helper.topLevelMenus
  if type(list)~="table" then return end
  local slot=#list+1
  for i,entry in ipairs(list) do
    if entry.id=="x4m_exchange" or entry.menu==menu.name then return entry.id end
    if entry.id=="map" then slot=i+1 end
  end
  table.insert(list,slot,{id="x4m_exchange",name=L("星海交易所"),icon="pi_statistics",shortcut="",
    menu=menu.name,param={0,0},helpOverlayID="x4m_exchange_top",helpOverlayText=L("查看行情、交易和持仓")})
  return "x4m_exchange"
end

local function deskFrame()
  -- The native bar centres itself in screen coordinates. Keep its frame at
  -- (0,0) and apply the desk margins only to our own tables.
  local function create()
    return Helper.createFrameHandle(menu,{layer=5,width=Helper.viewWidth,height=Helper.viewHeight,
      x=0,y=0,startAnimation=false,standardButtons={close=false,back=false,minimize=false}})
  end
  local frame=create()
  menu.topLevelID=nil
  if not menu.barFailed and type(Helper.createTopLevelTab)=="function" then
    local id=attachTab()
    if id then
      -- As in PlayerInfoMenu, switching tabs replaces the current screen.
      -- X4 handles the permitted destinations and calls cleanup on leaving.
      local ok,bottom=pcall(Helper.createTopLevelTab,menu,id,frame,"",nil,true)
      if ok and type(bottom)=="number" then
        if bottom>0 then menu.topLevelID=id end
        return frame,bottom
      end
      -- A failed UI hook may have added half a table. Discard that frame
      -- and keep trading accessible until the next time the desk is opened.
      menu.barFailed=true
      DebugError("X4M|TOP| "..tostring(bottom))
      frame=create()
    end
  end
  return frame,0
end

local function render()
  menu.probe=nil;menu.quoteNav=nil
  Helper.clearDataForRefresh(menu)
  local frame,navBottom=deskFrame()
  menu.frame=frame
  local w=floor(Helper.viewWidth*0.968)
  local h=floor(Helper.viewHeight*0.946)
  local pad=max(3,Helper.frameBorder or 3)
  local gap=max(5,2*pad)
  local rowGap=navBottom>0 and min(gap,max(5,Helper.scaleY(8))) or gap
  local leftEdge=floor((Helper.viewWidth-w)/2)
  local margin=floor((Helper.viewHeight-h)/2)
  local topEdge=max(margin,navBottom+rowGap-pad)
  h=h-(topEdge-margin)
  local logical=Helper.scaleY(100)/100
  menu.narrow=w/logical<1460
  menu.fs=Helper.standardFontSize or 9
  menu.bh=clamp(floor(h/logical/34),18,Helper.standardButtonHeight or 25)
  menu.th=max(Helper.standardTextHeight or 16,menu.bh-3)
  menu.step=Helper.scaleY(menu.bh)+(Helper.borderSize or 2)
  local function pane(index,x,y,width,height,bg,scroll)
    return frame:addTable(12,{tabOrder=index,width=width,x=x+leftEdge,y=y+topEdge,maxVisibleHeight=height,backgroundID="solid",
      backgroundColor=bg or shade.paper,reserveScrollBar=scroll~=false})
  end
  local d=menu.data
  local full=w-2*pad
  menu.locked=false
  local head=pane(1,pad,pad,full,h-2*pad,shade.panel,false)
  if menu.drawFailure then d=nil end
  header(head,d)
  if menu.page==5 and not menu.drawFailure then
    help(head,d)
  elseif not d or not d.items or not d.items[d.selected] then
    line(head,menu.drawFailure or menu.waitMessage or L("正在连接星海交易所。首次采样后会自动读取行情。"),shade.gold)
    button(row(head,true),1,4,L("重新读取行情"),function()
      menu.drawFailure=nil;menu.waitMessage=nil;menu.simple=false
      send("open")
    end)
  else
    local y=pad+head:getFullHeight()+rowGap
    local space=h-y-pad
    menu.locked=pending(d) and true or false
    local s=d.items[d.selected]
    if menu.page==1 then
      local left=floor(full*(menu.narrow and 0.273 or 0.255))
      local right=floor(full*(menu.narrow and 0.295 or 0.268))
      local middle=full-left-right-2*gap
      local midX=pad+left+gap
      if menu.locked then menu.chartWide=false end
      local chartH=min(space-floor(5*menu.step)-rowGap,floor(space*0.55)+menu.step)
      local a=pane(2,pad,y,left,space)
      leftPanel(a,d,space)
      if menu.chartWide then
        chartPanel(pane(3,midX,y,full-left-gap,space,shade.panel),s,d,space)
      else
      local b=pane(3,midX,y,middle,chartH,shade.panel)
      local rightX=pad+full-right
      -- Reserve the ledger before measuring the order ticket. Extra controls
      -- scroll inside the ticket instead of pushing the ledger off screen.
      local ledgerMin=min(ceil((menu.narrow and 6.2 or 8.2)*menu.step),floor(space*0.34))
      local ticketH=space-rowGap-ledgerMin
      local c=pane(4,rightX,y,right,ticketH)
      chartPanel(b,s,d,chartH)
      ticketPanel(c,s,d)
      local underY=y+min(b:getFullHeight(),chartH)+rowGap
      local underH=h-pad-underY
      local offset=min(ticketH,c:getFullHeight())+rowGap
      local lower=pane(5,rightX,y+offset,right,space-offset,shade.panel)
      lowerPanel(lower,d,space-offset,true)
      local research=pane(6,midX,underY,middle,underH)
      researchPanel(research,s,d,underH)
      end
    else
      local t=pane(2,pad,y,full,space)
      if menu.page==2 then lowerPanel(t,d,space,false)
      elseif menu.page==3 then news(t,d,space)
      elseif menu.page==4 then bank(t,d)
      elseif menu.page==6 then placePanel(t,d,s,space)
      elseif menu.page==7 then company(t,s,d,space,true)
      elseif menu.page==8 and menu.live then webPage(t)
      elseif menu.page==9 then relatedPage(t,s,d,space)
      elseif menu.page==10 then factionPanel(t,d,space)
      elseif menu.page==11 then boardPanel(t,d,space)
      end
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
      menu.waitMessage=L("尚未收到行情。请确认游戏时间正在推进，然后重新读取行情。")
      menu.dirty=true
    end
    send("open")
  end
  if menu.dirty and not menu.editing then
    menu.dirty=false
    local ok,err=pcall(render)
    if not ok then
      if not menu.simple and menu.page==10 and menu.compare then
        menu.simple=true
        menu.feedback=L("国力图不可用，保留对比表。")
        menu.dirty=true
      elseif not menu.plainNews and (menu.page==3 or menu.page==9 or (menu.page==1 and menu.research==2)) then
        menu.plainNews=true
        menu.feedback=L("快讯已切换为纯文本。重新点击新闻可重试跳转按钮。")
        menu.dirty=true
      elseif not menu.simple then
        menu.simple=true
        menu.feedback=L("当前图表不可用，显示最近的开高低收。")
        menu.dirty=true
      elseif not menu.drawFailure then
        menu.drawFailure=L("行情页面绘制失败。请重新读取行情，或切换其他页面。")
        menu.dirty=true
      end
      DebugError("X4M|DRAW| "..tostring(err))
    end
  elseif menu.frame and menu.frame.update then
    pollChart()
    menu.frame:update()
  end
end
-- X4 9.00 passes source="user" and nil input for native up/down navigation.
-- Mouse clicks have their own handlers (especially the watchlist star).
function menu.onRowChanged(index,data,uitable,modified,input,source)
  local nav,d=menu.quoteNav,menu.data
  if not nav or not d or not menu.active or menu.page~=1 or not menu.tables or uitable~=menu.tables[2]
      or menu.editing or menu.locked or pending(d) or menu.reviewSent or menu.wanted or menu.dirty
      or modified or source~="user" or (input~=nil and input~="keyboard") then return end
  local id=type(data)=="table" and data.quote
  -- At page edges the next selectable row is the pager or heading.
  if index==nav.below then id=nav.next elseif index==nav.above then id=nav.prev end
  if id and d.items[id] and id~=d.selected then
    menu.focusQuotes=true
    choose(id)
  end
end
function menu.onTabScroll(direction)
  if not menu.active or not menu.topLevelID or menu.editing then return end
  if direction=="left" or direction=="right" then
    Helper.scrollTopLevel(menu,menu.topLevelID,direction=="left" and -1 or 1)
  end
end
function menu.onShowMenu()
  menu.active=true;menu.data=nil;menu.dirty=true;menu.page=1;menu.simple=false
  menu.barFailed=nil
  -- One binding per opening. Helper.clearMenu removes it on close or transfer.
  if Helper.setTabScrollCallback and Helper.scrollTopLevel then
    Helper.setTabScrollCallback(menu,menu.onTabScroll)
  end
  menu.drawFailure=nil;menu.waitMessage=nil;menu.retryAt=gameTime()+3;menu.retries=0
  menu.locked=false;menu.editing=nil;menu.wanted=nil;menu.feedback=nil
  menu.reviewSent=false;menu.draft=nil;menu.locate=true;menu.focusQuotes=true
  clearScreen()
  menu.subpage=1;menu.feedpage=1;menu.pospage=1;menu.orderpage=1;menu.fillpage=1
  menu.panel=1;menu.research=1;menu.ledger=1;menu.channel=0;menu.ipo=10;menu.plainNews=false
  menu.allFeed=false;menu.relationScope=0;menu.newsReturn=1
  menu.banking=1;menu.transferPage=1;menu.creditPage=1
  menu.profilePage=1;menu.detailPage=1;menu.placeReturn=1
  menu.webReturn=1
  menu.wire={raw="",amount=0,op="deposit"}
  menu.loan={raw="20000",amount=2000000,term=2}
  menu.range=1;menu.period=3;menu.chartWide=false
  if menu.ma==nil then menu.ma=true end
  update()
  send("open")
end
function menu.onUpdate() update() end
function menu.viewCreated(_,...)
  menu.tables={...}
  menu.topLevelTable=menu.topLevelID and table.remove(menu.tables,1) or nil
end
function menu.cleanup()
  if menu.active then send("leave") end
  if menu.live and menu.live.active then menu.live.refresh=true end
  menu.topLevelID=nil;menu.topLevelTable=nil;menu.quoteNav=nil;menu.focusQuotes=nil
  menu.probe=nil;menu.playerEntity=nil
  menu.active=false;menu.editing=nil;menu.frame=nil;menu.data=nil;menu.draft=nil;menu.wanted=nil;menu.tables=nil
end
function menu.onCloseElement(why)
  menu.cleanup()
  Helper.closeMenu(menu,why or "close")
end
-- Native blackboard keys are normally stripped of their MD $ prefix. Accept either form.
local function normalize(x,translate)
  if type(x)~="table" then
    if translate and type(x)=="string" then return locale.display(x) end
    return x
  end
  local out={}
  for k,v in pairs(x) do
    if type(k)=="string" and k:sub(1,1)=="$" then k=k:sub(2) end
    out[k]=normalize(v,translate and k~="official" and k~="lore" and k~="survey" and k~="mapcode" and k~="operator" and k~="post")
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
local function packetValues(raw,inGame)
  local d=normalize(raw,inGame and locale~=nil)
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
  local ok,packet,owner=pcall(function()
    local id=entity
    if type(id)=="string" or type(id)=="cdata" then id=ConvertStringToLuaID(tostring(id)) end
    local data=packetValues(GetNPCBlackboard(id,"$X4M_Exchange_Snapshot"),true)
        if data and data.survey then sectorStats(id,data.survey) end
    return data,id
  end)
  if not ok or not packet or not packet.items[packet.selected] or not packet.items[packet.selected].kind then
    menu.waitMessage=L("行情数据不完整，请重新读取行情。")
    menu.feedback=menu.waitMessage
    rerender()
    DebugError("X4M|DATA| "..(ok and "exchange snapshot not available" or tostring(packet)))
    return
  end
  if menu.data and packet.rev<menu.data.rev then return end
  menu.playerEntity=owner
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
      if not pending(before) then menu.feedback=L("所选仓位已结算，请核对持仓和成交记录。") end
    end
  end
  rerender()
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
      r[2]:setColSpan(t.numcolumns-2):createButton({bgColor=shade.action,mouseOverText=L("打开交易台、持仓与星海新闻")}):setText(L("星海交易所"),{halign="center",color=shade.normal})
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
        text=L("星海交易所"), active=true, mouseOverText=L("股票、指数、外汇、期货与企业新闻"),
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
  menu.liveHooks={normalize=packetValues,cleanNews=cleanNews,channels=channels,gameTime=gameTime,seta=setaActive,touch=touch,pending=pending}
  table.insert(Menus,menu)
  Helper.registerMenu(menu)
  RegisterEvent("X4M_Snapshot",onPacket)
  attachNavigation()
  if Helper.addDelayedOneTimeCallbackOnUpdate then Helper.addDelayedOneTimeCallbackOnUpdate(attachNavigation,false,0) end
  attach()
end

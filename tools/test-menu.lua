-- Test the real Lua file with an offline MD packet. No Egosoft engine functions run.
local packet = dofile("local/lua/first-quote.lua")
local ui,signal,component,entry,request
local buttons,labels,records,points,frames={}, {}, 0, 0, 0
local parent={name="InteractMenu",data={convertedComponent=777}}
parent.prepareActions=function() return true end
parent.insertInteractionContent=function(section,item) assert(section=="main");entry=item end
parent.onCloseElement=function() component=nil end
Menus={parent}
Helper={viewWidth=1640,viewHeight=940,frameBorder=3,standardFont="standard",
  topLevelMenus={{id="docked"},{id="map"},{id="other_addon"},{id="help"}}}
local seta,mx,my,selection,graphCount=false,nil,nil,nil,0
function GetPlayerActivity() return seta and "seta" or "" end
function GetLocalMousePosition() return mx,my end
function SelectGraphDataPoint(id,r,j,on)
  local graph=ui.probe.graph
  assert(id==graph.id and graph.series[r].data[j],"bad crosshair index")
  selection=on and graph.series[r].data[j] or nil
end
function Helper.getMenu(name) for _,m in ipairs(Menus) do if m.name==name then return m end end end
function Helper.registerMenu(m) ui=m end
local edits,drop,slider,current,clock,scale,broken={}, {},nil,nil,1000,1,false
Helper.standardFontSize=9;Helper.standardFontBold="bold";Helper.borderSize=2
Helper.standardButtonHeight=25;Helper.standardTextHeight=16
function GetCurTime() return clock end
function Helper.clearDataForRefresh(m)
  assert(m==ui);buttons={};labels={};records=0;points=0;graphCount=0;edits={};drop={};slider=nil
end
function Helper.scaleY(n,enabled) return enabled==false and n or math.floor(n*scale+0.5) end
Helper.scaleX=Helper.scaleY
-- The native helper test constructs the real controls. Reserve the same
-- screen space here so chart probes and localized layouts exercise the offset.
function Helper.createTopLevelTab(m,id,f,override,locked,noreturn)
  assert(m==ui and id=="x4m_exchange" and override=="" and not locked and noreturn)
  assert(f.properties.x==0 and f.properties.y==0)
  f.navLabel=Helper.topLevelMenus[3].name
  f.navBottom=Helper.scaleY(86)+Helper.borderSize
  return f.navBottom,Helper.scaleX(568)
end
function Helper.scaleFont(_,n) return Helper.scaleY(n) end
function Helper.closeMenu(m,reason) assert(m==ui and reason=="close") end
function RegisterEvent(name,fn) assert(name=="X4M_Snapshot");signal=fn end
function GetNPCBlackboard(id,name) assert(id==404 and name=="$X4M_Exchange_Snapshot");return packet end
function AddUITriggeredEvent(name,control,payload) assert(name=="X4M_Desk" and control=="action");request=payload end
function DebugError(msg) error(msg) end
function IsComponentClass(id,cl) return id==777 and component==cl end
function OpenMenu(name) assert(name==ui.name);ui.onShowMenu() end
-- X4's renderer takes RGB bytes but validates alpha as a percentage. A single
-- out-of-range button invalidates the whole table, even before the first quote.
local function checkColors(opts)
  for key,c in pairs(opts or {}) do
    if type(c)=="table" and (c.r~=nil or c.g~=nil or c.b~=nil or c.a~=nil) then
      for _,k in ipairs({"r","g","b","a"}) do
        assert(type(c[k])=="number" and c[k]>=0 and c[k]<=(k=="a" and 100 or 255),
          "X4 color out of bounds: "..key.."."..k.."="..tostring(c[k]))
      end
    end
  end
end
local function cell()
  local c={handlers={}}
  function c:setColSpan(size)
    assert(self.index+size-1<=12 and size>0)
    for n=self.index,self.index+size-1 do assert(not self.row[n].used);self.row[n].used=true end
    self.span=size
    return self
  end
  function c:init(kind,opts)
    checkColors(opts)
    assert(opts.height>0 and self.span)
    self.height=Helper.scaleY(opts.height,opts.scaling)
    self.row.height=math.max(self.row.height,self.height)
    self.opts=opts;self.kind=kind;self.active=opts.active~=false
    return self
  end
  function c:createText(value,opts)
    self:init("text",opts)
    if type(value)=="function" then self.dynamic=value;value=value(self) end
    assert(type(value)=="string")
    labels[#labels+1]=value;self.label=value
    return self
  end
  function c:createButton(opts) return self:init("button",opts) end
  function c:createEditBox(opts)
    edits[opts.description]=self
    return self:init("edit",opts)
  end
  function c:createDropDown(list,opts)
    local found=false
    for _,item in ipairs(list) do
      assert(type(item.id)=="string" and type(item.text)=="string" and item.icon=="")
      if item.id==opts.startOption then self.label=item.text;found=true end
    end
    assert(found,opts.mouseOverText)
    self.options=list
    drop[opts.mouseOverText]=self
    return self:init("dropdown",opts)
  end
  function c:setTextProperties(opts) checkColors(opts);return self end
  function c:createSliderCell(opts)
    assert(opts.min==2 and opts.max==100 and opts.start>=2 and opts.start<=100 and opts.step==1)
    self.label=opts.start.."×";slider=self
    return self:init("slider",opts)
  end
  function c:setText(label,opts)
    checkColors(opts);assert(type(label)=="string")
    if brokenNews and label=="00:23  风险" then error("mock-unsupported-story") end
    self.label=label;self.style=opts
    if self.kind=="button" then
      buttons[label]=self;buttons[self.row.panel.."/"..label]=self
    end
    return self
  end
  function c:createGraph(opts)
    if broken then error("mock-unsupported-graph") end
    graphCount=graphCount+1
    assert(graphCount==1,"one native graph per view")
    self.id=frames+1
    self.series={}
    return self:init("graph",opts)
  end
  function c:getWidth() return self.row.parent.opts.width end
  function c:setXAxisLabel(caption,opts)
    checkColors(opts);assert(#caption>0 and opts.fontsize>0)
    self.xTitle=caption
  end
  function c:setYAxisLabel(caption,opts)
    checkColors(opts);assert(#caption>0 and opts.fontsize>0)
    self.yTitle=caption
    local function ticks(a) return 1+math.floor((a.endvalue-a.startvalue-a.offset)/a.granularity) end
    assert(ticks(self.xAxis)+ticks(self.yAxis)<=40 and self.xTitle and points<=200)
  end
  function c:addDataRecord(opts)
    assert(opts.markersize>=2 and #opts.mouseOverText>0)
    checkColors(opts);assert(opts.linewidth>=2 and opts.linewidth%2==0)
    records=records+1
    local rec={opts=opts,data={}}
    self.series[#self.series+1]=rec
    function rec:addData(x,y)
      assert(type(x)=="number" and type(y)=="number" and y==y)
      assert(#self.data==0 or self.data[#self.data].x<=x)
      self.data[#self.data+1]={x=x,y=y};points=points+1
      return self
    end
    return rec
  end
  function c:setXAxis(opts)
    checkColors(opts);assert(opts.startvalue<opts.endvalue and opts.granularity>0)
    self.xAxis=opts
  end
  function c:setYAxis(opts)
    checkColors(opts);assert(opts.startvalue<opts.endvalue and opts.granularity>0)
    self.yAxis=opts
    for _,rec in ipairs(self.series) do
      assert(#rec.data>=2)
      for _,v in ipairs(rec.data) do
        assert(v.y>=opts.startvalue and v.y<=opts.endvalue)
        assert(v.x>=self.xAxis.startvalue and v.x<=self.xAxis.endvalue)
      end
    end
  end
  return c
end
local function visible(t) return math.min(t.opts.maxVisibleHeight,t:getFullHeight()) end
function Helper.createFrameHandle(m,opts)
  assert(m==ui and opts.layer==5 and opts.x+opts.width<=Helper.viewWidth and opts.y+opts.height<=Helper.viewHeight)
  local f={panels={},opts=opts,properties=opts}
  function f:addTable(n,params)
    checkColors(params);assert(n==12)
    assert(params.width>0 and params.maxVisibleHeight>0 and params.x>=0 and params.y>=0)
    assert(params.x+params.width<=opts.width and params.y+params.maxVisibleHeight<=opts.height)
    assert(not self.panels[params.tabOrder])
    local t={opts=params,properties=params,rows={}}
    function t:setSelectedRow(i) self.selectedrow=i end
    function t:setSelectedCol(i) self.selectedcol=i end
    function t:addRow(data,props)
      checkColors(props)
      local r={rowdata=data,index=#self.rows+1,height=0,panel=params.tabOrder,parent=self,opts=props}
      for j=1,n do r[j]=cell();r[j].row=r;r[j].index=j end
      self.rows[#self.rows+1]=r
      return r
    end
    function t:getFullHeight()
      local height=0
      for i,r in ipairs(self.rows) do height=height+r.height+(i==1 and 0 or Helper.borderSize) end
      return height
    end
    self.panels[params.tabOrder]=t
    return t
  end
  function f:display()
    for i,t in ipairs(self.panels) do
      local a=t.opts
      assert(a.y>(self.navBottom or 0),"pane overlaps native navigation")
      for j=1,i-1 do
        local other=self.panels[j];local b=other.opts
        assert(a.x+a.width<=b.x or b.x+b.width<=a.x or a.y+visible(t)<=b.y or b.y+visible(other)<=a.y,"overlap "..i.." "..j)
      end
    end
    frames=frames+1;current=self
    if self.navBottom then ui.viewCreated(5,"nav",table.unpack(self.panels)) else ui.viewCreated(5,table.unpack(self.panels)) end
  end
  function f:update()
    for _,t in ipairs(self.panels) do
      for _,r in ipairs(t.rows) do
        for _,c in ipairs(r) do if c.dynamic then
          c.label=c.dynamic(c)
          if r.panel==1 then self.time=c.label end
        end end
      end
    end
  end
  return f
end
local function click(name,expected)
  local c=assert(buttons[name],"Missing button "..name)
  assert(c.active,"Disabled button "..name)
  request=nil;c.handlers.onClick();ui.onUpdate()
  if expected then assert(request and request.cmd==expected,name.." command mismatch") end
end
local function change(name,value)
  local c=assert(edits[name],"Missing edit "..name)
  c.handlers.onEditBoxActivated(0)
  c.handlers.onEditBoxDeactivated(0,value,true)
  ui.onUpdate()
end
local function selectOption(key,val)
  local c=assert(drop[key],"Missing dropdown "..key)
  assert(c.active)
  c.handlers.onDropDownActivated(0)
  c.handlers.onDropDownConfirmed(0,tostring(val));c.handlers.onDropDownDeactivated(0)
  ui.onUpdate()
end
local function has(str)
  return table.concat(labels,"\n"):find(str,1,true)
end
local function show()
  signal("X4M_Snapshot",404);ui.onUpdate()
end
local function loadPacket(name)
  packet=dofile("local/lua/"..name..".lua")
  if ui.data then packet["$rev"]=math.max(packet["$rev"],ui.data.rev+1) end
  show()
end
local function resize(x,y,zoom)
  Helper.viewWidth=x;Helper.viewHeight=y;scale=zoom or 1;ui.dirty=true;ui.onUpdate()
end
-- Optional plain layout trace for local inspection. It uses the real render calls,
-- not the game renderer. A trace is never packaged in the extension.
local function trace(name)
  if not arg or arg[1]~="--trace" then return end
  local function rgb(c) return c and string.format("#%02x%02x%02x",c.r,c.g,c.b) or "-" end
  local function put(...)
    local fields={...}
    for j,v in ipairs(fields) do fields[j]=tostring(v) end
    print(table.concat(fields,"\t"))
  end
  put("FRAME",name,Helper.viewWidth,Helper.viewHeight,scale)
  for i,t in ipairs(current.panels) do
    local a=t.opts
    local x=current.opts.x+a.x;local y=current.opts.y+a.y
    local width=a.width-((a.reserveScrollBar and visible(t)<t:getFullHeight()) and 14 or 0)
    put("PANE",i,x,y,width,visible(t),rgb(a.backgroundColor))
    for _,r in ipairs(t.rows) do
      for j,c in ipairs(r) do
        if c.kind then
          local style=c.style or c.opts
          local box=c.opts
          local label=(c.label=="" and c.opts.defaultText) or c.label or ""
          put("ITEM",c.kind,math.floor(x+(j-1)*width/12),y,math.floor(c.span*width/12)-1,r.height,
            rgb(style.color),rgb(box.bgColor or r.opts.bgColor),style.halign or "left",label,c.active and 1 or 0)
          if c.kind=="graph" then
            for _,rec in ipairs(c.series) do
              local numbers={}
              for _,v in ipairs(rec.data) do
                numbers[#numbers+1]=string.format("%.5f,%.5f",v.x/c.xAxis.endvalue,(v.y-c.yAxis.startvalue)/(c.yAxis.endvalue-c.yAxis.startvalue))
              end
              put("RECORD",rgb(rec.opts.linecolor),rec.opts.linewidth,table.concat(numbers," "))
            end
          end
        end
      end
      y=y+r.height+Helper.borderSize
    end
  end
end
dofile("extension/x4m_exchange/ui/market.lua")
assert(ui and signal)
local tabs=Helper.topLevelMenus
assert(#tabs==5 and tabs[2].id=="map" and tabs[3].menu==ui.name and tabs[4].id=="other_addon")
assert(tabs[3].name=="星海交易所" and tabs[3].shortcut=="" and tabs[3].icon=="pi_statistics")
assert(tabs[3].needsdock==nil and tabs[3].param[2]==0)
dofile("extension/x4m_exchange/ui/market.lua")
assert(#tabs==5 and #Menus==2)
local function hover(i,kind,traceName)
  local p=assert(ui.probe)
  local before=frames
  assert(p.graph.yTitle:find(kind,1,true) and p.top<p.bottom and p.left<p.right)
  assert(p.left>p.x and p.right<Helper.viewWidth and p.top>0 and p.bottom<Helper.viewHeight)
  local function read(j)
    local rows=current.panels[3].rows
    local c=rows[#rows+j-6][1]
    return c.dynamic(c)
  end
  local prev=read(4)
  mx=p.left+(p.right-p.left)*(p.bars[i].t-p.start)/(p.finish-p.start)-Helper.viewWidth/2
  my=Helper.viewHeight/2-p.top-1
  selection=nil;request=nil;ui.onUpdate()
  assert(p.index==i and selection and not request and frames==before)
  assert(read(4):find(ui.kline and "开 " or "报价 ",1,true))
  assert(read(4):find(string.format("%02d:%02d",math.floor(p.bars[i].t/60),p.bars[i].t%60),1,true))
  assert(read(5):find(ui.macd and "DIF " or ("第 "..i.." /"),1,true),read(5))
  if traceName then trace(traceName) end
  mx,my=nil,nil;ui.onUpdate()
  assert(read(4)==prev and not selection and not p.index and frames==before and not request)
end
component="asteroid";parent.prepareActions();assert(entry==nil)
component="station";parent.prepareActions();assert(entry and entry.active)
entry.script();assert(request.cmd=="open")
assert(frames==1 and buttons["重新读取行情"])
show()
assert(frames==2 and #current.panels==6 and ui.data.minute==0 and #ui.data.items[1].bars==1)
assert(buttons["买入现货 · 开新仓"] and records==0 and has("首笔报价"))
-- Reproduce both errors recorded by X4 9.00 with 1.12. A null price or
-- missing first close used to leave only the initial connection banner.
do
  local first=packet["$items"][1]
  local other=packet["$items"][2]
  local mark=first["$price"]
  first["$price"]=nil
  other["$delta"]=nil
  first["$tape"][1]["$c"]=nil
  first["$bars"][1]["$h"]=nil
  first["$periods"][1]["$history"][1]["$c"]=nil
  ui.sort=1;request=nil;show()
  local missing=ui.data.items[1]
  assert(missing.unpriced and not missing.valid and not missing.open and has("待报价"))
  assert(#missing.tape==0 and #missing.bars==0 and #missing.periods[1].history==0)
  assert(#current.panels==6 and not ui.simple and not buttons["买入现货 · 开新仓"])
  assert(ui.data.items[2].price>0 and ui.data.items[2].delta==0 and not request)
  click("K 线");click("MACD");click("分时");click("星海新闻");click("交易台")
  ui.sort=2;first["$price"]=mark;other["$price"]=0/0;show()
  assert(ui.data.items[2].unpriced and not ui.data.items[1].unpriced and not ui.simple)
  assert(#current.panels==6 and buttons["买入现货 · 开新仓"])
  ui.sort=0;loadPacket("first-quote")
  assert(not ui.data.items[2].unpriced and #ui.data.items[1].tape==1)
end
click("银行上市");click("信用报告")
assert(has("历史资金规模") and has("累计实际本金") and has("累计合格本金") and has("AAA+"))
click("星海信贷")
assert(has("个人授信") and has("50,000 Cr") and not has("最高 100 万"))
assert(buttons["预览借款"] and not buttons["偿还贷款"])
change("借款金额","0");assert(not buttons["预览借款"].active)
change("借款金额","50001");assert(not buttons["预览借款"].active)
change("借款金额","12,789");click("8 小时 · 6.40%")
assert(has("818.50 Cr") and has("13,607.50 Cr"))
trace("credit")
click("预览借款","loan");assert(request.loanhi==1 and request.loanlo==2789 and request.term==8)
assert(not request.symbol and not request.amount and not request.ticket)
show();click("资金划转")
do
  local w=packet["$wallet"]
  local balance,available=w["$balance"],w["$available"]
  w["$balance"]=2913300;w["$available"]=1000069;show()
  for _,x in ipairs({{"5%",145665},{"20%",582660},{"50%",1456650},{"全部",2913300}}) do
    click(x[1]);assert(ui.wire.amount==x[2] and not request)
  end
  click("出金 · 股票账户 → 游戏钱包");assert(ui.wire.raw=="" and not buttons["预览出金"].active)
  for _,x in ipairs({{"5%",50003},{"20%",200013},{"50%",500034},{"全部",1000069}}) do
    click(x[1]);assert(ui.wire.amount==x[2] and not request)
  end
  w["$balance"]=1500000000;w["$available"]=0;show()
  assert(not buttons["全部"].active and not buttons["预览出金"].active)
  click("入金 · 游戏钱包 → 股票账户");click("20%");assert(ui.wire.amount==300000000)
  click("全部");assert(ui.wire.amount==1500000000 and not request)
  change("转账金额","10000000.01");assert(ui.wire.amount==1000000001 and buttons["预览入金"].active)
  change("转账金额","10000000.001");assert(not buttons["预览入金"].active)
  w["$balance"]=balance;w["$available"]=available;show()
end
change("转账金额","192.39")
click("预览入金","deposit");assert(request.amount==19239)
show();click("申购与上市");assert(buttons["申请增发 20%"])
click("交易台")
click("买入现货 · 开新仓","buy")
assert(request.qty==10 and request.symbol==1 and request.ticket==0)
click("关闭","leave");assert(not ui.active)
show();assert(not ui.data)
entry=nil;component="ship";parent.prepareActions();assert(entry and entry.active)
entry.script();assert(request.cmd=="open" and buttons["重新读取行情"])
loadPacket("packet")
assert(records>=2 and points>=21 and has("持仓浮盈"))
local tickFrame=frames
clock=1017;ui.onUpdate();assert(current.time=="下次更新  43 秒" and frames==tickFrame)
clock=1017;ui.onUpdate();assert(current.time=="下次更新  43 秒")
seta=true;clock=1023;ui.onUpdate();assert(current.time=="SETA · 更新 37 秒")
hover(3,"价格")
seta=false
clock=1060;ui.onUpdate();assert(current.time=="正在更新行情")
click("K 线");assert(records>=7 and points>=14 and has("开 "))
selectOption("K 线周期",6);assert(ui.period==6 and ui.kline)
selectOption("K 线周期",15);assert(ui.period==15)
click("分时");assert(not ui.kline and points>=21)
click("MA");assert(points>=21)
click("6/公司资料");assert(has("主营") and has("总部"))
do
  local draft=ui.draft
  click("3/公司详情");assert(ui.page==1 and ui.research==3);click("6/展开资料");assert(ui.page==7 and has("总部") and has("下游") and buttons["2/逐站账本"])
  click("返回交易台");assert(ui.draft==draft and ui.panel==1 and ui.research==3)
  local selected=packet["$items"][packet["$selected"]]
  selected["$samples"]=nil;selected["$hq"]=nil;selected["$good"]=nil;selected["$drivers"]=0
  selected["$valuation"]=0;selected["$clientCount"]=nil;selected["$yardInput"]=0
  show();assert(not ui.simple)
  local hq,unquoted=has("总部待核实"),has("暂未取得有效工厂报价")
  while not (hq and unquoted) and buttons["6/资料下页"] and buttons["6/资料下页"].active do
    click("6/资料下页")
    hq=hq or has("总部待核实");unquoted=unquoted or has("暂未取得有效工厂报价")
  end
  assert(hq and unquoted)
  click("6/展开资料");assert(has("等待有效的生产与供需样本") and not has("库存 0"))
  click("返回交易台");loadPacket("packet")
end
do
  -- Read the same MD packet as the bilingual and native Helper checks.
  loadPacket("observation")
  local function profile()
    click("6/展开资料")
    local pages={}
    repeat
      assert(ui.page==7 and not ui.drawFailure and #pages<20)
      pages[#pages+1]=table.concat(labels,"\n")
      if not buttons["2/资料下页"] or not buttons["2/资料下页"].active then break end
      click("2/资料下页")
    until false
    local text=table.concat(pages,"\n")
    return function(part) return text:find(part,1,true) end
  end
  loadPacket("shadow")
  local trial=profile()
  assert(trial("试算价") and trial("仅资产") and trial("机构实股") and trial("暂停派息"))
  assert(trial("假设新发") and trial("610,666") and trial("市价偏离参考值"))
  click("返回交易台");loadPacket("distribution")
  local dividend=profile()
  assert(dividend("派息试算") and dividend("理论除息价") and dividend("当前持股试算 6.60"))
  click("返回交易台");loadPacket("observation")
  local seen=profile()
  assert(seen("实物观测") and seen("截至 1,060 秒") and seen("窗口 60 秒"))
  assert(seen("运营 3/3 站") and seen("有卖价 2") and seen("实存 1,450 件"))
  assert(seen("无正卖价 1 站") and seen("运行模块 2/3") and seen("等原料 1"))
  assert(seen("收 —    发 50") and seen("外部交付有价件数 30/50") and seen("金额 — 收付款未核验"))
  assert(seen("站点采样 180/180 秒") and seen("仅供对照，不参与定价"))
  click("2/逐站账本","scope")
  assert(request.value==1 and ui.page==6 and has("主营实物对照 · 采样 60/60 秒"))
  assert(has("收 —    发 50    重复通知 1") and has("库存变动扣除收发后 0 件"))
  local survey=packet["$survey"]
  survey["$observation"]["$residual"]=nil
  survey["$rows"][1]["$count"]=nil;survey["$rows"][1]["$target"]=200
  show();assert(has("库存变动扣除收发后 — 件") and has("— / 200"))
  survey["$observation"]["$schema"]=2
  survey["$rows"][1]["$count"]=0
  show();assert(not has("主营实物对照") and has("0 / 200"))
  click("返回资料","scope");assert(request.value==0)
  click("返回交易台")
  local o=packet["$observation"]
  o["$stock"]=0;o["$production"]=0;o["$unreadable"]=1;o["$eligible"]=0;o["$gap"]=true
  show();seen=profile()
  assert(seen("实存 0 件") and seen("读数缺失 1 站") and seen("没有可用的生产读数"))
  assert(seen("时钟跳跃") and seen("— 无合格样本"))
  click("返回交易台")
  o["$stored"]=0;o["$seconds"]=0
  show();seen=profile()
  assert(seen("实存 — 件") and seen("首次采样") and not seen("外部交付有价件数"))
  click("返回交易台")
  o["$sites"]=0
  show();seen=profile()
  assert(seen("暂无可见的试点样本") and not seen("实存 0 件"))
  click("返回交易台")
  packet["$observation"]=nil
  show();seen=profile();assert(seen("主营物资 · 上个 1") and not seen("实物观测"))
  click("返回交易台");loadPacket("packet")
end
click("5/成交");assert(buttons["5/00:00"])
click("5/委托 1");assert(buttons["5/撤单"])
click("6/新闻")
local oldnews=packet["$news"]
packet["$news"]={
  {["$category"]=4,["$minute"]=2,["$text"]="仅账户"},
  {["$category"]=3,["$minute"]="23",["$id"]="2",["$asof"]="16",["$text"]="延迟报道"},
  [5]={["$minute"]=30,["$category"]=2,["$id"]=1},
  [6]={["$minute"]=31,["$category"]=1,["$text"]="无标的快讯"},
  [7]={["$source"]={},["$id"]=9999999,["$minute"]="old",["$text"]="历史公告"},
  [8]="removed"
}
show()
assert(ui.data.selected==1 and #ui.data.related==1 and has("正文不可用") and not has("历史公告") and not has("仅账户"))
click("3/相关消息 1");assert(ui.page==1 and ui.research==2);click("6/展开关联")
assert(ui.page==9 and has("正文不可用") and not has("无标的快讯"))
click("关联动态");assert(has("暂无相关消息"))
click("直接报道");assert(has("正文不可用"))
click("返回交易台");click("6/全市场")
assert(#current.panels==6 and #ui.data.news==5 and ui.panel==2)
do
  local seen={}
  repeat
    for _,label in ipairs({"历史公告","无标的快讯","正文不可用","发生 00:16"}) do seen[label]=seen[label] or has(label) end
    assert(not has("仅账户") and buttons["5/撤单"])
    if not buttons["6/下一页"] or not buttons["6/下一页"].active then break end
    click("6/下一页")
  until false
  for name,ok in pairs(seen) do assert(ok,name) end
end
packet["$news"][2],packet["$news"][7]=packet["$news"][7],packet["$news"][2]
show()
brokenNews=true
local firstTry,newsError=pcall(click,"6/新闻")
assert(not firstTry and newsError:find("mock%-unsupported%-story") and ui.dirty)
ui.onUpdate()
assert(ui.plainNews and not ui.simple and #current.panels==6 and has("延迟报道") and has("纯文本"))
brokenNews=false
click("6/新闻");assert(not ui.plainNews and buttons["6/00:23  风险"])
click("星海新闻");click("钱包有话说");assert(has("仅账户"))
click("舱位告急");assert(has("延迟报道") and not has("仅账户"))
click("00:23  风险","select");assert(request.value==2 and ui.page==1)
ui.wanted=nil
packet["$news"]={}
show();assert(has("暂无市场快讯"))
for k=1,90 do packet["$news"][k]={["$minute"]=k,["$text"]="新闻 "..k,["$category"]=1,["$id"]=0} end
show();assert(has("新闻 90"));click("6/下一页");assert(not has("新闻 90"))
click("5/成交");click("6/新闻");assert(has("新闻 90"))
do
  -- Use identical text and distinct IDs to catch substring-based matching.
  local items=packet["$items"]
  local before=items[1]["$inputKeys"]
  items[1]["$inputKeys"]="|energycells|"
  items[1]["$product"]="hullparts";items[2]["$product"]="energycells"
  items[18]["$product"]="hullparts"
  local stories={}
  for _,id in ipairs({1,2,3,4,8,11,12,13,18}) do
    stories[#stories+1]={["$category"]=1,["$minute"]=1,["$id"]=id,["$text"]="测试主题 "..id}
  end
  packet["$news"]=stories
  local function links(id)
    packet["$selected"]=id;show()
    local out={}
    for _,n in ipairs(ui.data.related) do out[n.id]=n.reason end
    return out
  end
  local l=links(1)
  assert(l[1]=="直接" and l[2]=="上游" and l[4]=="同品种" and l[11]=="本所" and l[18]=="产品期货" and not l[8] and not l[12])
  click("6/当前标的 "..#ui.data.related);click("6/展开关联")
  assert(has("上游") and not has("测试主题 12"))
  click("返回交易台");click("3/公司详情");assert(ui.page==1 and ui.research==3);click("6/展开资料");click("2/相关消息 "..#ui.data.related)
  assert(ui.page==9 and has("同品种"));click("返回资料");assert(ui.page==7);click("返回交易台")
  l=links(2);assert(l[1]=="下游" and l[11]=="本所" and not l[12] and not ui.allFeed and ui.feedpage==1)
  l=links(11);assert(l[1]=="成分股" and l[11]=="直接" and not l[4] and not l[12])
  l=links(15);assert(l[11]=="基准币" and l[12]=="计价币" and not l[13])
  l=links(18);assert(l[1]=="生产商" and l[4]=="生产商" and not l[2])
  click("6/新闻")
  -- A single public observation changes meaning across the supply chain.
  -- No current quote or private player operation is used to score a headline.
  local red=packet["$red"]
  local function report(subject,kind,cat,when,body)
    return {["$minute"]=when or 1,["$id"]=subject,["$event"]=kind,["$category"]=cat or 1,["$text"]=body or "同一条消息"}
  end
  local function inspect(id,expected,why,status)
    links(id)
    local n=assert(ui.data.related[1],id)
    assert(n.impact==expected and n.why==why and n.status==status,table.concat({id,n.impact,n.why,n.status},"/"))
    return n
  end
  local function ink(label)
    for _,r in ipairs(current.panels[6].rows) do
      for _,c in ipairs(r) do if c.label==label then return c.opts.color end end
    end
    error("Missing news label "..label)
  end
  local tip=report(2,"tight",2,2)
  packet["$red"]=true;packet["$news"]={tip}
  inspect(2,1,"议价增强","rumour");assert(ink("利好").r==255)
  inspect(1,-1,"原料承压","rumour");assert(ink("利空").g==224)
  packet["$red"]=false;inspect(1,-1,"原料承压","rumour");assert(ink("利空").r==255)
  inspect(2,1,"议价增强","rumour");assert(ink("利好").g==224)
  inspect(11,0,"传导不明","rumour");assert(ink("中性").r==189)
  local review=report(2,"unconfirmed",5,7)
  review["$reviewOf"]=2;packet["$news"]={tip,review}
  inspect(1,0,"证据不足","unresolved")
  assert(ui.data.related[2].superseded and ui.data.related[2].impact==0 and has("以复核为准"))
  review["$event"]="tight";inspect(1,-1,"原料承压","confirmed")
  inspect(2,1,"议价增强","confirmed")
  review["$impaired"]=true;inspect(2,-1,"交付受阻","confirmed")
  packet["$news"]={report(2,"outage")};inspect(2,-1,"交付受阻","verified")
  packet["$news"]={report(1,"damage",3)};inspect(1,-1,"运营受损","warning")
  inspect(2,-1,"订单风险","warning");inspect(18,1,"供给收紧","warning")
  packet["$news"]={report(1,"limit_up",3)};inspect(1,1,"触及涨停","warning")
  inspect(2,0,"个股消息","warning")
  packet["$news"]={report(1,nil,5,3,"ARG 船材 缺货传闻未获证实")}
  inspect(1,0,"证据不足","unresolved")
  packet["$news"]={report(1,nil,2,3,"ARG 船材 货商称货源吃紧，五分钟后核验")}
  inspect(1,1,"议价增强","rumour")
  packet["$news"]={report(1,"tight",4),report(1,"damage",3)}
  packet["$news"][2]["$personal"]=true;links(1);assert(#ui.data.related==0)
  local policy=report(11,"easing",5)
  packet["$news"]={policy}
  inspect(1,1,"流动性支持","confirmed")
  inspect(15,-1,"本币稀释","confirmed")
  policy["$id"]=12;inspect(15,1,"计价币承压","confirmed")
  local war=report(11,"conflict")
  war["$other"]=2;packet["$news"]={war}
  inspect(15,0,"双方受影响","verified")
  local tilt=items[1]["$warTilt"]
  items[1]["$warTilt"]=120;inspect(1,1,"军需预期","verified")
  items[1]["$warTilt"]=-120;inspect(1,-1,"贸易受阻","verified")
  items[1]["$warTilt"]=tilt
  packet["$news"]={report(11,"claim",2)};inspect(1,0,"战果待核","claim")
  packet["$news"]={report(2,"tight",2),report(1,"damage",3),report(1,"unconfirmed",5)}
  links(1);trace("news-119")
  click("6/全市场");assert(not has("利空") and not has("利好") and has("未证实"))
  if not has("传闻") then click("6/下一页");assert(has("传闻")) end
  click("6/当前标的 "..#ui.data.related);click("6/展开关联")
  assert(has("利空") and has("中性") and has("原料承压") and has("未证实"))
  click("返回交易台")
  packet["$red"]=red
  items[1]["$inputKeys"]=before;links(1)
end
packet["$news"]=oldnews;show()
click("持仓委托");assert(#current.panels==2);click("委托 1");click("成交")
click("星海新闻");click("舱位告急");click("星闻总汇");click("银行上市")
assert(buttons["预览入金"] and not buttons["预览出金"])
trace("wallet");click("出金 · 股票账户 → 游戏钱包");assert(buttons["预览出金"])
click("信用报告");assert(has("信用流水"))
click("星海信贷");assert(not buttons["预览借款"] and has("合计待还"))
click("偿还贷款","repay");show()
click("使用说明");click("红涨绿跌","colors");show()
click("交易台");click("5/持仓 2")
click("合约");assert(slider and slider.opts.start>=2)
assert(slider.row[1].kind=="text" and slider.row[1].label=="杠杆")
assert(buttons["4/上限 100×"].row==current.panels[4].rows[1] and buttons["4/上限 100×"].row~=slider.row)
slider.handlers.onSliderCellActivated(0);slider.handlers.onSliderCellChanged(0,37)
ui.onUpdate();assert(ui.editing=="lev" and ui.draft.lev==37)
slider.handlers.onSliderCellDeactivated(0);ui.onUpdate()
click("100×");click("做空");change("数量","1000")
click("做空 · 开新仓","short")
assert(request.lev==100 and request.qty==1000 and request.ticket==0 and request.symbol==1)
show();click("关闭","leave")
entry.script();loadPacket("position")
assert(has("+440.00") and has("+40.95%") and has("107.45") and has("106.64"))
click("4/补仓");assert(has("107.45 → 107.67") and has("1,000 → 2,000") and has("6,369 股") and has("风险准备金"))
assert(has("预计交易费用") and has("58.08 Cr"))
change("数量","6369");assert(buttons["预览补仓  #1"].active)
change("数量","6370");assert(not buttons["预览补仓  #1"].active)
change("数量","1000")
trace("add")
click("预览补仓  #1","increase")
assert(request.symbol==5 and request.ticket==1 and request.qty==1000 and request.lev==100)
loadPacket("pending-add")
assert(buttons["确认执行"].active and not buttons["4/补仓"].active and not edits["数量"])
assert(has("请核对") and has(ui.data.items[5].name))
click("确认执行","confirm");assert(request.rev==ui.data.rev)
loadPacket("added");assert(has("2,000 股") and has("107.67") and ui.draft.mode=="new")
click("4/追加保证金");change("追加金额","1000.01")
click("预览追加保证金  #1","fund");assert(request.amount==100001 and request.ticket==1)
show();click("4/减仓");click("25%")
assert(ui.draft.qty==500 and has("2,000 → 1,500"))
click("预览减仓  #1","reduce");assert(request.qty==500 and request.ticket==1)
show();click("4/平仓");click("预览平仓  #1","close");assert(request.qty==2000 and request.ticket==1)
show();click("止盈损 · 关","guard");assert(request.ticket==1)
loadPacket("two");click("›");assert(ui.draft.ticket==2)
click("4/补仓");assert(has("48 → 96"))
click("预览补仓  #2","increase");assert(request.lev==12 and request.ticket==2 and request.qty==48)
show();click("开新仓");click("‹")
assert(ui.draft.ticket==1)
click("合约");click("做多");click("100×");click("限价");change("限价","100.25")
change("数量","0");assert(not buttons["限价做多 · 开新仓"].active)
change("数量","37");click("限价做多 · 开新仓","limitlong")
assert(request.lev==100 and request.limit==10025 and request.qty==37)
show();click("市价");click("现货");click("全部");assert(ui.draft.qty>0)
click("关闭","leave");entry.script();loadPacket("full")
assert(#ui.data.items==220 and #ui.data.items[1].tape==78 and #drop["交易所"].options==15)
resize(1920,1080,1)
click("合约");click("100×")
if not ui.ma then click("MA") end
local numLine=#ui.probe.bars
assert(points<=200 and numLine==75 and ui.probe.bars[1].t==3 and ui.probe.bars[43].t==60)
hover(1,"价格");hover(numLine,"价格")
trace("desk")
click("MACD");assert(has("MACD ") and points<=200 and #ui.probe.bars==numLine)
hover(32,"MACD","macd")
click("MACD");assert(not ui.macd and #ui.probe.bars==numLine)
click("MACD")
click("K 线");selectOption("K 线周期",3)
assert(records>=25 and points>=48 and not ui.macd and #ui.probe.bars<=31)
hover(11,"价格","candles")
click("MACD");assert(not has("预热") and points==2+3*#ui.probe.bars)
selectOption("K 线周期",30);assert(not ui.macd)
click("MACD");assert(has("预热") and records==4)
selectOption("K 线周期",3);assert(not has("预热"))
do
  local s=packet["$items"][1]
  packet["$minute"]=3599
  s["$tape"]={}
  for m=3510,3599 do table.insert(s["$tape"],{["$t"]=m,["$c"]=10000+m}) end
  local function history(step,count)
    local rows={}
    for i=count,1,-1 do
      local t=3600-step*i
      rows[#rows+1]={["$t"]=t,["$o"]=10000+t,["$c"]=10000+t+step-1,["$h"]=10100+t,["$l"]=9900+t}
    end
    return rows
  end
  s["$bars"]=history(3,64)
  s["$periods"]={}
  for _,a in ipairs({{6,54},{15,44},{30,96}}) do
    table.insert(s["$periods"],{["$minutes"]=a[1],["$history"]=history(a[1],a[2])})
  end
  show()
  local draft=ui.draft
  for _,a in ipairs({{90,1,3},{180,3,6},{300,6,15},{600,15,30},{1800,30,60}}) do
    click("分时");click(a[1].." 分钟")
    assert(not request and ui.draft==draft and ui.period==a[3] and ui.probe.step==a[2])
    local n=math.floor(a[1]/a[2])
    assert(#ui.probe.bars==n and ui.probe.bars[1].t==3600-a[1])
    assert(ui.probe.bars[n].c==13599 and points<=200)
    hover(1,"价格");hover(n,"价格")
    click("MACD");assert(#ui.probe.bars==n and points<=200);hover(n,"MACD")
    click("K 线");assert(#ui.probe.bars==a[1]/a[3] and ui.probe.step==a[3])
    hover(2,"价格");click("MACD");hover(1,"MACD");click("K 线")
  end
  local b=ui.probe.bars[30]
  assert(b.t==3540 and b.o==13540 and b.c==13599 and b.h==13670 and b.l==13440)
  local normal=ui.probe.graph:getWidth()
  click("放大图表");assert(ui.chartWide and #current.panels==3 and ui.probe.graph:getWidth()>normal)
  hover(30,"价格")
  click("还原图表");assert(not ui.chartWide and #current.panels==6 and ui.draft==draft)
  click("90 分钟")
  loadPacket("full")
end
click("下一页");assert(ui.listpage==2);click("上一页")
selectOption("交易所",1);assert(ui.venue==1)
for _,c in pairs(buttons) do
  if c.row.panel==2 and c.index==2 then assert(c.opts.mouseOverText:sub(1,3)=="ARG") end
end
selectOption("行业",1);assert(ui.sector~="")
click("清空");change("检索","tEl-07");assert(buttons[ui.data.items[5].name])
click(ui.data.items[5].name,"select");assert(request.value==5)
packet["$selected"]=5;show()
assert(ui.query=="tEl-07" and ui.data.selected==5)
click("☆","fav");assert(request.value==5)
packet["$items"][5]["$fav"]=true;show()
click("自选");assert(buttons["★"] and buttons[ui.data.items[5].name])
click("清空");click("涨跌");assert(ui.sort==1);click("涨跌↓");assert(ui.sort==-1)
click("现价");assert(ui.sort==2);click("持仓");assert(ui.only=="held")
click("清空")
for _,v in ipairs({{"指数",11},{"外汇",15},{"期货",18},{"股票",1}}) do
  click(v[1]);click(ui.data.items[v[2]].name,"select");assert(request.value==v[2])
  packet["$selected"]=v[2];show()
  if ui.probe then hover(2,v[2]==15 and "汇率" or (v[2]==11 and "指数" or "价格")) end
  click(v[2]==1 and "3/公司详情" or "3/品种详情");assert(ui.page==1 and ui.research==3);click("6/展开资料")
  assert(ui.page==7 and not ui.drawFailure)
  click("返回交易台");assert(ui.data.selected==v[2])
  if v[2]==18 then assert(not buttons["现货"].active);click("做多 · 开新仓","long");show() end
end
local box=edits["检索"];box.handlers.onEditBoxActivated()
local before=frames;packet["$rev"]=packet["$rev"]+1;show();assert(frames==before)
box.handlers.onEditBoxDeactivated(0,"船体部件",true);ui.onUpdate()
assert(frames>before and has("账户净值") and ui.query=="船体部件")
change("检索","no such symbol");assert(buttons["重置筛选"]);click("重置筛选")
click("合约");click("100×")
for _,v in ipairs({{1280,720,1},{1366,768,1},{1600,900,1.1},{1920,1080,1.25},{2560,1440,1.5},{3440,1440,1.25},{3840,2160,2}}) do
  resize(v[1],v[2],v[3])
  assert(#current.panels==6 and buttons["4/补仓"] and buttons["下一页"] and not ui.simple)
  assert(current.panels[1]:getFullHeight()<=current.panels[1].opts.maxVisibleHeight)
  hover(2,"价格")
  if v[1]==1280 then trace("compact") end
  click("6/公司资料")
  local p=current.panels[6]
  assert(p:getFullHeight()<=p.opts.maxVisibleHeight and buttons["6/资料下页"].active)
  click("6/资料下页");assert(ui.profilePage==2)
  click("6/展开资料")
  p=current.panels[2];assert(current and ui.page==7 and p:getFullHeight()<=p.opts.maxVisibleHeight)
  if v[1]==1920 then trace("company-expanded") end
  click("返回交易台");assert(ui.profilePage==2 and ui.draft.lev==100)
  click("6/资料上页");assert(ui.profilePage==1)
  if v[1]==1920 then trace("company") end
  click("5/持仓 2")
end
-- A text edit and button click in the same frame must never use the old quantity.
local staleSubmit=buttons["做多 · 开新仓"].handlers.onClick
local input=edits["数量"];input.handlers.onEditBoxActivated(0);input.handlers.onEditBoxDeactivated(0,"5",true)
request=nil;staleSubmit();ui.onUpdate()
assert(not request and ui.draft.qty==5 and has("最新预览"))
click("关闭","leave");entry.script()
resize(1640,940,1);loadPacket("historic")
assert(ui.data.selected==5 and #ui.data.items[5].tape>26)
click("合约");click("100×")
if not ui.ma then click("MA") end
click("分时");hover(13,"价格","historic-line")
click("K 线");hover(4,"价格","historic-k")
click("MACD");assert(has("预热") and has("MACD "));click("K 线")
local saved=DebugError
local fallback=false
DebugError=function(s) assert(s:find("mock%-unsupported%-graph"));fallback=true end
broken=true;ui.dirty=true;ui.onUpdate();ui.onUpdate()
assert(ui.simple and fallback and records==0 and buttons["4/补仓"] and has("开 "))
broken=false;DebugError=saved
click("关闭","leave");assert(not ui.active)
-- Opening too early should request data again on the game clock only.
entry.script();request=nil;ui.onUpdate();assert(not request)
for j=1,3 do
  clock=clock+3;request=nil;ui.onUpdate();assert(request and request.cmd=="open")
end
clock=clock+10;request=nil;ui.onUpdate()
assert(not request and buttons["重新读取行情"] and has("尚未收到行情"))
loadPacket("first-quote");assert(#current.panels==6)
clock=clock+10;request=nil;ui.onUpdate();assert(not request)
loadPacket("empty-account");assert(buttons["前往入金"].active and not buttons["买入现货 · 开新仓"].active)
click("前往入金");assert(not request and has("新户从 0 Cr 开始") and not has("旧档受限赠金"))
click("持仓委托");assert(has("累计盈亏 +0.00"))
click("交易台");loadPacket("xenon");click("清空")
do
  local ids={}
  for _,s in ipairs(ui.data.items) do ids[s.code]=s end
  assert(ui.data.selected==ids["XEN-S"].id)
  packet["$items"][1]["$hq"]="XEN-318";show()
  for _,q in ipairs({"XEN","xen-","X组","X族"}) do
    change("检索",q)
    for _,id in ipairs({"XEN-07","XEN-K","XEN-S"}) do assert(buttons[ids[id].name],q..id) end
    assert(not buttons[ui.data.items[1].name])
  end
  change("检索","XEN-318");assert(buttons[ui.data.items[1].name])
  change("检索","XEN");click("指数");assert(buttons[ids["XEN-IX"].name])
  click("外汇");assert(buttons[ids["XEN-CR"].name]);click("股票")
  click("3/相关消息 "..#ui.data.related);assert(ui.page==1 and ui.research==2);click("6/展开关联")
  assert(has("[下游 · XEN-K]") and has("[直接 · XEN-S]"))
  click("直接报道");assert(has("[直接 · XEN-S]") and not has("[下游 · XEN-K]"))
  click("关联动态");assert(has("[下游 · XEN-K]") and not has("[直接 · XEN-S]"))
  click("返回交易台");click("3/公司详情");assert(ui.page==1 and ui.research==3);click("6/展开资料");assert(has("矿石 100/1000"))
  click("2/相关消息 "..#ui.data.related);click("返回资料");click("返回交易台")
end
click("关闭","leave")
-- Keep a long portfolio and a paged news list open at the same time.
do
  entry.script();loadPacket("full")
  do
    local list=current.panels[2]
    local idx=assert(list.selectedrow)+1
    local data=list.rows[idx].rowdata
    request=nil
    ui.onRowChanged(idx,data,list,nil,"mouse","user")
    ui.onRowChanged(idx,data,list,nil,nil,"script")
    ui.onRowChanged(idx,data,current.panels[4],nil,nil,"user")
    ui.editing="数量";ui.onRowChanged(idx,data,list,nil,nil,"user");ui.editing=nil
    ui.locked=true;ui.onRowChanged(idx,data,list,nil,nil,"user");ui.locked=false
    assert(not request and not ui.wanted)
    local prev=packet["$selected"]
    local last=#list.rows-1
    packet["$selected"]=list.rows[last].rowdata.quote;show()
    list=current.panels[2]
    ui.onRowChanged(last+1,true,list,nil,nil,"user")
    assert(request and request.cmd=="select" and request.value==ui.quoteNav.next)
    packet["$selected"]=request.value;show()
    assert(ui.listpage==2 and ui.quoteNav.prev)
    local head=ui.quoteNav.above
    ui.onRowChanged(head,true,current.panels[2],nil,nil,"user")
    assert(request.value==ui.quoteNav.prev)
    packet["$selected"]=request.value;show()
    assert(ui.listpage==1)
    packet["$selected"]=prev;show()
  end
  local pos=packet["$positions"]
  local base=pos[1]
  for k=3,41 do
    local copy={}
    for key,val in pairs(base) do copy[key]=val end
    copy["$ticket"]=k+100
    pos[k]=copy
  end
  packet["$holding"]=#pos
  packet["$news"]={}
  for k=1,32 do packet["$news"][k]={["$minute"]=k,["$category"]=1,["$id"]=packet["$selected"],["$text"]="分页快讯 "..k} end
  show()
  for _,size in ipairs({{1280,720,1},{1920,1080,1},{3440,1440,1.25},{3840,2160,2}}) do
    resize(size[1],size[2],size[3])
    click("6/报价依据")
    assert(ui.research==1 and buttons["5/持仓 41"] and buttons["5/下一页"].active)
    click("5/下一页")
    local page,order=ui.pospage,ui.draft
    assert(page>1 and buttons["6/公司资料"] and buttons["6/新闻"])
    local p=current.panels
    assert(p[6].opts.x==p[3].opts.x and p[6].opts.width==p[3].opts.width)
    assert(p[6].opts.y>=p[3].opts.y+visible(p[3]))
    assert(p[5].opts.x==p[4].opts.x and p[5].opts.width==p[4].opts.width)
    assert(p[5].opts.y>=p[4].opts.y+visible(p[4]))
    assert(p[5]:getFullHeight()<=p[5].opts.maxVisibleHeight)
    click("3/相关消息 "..#ui.data.related)
    assert(has("分页快讯 32") and ui.page==1 and ui.research==2)
    click("6/下一页");assert(not has("分页快讯 32") and ui.pospage==page)
    assert(current.panels[6]:getFullHeight()<=current.panels[6].opts.maxVisibleHeight)
    click("3/公司详情");assert(ui.page==1 and ui.panel==1 and ui.research==3)
    click("6/资料下页");show()
    assert(ui.draft==order and ui.pospage==page and ui.profilePage==2 and buttons["5/平仓"])
    click("6/展开资料");click("返回交易台")
    assert(ui.pospage==page and ui.profilePage==2)
    click("5/上一页");assert(ui.pospage==1 and ui.profilePage==2)
  end
  click("关闭","leave")
end
-- Shared radar scale, ties, unclaimed territory, missing data and colour reversal.
do
  entry.script();loadPacket("full");resize(1920,1080,1)
  local countries=packet["$regions"]
  for i,v in ipairs(countries) do
    v["$active"]=true
    v["$land"]=i==1 and 8 or i==2 and 7 or 1
    v["$macro"]["$navy"]=i==1 and 9000000000 or 3000000000
  end
  packet["$red"]=true;show();click("势力档案");click("国力对比")
  selectOption("左侧势力",1);selectOption("右侧势力",2)
  local function colors(n)
    for _,r in ipairs(current.panels[2].rows) do
      if r[5].label and r[5].label:find(n,1,true) then return r[1].opts.color.r,r[9].opts.color.r,r[1].label,r[9].label end
    end
    error("missing comparison axis "..n)
  end
  local a,b=colors("主力舰现值")
  assert(a==255 and b==77 and points<=200)
  a,b=colors("控制星区");assert(a==159 and b==159)
  countries[2]["$land"]=0;packet["$red"]=false;show()
  local l,r
  a,b,l,r=colors("控制星区");assert(a==77 and b==255 and r=="0")
  countries[2]["$macro"]["$navy"]=nil;show()
  a,b,l,r=colors("主力舰现值");assert(a==159 and b==159 and r=="—")
  click("交换左右");assert(ui.peer==1 and ui.country==2)
  ui.simple=true;show();assert(points==0 and has("综合国力估值"))
  click("返回档案");click("关闭","leave")
end
-- Test real ranks independently of sort direction, including archived
-- computer names, equal NAVs and an uninvested player.
do
  entry.script();loadPacket("full")
  local function seat(k,money,name)
    return {["$home"]=k==0 and 0 or 1,["$role"]=k,["$nav"]=money,["$net"]=0,["$operator"]=name,["$rated"]=true,["$pct"]=0}
  end
  packet["$league"]={seat(0,10000000),seat(3,20000000000),seat(4,3500000000,"Trader Chao"),
    seat(5,2500000,"Engineering Computer"),seat(6,50000000,"default_company"),seat(7,50000000,"Defence Computer")}
  show();click("资金排行")
  local function rankOf(name) return assert(buttons[name],name).row[1].label end
  assert(ui.metric=="nav" and not ui.lowFirst and rankOf("我的账户")=="5")
  assert(rankOf("ARG · 储备管理局")=="1" and rankOf("ARG · Trader Chao")=="2")
  assert(rankOf("ARG · 诺亚·里德")=="3" and rankOf("ARG · 凯拉·斯通")=="3")
  click("净值 Cr ↓");assert(ui.lowFirst and rankOf("ARG · 米拉·陈")=="6" and rankOf("我的账户")=="5")
  click("富豪榜");assert(rankOf("我的账户")=="4" and has("富豪榜 4 / 5") and has("400,000.01 Cr"))
  assert(has("下一目标 10,000 Cr") and has("累计交易损益 +0.00"))
  packet["$league"][1]["$nav"]=4000000000
  show();assert(has("已领跑富豪榜") and has("下一目标 10,000 Cr"))
  packet["$league"][1]["$net"]=1000000
  show();assert(has("下一目标 50,000 Cr"))
  packet["$league"][1]=seat(0,0);packet["$league"][1]["$rated"]=false
  show();assert(rankOf("我的账户")=="—" and has("入金后参加富豪榜"))
  local founder=seat(11,11000000000)
  founder["$inside"]=true;founder["$employer"]=packet["$selected"]
  table.insert(packet["$league"],founder)
  table.insert(packet["$league"],seat(9,12000000000))
  table.insert(packet["$league"],seat(10,13000000000))
  show();assert(not buttons["ARG · 国防采购局"] and rankOf("ARG · 沃伦·巴菲舱")=="1")
  click("主权与平准");assert(buttons["ARG · 保供储备局"] and buttons["ARG · 国防采购局"])
  click("专业");click("ARG · 沃伦·巴菲舱")
  assert(has("本企开工核验") and has("模拟发言") and has("国力挑战"))
  click("企业资料");assert(ui.page==1 and ui.research==3)
  click("关闭","leave")
end
-- A failed hook can already have modified its frame. Discard it and only
-- attempt to draw the bar again on the next open, not on every quote.
do
  local original,failures=Helper.createTopLevelTab,0
  Helper.createTopLevelTab=function(_,_,f) f.navBottom=100000;error("partial bar") end
  DebugError=function(s)
    assert(s:find("X4M|TOP|",1,true) and s:find("partial bar",1,true))
    failures=failures+1
  end
  entry.script();loadPacket("full")
  assert(failures==1 and not ui.topLevelID and not current.navBottom and #current.panels==6)
  click("使用说明");click("交易台");assert(failures==1)
  click("关闭","leave")
  DebugError=saved
  Helper.createTopLevelTab=nil
  entry.script();loadPacket("full")
  assert(not ui.topLevelID and #current.panels==6)
  click("关闭","leave")
  Helper.createTopLevelTab=original
  entry.script();loadPacket("full")
  assert(ui.topLevelID=="x4m_exchange" and current.navLabel=="星海交易所")
  click("关闭","leave")
end
print("Mock UI passed: top tab, SETA, axes, crosshairs, 6 panes, 7 viewports, 4 asset groups, line/MA/MACD and candles, filters, 100x, multi-position actions, review, fallback, "..frames.." renders.")

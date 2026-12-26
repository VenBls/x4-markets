// Optional offline contract test against the user's own X4 9.00 UI helper.
// The helper stays in memory. Native widgets are replaced at their descriptor boundary.
import {readFileSync,openSync,readSync,closeSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {runPlayer} from './test-player.mjs';
import assert from 'node:assert/strict';
const game=resolve(process.argv[2]);
const lua=join(resolve(process.argv[3]),'node_modules/fengari-node-cli/src/lua-cli.js');
const cat=readFileSync(join(game,'08.cat'),'utf8').trim().split(/\r?\n/);
function script(filename){
let offset=0,source='';
for(const line of cat){
  const fields=line.split(' '),size=Number(fields.at(-3));
  if(fields.slice(0,-3).join(' ')===filename){
    const dat=openSync(join(game,'08.dat'),'r');
    try{
      const chunk=Buffer.alloc(size);assert.equal(readSync(dat,chunk,0,size,offset),size);
      source=chunk.toString('utf8').replaceAll('\r','');
    }finally{closeSync(dat)}
    break;
  }
  offset+=size;
}
return source;
}
const source=script('ui/addons/ego_detailmonitorhelper/helper.lua');
const widget=script('ui/widget/lua/widget_fullscreen.lua');
assert.equal(createHash('sha256').update(widget).digest('hex'),
  '20043d4ca481dcb2a80575fb79bc2b3e77de40c77e593e0dce103719aaf7b86d','Check graph tick adapter against this widget version.');
const top=source.split('\n').slice(9771,10072).join('\n');
const tabBindings=source.split('\n').slice(3043,3065).join('\n');
const dockTop=script('ui/addons/ego_detailmonitor/menu_docked.lua').split('\n').slice(1424,1427).join('\n');
assert.match(dockTop,/function menu\.createTopLevel\(frame\)[\s\S]+Helper\.createTopLevelTab[\s\S]+end/);
const makeAxis=widget.split('\n').slice(13749,13848).join('\n');
assert.equal(createHash('sha256').update(source).digest('hex'),
  '83e47be64b031a44f6e2a25023b2efa5b4b0bccec5dea7e25471e7d4507916a4',
  'The local X4 UI helper changed. Re-check the descriptor adapter against this build before running it.');
const widgets=source.split('\n').slice(3079,6599).join('\n');
const prelude=`
local ui,signal,quote,request,clicks,edits
local parent={name="InteractMenu",prepareActions=function() return true end,insertInteractionContent=function() end}
local zoom=1
local tabScript,controller,navCount,expectedColumns,barCells=nil,false,0,nil,{}
local function unbind(m)
  Helper.removeAllTabScrollCallbacks(m)
  assert(not tabScript,"lost the top-level switch cleanup")
end
function SetScript(name,fn)
  assert(name=="onTabScroll" and not tabScript,"duplicate tab binding")
  tabScript=fn
end
function RemoveScript(name,fn)
  assert(name=="onTabScroll" and tabScript==fn)
  tabScript=nil
end
local frames,descriptors,graphs,panes=0,0,0,0
Menus={parent}
Helper={
  standardButtons_CloseBack={close=true,back=true},standardFrameBorderLineWidth=1,standardHalignment="left",
  standardFont="standard",standardFontBold="bold",standardFontSize=9,standardTextOffsetx=5,standardTextOffsety=0,
  numDropDownTexts=4,standardTextHeight=16,standardButtonHeight=25,standardEditBoxMaxTextLength=1024,standardFlowchartNodeHeight=20,
  standardFlowchartConnectorSize=10,slidercellMinHeight=16,editboxMinHeight=23,buttonMinHeight=16,
  frameBorder=18,titleFontSize=12,titleHeight=20,scrollbarWidth=14,borderSize=2,standardContainerOffset=2,viewWidth=1920,viewHeight=1080
}
Color=setmetatable({},{__index=function() return {r=223,g=224,b=230,a=100,glow=0} end})
function Helper.scaleX(n,enabled) return math.floor((enabled==false and n or n*zoom)+0.5) end
Helper.scaleY=Helper.scaleX
function Helper.scaleFont(font,n,enabled) return Helper.scaleY(n,enabled) end
local menu={name="DockedMenu",currentplayership=42}
function Helper.getMenu(name)
  if name==parent.name then return parent end
  if name==menu.name then return menu end
  if ui and ui.name==name then return ui end
end
function Helper.registerMenu(m) ui=m end
function Helper.clearDataForRefresh() clicks={} end
function Helper.closeMenu(m) unbind(m) end
function Helper.addTableDescRowDataMap() end
function Helper.tableCopy(orig,levels)
  local out={}
  for key,value in pairs(orig) do
    out[key]=(levels>0 and type(value)=="table") and Helper.tableCopy(value,levels-1) or value
  end
  return out
end
function DebugError(s) error(s) end
function TraceBack() return debug.traceback() end
function GetCurTime() return 2500 end
function RegisterEvent(name,fn) if name=="X4M_Snapshot" then signal=fn end end
local protected=true
function GetUISafeModeOption() return protected end
function AddUITriggeredEvent(name,control,payload)
  if name=="X4M_Desk" and control=="action" then request=payload end
end
function GetNPCBlackboard() return quote end
function TruncateText(s) return s end
function ReleaseDescriptor() end
local docked,seta,opened,cleaned,graphCount=true,false,nil,false,0
function GetPlayerActivity() return seta and "seta" or "" end
function GetControllerInfo() return controller and "gamepad" or "mouseCursor" end
function menu.cleanup() cleaned=true end
function ReadText(a,b) return tostring(b) end
function ConvertStringTo64Bit(x) return tonumber(x) end
function GetComponentData(_,key) if key=="isdocked" then return docked end end
function ConvertIntegerString(n) return string.format("%.0f",n) end
function getElement() end
function setAttribute() end
function SetDiffuseColor() end
function Helper.ffiVLA() end
function Helper.closeMenuAndOpenNewMenu(menu,name,params,noreturn)
  if menu==ui then
    assert(noreturn,"top tabs must not stack the desk on the back path")
    if name=="MapMenu" then assert(params[3]==true and not params[4]) end
    unbind(menu)
  else
    assert(name==ui.name and params[1]==0 and params[2]==0)
  end
  opened=name
end
Helper.sidebarWidth=40
Helper.standardFontOutlined="outline"
local function no() return false end
local function yes() return true end
ffi={string=function(v) assert(type(v)=="string");return v end,new=function() return {} end}
widgetSystem={};L={["."]="."};math.pow=math.pow or function(x,y) return x^y end
C={GetTextHeight=function() return 16 end,GetTextWidth=function(s) return #s*7 end,GetMappedInputName=function(s) assert(type(s)=="string");return "" end,
  IsGameOver=no,IsDemoVersion=no,GetPlayerOccupiedShipID=function() return 42 end,CanResearch=yes,IsStoryFeatureUnlocked=yes,AreVenturesCompatible=no}
local function ticks(g,key)
  local a={}
  widgetSystem.setUpGraphAxis(g,nil,function(obj,axis)
    for k,v in pairs(obj[key]) do axis[k]=v end
    local caption=obj[key.."Label"]
    axis.label={text=caption.text,color=caption.color,font={name=caption.fontname,size=caption.fontsize}}
    return true
  end,a)
  assert(a.hasLabel and a.grid and #a.label.tickTexts>=2,key.." missing tick labels")
  for i,value in ipairs(a.label.tickTexts) do
    local actual=assert(tonumber(value))
    local expected=a.startvalue+a.offset+(i-1)*a.granularity
    assert(math.abs(actual-expected)<0.00001,"incorrect native tick: "..value.." vs "..expected)
  end
  return #a.label.tickTexts
end
local function descriptor(t)
  descriptors=descriptors+1
  assert(type(t)=="table")
  return t
end
CreateFontString=descriptor;CreateButton=descriptor;CreateEditBox=descriptor
CreateSliderCell=descriptor;CreateDropDown=descriptor
local lastBar
function CreateStatusBar(bar)
  assert(bar.max>0 and bar.start==bar.current and bar.current>=0 and bar.current<=bar.max)
  lastBar=bar
  return descriptor(bar)
end
function CreateGraph(g)
  graphs=graphs+1
  graphCount=graphCount+1
  assert(graphCount==1 and ticks(g,"xAxis")+ticks(g,"yAxis")<=40)
  local data=0
  for _,record in ipairs(g.datarecords) do
    assert(record.mouseovertext~="" and record.marker.size>=2)
    data=data+#record.data
  end
  assert(data<=200)
  assert(#g.datarecords>0 and g.size.height>0)
  for _,record in ipairs(g.datarecords) do assert(#record.data>=2 and record.line.width>0) end
  return descriptor(g)
end
function CreateTable(header,content,widths)
  assert(#content>0 and #widths==expectedColumns)
  for _,w in ipairs(widths) do assert(w>0) end
  panes=panes+1
  return panes
end
`;
const tests=`
local guideHeight=0
-- X4 9.00 also validates rows in native UpdateFrame, after the Lua Helper
-- builds the descriptors. A slider must be the only interactive cell.
local controls={button=true,editbox=true,dropdown=true,checkbox=true,slidercell=true}
local function checkSliderRow(row,pane,index)
  if pane==4 and row[6].type=="editbox" and row[4].type=="button" and row[11].type=="button" then
    assert(row[4].properties.text.text=="-" and row[11].properties.text.text=="+","Non-ASCII +/- control")
    for _,i in ipairs({4,6,11}) do
      local p=row[i].properties
      assert(p.text.halign=="center" and p.text.x==0 and p.text.y==0,"Stepper alignment")
      assert(p.height==row[4].properties.height,"Stepper control height")
    end
  end
  local slider,count=nil,0
  for col,cell in ipairs(row) do
    if controls[cell.type] then count=count+1 end
    if cell.type=="slidercell" then slider=col end
  end
  if slider then
    assert(count==1,string.format("X4 UpdateFrame: slidercell conflicts with another control [pane: %d, row: %d, col: %d]",pane,index,slider))
  end
end
function widgetPrototypes.frame:display()
  lastBar=nil
  graphCount=0
  edits={}
  local bounds={}
  assert(self.properties.x==0 and self.properties.y==0 and self.properties.width==Helper.viewWidth and self.properties.height==Helper.viewHeight)
  assert(tabScript==ui.onTabScroll and #ui.tabScrollMap==1)
  local nav=self.content[1]
  assert(ui.topLevelID=="x4m_exchange" and nav.properties.tabOrder==20 and #nav.rows==3,"native tabs missing")
  local navBottom=nav.properties.y+nav:getFullHeight()
  assert(self.content[2].properties.y>navBottom and navBottom>0)
  local barWidth=nav.properties.width
  if barWidth==0 then
    barWidth=2*Helper.topLevelConfig.inputSize+(nav.numcolumns-2)*Helper.topLevelConfig.iconSize+(nav.numcolumns-1)*Helper.borderSize
  end
  assert(math.abs(2*nav.properties.x+barWidth-Helper.viewWidth)<=1,"bar is off centre")
  barCells={}
  local count=0
  for index,cell in ipairs(nav.rows[2]) do
    if cell.type=="button" then
      local icon=cell.properties.icon.icon
      barCells[icon]=cell
      if icon=="pi_statistics" then
        count=count+1
        assert(cell.properties.active and not cell.handlers.onClick,"active tab must not reopen the desk")
        assert(nav.rows[2][index-1].properties.icon.icon=="tlt_map")
      end
    end
  end
  assert(count==1 and barCells.tlt_map and barCells.tlt_playerinfo and barCells.tlt_help)
  assert(barCells[docked and "tlt_docked" or "tlt_shipinteractions"])
  assert(nav.rows[3][1].properties.text=="星海交易所","wrong active tab name")
  navCount=navCount+1
  for index,t in ipairs(self.content) do
    local a=t.properties
    local j=a.tabOrder
    local isNav=t==nav
    assert(isNav or j==index-1)
    if not isNav then assert(a.y>navBottom,"market table overlaps navigation") end
    local height=t:getVisibleHeight()
    if ui.page==5 and not isNav then
      assert(j==1 and t:getFullHeight()<=t:getMaxVisibleHeight(),"guide outside the visible table")
      if Helper.viewWidth==1920 and Helper.viewHeight==1080 then
        guideHeight=math.max(guideHeight,t:getFullHeight())
        assert(t:getFullHeight()<=873,"guide exceeds the reported 873 px available in X4")
      end
    end
    if j==2 and (ui.page==10 or ui.page==11) then
      assert(not t:hasScrollBar(),"faction or rankings table clipped")
    end
    if (j==6 and ui.research==3) or (j==2 and (ui.page==6 or ui.page==7 or ui.page==8)) then
      assert(not t:hasScrollBar(),string.format("profile or connection page clipped at %dx%d: %d > %d",
        Helper.viewWidth,Helper.viewHeight,t:getFullHeight(),t:getMaxVisibleHeight()))
    end
    assert(a.x+a.width<=self.properties.width and a.y+height<=self.properties.height,"pane outside frame")
    for _,r in ipairs(bounds) do
      assert(a.x+a.width<=r.x or r.x+r.w<=a.x or a.y+height<=r.y or r.y+r.h<=a.y,"overlap")
    end
    bounds[index]={x=a.x,y=a.y,w=a.width,h=height}
    for index,r in ipairs(t.rows) do
      checkSliderRow(r,j,index)
      for _,c in ipairs(r) do
        if c.handlers and c.handlers.onEditBoxActivated then edits[c.properties.description]=c.handlers end
        if c.handlers and c.handlers.onDropDownConfirmed then edits[c.properties.mouseOverText]=c.handlers end
        if not isNav and c.type=="button" and c.properties.active then
          local label=c.properties.text.text
          clicks[label]=c.handlers.onClick;clicks[j.."/"..label]=c.handlers.onClick
        end
      end
    end
    expectedColumns=isNav and t.numcolumns or 12
    assert(widgetHelpers.table.createDescriptor(t))
  end
  ui.viewCreated(5,table.unpack(self.content))
  assert(ui.topLevelTable==nav and ui.tables[1]==self.content[2] and #ui.tables==#self.content-1)
  if ui.data then assert(#self.functionCells>0,"countdown not registered") end
  frames=frames+1
end
function widgetPrototypes.frame:update() end
dofile("extension/x4m_exchange/ui/locale.lua")
dofile("extension/x4m_exchange/ui/market.lua")
if not publicBuild then dofile("extension/x4m_exchange/ui/live.lua") end
Helper.createTopLevelConfig()
local function topTest(id,lock,accelerated)
  local host={name="Host",cleanup=function() cleaned=true end}
  local frame=Helper.createFrameHandle(host,{layer=5,width=Helper.viewWidth,height=200,x=0,y=0})
  docked=id=="docked";seta=accelerated;opened=nil;cleaned=false
  local height,width=Helper.createTopLevelTab(host,id,frame,"",lock,false,true)
  assert(height>0 and width<Helper.viewWidth)
  local row=frame.content[1].rows[2]
  local found=0
  for i,c in ipairs(row) do
    if c.properties.mouseOverText=="星海交易所" then
      assert(c.properties.icon.icon=="pi_statistics" and row[i-1].properties.icon.icon=="tlt_map")
      assert(c.properties.active==not lock)
      found=found+1
      if not lock then
        c.handlers.onClick()
        assert(opened==ui.name and cleaned and seta==accelerated)
      end
    end
  end
  assert(found==1,"expected a single exchange tab after Map")
end
topTest("docked",false,true);topTest("cockpit",false,true);topTest("",false,true)
topTest("map",false,false);topTest("docked",true,false)
for _,mode in ipairs({"docked","cockpit"}) do
  for i,entry in ipairs(Helper.topLevelMenus) do
    if entry.id=="x4m_exchange" then table.remove(Helper.topLevelMenus,i);break end
  end
  menu.mode=mode;docked=mode=="docked";seta=true;cleaned=false;opened=nil
  local f=Helper.createFrameHandle(menu,{layer=5,width=Helper.viewWidth,height=600,x=0,y=0})
  menu.createTopLevel(f)
  local tab=f.content[1]
  assert(#f.content==1 and #tab.rows==4 and menu.topLevelOffsetY==tab:getFullHeight()+tab.properties.y)
  local entry=tab.rows[4][2]
  assert(entry.properties.text.text=="星海交易所" and entry.properties.active)
  entry.handlers.onClick();assert(opened==ui.name and cleaned and seta)
  topTest(mode,false,true)
end
ui.onShowMenu()
local function receive(name)
  quote=dofile("local/lua/"..name..".lua")
  if ui.data then quote["$rev"]=math.max(quote["$rev"],ui.data.rev+1) end
  signal("X4M_Snapshot",404);ui.onUpdate()
end
local function click(name)
  local fn=assert(clicks[name],"missing "..name)
  fn();ui.onUpdate()
end
local function switchAway(icon,destination)
  local wasSeta=seta
  request=nil;opened=nil
  if icon=="left" or icon=="right" then
    tabScript(icon)
  elseif icon=="close" then
    for _,c in ipairs(ui.topLevelTable.rows[1]) do
      if c.handlers and c.handlers.onClick then c.handlers.onClick();break end
    end
  else
    local btn=assert(barCells[icon],icon)
    assert(btn.properties.active and btn.handlers.onClick,icon)
    btn.handlers.onClick()
  end
  assert(opened==destination and seta==wasSeta,"incorrect native target for "..icon)
  assert(request and request.cmd=="leave" and not tabScript and not ui.active)
  assert(not ui.data and not ui.frame and not ui.topLevelID and not ui.topLevelTable)
end
receive("empty-account")
-- The actual X4 helper resolves and transfers to the destination, including
-- dock/flight changes, another mod's tab, controller arrows and the close chevron.
do
  local other={id="third_party",menu="OtherMenu",param={0,0},name="Other",shortcut="",icon="mock_other"}
  table.insert(Helper.topLevelMenus,other)
  for _,v in ipairs({{"tlt_map","MapMenu"},{"tlt_docked","DockedMenu"},{"tlt_shipinteractions","DockedMenu"},
      {"tlt_playerinfo","PlayerInfoMenu"},{"tlt_research","ResearchMenu"},{"tlt_help","HelpMenu"},
      {"mock_other","OtherMenu"},{"left","MapMenu"},{"right","EncyclopediaMenu"},{"close"}}) do
    controller=v[1]=="left" or v[1]=="right"
    docked=v[1]=="tlt_docked";seta=not docked
    if v[1]=="tlt_playerinfo" then click("星海新闻") end
    if v[1]=="tlt_research" then click("银行上市") end
    if v[1]=="tlt_help" then click("使用说明") end
    ui.dirty=true;ui.onUpdate()
    if controller then
      ui.editing="quantity";tabScript(v[1]);assert(ui.active,"tab scroll during an edit")
      ui.editing=nil
    end
    switchAway(v[1],v[2])
    ui.onShowMenu()
    assert(request.cmd=="open" and navCount==frames)
    receive("empty-account")
  end
  assert(table.remove(Helper.topLevelMenus)==other)
  for i,entry in ipairs(Helper.topLevelMenus) do
    if entry.id=="x4m_exchange" then table.remove(Helper.topLevelMenus,i);break end
  end
  controller=false;docked=false;seta=false
  ui.dirty=true;ui.onUpdate()
  assert(barCells.pi_statistics and not barCells.mock_other)
end
assert(clicks["4/前往入金"] and not clicks["4/买入现货 · 开新仓"])
request=nil
if publicBuild then
assert(not ui.live and not clicks["网页交易"] and not clicks["网页交易 · 受限"])
click("势力档案");assert(ui.page==10);click("返回交易台")
click("资金排行");assert(ui.page==11);click("返回交易台")
click("前往入金");assert(not clicks["预览入金"] and not request)
click("交易台")
else
click("网页交易 · 受限")
assert(ui.page==8 and ui.live.problem:find("受保护") and not ui.live.active and not request)
click("重试连接");assert(ui.page==8 and not request)
click("返回上一页");assert(ui.page==1)
protected=false
click("前往入金");assert(not clicks["预览入金"] and not request)
click("交易台");click("网页交易")
assert(ui.page==8 and ui.live.problem:find("SirNukes") and not ui.live.active and not request)
click("返回上一页")
end
receive("first-quote")
click("K 线");click("6/公司资料")
-- Same transition as a newly listed company after nine game minutes.
assert(clicks["6/展开资料"] and not ui.probe)
local asset=quote["$items"][1]
asset["$periods"]={}
for i=1,3 do
  table.insert(asset["$bars"],{["$t"]=i*3,["$o"]=15034,["$h"]=16080,["$l"]=15034,["$c"]=15056+i*100})
end
signal("X4M_Snapshot",404);ui.onUpdate()
assert(ui.probe and #ui.probe.bars==4 and clicks["6/资料下页"] and clicks["3/公司详情"])
click("6/资料下页");assert(ui.profilePage==2)
click("3/公司详情");assert(ui.page==1 and ui.research==3);click("6/展开资料");assert(ui.page==7 and clicks["2/逐站账本"])
click("返回交易台");assert(ui.profilePage==2 and ui.probe)
click("5/持仓 0");click("分时")
do
  receive("observation")
  local function includes(part)
    for _,r in ipairs(ui.tables[2].rows) do
      for _,cell in ipairs(r) do
        local s=cell.type=="text" and cell.properties.text
        if type(s)=="string" and s:find(part,1,true) then return true end
      end
    end
    return false
  end
  for _,size in ipairs({{1280,720,1},{1920,1080,1.25},{3840,2160,2}}) do
    Helper.viewWidth=size[1];Helper.viewHeight=size[2];zoom=size[3]
    Helper.createTopLevelConfig()
    click("3/公司详情");click("6/展开资料")
    while not includes("外部交付有价件数 30/50") and clicks["2/资料下页"] do
      assert(ui.detailPage<20);click("2/资料下页")
    end
    assert(includes("金额 — 收付款未核验"))
    click("2/逐站账本")
    assert(ui.page==6 and request.cmd=="scope" and request.value==1)
    assert(includes("发 50    重复通知 1") and includes("库存变动扣除收发后 0 件"))
    receive("production")
    click("资产与配方")
    assert(includes("61,066,553.00") and not ui.drawFailure)
    local pages=1
    while not includes("86.11%") and clicks["2/下一页"] do
      assert(pages<10);pages=pages+1;click("2/下一页")
    end
    assert(includes("86.11%") and not ui.drawFailure)
    click("本地船厂")
    receive("supply")
    assert(includes("账面缺口 60,000") and includes("仍缺 25,000") and includes("0 跳") and not ui.drawFailure)
    click("公司基地")
    receive("forecast")
    click("经营预测")
    assert(includes("-12,815.31") and includes("可持续交付 750.0") and not ui.drawFailure)
    receive("statement")
    for _,tab in ipairs({"本站报表","企业合并表"}) do
      click(tab)
      assert(includes("无独立收付款依据") and not ui.drawFailure)
      local count=1
      while not includes("908,281.60") and clicks["2/下一页"] do
        assert(count<12);count=count+1;click("2/下一页")
      end
      assert(includes("908,281.60") and not ui.drawFailure)
    end
    click("库存与报价")
    receive("observation")
    click("返回资料");assert(request.cmd=="scope" and request.value==0)
    click("返回交易台")
  end
end
receive("first-quote")
-- Same incomplete price and history that left the 1.12 loading frame visible.
local damaged=quote["$items"][1]
damaged["$price"]=nil
damaged["$tape"][1]["$c"]=nil
damaged["$bars"][1]["$h"]=nil
local before=panes
signal("X4M_Snapshot",404);ui.onUpdate()
assert(panes==before+7 and not ui.simple and not ui.drawFailure)
assert(ui.data.items[1].unpriced and not clicks["4/买入现货 · 开新仓"])
click("星海新闻");click("交易台");click("K 线");click("MACD");click("分时")
assert(not ui.simple and not ui.drawFailure)
receive("first-quote")
assert(not ui.data.items[1].unpriced and clicks["4/买入现货 · 开新仓"])
receive("position")
click("4/补仓");receive("pending-add");click("确认执行");receive("added")
click("4/追加保证金");click("开新仓");click("合约");click("限价")
receive("full")
click("合约");click("100×");click("MACD")
for _,m in ipairs({{1280,720,1},{1366,768,1},{1920,1080,1},{1920,1080,1.25},{2560,1440,1.5},{3440,1440,1.25},{3840,2160,2}}) do
  Helper.viewWidth=m[1];Helper.viewHeight=m[2];zoom=m[3]
  Helper.createTopLevelConfig()
  click("分时");click("1800 分钟");click("放大图表")
  assert(ui.chartWide and ui.probe.step==30 and not clicks["4/合约"])
  click("K 线");assert(ui.probe.step==60 and not ui.simple)
  click("还原图表");click("90 分钟");assert(not ui.chartWide and ui.probe.step==3)
  click("分时");click("K 线");click("6/公司资料")
  while clicks["6/资料下页"] do
    local prior=ui.profilePage;click("6/资料下页")
    assert(ui.profilePage==prior+1 and ui.profilePage<60)
  end
  assert(clicks["6/资料上页"])
  click("6/展开资料");assert(ui.page==7)
  click("2/势力资料");assert(ui.page==10)
  click("下一势力");click("上一势力")
  click("国力对比");assert(ui.compare)
  click("交换左右");click("返回档案");assert(not ui.compare)
  click("返回交易台");click("5/持仓 2")
  click("星海新闻");click("星门联播");click("股海名舰");click("资金排行")
  click("专业");click("富豪榜");click("央行");click("实业资本");click("我的排名");assert(ui.page==11 and ui.rankFocus==0)
  click("返回交易台");click(ui.narrow and "说明" or "使用说明")
  for j,topic in ipairs({"新手入门","看盘与消息","买卖与持仓","合约与风控","银行与上市","交易时段"})do
    click(topic);assert(ui.page==5 and ui.guide==j and #ui.tables[1].rows>5)
  end
  click("返回交易台")
end
click("持仓委托");click("委托 1");click("成交");click("星海新闻")
quote["$news"]={{["$minute"]="3",["$category"]=1,["$text"]="公告"},{["$id"]="1",["$category"]=3,["$text"]="测试",["$asof"]="0"}}
signal("X4M_Snapshot",404);ui.onUpdate()
click("交易台");click("6/新闻");click("5/持仓 2");click("星海新闻")
click("银行上市");click("星海信贷");click("信用报告");click("申购与上市");click("使用说明");click("交易台")
receive("xenon")
assert(ui.data.items[ui.data.selected].code=="XEN-S" and #ui.data.related>=2)
for _,m in ipairs({{1280,720,1},{1920,1080,1.25},{3840,2160,2}}) do
  Helper.viewWidth=m[1];Helper.viewHeight=m[2];zoom=m[3]
  Helper.createTopLevelConfig()
  click("分时");click("3/相关消息 "..#ui.data.related);assert(ui.page==1 and ui.research==2);click("6/展开关联")
  click("关联动态");click("直接报道");click("返回交易台")
  click("3/公司详情");assert(ui.page==1 and ui.research==3);click("6/展开资料");click("2/相关消息 "..#ui.data.related)
  click("返回资料");click("返回交易台")
  assert(not ui.simple and not ui.drawFailure)
end
receive("max-rank")
click("合约")
for _,m in ipairs({{1280,720,1},{1920,1080,1.25},{3840,2160,2}}) do
  Helper.viewWidth=m[1];Helper.viewHeight=m[2];zoom=m[3]
  Helper.createTopLevelConfig()
  click("200×");click("500×");click("1000×");assert(ui.draft.lev==1000)
  click("4/上限 1000×");assert(ui.page==4 and ui.banking==5 and lastBar and lastBar.current==lastBar.max)
  assert(not edits["个人杠杆上限"] and not clicks["恢复默认 100×"] and not clicks["使用等级上限"])
  click("返回交易台");assert(ui.page==1 and not ui.simple and not ui.drawFailure)
end
receive("paused-order")
assert(ui.draft.lev<=5 and not clicks["1000×"] and clicks["4/撤单"])
click("持仓委托");click("交易台")
assert(not ui.simple and not ui.drawFailure)
assert(graphs>10 and panes>100 and descriptors>800)
assert(guideHeight>0)
assert(navCount==frames)
print("Native top bar on every frame · switch to map, dock/flight, player, research, help, another mod, controller L/R, close, reopen.")
print(string.format("%s · guide at 1080p (100–125%%) max %d / 873 px",publicBuild and "Public" or "Optional web",guideHeight))
print(string.format("X4 9.00 offline Helper passed: top tabs with SETA and lock, actual axis labels, %d frames, %d panes, %d widget descriptors, %d graphs. No game runtime.",frames,panes,descriptors,graphs))
`;
const helper=[prelude,widgets,top,tabBindings,dockTop,makeAxis].join('\n');
const session=publicBuild=>[helper,'local publicBuild='+publicBuild,tests].join('\n');
// Run player actions with the same two Lua files as the default game package.
const player=session(true).split('receive("empty-account")')[0];
if(process.argv.includes('--player-only')){
  runPlayer(player,resolve(process.argv[3]));
} else {
for(const mode of process.argv.includes('--game-only')?[true]:[true,false]){
const result=spawnSync(process.execPath,[lua,'-'],{input:session(mode),encoding:'utf8',maxBuffer:256*1024});
if(result.error)throw result.error;
if(result.stderr)process.stderr.write(result.stderr);
if(result.status!==0||!result.stdout.includes('X4 9.00 offline Helper passed:'))process.exitCode=1;
process.stdout.write(result.stdout);
}
if(!process.exitCode)runPlayer(player,resolve(process.argv[3]));
}

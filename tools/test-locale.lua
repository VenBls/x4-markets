local mapRef,discovered,operational,unlocked,mapped=804,true,true,true,nil
local api={
 GetCurrentLanguage=function() return language end, GetCurrentGameTime=GetCurTime,
 IsSetaActive=function() return seta end, GetTextWidth=function(s,_,n) return #s*n*0.6 end,
 GetTextHeight=function(_,_,n) return n*1.5 end,
 IsKnownToPlayer=function(n) assert(n==mapRef);return discovered end,
 IsComponentOperational=function(n) return n==mapRef and operational end,
 IsStoryFeatureUnlocked=function(key) assert(key=="x4ep1_map");return unlocked end
}
package.loaded.ffi={C=api,cdef=function() end}
function ConvertStringTo64Bit(s) return tonumber(s) end
function ConvertStringToLuaID(s) return tonumber(s) end
function GetComponentData(id,key)
  assert(key=="idcode")
  return id==804 and packet["$mapcode"] or "NOT-THIS-HQ"
end
function Helper.closeMenuAndOpenNewMenu(m,nextMenu,args)
  assert(m==ui and nextMenu=="MapMenu" and args[1]==0 and args[2]==0 and args[3]==true)
  mapped=args[4]
end
function GetNPCBlackboard(id,key)
  assert(id==404)
  if key=="$X4M_HQ" then return mapRef end
  if key=="$X4M_Area" then return nil end
  assert(key=="$X4M_Exchange_Snapshot");return packet
end
dofile("extension/x4m_exchange/ui/locale.lua")
local locale=assert(Helper.x4mLocale)
assert(locale.english==(language==44))
local L=locale.label
local function check(s,want)
  local actual=locale.display(s)
  assert(actual==want,s.." -> "..actual.." != "..want)
end
check("ARG 华星昇腾基板",language==44 and "ARG HuaWarp Ascend" or "ARG 华星升腾基板")
if language==44 then
  assert(L("—")=="--" and L("★")=="*" and L("☆")=="+")
  assert(L("降序 ↓")=="Descending" and L(" ↓")==" DESC" and L(" ↑")==" ASC")
  assert(L("涨至 ≥")=="Rise >=" and L("跌至 ≤")=="Fall <=")
end
-- Apply format cases
if language==44 then
  check("ARG 在岗 20 人，模块开工 4/8。交付同类船 3 艘。","ARG has 20 workers, 4/8 modules running. Same-class deliveries 3.")
end
dofile("extension/x4m_exchange/ui/market.lua")
assert(Helper.topLevelMenus[3].name==L("星海交易所"))
OpenMenu(ui.name);ui.onUpdate()
assert(ui.topLevelID=="x4m_exchange" and ui.frame.navLabel==L("星海交易所"))
click(L("使用说明"));assert(has(L("第一笔现货交易")))
click(L("交易时段"));assert(#labels>5)
click(L("交易台"));show()
assert(not ui.live and not buttons[L("网页交易")])
assert(ui.data.regions[1].lens.note and ui.data.mapstate=="known")
assert(ui.data.items[ui.data.selected].code==packet["$items"][packet["$selected"]]["$code"])
local function englishOnly(s)
  if language==44 then
    assert(not s:find("[\228-\233]"),"untranslated: "..s)
    -- The English font includes the Latin-1 middle dot and multiplication
    -- sign, but not Unicode arrows, em dashes, stars or CJK punctuation.
    assert(not s:find("[\226-\244]"),"missing English glyph: "..s)
  else
    assert(not s:find("昇",1,true),"missing Chinese glyph: "..s)
  end
end
local function scan()
  for _,s in ipairs(labels)do englishOnly(s) end
  for s,_ in pairs(buttons)do englishOnly(s) end
end
scan()
do
  loadPacket("forecast")
  click("3/"..L("公司详情"));click("6/"..L("展开资料"))
  click("2/"..L("逐站账本"),"scope");click(L("经营预测"));scan()
  for _,v in ipairs({"1102.5","750.0","-12,815.31","35,000",language==44 and "Weighted external" or "外销加权价"})do assert(has(v),v) end
  click(L("返回资料"),"scope");click(L("返回交易台"))
  loadPacket("supply")
  click("3/"..L("公司详情"));click("6/"..L("展开资料"))
  click("2/"..L("本地船厂"),"scope");scan()
  for _,v in ipairs({"60,000","52,000","35,000","25,000",language==44 and "0 gates" or "0 跳"})do assert(has(v),v) end
  click(L("返回资料"),"scope");click(L("返回交易台"))
  loadPacket("statement")
  click("3/"..L("公司详情"));click("6/"..L("展开资料"))
  click("2/"..L("逐站账本"),"scope")
  click(L("本站报表"));scan()
  assert(has("57,444.66") and has("2,090.00") and has("908,281.60"))
  click(L("企业合并表"));scan()
  assert(has(language==44 and "Internal transfers excluded 100" or "内部调拨抵销 100"))
  assert(has(language==44 and "Payments unverified" or "无独立收付款依据"))
  click(L("库存与报价"));click(L("返回资料"),"scope");click(L("返回交易台"))
  loadPacket("production")
  click("3/"..L("公司详情"));click("6/"..L("展开资料"))
  click("2/"..L("逐站账本"),"scope");click(L("资产与配方"));scan()
  for _,v in ipairs({"61,066,553.00","56,767.60","193.09","677.06","86.11%","22",language==44 and "First shortage" or "最先耗尽"})do
    assert(has(v),v)
  end
  click(L("库存与报价"));click(L("返回资料"),"scope");click(L("返回交易台"))
  loadPacket("observation")
  click("3/"..L("公司详情"));click("6/"..L("展开资料"))
  local pages={}
  local nextPage="2/"..L("资料下页")
  repeat
    scan();assert(ui.page==7 and #pages<20)
    pages[#pages+1]=table.concat(labels,"\n")
    if not buttons[nextPage] or not buttons[nextPage].active then break end
    click(nextPage)
  until false
  local text=table.concat(pages,"\n")
  for _,s in ipairs(language==44 and {"Known pilot sites","Running 2/3","Awaiting inputs 1","no positive ask 1",
      "Priced external units 30/50","Payments unverified"} or
      {"实物观测","运行模块 2/3","等原料 1","无正卖价 1","外部交付有价件数 30/50","收付款未核验"})do
    assert(text:find(s,1,true),s)
  end
  click("2/"..L("逐站账本"),"scope");scan()
  assert(has(language==44 and "Stock change after flows 0 units" or "库存变动扣除收发后 0 件"))
  assert(has(language==44 and "Out 50    Repeats 1" or "发 50    重复通知 1"))
  click(L("返回资料"),"scope");click(L("返回交易台"))
end
for _,name in ipairs({"full","position","added","xenon","historic","max-rank","first-quote"})do
  loadPacket(name)
  for _,s in ipairs(ui.data.items)do
    for _,k in ipairs({"name","industry","good","analogy","hint","why","detail","hq"})do
      if s[k] then englishOnly(s[k]) end
    end
  end
  for _,v in ipairs(ui.data.news)do englishOnly(v.text);englishOnly(v.source or "") end
  scan()
end
for _,size in ipairs({{1920,1080,1},{1280,720,1.1}})do
  resize(size[1],size[2],size[3])
  click(L(ui.narrow and "说明" or "使用说明"))
  for _,tab in ipairs({"新手入门","看盘与消息","买卖与持仓","合约与风控","银行与上市","交易时段"})do
    click(L(tab));assert(#labels>8);scan()
  end
  click(L("银行上市"));scan()
  click(L("信用报告"));scan()
  assert(has(L("授信依据    /    自 ")) and has(L(" / 15。")))
  click(L("星海信贷"));scan()
  click(L("申购与上市"));scan()
  click(L("交易员等级"))
  assert(next(drop)==nil and has("1,000") or (next(drop)==nil and has("1000")));scan()
  click(L("交易台"))
  click(L("资金排行"));assert(has(L("资金排行   ")));scan()
  click(L("我的排名"));assert(has(L("最大持仓  ")) and ui.rankFocus==0)
  for _,section in ipairs({"主权与平准","央行","专业","实业资本","全部席位"})do
    click(L(section));assert(has(L("最大持仓  ")));scan()
    for _,pane in ipairs(current.panels) do
      assert(pane:getFullHeight()<=pane.opts.maxVisibleHeight+1,"rank display clipped")
    end
  end
  assert(ui.metric=="nav" and not ui.lowFirst)
  click(L("富豪榜"));assert(ui.rankGroup==6 and ui.rankFocus==0 and has(L("累计交易损益 ")));scan()
  click(L("净值 Cr")..L(" ↓"));assert(ui.metric=="nav" and ui.lowFirst)
  click(L("升序 ↑"));assert(not ui.lowFirst)
  click(L("星海新闻"))
  for _,section in ipairs({"星闻总汇","实锤财经","各执一舰","舱位告急","钱包有话说","谣言粉碎舰","星门联播","造舰有财","舰闻前线","道听途赚","股海名舰"}) do
    click(L(section));assert(#labels>4);scan()
  end
  local oldnews=packet["$news"]
  local function report(key,source,category,text)
    return {["$source"]=source,["$key"]=key,["$category"]=category,["$text"]=text,["$id"]=1,["$minute"]=10}
  end
  packet["$news"]={report("ARG-claim-10","ARG 单方战报",2,"#claim"),report("ARG-damage-10","战损核验",5,"#audit"),
    report("ARG-LANE-10","航路通报",3,"#lane"),report("INT-EASE-ARG-10","道听途说",2,"#hearsay"),
    report("INT-EASE-ARG-10","政策核验",5,"#policy"),report("TEL-BUILD-10","船坞交付",1,"#yards"),
    report("7-10","商会传闻",2,"#rumour"),report("7-09","账户",4,"#ledger")}
  show()
  local stories={"claim","audit","lane","hearsay","policy","yards","rumour","ledger"}
  for _,route in ipairs({{"实锤财经","yards"},{"各执一舰","claim"},{"舱位告急","lane"},{"钱包有话说","ledger"},
    {"谣言粉碎舰","audit policy"},{"星门联播","hearsay policy"},{"造舰有财","yards"},{"舰闻前线","claim audit lane"},
    {"道听途赚","hearsay rumour"},{"股海名舰",""}}) do
    click(L(route[1]));scan()
    for _,tag in ipairs(stories) do
      assert((not not has("#"..tag))==(route[2]:find(tag,1,true)~=nil),route[1].." "..tag)
    end
  end
  packet["$news"]={{["$source"]="人物动态",["$category"]=1,["$id"]=1,["$key"]="TAPE-1-10",
     ["$seat"]=14,["$minute"]=10,["$text"]="ARG「仓位不菲特」对 ARG-07 增持 23 份，现持 100 份。"}}
  local originalLeague=packet["$league"]
  packet["$league"]={{["$role"]=4,["$home"]=1,["$key"]=14,["$nav"]=120000,["$operator"]="Default Company"}}
  show();scan();assert(buttons[L("看席位")] and has(L("林恩·沃德")) and not has(L("仓位不菲特")))
  click(L("看席位"));assert(ui.page==11 and ui.rankFocus==14 and has(L("专业交易员")));scan()
  assert(buttons["ARG · "..L("林恩·沃德")])
  packet["$league"]=originalLeague
  -- A pre-1.19 saved headline has only its original text. Its assessment must
  -- survive a change of UI language as well as a later, explicitly tagged review.
  local first=report("1-10","商会传闻",2,"ARG-01 货商称货源吃紧，五分钟后核验")
  first["$id"]=ui.data.selected
  packet["$news"]={first};show()
  local item=assert(ui.data.related[1])
  assert(item.impact==1 and item.status=="rumour" and item.why==L("议价增强"),item.text)
  local follow=report("1-15","核验台",5,"ARG-01 缺货传闻未获证实")
  follow["$id"]=first["$id"];follow["$minute"]=15;follow["$reviewOf"]=10;follow["$event"]="unconfirmed"
  packet["$news"][2]=follow;show()
  item=assert(ui.data.related[1])
  assert(item.impact==0 and item.why==L("证据不足") and ui.data.related[2].superseded)
  if language==44 then
    assert(L("利好")=="Bullish" and L("利空")=="Bearish" and L("中性")=="Neutral")
    assert(item.why=="Weak evidence")
  end
  packet["$news"]=oldnews;show()
  click(L("交易台"))
end
local native="CN 混合 Name ABC"
packet["$regions"][1]["$official"]=native
packet["$regions"][1]["$lore"]=string.rep(native.."  ",20)
show();click(L("势力档案"))
assert(has(L("市场偏好 · 交易所模型")) and has(native))
click(L("国力对比"));assert(ui.compare and points>100 and points<=200 and has(native))
packet["$regions"][1]["$official"]="Argon";show();scan()
selectOption(L("右侧势力"),3);assert(ui.peer==3 and ui.country==1)
click(L("交换左右"));assert(ui.country==3 and ui.peer==1)
selectOption(L("左侧势力"),1);assert(ui.country==1 and ui.peer==3)
click(L("返回档案"));click(L("下一势力"));assert(ui.country==2)
selectOption(L("选择势力"),1);assert(ui.country==1)
click(L("返回交易台"));assert(buttons[L("定位总部")].active)
for _,state in ipairs({"unknown","pending","network"})do
  packet["$mapstate"]=state;show()
  assert(not buttons[L("定位总部")])
end
packet["$mapstate"]="known";show()
unlocked=false;click(L("定位总部"));assert(ui.active and not mapped);unlocked=true
operational=false;click(L("定位总部"));assert(ui.active and not mapped);operational=true
discovered=false;click(L("定位总部"));assert(ui.active and not mapped);discovered=true
mapRef=806;click(L("定位总部"));assert(ui.active and not mapped);mapRef=804
click(L("定位总部"),"leave")
assert(not ui.active and mapped==804)
print("Locale OK",language,frames,"frames, guide, rank, native names and HQ callbacks")

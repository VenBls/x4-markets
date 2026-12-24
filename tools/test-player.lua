-- Play like a pilot with the native X4 Helper. deliver() executes the request
-- in the MD interpreter and supplies the resulting blackboard snapshot.
local function present(data)
  if not data then return end
  quote=data
  signal("X4M_Snapshot",404);ui.onUpdate()
  assert(not ui.drawFailure and not ui.simple,"unexpected fallback")
end
local function transactStep(label,command)
  request=nil
  click(label)
  assert(request and request.cmd==command,label.." expected "..command)
  present(deliver(request))
end
local function order(label,command)
  transactStep(label,command)
  assert(ui.data.pending==command,ui.data.message)
  transactStep("确认执行","confirm")
  assert(ui.data.pending=="",ui.data.message)
end
local function editInput(name,str)
  local event=assert(edits[name],"missing input "..name)
  event.onEditBoxActivated(0);event.onEditBoxDeactivated(0,str,true);ui.onUpdate()
end
local function chooseOption(name,id)
  local event=assert(edits[name],"missing dropdown "..name)
  event.onDropDownActivated(0);event.onDropDownConfirmed(0,tostring(id));event.onDropDownDeactivated(0)
  ui.onUpdate()
end
local function tick(n,what)
  present(nextQuote(what or "tick",n))
end
local function pick(code)
  local s
  for _,item in ipairs(ui.data.items) do if item.code==code then s=item end end
  assert(s and s.valid,code)
  click("清空");click(({"股票","指数","外汇","期货"})[s.kind])
  editInput("检索",code)
  if ui.data.selected~=s.id then transactStep(s.name,"select") end
  assert(ui.data.selected==s.id,code)
end
local function closePosition()
  local id=ui.data.positions[1].ticket
  click("4/平仓");order("预览平仓  #"..id,"close")
  assert(ui.data.holding==0,ui.data.message)
end
local function reopenDesk(icon,destination)
  local old=ui.data
  if icon then
    switchAway(icon,destination)
    present(deliver(request))
  else
    transactStep("关闭","leave")
  end
  assert(not ui.active and not ui.data)
  request=nil;ui.onShowMenu()
  assert(request and request.cmd=="open")
  present(deliver(request))
  assert(ui.active and ui.data and ui.data.selected==old.selected and ui.data.pending=="")
  assert(ui.data.cash==old.cash and ui.data.wallet.balance==old.wallet.balance)
  assert(ui.data.holding==old.holding and ui.data.orders==old.orders and ui.data.debt==old.debt)
  assert(ui.data.locked==old.locked and ui.data.frozen==old.frozen)
end

assert(request and request.cmd=="open")
present(deliver(request))
assert(not ui.live and not clicks["网页交易"] and not clicks["网页交易 · 受限"])
assert(ui.data.cash==0 and ui.data.bank.available==0)
-- Use the actual Helper table row metadata to browse, not the mouse handler.
do
  local first=ui.data.selected
  for _,delta in ipairs({1,-1}) do
    local list=ui.tables[2]
    local idx=assert(list.selectedrow)+delta
    local data=list.rows[idx].rowdata
    assert(data.quote and list.selectedcol==2)
    request=nil
    ui.onRowChanged(idx,data,list,nil,nil,"user")
    assert(request and request.cmd=="select" and request.value==data.quote)
    present(deliver(request))
    assert(ui.data.selected==data.quote and ui.tables[2].properties.defaultInteractiveObject)
  end
  assert(ui.data.selected==first)
end
click("前往入金");click("星海信贷")
assert(not clicks["预览借款"] and not clicks["全部额度"])
click("资金划转")
click("20%");assert(ui.wire.amount==math.floor(ui.data.wallet.balance/5))
editInput("转账金额","1128232")
transactStep("预览入金","deposit");assert(ui.data.pending=="deposit")
reopenDesk("tlt_map","MapMenu")
assert(ui.data.cash==0 and not clicks["确认执行"])
click("前往入金");editInput("转账金额","1128232")
order("预览入金","deposit");tick(3)
local wallet=ui.data.wallet.balance
click("星海信贷")
assert(ui.data.bank.limit==5000000 and ui.data.bank.profile.rising==3)
-- Manual entry, shortcut and maximum all arrive at the same principal.
editInput("借款金额","50,000")
transactStep("预览借款","loan")
assert(ui.data.amount==5000000 and ui.data.term==2 and ui.data.cash==112823200)
transactStep("取消","dismiss");assert(ui.data.debt==0)
click("20,000");click("4 小时 · 3.60%")
transactStep("预览借款","loan");assert(ui.data.amount==2000000 and ui.data.term==4)
local expired=request
transactStep("取消","dismiss")
click("50,000");click("8 小时 · 6.40%")
transactStep("预览借款","loan");assert(ui.data.amount==5000000 and ui.data.term==8)
transactStep("取消","dismiss")
click("全部额度");click("2 小时 · 2.00%")
order("预览借款","loan")
assert(ui.data.cash==117823200 and ui.data.debt==5100000 and ui.data.due==123)
assert(not clicks["预览借款"] and ui.data.wallet.balance==wallet)
present(deliver(request)) -- repeat the same physical confirm
assert(ui.data.cash==117823200 and ui.data.debt==5100000)
present(deliver(expired));assert(ui.data.pending=="")
click("信用报告");click("资金划转");click("出金 · 股票账户 → 游戏钱包")
assert(ui.data.wallet.available==112723200)
click("50%");assert(ui.wire.amount==56361600 and ui.wire.amount~=ui.data.cash/2)
editInput("转账金额","1127232.01");assert(not clicks["预览出金"])
click("申购与上市");click("50 股");order("申购新股","subscribe")
assert(ui.data.frozen==500000);order("撤回申购","unsubscribe")
assert(ui.data.frozen==0)
click("交易台")
-- Fetch the station ledger from MD on demand, including a second site.
do
  local before=ui.data
  assert(before.items[before.selected].code=="ARG-11" and not before.survey)
  assert(before.observation.sites==3 and before.observation.covered==180)
  click("3/公司详情");click("6/展开资料")
  transactStep("2/逐站账本","scope")
  local first=ui.data.survey
  assert(ui.page==6 and first.number==1 and first.count==3)
  assert(first.observation.covered==60 and first.observation.residual==0)
  transactStep("下一站","place")
  local second=ui.data.survey
  assert(second.number==2 and second.code~=first.code and second.observation.covered==60)
  transactStep("返回资料","scope")
  assert(ui.page==7 and not ui.data.survey and ui.data.observation.asOf==before.observation.asOf)
  assert(ui.data.minute==before.minute and ui.data.items[ui.data.selected].price==before.items[before.selected].price)
  assert(ui.data.cash==before.cash and ui.data.debt==before.debt and ui.data.wallet.balance==before.wallet.balance)
  click("返回交易台")
end
pick("XEN-07");click("合约");assert(not clicks["10×"] and clicks["5×"])
assert(not ui.data.observation and not ui.data.survey)
click("4/上限 5×");assert(ui.page==4 and ui.banking==5)
click("返回交易台");assert(ui.page==1 and ui.draft.side==1 and clicks["4/上限 5×"])
click("现货");assert(not clicks["4/上限 5×"])
click("1,000股");assert(ui.draft.qty==1000)
click("100股");chooseOption("数量步长",10);click("4/-");assert(ui.draft.qty==90)
editInput("数量","7");click("4/+");assert(ui.draft.qty==17)
click("10股");click("4/+");assert(ui.draft.qty==20)
order("买入现货 · 开新仓","buy");assert(ui.data.positions[1].qty==20)
local spot=ui.data.positions[1].ticket
click("4/补仓");click("10股");order("预览补仓  #"..spot,"increase")
assert(ui.data.positions[1].qty==30)
click("4/减仓");editInput("数量","18");click("4/-");order("预览减仓  #"..spot,"reduce")
assert(ui.data.positions[1].qty==22);closePosition()
for _,code in ipairs({"XEN-K","XEN-IX","XEN-CR","XCF-11"}) do
  pick(code)
  if code=="XCF-11" then
    -- The selected future survives leaving the desk. On re-entry the first
    -- quote must immediately render the contract slider, even without a click.
    assert(not clicks["现货"] and clicks["4/上限 5×"])
    reopenDesk()
    assert(not clicks["现货"] and ui.draft.side==1 and clicks["4/上限 5×"])
    click("条件单");click("做空");click("5×");click("市价")
  end
  click("合约");click("做空");click("5×");editInput("数量","10")
  order("做空 · 开新仓","short")
  local p=ui.data.positions[1]
  assert(p.side==-1 and p.lev==5 and p.qty==10 and p.symbol==ui.data.selected)
  if code=="XCF-11" then
    reopenDesk("tlt_playerinfo","PlayerInfoMenu")
    assert(ui.data.positions[1].ticket==p.ticket and clicks["4/上限 5×"])
  end
  click("4/追加保证金");editInput("追加金额","5.50")
  assert(clicks["4/开新仓"] and not clicks["4/上限 5×"])
  order("预览追加保证金  #"..p.ticket,"fund")
  assert(ui.data.positions[1].extra==550)
  closePosition()
end
pick("XEN-S");click("合约");click("做空");click("5×");editInput("数量","100")
order("做空 · 开新仓","short")
local s=ui.data.items[ui.data.selected]
tick(1,"shortage")
assert(ui.data.float>0 and ui.data.items[ui.data.selected].price<s.price)
click("3/相关消息 "..#ui.data.related);assert(ui.page==1 and ui.research==2);click("6/展开关联")
click("关联动态");click("直接报道");click("返回交易台")
click("K 线");click("3/公司详情");assert(ui.page==1 and ui.research==3);click("6/展开资料");click("返回交易台");closePosition()
tick(1,"resupply")
click("银行上市");click("星海信贷")
local before=ui.data.cash
tick(118,"delay");assert(ui.data.minute==123 and ui.data.debt==0)
assert(ui.data.cash==before-5100000 and ui.data.wallet.balance==wallet)
-- A working bid ties up cash. Scheduled collection must not sell a position,
-- cancel the order or use the player's game account to service the debt.
click("20,000");click("2 小时 · 2.00%");order("预览借款","loan")
click("交易台");pick("ARG-11");click("现货");click("限价");editInput("限价","80.00");click("全部")
order("限价买入 · 开新仓","bid")
assert(ui.data.orders==1 and ui.data.cash<ui.data.debt)
reopenDesk("left","MapMenu")
assert(ui.data.orders==1 and ui.data.locked>0)
tick(120,"delay");assert(ui.data.debt>0 and ui.data.bank.misses==1 and ui.data.bank.fees>0)
assert(ui.data.wallet.available==0 and ui.data.wallet.balance==wallet and ui.data.orders==1)
local fees=ui.data.bank.fees
tick(60,"delay");assert(ui.data.bank.fees>fees and ui.data.bank.misses==1)
order("4/撤单","cancel");assert(ui.data.locked==0)
click("银行上市");click("星海信贷");order("偿还贷款","repay")
assert(ui.data.debt==0 and ui.data.bank.cured==1)
local score=ui.data.bank.score
tick(60,"delay");assert(ui.data.bank.score==score+2 and ui.data.wallet.balance==wallet)
click("交易员等级")
local own=ui.data.cash
assert(ui.data.maxlev==5 and not ui.data.access.cap and ui.data.access.xp<120)
assert(lastBar and lastBar.current==ui.data.access.xp and lastBar.max==120)
assert(ui.data.access.rounds>0 and ui.data.access.wins>0)
tick(120)
local earned=ui.data.access.owned
assert(ui.data.cash==own and earned>=10 and ui.data.maxlev==earned)
local rank=ui.data.access
assert(lastBar.current==rank.xp-rank.levels[rank.tier] and lastBar.max==rank.target-rank.levels[rank.tier])
assert(not edits["个人杠杆上限"] and not clicks["使用等级上限"] and not clicks["恢复默认 100×"])
assert(ui.data.maxlev==earned and ui.data.wallet.balance==wallet and ui.data.cash==own)
click("交易台");click("合约");click("10×");assert(ui.draft.lev==10 and not clicks["1000×"])
click("4/上限 "..earned.."×");assert(ui.banking==5 and ui.page==4)
click("资金划转");click("出金 · 股票账户 → 游戏钱包");click("全部")
local outgoing=ui.data.cash
order("预览出金","withdraw")
assert(ui.data.cash==0 and ui.data.wallet.balance==wallet+outgoing)
transactStep("关闭","leave")
print(string.format("Player controls exercised: %d frames, %d panes, %d descriptor calls.",frames,panes,descriptors))

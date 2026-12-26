// Offline bridge between the shipped Lua event handlers and the XML test interpreter.
// Neither a precomputed account response nor a live game is used in this round trip.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';

// The same event boundary drives the lightweight UI and X4's own Helper.
// The optional callback can change the test world between genuine UI actions.
export function runDeskSession(world,prefix,script,advance,observe=()=>{}){
  const {lua,lauxlib,lualib,to_luastring:ls}=createRequire(resolve(prefix,'package.json'))('fengari');
  const L=lauxlib.luaL_newstate();
  lualib.luaL_openlibs(L);
  const {x,runCue,packet}=world;
  world.world.transferResult=0;
  world.cmd('leave');
  let error,events=0;
  function push(v){
    if(v==null)lua.lua_pushnil(L);
    else if(typeof v==='boolean')lua.lua_pushboolean(L,v);
    else if(typeof v==='number' && (v|0)===v)lua.lua_pushinteger(L,v);
    else if(typeof v==='number')lua.lua_pushnumber(L,v);
    else if(typeof v==='string')lua.lua_pushstring(L,ls(v));
    else {
      lua.lua_newtable(L);
      if(Array.isArray(v))v.forEach((item,i)=>{push(item);lua.lua_rawseti(L,-2,i+1)});
      else for(const [k,item] of Object.entries(v)){push(item);lua.lua_setfield(L,-2,ls(k))}
    }
  }
  function register(name,fn){
    lua.lua_pushjsfunction(L,()=>{
      try{return fn()}
      catch(err){error=err;return lauxlib.luaL_error(L,ls(String(err.message)))}
    });
    lua.lua_setglobal(L,ls(name));
  }
  register('deliver',()=>{
    const payload={};
    assert.ok(lua.lua_istable(L,1));
    lua.lua_pushnil(L);
    while(lua.lua_next(L,1)){
      const key=lua.lua_tojsstring(L,-2);
      assert.match(key,/^(cmd|rev|symbol|ticket|qty|lev|limit|amount|term|loanhi|loanlo|value|confirmop|confirmamount|wirehi|wirecr|wirect|trigger|autocap)$/);
      payload['$'+key]=lua.lua_type(L,-1)===lua.LUA_TNUMBER?Math.fround(lua.lua_tonumber(L,-1)):lua.lua_tojsstring(L,-1);
      lua.lua_pop(L,1);
    }
    events++;
    runCue('Input',{param3:payload});
    observe(payload,packet());
    push(packet());return 1;
  });
  register('nextQuote',()=>{
    const action=lua.lua_gettop(L)?lua.lua_tojsstring(L,1):'next';
    const minutes=lua.lua_gettop(L)>1?lua.lua_tonumber(L,2):1;
    advance(action,minutes);
    observe({action,minutes},packet());
    push(packet());return 1;
  });
  try {
    const result=lauxlib.luaL_dostring(L,ls(script));
    if(error)throw error;
    if(result!==lua.LUA_OK)throw Error(lua.lua_tojsstring(L,-1));
    return events;
  } finally {lua.lua_close(L)}
}
export function runLargeWire(world,prefix){
  const total=1234567890123;
  world.player.money=total;
  const stub=readFileSync(new URL('./test-menu.lua',import.meta.url),'utf8').split('-- Optional plain layout trace')[0];
  runDeskSession(world,prefix,stub+`
dofile('extension/x4m_exchange/ui/market.lua')
component='ship';parent.prepareActions();entry.script()
packet=deliver(request);show();click('前往入金')
local function post(label,op)
  click(label,op);packet=deliver(request);show()
  assert(ui.data.pending==op and ui.data.amount==1234567890123)
  click('确认执行','confirm');packet=deliver(request);show()
  assert(ui.data.wallet.last.amount==1234567890123 and has('12,345,678,901.23'))
end
change('转账金额','12345678901.24');assert(not buttons['预览入金'].active)
change('转账金额','12,345,678,901.23');post('预览入金','deposit')
assert(ui.data.cash==1234567890123 and ui.data.wallet.balance==0)
click('出金 · 股票账户 → 游戏钱包')
click('5%');assert(ui.wire.amount==61728394506)
click('全部');post('预览出金','withdraw')
assert(ui.data.cash==0 and ui.data.wallet.balance==1234567890123)
`);
  assert.deepEqual(world.world.transfers,[-total,total]);
}
export function runFlow(world,prefix){
  world.x.$Access.$tier=5;world.x.$Access.$xp=2160; // Established 100x account.
  const {x,packet}=world;
  Object.assign(world.book()[4],{$price:10745,$ref:10745,$ceiling:11820,$bottom:9671,$band:0});
  const advance=()=>{
    // Pin the exogenous quote and the operating anchor for this
    // exact-cent UI test, independently of price discovery tests.
    const s=world.book()[4];s.$price=10789;
    Object.assign(s.$valuation,{$base:10789,$fair:10789,$target:10789,$premium:0});
    world.step();
  };
  const stub=readFileSync(new URL('./test-menu.lua',import.meta.url),'utf8').split('-- Optional plain layout trace')[0];
  const script=stub+`
dofile('extension/x4m_exchange/ui/market.lua')
local function action(label,cmd)
  click(label,cmd)
  packet=deliver(request)
  if packet then show() end
end
local function transact(label,cmd)
  action(label,cmd);assert(ui.data.pending==cmd)
  action('确认执行','confirm')
  assert(ui.data.pending=='',ui.data.message)
end
component='ship';parent.prepareActions();entry.script()
packet=deliver(request);show()
assert(ui.data.cash==0 and ui.data.wallet.available==0 and ui.data.bank.limit==0)
assert(not buttons["买入现货 · 开新仓"].active)
click('前往入金')
assert(ui.page==4 and not buttons['预览入金'].active and not request)
change('转账金额','3928516.99');transact('预览入金','deposit')
assert(ui.data.cash==392851699 and has('实际记账 3,928,516.99 Cr'))
click('出金 · 股票账户 → 游戏钱包');click('全部');transact('预览出金','withdraw')
assert(ui.data.cash==0 and ui.data.wallet.balance==1025000000 and has('3,928,516.99 → 0.00 Cr'))
click('入金 · 游戏钱包 → 股票账户')
change('转账金额','100000.00');transact('预览入金','deposit')
assert(ui.data.cash==10000000 and ui.data.wallet.available==10000000 and ui.data.wallet.gift==0)
click('持仓委托');assert(has('累计盈亏 +0.00'))
click('交易台')
action(ui.data.items[5].name,'select')
click('合约');click('100×')
change('数量','1000')
assert(has('1,074.50 Cr') and has('风险准备金') and has('12,356.75 Cr'))
transact('做多 · 开新仓','long')
assert(ui.data.positions[1].qty==1000 and ui.data.positions[1].lev==100)
packet=nextQuote();show()
assert(has('+440.00') and has('+40.95%'))
click('4/补仓');assert(has('107.45 → 107.67'))
transact('预览补仓  #1','increase')
assert(ui.data.holding==1 and ui.data.positions[1].entry==10767 and ui.data.float==44000)
click('4/追加保证金');change('追加金额','1000')
transact('预览追加保证金  #1','fund')
assert(ui.data.positions[1].margin==315340)
click('4/自动追保 / 到价平仓');change('累计上限','825.50')
  transact('预览自动追保','autofund');assert(ui.data.positions[1].autoCap==82550)
  click('4/自动追保 / 到价平仓');click('涨至平仓');change('平仓价','110')
  transact('预览到价平仓','atexit')
  assert(ui.data.positions[1].exitWhen==1 and ui.data.positions[1].exitPrice==11000)
  click('4/自动追保 / 到价平仓');transact('撤销平仓','noexit')
  assert(ui.data.positions[1].exitWhen==0)
  click('4/自动追保 / 到价平仓');transact('关闭追保','stopfund')
  assert(ui.data.positions[1].autoCap==0)
  click('4/减仓');click('25%');transact('预览减仓  #1','reduce')
assert(ui.data.positions[1].qty==1500 and ui.data.positions[1].extra==75000)
click('合约');click('做空');click('10×');change('数量','1507')
assert(has('先抵反向仓') and has('1,500'))
transact('做空 · 先抵仓','short')
assert(ui.data.holding==1 and ui.data.positions[1].ticket==2)
assert(ui.data.positions[1].side==-1 and ui.data.positions[1].qty==7)
click('4/平仓');transact('预览平仓  #2','close')
-- Per-fill commissions and 51.72 Cr in incremental depth costs.
assert(ui.data.holding==0 and ui.data.cash==10000000+44000-5373-5395-2698-8092-38-38-5172,ui.data.cash)
click('合约');click('做空');click('条件单');click('跌至 ≤');change('触发价','104.50')
  click('开仓自动追保 · 关');change('追保上限','500.25');change('数量','32');click('20×')
  transact('条件做空 · 开新仓','limitshort')
  local pendingOrder=ui.data.items[5]
  assert(pendingOrder.trigger==-1 and pendingOrder.size==32 and pendingOrder.limit==10450)
  assert(pendingOrder.orderlev==20 and pendingOrder.autocap==50025)
  transact('4/撤单','cancel');assert(ui.data.orders==0 and ui.data.locked==0)
  click('现货');click('限价');change('限价','100.00');change('数量','12')
transact('限价买入 · 开新仓','bid')
assert(ui.data.orders==1 and ui.data.locked==120084 and ui.data.nav==10017194)
transact('4/撤单','cancel')
assert(ui.data.cash==10017194 and ui.data.orders==0)
click('市价');action('买入现货 · 开新仓','buy')
packet=nextQuote();show()
assert(ui.data.pending=='' and ui.data.holding==0 and not buttons['确认执行'])
click('银行上市')
assert(ui.data.wallet.available==10017194)
click('出金 · 股票账户 → 游戏钱包');change('转账金额','100171.95')
assert(not buttons['预览出金'].active)
change('转账金额','7.35');transact('预览出金','withdraw')
assert(ui.data.wallet.available==10016459 and ui.data.cash==10016459)
assert(has('上笔回执') and has('已到账') and has('100,171.94 → 100,164.59'))
assert(ui.wire.amount==0 and not buttons['预览出金'].active)
click('入金 · 游戏钱包 → 股票账户');change('转账金额','7.35')
transact('预览入金','deposit');assert(ui.data.wallet.available==10017194)
assert(has('100,164.59 → 100,171.94') and has('实际记账 7.35 Cr'))
assert(ui.wire.amount==0 and not buttons['预览入金'].active)
click('持仓委托');assert(has('累计盈亏 +171.94'));click('银行上市')
click('星海信贷');click('10 小时 · 7.50%')
change('借款金额','1200')
transact('预览借款','loan')
assert(ui.data.debt==129000 and ui.data.due-ui.data.minute==600)
transact('偿还贷款','repay')
assert(ui.data.debt==0 and ui.data.bank.settled==1)
click('信用报告');assert(has('主动还款') and has('累计实际本金') and has('授信依据') and ui.data.bank.profile.good==0)
click('交易台');click('6/公司资料');action('逐站账本','scope')
assert(ui.page==6 and has('星区人口') and has('实收') and has('实发') and ui.data.survey.number==1)
action('下一站','place');assert(ui.data.survey.number==2)
action('本地船厂','scope');assert(ui.data.survey.scope==2 and ui.data.survey.count==1)
action('全境空间站','scope');assert(ui.data.survey.count>4 and has('在岗'))
action('返回交易台','scope');assert(ui.page==1 and ui.data.survey==nil)
click('3/公司详情');assert(ui.page==1 and ui.research==3);click("6/展开资料");assert(ui.page==7)
action('逐站账本','scope');action('本地船厂','scope')
action('返回资料','scope');assert(ui.page==7 and ui.data.survey==nil)
click('返回交易台');assert(ui.page==1)
action('关闭','leave')
`;
  const events=runDeskSession(world,prefix,script,advance);
  assert.equal(x.$Positions.length,0);assert.equal(x.$Cash,10017194-9000);
  assert.deepEqual(world.world.transfers,[-392851699,392851699,-10000000,735,-735]);
  assert.equal(x.$Visible,false);assert.equal(packet(),undefined);
  console.log('Lua / MD offline round trip passed: '+events+' UI events. Account and window agree through trigger orders, automatic funding, custom exits, withdrawals and close.');
}

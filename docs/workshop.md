# 创意工坊调研与界面取舍

## 当前方向

游戏内单人交易所更接近 [WindyHan 的《旧世界交易所》](https://steamcommunity.com/sharedfiles/filedetails/?id=3824004725)。可借鉴其现货和多空杠杆切换、行业对战局的不同反应、消息与价格图同屏，以及银行和债务的联动。X4 使用游戏时间、派系货币比值、实体工厂供给和星区控制。本文后半部分关于逐站精算的取舍属于第一轮研究，当前可见[新版设计](player-exchange.md)。

X4 里最相关的组合是 [Grand Exchange](https://steamcommunity.com/sharedfiles/filedetails/?id=3695582860) 的派系分组，[Corporate Dynamics](https://steamcommunity.com/sharedfiles/filedetails/?id=3772881250) 的公司生命周期，以及 [IZURA Bank](https://steamcommunity.com/sharedfiles/filedetails/?id=3847741773) 的银行和少数股份。这里只借鉴公开玩法，游戏内原型没有复制代码和素材，也不依赖它们。

## 第一轮 X4 工坊检索

2026-12-19 在 [X4 创意工坊](https://steamcommunity.com/app/392160/workshop/) 内检索了 `stock`、`stock market`、`finance`、`forex`、`currency`、`股票`，并查看项目详情、作者说明、公开预览及部分留言。以下描述区分作者宣称、预览可见内容、社区反馈与本项目建议。未订阅、下载或加载这些项目做实机对比，功能说明不能证明内部算法正确。没有复制作者代码、图标或界面素材。

**最值得组合的三点**是空间站收购的估值拆解、贸易分析的原始记录回查、供应链视图对未知信息的处理。交易所的首页可以简洁，但点开任意一次涨跌都要看得到原因。

## 直接相关的五个项目

| 来源 | 作者公开的做法 | 可借鉴之处 | 本项目的取舍 |
|---|---|---|---|
| [Station Acquisition](https://steamcommunity.com/sharedfiles/filedetails/?id=3834371871) | 对现存 NPC 工厂报价，把完工结构、随站库存和估算经营损益分列。观察最近 24 游戏小时，折算 48 小时，前 6 小时渐进纳入经营调整，亏损折价封顶。另列声望要求 | 最贴近单站发行。先显示资产和观察进度，再显示业绩。保留估值明细与二次确认 | 其目标是整站收购。二级市场份额不转移站权。时间、倍数和折价上限不直接沿用。交易量与存货价值必须防重复计入 |
| [Operating Costs](https://steamcommunity.com/sharedfiles/filedetails/?id=3830660125) | 给 NPC 工厂另外追踪经营资金，计入销售、采购、经营费用、建设投入。区分站点账、矿运费、生产成本，表现停产和恢复 | 把资金转入、建造、存货变动与经营损益分开。给出现金、库存及产能受限原因 | 这些账户由该模组维护。原版档不能假设有同样的账户。首版不征费、不强停工厂、不读取其他模组私有变量 |
| [Corporate Dynamics](https://steamcommunity.com/sharedfiles/filedetails/?id=3772881250) | 引入 42 家有资产的企业，支持限价、持仓、分红、股东记录、控制权、破产和资源指数。作者说明默认接管各族约半数符合条件的商业站，初始化审计期间可能锁定交易 | 股东名册、稀释、继承、停牌和初始化进度。给真实玩家企业未来上市留接口 | 属于改变宇宙经济结构的路线。首版只观察原有资产。兼容时，已被接管的站点只按当前可核验的主体计入一次 |
| [Grand Exchange (GEX)](https://steamcommunity.com/sharedfiles/filedetails/?id=3695582860) | 按小时观察 13 个派系的星区、站点和舰队，并设有限流通量、加权指数、消息、熔断和模拟交易压力 | 派系综合指数、成分权重、流通量约束、带游戏时间的事件列表 | 不硬编码 13 个派系。移除独立买卖波、无对应世界事件的冲击、固定敌对方补涨。派系收入的说法仍需用本机 `hasownaccount` 验证 |
| [Finances - Stock Market, Loans & More](https://steamcommunity.com/sharedfiles/filedetails/?id=3762664906) | 派系股票、由生产站定价的商品、期权链、抵押贷款、债券、保险并列 | 顶栏统一入口，把标的行情、投资组合与风险工具拆开。现货稳定后再做衍生品 | 作者标明测试阶段。部分留言反映快速反向交易获利、超额买入和贷款错误触发等情况。尚未独立复现，列为回归用例，不能断言当前版本仍有问题 |

## 银行、分析和菜单里的细节

| 来源 | 从页面获得的启发 | 推荐落点 |
|---|---|---|
| [IZURA Bank](https://steamcommunity.com/sharedfiles/filedetails/?id=3847741773) | 玩家公司可出售少数股份，另有战债、储蓄、分红与卸载前结清流程。作者提供主界面入口和可选站点右键入口 | 玩家发行独立开关。股份上限与控制权分离。提供“停止新单 → 撤单 → 核算欠款 → 清算或导出未清项” |
| [UI: Trade analytics](https://steamcommunity.com/sharedfiles/filedetails/?id=3627886375) | 销售、采购、采矿可按货物或船只整理，可回到交易流水 | 股票详情用“产销 / 估值 / 事件 / 记录”。每笔合格交付能按站号、商品、时间和交易对手核查。先验证 NPC 数据范围 |
| [Supply Chain View](https://steamcommunity.com/sharedfiles/filedetails/?id=3811818873) | 展开站点查看上下游、库存、生产率、预留和预计耗尽时间。作者特意区分供需连线与实际运输，未知量显示问号 | “潜在供应商”和“已确认交货方”分栏。断供风险以库存覆盖时间和缺料时长表达，未知或过期标明原因 |
| [Station Admin Center](https://steamcommunity.com/sharedfiles/filedetails/?id=3800245578) | 针对玩家站并列经营预算、建设预算、消耗和产出，可跳转逻辑概览或交易日志 | 个股页跳回地图、逻辑概览。建设资金、生产资金分栏。观察不足留空 |
| [Command Analytics](https://steamcommunity.com/sharedfiles/filedetails/?id=3856881934) | 按时段查看收入、成本、路线和闲置船只，保留历史 | 统一 1h / 6h / 24h 窗口，按游戏时间切换。只保存有限汇总和少量可追踪事件 |
| [Finance Hub: Transfers](https://steamcommunity.com/sharedfiles/filedetails/?id=2837627166) | 玩家、经营账户、建造账户可按方向设置划拨和底线 | 绝不把补贴、调拨、玩家注资计入营收。任何资金动作都要有来源、去向和可用余额 |
| [SirNukes Mod Support APIs](https://steamcommunity.com/sharedfiles/filedetails/?id=2042901274) | 提供右键交互、简易菜单和扩展选项等接口 | 本机有 1.95，配置间启用状态不同。可作右键查股和调试设置的可选适配器。基础行情不依赖外部热键程序或管道 |
| [UI Extensions and HUD](https://steamcommunity.com/sharedfiles/filedetails/?id=3477279743) | 提供菜单扩展点和额外按钮，工坊页注明 9.x 分支及原作者来源 | 本机未见该扩展文件夹。只作为可选 UI 集成路径。确认版本和依赖 ID，不把不同发布渠道假设为可互换 |

工坊 `forex` 与 `股票` 当次筛选均为 0 项，`currency` 两项未见适用的派系兑换实现。检索结果只反映这些关键词和当时的筛选条件，无法据此推断全库都没有类似作品。外汇的边界取决于引擎提供的货币与数据。

## 预览里哪些表现可以转成自己的页面

- **主行情**沿用 [Finances 的预览](https://steamcommunity.com/sharedfiles/filedetails/?id=3762664906) 中横向分类、左侧标的和末列详情入口的阅读顺序。减少空白列，优先展示站号、主产品、估值变化、开工、资料时间和状态。数值旁同时有符号和文字，不依赖红绿颜色约定。
- **经营证据**借鉴 [Trade analytics 的预览](https://steamcommunity.com/sharedfiles/filedetails/?id=3627886375) 中日志与图表同屏的思路。选中时间段，下方直接列出构成这段变化的货物量和可核验记录。原始量与金额分列。订单价格、商品报价和证券价格使用不同单位与图例。
- **相对走势**借鉴 [IZURA 的预览](https://steamcommunity.com/sharedfiles/filedetails/?id=3847741773) 中同图多线对比，仅叠加同基期个股、行业和大盘。缺数留断点。商品卖价另开图，不在同一坐标混用 Cr/件、Cr/股和点数。
- **诊断入口**参考 [Supply Chain View 的预览](https://steamcommunity.com/sharedfiles/filedetails/?id=3811818873) 中按投入、产出分组的库存条。点开“缺原料”后看到具体物料、剩余量、已预留数量和缺料时长。只有玩家已有权限的站点才显示定位。

### 面向手柄和鼠标的最短操作路径

1. 玩家信息 → 市场 → 自选 / 股票 / 指数 / 相对物价 / 持仓 / 委托。右键已知站点也能进入对应标的。
2. 点一行先看右侧的变动原因。默认显示本期与上期的生产、出库、成交覆盖及资产变化。回到列表保留选中行和滚动位置。
3. 在详情里选“查看依据”进入站点和时间明细，或“委托”打开独立面板。面板先给可成交上限、费用、预估滑点、可用余额和数据时效，二次确认后才提交。
4. 回执写明成交量、剩余量、结算金额、手续费和拒单原因。输入框重新获得焦点不能自动再次下单。

## 哪些能直接复用

首选 X4 自带 MD 事件、菜单和图表能力。SirNukes 提供的是可调用的扩展接口，本机 `extensions/sn_mod_support_apis/readme.txt` 与其 `ext_01.cat` 中可定位 `md/interact_menu_api.xml`、`md/simple_menu_api.xml`、`md/simple_menu_options.xml`。在不同配置里要检测是否已启用。安装过某个库不代表本局可以调用。

各项目对 Protected UI Mode 的要求不同。先用不含 Lua 的观测模组验证数据，再对原版菜单、可选菜单库和保护模式组合逐一测试。不自动改玩家的 UI 设置。上述玩法和展示可作为设计参考，直接接入其他模组以明确发布的接口和实际适配测试为准，本项目没有引入它们的实现文件。

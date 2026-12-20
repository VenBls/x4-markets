# 星海交易所 · X4 Markets

**简体中文** · [English](README.en.md) · 1.20 · [Steam 创意工坊](https://steamcommunity.com/sharedfiles/filedetails/?id=3859571700&l=schinese)

<!-- workshop:start -->
船厂排了二十艘船，却买不到船体部件。你会押注上游工厂，做空造船股，还是自己拉一船货过去？

**星海交易所**把股票、指数、外汇和商品期货带进你正在玩的 X4 宇宙。工厂的库存、开工、船厂交付、航路战损和星区易主都会影响行情。同一场仗，军工接到订单，货运却可能丢了航线。你可以在驾驶舱里等消息，也可以亲自去现场看个究竟。

## 第一笔交易

1. 展开屏幕顶部菜单，点地图右侧的柱状图图标，或在飞船、泊位交互页点 **星海交易所**。地图上右键已知空间站或飞船也能进入。
2. 新账户从 **0 Cr** 开始。去 **银行上市 → 资金划转**，选入金、填金额、按回车，再预览并确认。出金也只在游戏内办理。
3. 在交易台搜 **ARG** 或 **XEN**，挑一只开市的股票。点 **公司详情** 看它生产什么，再试一笔小额现货。需要帮助时点右上角 **使用说明**。

## 你的下一条线索

- **盯产业链**。从 K 线、均线和持仓盈亏切到逐站账本，查库存、原料和下游需求。已发现的实体总部可以直接在地图上定位。
- **听两边的战报**。在「各执一舰」听交战双方报捷，再等「谣言粉碎舰」核实。「造舰有财」追踪船厂和物资，「道听途赚」专收风声。
- **看谁受益**。电池缺货，手里还有货的电厂更好谈价，用电池的工厂却要多花钱。点「相关消息」，按当前品种看利好、利空或中性和判断依据。红绿跟随你的涨跌设置，灰色表示中性或证据不足。
- **看谁在买**。从「势力档案」看本地产业和市场偏好。「资金排行」每 10 个游戏分钟披露模拟散户、行家和机构的持仓与盈亏。你也能上榜。
- **给交易设条件**。买现货、做多或做空，设限价、条件单和自动追加保证金的上限。交易员等级从最高 5 倍逐级解锁到 1,000 倍，升级免费。杠杆越高，触发强平所需的逆向波动就越小。
- **经营自己的公司**。试试贷款、还款、新股申购和玩家企业上市。逾期会产生滞纳金并影响授信。还款只扣交易所可用现金。

## 游玩前

**需要 X4 9.00 或更高版本，无需 DLC 或其他 Mod。** 订阅后重启游戏，在「扩展」里确认已启用「星海交易所」。已手动安装的玩家请只启用一个副本。

支持简体中文和英文。行情随游戏时间更新，暂停时也会停下。可见势力和上市公司随本局、剧情与已启用的扩展变化。

企业品牌、货币、政策和交易员下单由 Mod 模拟。行情使用本局采样，模拟资金不会支配原版派系的钱包。建议体验前单独存档。

[GitHub 源码和开发文档](https://github.com/VenBls/x4-markets)（可选，仓库版本可能与工坊不同）
<!-- workshop:end -->

## 实机画面

停靠后点图标下方的蓝色「星海交易所」。飞行时也可以点地图右边的柱状图图标。

![泊位交互中的星海交易所入口和顶部柱状图](docs/gallery/entry.jpg)

左侧挑标的，中间看行情和公司资料，右侧下单。图中是 1.17 的交易台。当前公开版的「资金排行」和「势力档案」在原网页按钮的位置。

从 1.20 起，交易所各页上方都保留 X4 的菜单图标。点地图可以直接去看战况，点地图旁的柱状图就能回到交易所。切走时会取消尚未确认的预览，已挂出的委托和持仓继续按交易规则处理。

![1.17 实机三栏交易台](docs/gallery/trading-117.jpg)

## 安装与试玩

退出 X4，使用 PowerShell 7.2 或更高版本运行 `./tools/package-exchange.ps1`。将 `dist/x4m_exchange-research.zip` 解压到游戏的 `extensions` 目录。确认文件位于 `extensions/x4m_exchange/content.xml`，在扩展列表启用「星海交易所」，重启游戏后看交易台左上角是否为 **1.20**。同一套游戏只装一个版本。

- [完整玩家手册](extension/README.md) · 查交易时段、订单、贷款与转账。用 [1.18 市场说明](docs/market-118.md) 查真实采样、模拟资金和新闻来源。
- [战局推演室](lab/index.html) · 下载后用浏览器打开，先试「边境摩擦」和「主星突袭」，观察同一产业对两场仗的反应。[三分钟教程](lab/README.md) 使用练习账户，不连接存档。

## 可选开发功能

**网页交易**使用单独的 `-WithWeb` 扩展包和[本机助手](live/README.md)，由玩家在游戏内开启本局共享。网页能管理行情、委托和持仓，转账、贷款和上市只在游戏内办理。MCP 和 HTTP 分析接口均为只读。[查看网页交易台](docs/exchange-112/web-desk.png) · [查看新闻和 K 线](docs/exchange-112/web-news.png)

## 文件与边界

| 入口 | 用途 |
|---|---|
| [游戏扩展源文件](extension/x4m_exchange) | 实际安装五个文件。游戏内行情与账本保存在本局，界面使用原版控件 |
| [本机交易助手](live/README.md) | Windows 本机服务、联机网页、7 个只读 MCP 工具及 HTTP 查询 |
| [工坊发布准备](docs/release-workshop.md) | GitHub 源码与配套助手、Steam 创意工坊订阅和老存档升级检查 |
| [设计和数据口径](docs/market-111.md) | 对照可读的 X4 数据、事件时序、金融模型及模拟假设 |
| [工程验证](docs/exchange-engineering.md) | 构建、版本兼容、复核命令与限制 |
| [三栏交易终端](desk/index.html) · [补仓练习](desk/add-position.html) | 早期独立操作原型，支持三份历史行情回放，保留原有成交口径 |
| [企业研究室](universe/index.html) · [早期试盘](lite/index.html) · [统计预览](preview/index.html) | 早期产业、价格与回放实验，规则与新版存在差异 |
| [初版玩法](docs/player-exchange.md) · [工坊对照](docs/workshop.md) · [站点研究](RESEARCH-STATIONS.md) · [本机依据](docs/evidence.md) | 前期调研，可能包含后来已经调整的方案 |

## 本地复核

在项目根目录使用 PowerShell 7.2 以上、.NET 8 SDK 和现代 Node.js。游戏内交易和独立 HTML 演示均不需要这些开发工具。已打包的本机助手需要 ASP.NET Core Runtime 8。

```powershell
node .\tools\build-lab.mjs
.\tools\verify.ps1 -GamePath 'D:\Steam\steamapps\common\X4 Foundations'
.\tools\package-exchange.ps1
.\tools\prepare-workshop.ps1 -ToolsPath 'D:\Steam\steamapps\common\X Tools'
# 如需本机网页与只读分析，再生成这两个配套包
.\tools\package-exchange.ps1 -WithWeb
.\tools\package-live.ps1
```

游戏公开版、可选网页版和本机助手分别生成到 `dist/x4m_exchange-research.zip`、`dist/x4m_exchange-with-web.zip` 和 `dist/x4m-live-windows.zip`。`local/workshop` 包含待发布副本、双语文案和配图。准备工具只在本机操作，不会上传、安装或启动游戏。原始存档、原版资源、依赖包和本地测试输出都留在仓库外。

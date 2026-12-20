# 星海交易所 · X4 Markets

星海交易所是为 X4 9.00 开发的中文交易 Mod。工厂缺料、船厂开工、战损和总部换手能改变行情。证券、上市地、货币、信贷与资金流动性由 Mod 模拟，只有玩家实际下单。**1.14** 的新账户从 0 Cr 开始。原有存档沿用余额和仓位。游戏内可以展开公司资料，资金划转会列出两个账户的前后余额。1.13 曾在 X4 9.00 新局观察到三栏交易台与行情刷新，1.14 的改动使用离线场景验证。

## 开始交易

- **进游戏**。展开顶部栏，在飞船或泊位交互页点「星海交易所」，也可用地图旁的行情图标。保留了地图右键入口。详情见[安装与交易说明](extension/README.md)。
- **用网页操作同一局**。双击[启动网页交易.cmd](启动网页交易.cmd)，在游戏交易台点「网页交易」。可选功能，需要 Windows 助手和 SirNukes 管道。先阅读[安全选项与连接方法](live/README.md)。
- **让 AI 分析行情**。配置[只读 MCP 或 HTTP API](live/README.md)，查询本局价格、K 线、基本面、派系、持仓和新闻。工具不允许下单和操作钱包。
- **先试战局**。双击[战局推演室](lab/index.html)，用「主星突袭」对比战前、消息公开、熔断和转板。切到「模拟下单」能试条件单、合约和自动追保。[三分钟体验](lab/README.md)解释如何复现和修改冲击。
- **出入金**。在游戏的「银行上市 → 资金划转」操作。新户从游戏钱包手动入金，确认后可交易。本金与已实现净收益可按可取额度转回，旧档原有赠金不直接提现。请核对「上笔回执」和两个账户的实际变动。正常交易、还款、滞纳金和自动追保只用股票账户。网页不连接玩家钱包。

## 网页交易台

下图是本机浏览器离线联测画面，使用历史样本和测试账户。启动网页助手后必须从游戏授权才能显示当前存档的数据。另见[新闻和 K 线预览](docs/exchange-112/web-news.png)。

![网页交易台的左侧行情、中央走势和右侧操作区](docs/exchange-112/web-desk.png)

## 在离线战局推演室试一次“买消息”

保留网页的默认开局，拖动到 T+00，选 ARG-11。切到「模拟下单」，选「跌至 ≤」，填触发价 156、数量 100、杠杆 5，点「条件做空」。播放至 T+04，在空单下展开「自动管理」，选「跌至平仓」，填 144 并设置。继续播放，观察停牌条和复市成交价。换成「边境摩擦」可以比较相同板块对小规模战争的反应。

## 文件与边界

| 入口 | 用途 |
|---|---|
| [游戏扩展源文件](extension/x4m_exchange) | 实际安装五个文件。游戏内行情与账本保存在本局，界面使用原版控件 |
| [本机交易助手](live/README.md) | Windows 本机服务、联机网页、7 个只读 MCP 工具及 HTTP 查询 |
| [后续分发预案](docs/release-workshop.md) | GitHub 源码与配套助手、Steam 创意工坊订阅和老存档升级检查 |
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
.\tools\package-live.ps1
```

压缩包生成到 `dist/x4m_exchange-research.zip` 和 `dist/x4m-live-windows.zip`。构建工具不会安装或启动游戏。原始存档、原版资源、依赖包和本地测试输出都留在仓库外。

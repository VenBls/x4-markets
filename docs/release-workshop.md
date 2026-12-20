# 星海交易所 · GitHub 与 Steam 创意工坊发布预案

这份说明只用于后续评估。当前是本地测试版，以下步骤没有执行。没有分配工坊 ID，也没有把网页助手配置成自动运行。

## 费用与账号

把星海交易所作为现有游戏 X4 的免费工坊 Mod 上传，按目前的官方流程无需交单独的上架费。Steam Direct 的 100 美元按新应用收取。本方案继续使用 X4 自己的工坊。[Steam Direct 收费对象](https://partner.steamgames.com/doc/gettingstarted/appfee)和 [Egosoft 的 X4 上传步骤](https://wiki.egosoft.com/X%20Rebirth%20Wiki/Modding%20support/Steam%20Workshop%20for%20X%20Rebirth%20and%20X4/?language=en)分别说明了两种流程。

- 用长期维护这个 Mod 的 Steam 账号发布。要自己拥有 X4。仅通过家庭共享或免费周末等临时许可无法上传，详见 [Steam 工坊问答](https://partner.steamgames.com/doc/features/workshop?language=english)。
- 受限账号不能提交工坊作品。通常需有至少等值 5 美元的 Steam 合格消费或充值记录。已满足的账号不需要为本 Mod 再消费一次。礼物、零售密钥等不一定计入，见 [Steam 账号限制](https://help.steampowered.com/en/faqs/view/71D3-35C2-AD96-AA3A)。
- 正式上传前由账号本人查看并接受 [Steam 创意工坊协议](https://steamcommunity.com/workshop/workshoplegalagreement/)。切换过 Steam 账号时，先确认当前号和工坊作者身份。

## 推荐分发方式

| 渠道 | 交付物 | 玩家要做什么 |
|---|---|---|
| [X4 创意工坊](https://steamcommunity.com/app/392160/workshop/) | 一个「星海交易所 · X4 Markets」条目，只发布游戏扩展 | 订阅后启动 X4，进入飞船或停靠交互页即可在游戏里交易 |
| GitHub 仓库 | 此仓库的源码、测试、文档、版本记录 | 开发者查看规则、提交问题或自行构建 |
| GitHub Releases | 与工坊同版本的 `x4m-live-windows.zip`、校验和及变更说明，另可附手动安装包 | 想用浏览器和 AI 的玩家再按[助手说明](../live/README.md)下载安装。只玩游戏内界面无需助手 |

工坊条目应明确写出 X4 9.00、中文、单机、测试版和另存建议。网页功能依赖 Windows、ASP.NET Core 8 和 [SirNukes Mod Support APIs](https://steamcommunity.com/workshop/filedetails/?id=2042901274)。将它列为**可选依赖**并指向原作，不捆绑他的代码或 DLL。保留游戏内核心的独立运行能力。网页不会自动安装、下载或执行其他程序，玩家也不应为使用原生菜单而调整安全选项。

网页管道需要非受保护 UI 环境，涉及全体 UI Mod。应在工坊说明和 GitHub 发布页显著提示这一点，见 [SirNukes 的接口说明](https://github.com/bvbohnen/x4-projects/blob/master/extensions/sn_mod_support_apis/Readme.md)。工坊自动更新游戏端后，外部助手仍由玩家自行更新。当前握手限制同版，请把配套版本号及更新链接放在工坊更新说明开头。

## 发布前检查

1. 本地完成[离线验证](exchange-engineering.md)和实机验收。重点测试干净订阅、现有 Mod 队列、无助手、受保护模式、1.11 旧档、切档断线、新闻翻页、SETA、跨端下单与出入金隔离。单独做一轮订阅更新后的存读档回归，核对赠金、仓位、委托、信用和贷款。没有这轮实机结果时不要承诺无损迁移。
2. 使用同一次已通过验证的提交。扩展的 `version="116"` 对应显示版本 `1.16`。建议 Git 标签使用 `v1.16.0` 这样的格式，后续按实际发布版本替换。避免对已发标签重复改包。[GitHub Releases](https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases)会关联标签和源码，可另附构建产物。
3. 检查公开仓库的全部历史及示例数据。排除存档、玩家目录、账号标识、密钥、日志、第三方文件和未授权的游戏资源。当前没有为项目指定授权协议。如果要开放他人修改或再发布，先确认拥有相应权利并选定代码许可证。见 [GitHub 的许可说明](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/licensing-a-repository)。
4. 从 Steam 库的「工具」安装 X Tools，使用其中的 `WorkshopTool.exe`。准备 JPG 或 PNG 预览图，官方建议宽屏、至少 640 × 360。首图建议用实际游戏界面，第二张再展示可选网页。演示数据要标明来源。
5. 准备独立上传目录，例如 `E:\x4-markets\local\workshop\x4m_exchange`。用 `tools/package-exchange.ps1` 生成的游戏包做首发副本，解压后下面只有 `content.xml`、`ui.xml`、`md/x4m_exchange.xml`、`ui/market.lua` 和 `ui/live.lua`。不要把仓库根、网页助手或已经启用的游戏目录当作上传目录。

## 首发和更新

依照 [Egosoft 发布指南](https://wiki.egosoft.com/X%20Rebirth%20Wiki/Modding%20support/Steam%20Workshop%20for%20X%20Rebirth%20and%20X4/?language=en)整理。发布前先在 X Tools 目录运行 `WorkshopTool.exe` 查看已安装版本的参数帮助。以下两条是不同阶段的示例。只有确认要提交到 Steam 时才运行相应命令。

首次建立条目，用当前扩展文件夹名 `x4m_exchange`。`-buildcat` 由工具生成游戏目录包。

```powershell
.\WorkshopTool.exe publishx4 -path "E:\x4-markets\local\workshop\x4m_exchange" -preview "E:\x4-markets\local\workshop\preview.png" -buildcat
```

工具会提示确认并在成功后改写上传副本的 `content.xml`，包括分配的 `id` 和作者端同步设置。单独备份这份文件，保存作品网址和物品编号。先在物品页核对可见性、说明、图集和依赖，再决定何时开放订阅。如果结果不明确，先查自己的工坊作品，避免重复创建条目。

后续发布要在**保留首发返回 ID** 的副本上替换更新文件，合并新的清单字段，递增版本号，核对目录名和物品号。不要用源码中 `id="x4m_exchange"` 的开发清单覆盖上传清单。更新示例中的说明要换成实际修改内容。

```powershell
.\WorkshopTool.exe update -path "E:\x4-markets\local\workshop\x4m_exchange" -buildcat -changenote "Improved news and live desk compatibility"
```

## 手装用户转订阅

测试时先退出 X4，另存并备份存档及手装副本。将手装副本移出游戏扫描目录，再订阅同一个工坊条目，确认只加载一个星海交易所。首发时的清单 ID 会变化，保留原脚本和 cue 名称仍需实测。用存档副本核对余额、持仓和赠金，确认无重复初始化再推广。回退时先取消订阅并退出游戏，再恢复匹配的手装版本和存档副本。

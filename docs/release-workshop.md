# 星海交易所 · GitHub 与 Steam 创意工坊发布指南

[2.00](release-2.00.md) 沿用同一件作品的[简中页面](https://steamcommunity.com/sharedfiles/filedetails/?id=3859571700&l=schinese)和[英文页面](https://steamcommunity.com/sharedfiles/filedetails/?id=3859571700&l=english)。后续版本用 `update` 更新原条目。离线准备不会分配工坊 ID、提交作品或配置网页助手自动运行。

## 作品页面设置

- 在作品页的「所有者控制」里将可见性设为「公开」。Steamworks 对应的[公开值为 0](https://partner.steamgames.com/doc/api/ISteamRemoteStorage#ERemoteStoragePublishedFileVisibility)。要让玩家能搜索到作品，避免选成「不公开列出」。
- 「必需物品」和「必需 DLC」都留空。工坊包只需要 X4 9.00 及以上。清单中 900 是游戏版本要求，UI 中三个 `ego_` 依赖由游戏提供。派系根据本局已加载的内容识别。外部网页组件只用于另行构建的版本。
- [GitHub 仓库](https://github.com/VenBls/x4-markets)在双语正文末尾提供可选的源码入口。维护标题与说明时，每个语言的两个字段一起提交。单独提交简中说明时，Steam 可能清空该语言的标题。
- [Steam 官方上传流程](https://partner.steamgames.com/doc/features/workshop/implementation)说明了协议确认要求。若提交回执提示需要协议，作者须本人查看[工坊协议](https://steamcommunity.com/workshop/workshoplegalagreement/)。按作品页提示处理确认或审核，再以未登录身份检查两种语言的标题、说明、封面与订阅按钮。公开设置和未登录可见性需要分别核对。

## 费用与账号

把星海交易所作为现有游戏 X4 的免费工坊 Mod 上传，按目前的官方流程无需交单独的上架费。Steam Direct 的 100 美元按新应用收取。本方案继续使用 X4 自己的工坊。[Steam Direct 收费对象](https://partner.steamgames.com/doc/gettingstarted/appfee)和 [Egosoft 的 X4 上传步骤](https://wiki.egosoft.com/X%20Rebirth%20Wiki/Modding%20support/Steam%20Workshop%20for%20X%20Rebirth%20and%20X4/?language=en)分别说明了两种流程。

- 用长期维护这个 Mod 的 Steam 账号发布。要自己拥有 X4。仅通过家庭共享或免费周末等临时许可无法上传，详见 [Steam 工坊问答](https://partner.steamgames.com/doc/features/workshop?language=english)。
- 受限账号不能提交工坊作品。通常需有至少等值 5 美元的 Steam 合格消费或充值记录。已满足的账号不需要为本 Mod 再消费一次。礼物、零售密钥等不一定计入，见 [Steam 账号限制](https://help.steampowered.com/en/faqs/view/71D3-35C2-AD96-AA3A)。
- 正式上传前由账号本人查看并接受 [Steam 创意工坊协议](https://steamcommunity.com/workshop/workshoplegalagreement/)。切换过 Steam 账号时，先确认当前号和工坊作者身份。

## 一份源码，两种安装包

- 给工坊玩家的是独立运行的游戏扩展，UI 跟随 X4 的简中或英文设置。工坊包不含 Windows 程序、管道脚本、网页入口或第三方 Mod，不要求关闭受保护的用户界面。
- 给 GitHub 用户提供源码、[安装文档](../extension/README.md)和单独的可选构建。网页需要 `x4m_exchange-with-web.zip`、同版 `x4m-live-windows.zip` 和相应的本机环境。请读[连接说明](../live/README.md)。同时只启用一个交易所副本。
- 计划公开源码时，检查 Git 历史中的玩家信息、存档、日志、第三方资源和许可证。项目所有者决定源代码授权条款，在确定之前不要代为声明开源许可证。[GitHub 许可说明](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/licensing-a-repository)

## 在本机准备

在 `E:\x4-markets` 用 PowerShell 7.2 以上运行。第二条只执行离线打包、生成介绍、官方 CAT 工具压缩和解包比对，完全不调用 WorkshopTool。

```powershell
.\tools\verify.ps1 -GamePath 'D:\Steam\steamapps\common\X4 Foundations'
.\tools\prepare-workshop.ps1 -ToolsPath 'D:\Steam\steamapps\common\X Tools' -StageName workshop-121
```

输出在 `local/workshop-121`。每版使用独立目录。表格第一行是未签发的游戏文件。更新既有条目时先按下文合并到保留原 ID 的作者副本。其他材料留在外面。

| 文件或目录 | 用途 |
|---|---|
| `x4m_exchange/` | 独立首发副本。只有 content.xml、ui.xml、md/x4m_exchange.xml、ui/locale.lua 和 ui/market.lua |
| `preview.jpg` | [星门与 K 线](gallery/cover-gate.jpg)，1254 × 1254 无文字封面，两种语言共用 |
| `gallery/` | 两张 F12 原图和中英图注，独立于封面。1.17 交易台仍有旧网页按钮，公开前建议换成新版实机画面 |
| `title-english.txt`、`description-english.txt` | 英文页标题与正文 |
| `title-schinese.txt`、`description-schinese.txt` | 简体中文页标题与正文 |
| `title-bilingual.txt`、`description-bilingual.txt` | 工具首次上传时使用的双语默认标题和说明 |

**介绍只改两处**。[中文 README](../README.md) 和 [English README](../README.en.md) 的 `workshop:start` 与 `workshop:end` 之间是玩家版正文。准备脚本转换小标题、粗体和列表，保留段落和措辞。开发者说明、路径、API 和网页工具不会混进工坊正文。

## 两种语言如何切换

游戏菜单用游戏语言，简体中文为 86，英文为 44，其他已识别语言暂回退到英文。扩展清单里有两份短说明。派系介绍直接读取游戏本局提供的百科文本，真实人物、玩家自定义名称和站名按原样显示。

Steam 工坊语言和游戏语言各自独立。默认英文标题用 `X4 Markets - Exchange`，简体中文用「星海交易所」。X Workshop Tool 1.15 的 `-namedesc up|down` 没有逐语言选项。先准备英文默认说明，用同一作品的 [Steamworks SetItemUpdateLanguage](https://partner.steamgames.com/doc/api/ISteamUGC#SetItemUpdateLanguage) 指定 `schinese`，再提交对应标题与正文。每次更新只处理一个语言。

分别用 `english` 和 `schinese` 查询同一作品，读取完整说明并与暂存文本比对。确认原作品编号、封面、可见性和游戏文件保持预期。网页可在同一作品 URL 后加 `&l=english` 和 `&l=schinese` 检查。

## 首次发布（仅适用于尚无工坊 ID 的项目）

先用测试槽实测开新局、已有档升级、首笔入金与出金、点击使用说明、切到合约、持仓和新闻、总部定位、排行榜以及存读档。准备新 F12 画面时，建议顺序为交易台、入口、新闻、席位详情。请避开其他 Mod 菜单和私人信息。预览图和工坊简介由发布者最后核对。

下列命令会向 Steam 提交内容，已有作品请直接看「后续更新」。参数依据 [Egosoft 的 X4 工坊指南](https://wiki.egosoft.com/X%20Rebirth%20Wiki/Modding%20support/Steam%20Workshop%20for%20X%20Rebirth%20and%20X4/?language=en) 和本机 X Tools 1.15 帮助。保持 Steam 登录正确账号，检查工具的确认提示。

```powershell
Set-Location -LiteralPath 'D:\Steam\steamapps\common\X Tools'
.\WorkshopTool.exe publishx4 -path "E:\x4-markets\local\workshop-121\x4m_exchange" -preview "E:\x4-markets\local\workshop-121\preview.jpg" -buildcat
```

1. 成功后立即备份工具写回的 `content.xml`，记下工坊 ID 和作品网址。若上传结果不明确，先查看自己的工坊作品，避免重复创建。
2. 用作者页面补充截图和语言，检查可见性、标签与依赖。根据提示处理邮件确认或审核。[Steam 使用者生成内容说明](https://help.steampowered.com/zh-cn/wizard/HelpWithUGCSubmission/)
3. 如有条件，先用可控的可见性测试订阅和更新。退出 X4，备份并暂时移开同一手装扩展。订阅后确认只加载一份。工坊首次分配的扩展 ID 与手装版不同，必须用存档副本复核余额、仓位、委托、信用和贷款，再决定开放给所有人。

## 后续更新

2.00 实际发布时，公开改动说明由 X Tools 的 `-changenote` 写入。只通过 Steamworks 更新本地化介绍时，作品的改动说明仍为空。建议在首次更新文件时直接使用完整双语日志。发布后要分别核验[公开日志](https://steamcommunity.com/sharedfiles/filedetails/changelog/3859571700)、标题与说明、下载文件及预览图。

已签发 ID 的首发目录会受到准备脚本保护。使用 `-StageName workshop-next` 生成新材料。将新脚本和 UI 放进保留了工坊 ID 的上传副本，合并版本号、日期和本地化字段，保留工具写回的标识与同步字段。不要用开发版清单整份覆盖回执。上传目录里不能残留旧 CAT，否则 `-buildcat` 可能沿用旧文件。更改示例变更说明后再执行。

```powershell
Set-Location -LiteralPath 'D:\Steam\steamapps\common\X Tools'
.\WorkshopTool.exe update -path "E:\x4-markets\local\workshop\x4m_exchange" -buildcat -changenote "1.21 - Compare factions, track founders and public funds, and read research beside positions"
```

普通更新默认保留作品页面标题和描述。只在确认默认文案后使用 `-namedesc up`。封面变更时提供 `-preview`，并用作者账号复核回读的文件。核对两种语言、作品可见性和游戏版本。若需要回退，先退出游戏，再恢复对应手装版和存档副本。

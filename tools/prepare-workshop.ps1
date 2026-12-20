#requires -Version 7.2
# Stage the public game files and player-facing copy offline. This script never runs WorkshopTool.
[CmdletBinding()]
param(
    [string]$ToolsPath = 'D:\Steam\steamapps\common\X Tools',
    [ValidatePattern('^[a-z0-9_-]{1,40}$')][string]$StageName = 'workshop'
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$catTool = Join-Path $ToolsPath 'XRCatTool.exe'
if (!(Test-Path -LiteralPath $catTool -PathType Leaf)) { throw "找不到 X Tools 中的 $catTool" }
$stage = Join-Path $root "local/$StageName"
$game = Join-Path $stage 'x4m_exchange'
$manifest = Join-Path $game 'content.xml'
$files = @('content.xml', 'ui.xml', 'md/x4m_exchange.xml', 'ui/locale.lua', 'ui/market.lua')
$utf8 = [Text.UTF8Encoding]::new($false)

function Get-WorkshopText {
    param([string]$Readme)
    $source = [IO.File]::ReadAllText((Join-Path $root $Readme)).Replace("`r`n", "`n")
    $parts = [regex]::Matches($source, '(?s)<!-- workshop:start -->(.*?)<!-- workshop:end -->')
    if ($parts.Count -ne 1) { throw "$Readme 共享介绍标记缺失或重复" }
    $copy = $parts[0].Groups[1].Value.Trim()
    $copy = $copy -replace '(?m)^## (.+)$', '[h2]$1[/h2]' -replace '\*\*(.+?)\*\*', '[b]$1[/b]' -replace '(?m)^- ', '• '
    # Allow only the project's own repository. Check the rest before producing BBCode.
    $repo = 'https://github.com/VenBls/x4-markets'
    $pattern = '\[([^\[\]\r\n]+)\]\(' + [regex]::Escape($repo) + '\)'
    $links = [regex]::Matches($copy, $pattern)
    if ($links.Count -ne 1) { throw "$Readme 需要一个项目源码链接" }
    $plain = $copy.Replace($links[0].Value, $links[0].Groups[1].Value)
    if ($plain -match '(?m)^#|<!--|\]\(|\*\*|github\.com|[a-z]:\\|<script|://|\[/?url\b') { throw "$Readme 有未转换的标记或非项目链接" }
    return $copy.Replace($links[0].Value, "[url=$repo]$($links[0].Groups[1].Value)[/url]")
}

# Refuse to overwrite a Steam-assigned ID, an unrelated folder or user-added files.
foreach ($path in @((Join-Path $root 'local'), $stage, $game, (Join-Path $game 'md'), (Join-Path $game 'ui'))) {
    if ((Test-Path -LiteralPath $path) -and (Get-Item -Force -LiteralPath $path).LinkType) { throw "不跟随目录链接 $path" }
}
if (Test-Path -LiteralPath $game) {
    $existing = @(Get-ChildItem -LiteralPath $game -Recurse -File -Force)
    foreach ($f in $existing) {
        $part = [IO.Path]::GetRelativePath($game, $f.FullName).Replace('\','/')
        if ($f.LinkType -or $part -cnotin $files) { throw "暂存目录中存在额外文件或链接 $part" }
    }
    if ($existing.Count -and !(Test-Path -LiteralPath $manifest)) { throw '暂存目录缺少清单，请选用新的 StageName' }
    if (Test-Path -LiteralPath $manifest) {
        $prior = ([xml][IO.File]::ReadAllText($manifest)).content
        if ($prior.id -cne 'x4m_exchange' -or $prior.HasAttribute('sync') -or $prior.HasAttribute('workshopid')) {
            throw '保留工坊上传回执和已分配的 ID。用另一个 -StageName 准备更新材料。'
        }
    }
}

$en = Get-WorkshopText 'README.en.md'
$zh = Get-WorkshopText 'README.md'
$copy = [ordered]@{
    english   = @('X4 Markets - Exchange', $en)
    schinese  = @('星海交易所', $zh)
    bilingual = @('X4 Markets - 星海交易所', "[h1]English[/h1]`n$en`n`n[h1]简体中文[/h1]`n$zh")
}
& (Join-Path $PSScriptRoot 'package-exchange.ps1') | Out-Null
$publicZip = Join-Path $root 'dist/x4m_exchange-research.zip'
[void][IO.Directory]::CreateDirectory($stage)
foreach ($language in $copy.Keys) {
    $entry = $copy[$language]
    if ($utf8.GetByteCount($entry[0]) -gt 128 -or [string]::IsNullOrWhiteSpace($entry[0])) { throw "$language 标题为空或超过 128 字节" }
    $n = $utf8.GetByteCount($entry[1])
    if ($n -ge 8000) { throw "$language 介绍过长，共 $n 字节" }
    [IO.File]::WriteAllText((Join-Path $stage "title-$language.txt"), $entry[0], $utf8)
    [IO.File]::WriteAllText((Join-Path $stage "description-$language.txt"), $entry[1], $utf8)
    Write-Output "$language $n bytes"
}

$check = Join-Path $stage ('check-' + [guid]::NewGuid().ToString('N'))
$source = Join-Path $check 'x4m_exchange'
$extracted = Join-Path $check 'extracted'
$catalog = Join-Path $check 'ext_01.cat'
[IO.Compression.ZipFile]::ExtractToDirectory($publicZip, $check)
$xml = [xml][IO.File]::ReadAllText((Join-Path $source 'content.xml'))
$ui = [IO.File]::ReadAllText((Join-Path $source 'ui.xml'))
if ($xml.content.id -cne 'x4m_exchange' -or $ui.Contains('live.lua') -or !$ui.Contains('locale.lua')) {
    throw '只能从游戏内公开版准备首发'
}
if (($xml.content.text.language -join ',') -ne '44,86') { throw '缺少英文或简中扩展说明' }
if ($xml.content.text[0].name -cne $copy.english[0] -or $xml.content.text[1].name -cne $copy.schinese[0]) {
    throw '请保持游戏内的中英文名称和工坊各语言的标题一致'
}
function Invoke-CatalogCheck {
    param([string]$InputPath,[string]$OutputPath)
    & $catTool -in $InputPath -out $OutputPath -exclude '^content\.xml$' | Out-Null
    if ($LASTEXITCODE) { throw "XRCatTool.exe 返回 $LASTEXITCODE" }
}
Invoke-CatalogCheck $source $catalog
[void][IO.Directory]::CreateDirectory($extracted)
Invoke-CatalogCheck $catalog $extracted
if (@(Get-ChildItem -LiteralPath $extracted -File -Recurse).Count -ne $files.Count - 1) { throw 'CAT 文件清单有误' }
foreach ($part in $files[1..4]) {
    $hash = (Get-FileHash -LiteralPath (Join-Path $source $part)).Hash
    if ($hash -ne (Get-FileHash -LiteralPath (Join-Path $extracted $part)).Hash) { throw "CAT 解包不一致 $part" }
}

# Steam initially uses the language-neutral fields. Each in-game locale keeps its short text.
$xml.content.SetAttribute('name', $copy.bilingual[0])
$xml.content.SetAttribute('description', $copy.bilingual[1])
$settings = [Xml.XmlWriterSettings]::new()
$settings.Encoding = $utf8
$settings.Indent = $true
$settings.NewLineHandling = [Xml.NewLineHandling]::Entitize
$writer = [Xml.XmlWriter]::Create((Join-Path $source 'content.xml'), $settings)
try { $xml.Save($writer) } finally { $writer.Dispose() }
if (([xml][IO.File]::ReadAllText((Join-Path $source 'content.xml'))).content.description -cne $copy.bilingual[1]) {
    throw '介绍中的换行或符号没有正确保留'
}
foreach ($dir in 'md','ui') { [void][IO.Directory]::CreateDirectory((Join-Path $game $dir)) }
foreach ($part in $files) {
    $from = Join-Path $source $part
    $to = Join-Path $game $part
    Copy-Item -LiteralPath $from -Destination $to
    if ((Get-FileHash -LiteralPath $from).Hash -ne (Get-FileHash -LiteralPath $to).Hash) { throw "暂存文件不完整 $part" }
}

# One language-independent cover. Keep actual in-game screenshots in the gallery.
$gallery = Join-Path $stage 'gallery'
[void][IO.Directory]::CreateDirectory($gallery)
$cover = Join-Path $root 'docs/gallery/cover-gate.jpg'
if ((Get-Item -LiteralPath $cover).Length -ge 1MB) { throw '请为工坊准备小于 1 MiB 的封面' }
Copy-Item -LiteralPath $cover -Destination (Join-Path $stage 'preview.jpg')
Copy-Item -LiteralPath (Join-Path $root 'docs/gallery/entry.jpg') -Destination (Join-Path $gallery '01-entry.jpg')
Copy-Item -LiteralPath (Join-Path $root 'docs/gallery/trading-117.jpg') -Destination (Join-Path $gallery '02-trading-117.jpg')
$notes = @'
01 · 入口 / Open X4 Markets
点顶部地图右侧的柱状图或泊位交互页的蓝色按钮。
Use the bar chart beside Map or the blue button in Docked Interaction.

02 · 交易台 1.17 / Trade desk 1.17
左侧选股票，中间看走势图，右侧下单。自 1.18 起，公开版将网页按钮换成了资金排行和势力档案。
Find an instrument on the left, inspect the chart in the centre and place orders on the right.
Since 1.18, Rankings and Factions have replaced the web button in the public build.
'@
[IO.File]::WriteAllText((Join-Path $gallery 'captions.txt'), $notes, $utf8)
$resolvedStage = (Resolve-Path -LiteralPath $stage).ProviderPath
$resolvedCheck = (Resolve-Path -LiteralPath $check).ProviderPath
if ((Split-Path -Parent $resolvedCheck) -cne $resolvedStage -or (Split-Path -Leaf $resolvedCheck) -notmatch '^check-[a-f0-9]{32}$') {
    throw '临时核验目录不在指定的暂存目录中'
}
Remove-Item -LiteralPath $resolvedCheck -Recurse -Force
Write-Output "XRCatTool round trip OK. Public game files only. Version $($xml.content.version)"
Write-Output "Offline stage ready at $stage. No Steam connection or upload."

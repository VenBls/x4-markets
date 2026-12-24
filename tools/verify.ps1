#requires -Version 7.2
[CmdletBinding()]
param(
    [string]$GamePath,
    [string]$Sample9,
    [string]$Independent9,
    [string]$Earlier8,
    [string]$Later8,
    [string]$DomPrefix,
    [string]$LuaPrefix,
    [string]$DeskBrowserPrefix,
    [switch]$NativeUi,
    [switch]$GameOnly
)
# Optional inputs must be the same research snapshots, not an arbitrary new campaign.
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$root = Split-Path -Path $PSScriptRoot -Parent
$project = Join-Path $PSScriptRoot 'X4Research'
$dll = Join-Path $project 'bin/Release/net8.0/X4Research.dll'
$evidence = Join-Path $root 'evidence'
if ($GameOnly -and ($DomPrefix -or $DeskBrowserPrefix)) { throw '游戏扩展检查不使用 DomPrefix 或 DeskBrowserPrefix。' }
if ($NativeUi -and (!$GamePath -or !$LuaPrefix)) { throw '原版控件检查需要 GamePath 和 LuaPrefix。' }
function Test-X4ResearchOutput {
    param([string]$Baseline, [string[]]$Arguments)
    $actual = & dotnet $dll @Arguments
    if ($LASTEXITCODE -ne 0) { throw "分析命令失败 $Baseline" }
    $expected = Get-Content -LiteralPath (Join-Path $evidence $Baseline) -Raw -Encoding utf8
    $canonical = $expected.Replace([string][char]13, '').Trim()
    if (($actual -join [char]10).Trim() -cne $canonical) {
        throw "与 $Baseline 不一致。请核对游戏版本、安装包和研究样本，不要直接覆盖基线。"
    }
    Write-Output "已复核 $Baseline"
}
if ([bool]$Earlier8 -xor [bool]$Later8) { throw '8.00 比较需同时指定早期和晚期存档。' }
& dotnet build $project --configuration Release --nologo
if ($LASTEXITCODE -ne 0) { throw '构建失败。' }
Test-X4ResearchOutput -Baseline 'checks.json' -Arguments @('selftest')
$checks = @('test-md.mjs','test-cycle.mjs','test-liquidity.mjs','test-finance.mjs','test-continuity.mjs','test-production.mjs','test-statements.mjs','test-supply.mjs','test-forecast.mjs','test-acceptance.mjs','test-observation.mjs','test-factions.mjs','test-economy.mjs','test-upgrade.mjs')
if (!$GameOnly) {
    if ($IsWindows) {
        & dotnet build (Join-Path $PSScriptRoot 'LiveTests') --configuration Release --nologo
        if ($LASTEXITCODE -ne 0) { throw '本机交易助手构建失败。' }
    }
    foreach ($name in @('app.js','chart.js')) {
        & node --check (Join-Path $root "live/Web/$name")
        if ($LASTEXITCODE -ne 0) { throw "网页交易脚本语法错误 $name" }
    }
    $checks = @('build-lite.mjs','build-universe.mjs','build-desk.mjs','build-lab.mjs','test-desk.mjs','test-lite.mjs') +
              $checks + @('test-live-md.mjs','test-lab.mjs')
}
foreach ($entry in $checks) {
    # The Lua run below executes the same MD suite while generating its fixtures.
    if ($LuaPrefix -and $entry -eq 'test-md.mjs') { continue }
    & node (Join-Path $PSScriptRoot $entry) --check
    if ($LASTEXITCODE -ne 0) { throw "模拟交易所检查失败 $entry" }
}
if ($DeskBrowserPrefix) {
    & node (Join-Path $PSScriptRoot 'test-desk-screen.mjs') $DeskBrowserPrefix
    if ($LASTEXITCODE -ne 0) { throw '交易终端浏览器测试未通过' }
    & node (Join-Path $PSScriptRoot 'test-lab-screen.mjs') $DeskBrowserPrefix
    if ($LASTEXITCODE -ne 0) { throw '战局推演室浏览器测试未通过' }
}
if (!$GameOnly -and $Sample9 -and $Independent9 -and $Later8) {
    & node (Join-Path $PSScriptRoot 'desk-samples.mjs') $Sample9 $Independent9 $Later8 --check
    if ($LASTEXITCODE -ne 0) { throw '交易终端的存档回放与基线不一致' }
}
if ($LuaPrefix) {
    $prefix = (Resolve-Path -LiteralPath $LuaPrefix).Path
    $runner = Join-Path $prefix 'node_modules/.bin/fengari.cmd'
    $uiOptions = @()
    $luaFiles = @('locale','market')
    if ($GameOnly) { $uiOptions += '--game-only' } else { $luaFiles += 'live' }
    Push-Location -LiteralPath $root
    try {
        & node -e "for(const file of process.argv.slice(2))require(process.argv[1]+'/node_modules/luaparse').parse(require('node:fs').readFileSync('extension/x4m_exchange/ui/'+file+'.lua','utf8'),{luaVersion:'5.1'})" $prefix @luaFiles
        if($LASTEXITCODE -ne 0){ throw '游戏菜单 Lua 5.1 语法检查失败' }
        & node tools/test-md.mjs --fixture --flow $prefix | Select-Object -Last 2
        if($LASTEXITCODE -ne 0){ throw '模拟 MD 账户生成失败' }
        & node tools/test-locales.mjs $prefix @uiOptions
        if($LASTEXITCODE -ne 0){ throw '中英文界面或翻译检查失败' }
        $result = & $runner tools/test-menu.lua
        if ($LASTEXITCODE -ne 0 -or !($result -match 'Mock UI passed:')) { throw 'Lua 控件模拟未通过' }
        Write-Output $result
        if ($NativeUi) {
            & node tools/test-native-ui.mjs $GamePath $prefix @uiOptions
            if ($LASTEXITCODE -ne 0) { throw 'X4 原版控件离线检查失败' }
        }
        if (!$GameOnly -and $IsWindows) {
            $liveArgs = @($prefix, $(if ($DeskBrowserPrefix) { $DeskBrowserPrefix } else { '-' }))
            if ($NativeUi -and (Test-Path -LiteralPath (Join-Path $GamePath 'extensions/sn_mod_support_apis/ext_01.cat'))) {
                $liveArgs += $GamePath
            }
            & node tools/test-live.mjs @liveArgs
            if ($LASTEXITCODE -ne 0) { throw '本机网页、管道或只读分析联测未通过。' }
        }
    } finally { Pop-Location }
}
if (!$GameOnly) {
    foreach ($name in @('data.js','market.js')) {
        & node --check (Join-Path $root "preview/$name")
        if ($LASTEXITCODE -ne 0) { throw "脚本语法错误 $name" }
    }
    & node (Join-Path $PSScriptRoot 'preview-data.mjs') --check
    if ($LASTEXITCODE -ne 0) { throw '分析数据或回放文件不一致。' }
    if ($DomPrefix) {
        & node (Join-Path $PSScriptRoot 'test-preview.mjs') $DomPrefix
        if ($LASTEXITCODE -ne 0) { throw '页面回归失败。' }
        & node (Join-Path $PSScriptRoot 'test-screens.mjs') $DomPrefix
        if ($LASTEXITCODE -ne 0) { throw '试盘或企业研究室页面回归失败。' }
    }
}
if ($GamePath) {
    & dotnet $dll exchange $GamePath (Join-Path $root 'extension/x4m_exchange')
    if ($LASTEXITCODE -ne 0) { throw '交易所结构校验失败。' }
    Test-X4ResearchOutput -Baseline 'queues-9.json' -Arguments @('queues',$GamePath)
    Test-X4ResearchOutput -Baseline 'products-9.json' -Arguments @('products',$GamePath)
    Test-X4ResearchOutput -Baseline 'factions-9.json' -Arguments @('factions',$GamePath)
    $probe = Join-Path $root 'probe/x4m_observe/md/x4m_observe.xml'
    Test-X4ResearchOutput -Baseline 'catalog-9.json' -Arguments @('inspect',$GamePath,$probe)
}
if ($Sample9) {
    Test-X4ResearchOutput -Baseline 'footprint-9a.json' -Arguments @('footprint',$Sample9)
    $sites = (Get-Content -LiteralPath (Join-Path $evidence 'stations-9.json') -Raw | ConvertFrom-Json).examples.primary.code
    $orders = (Get-Content -LiteralPath (Join-Path $evidence 'orders-9.json') -Raw | ConvertFrom-Json).examples.primary.code
    Test-X4ResearchOutput -Baseline 'stations-9.json' -Arguments (@('sample',$Sample9) + $sites)
    Test-X4ResearchOutput -Baseline 'orders-9.json' -Arguments (@('orders',$Sample9) + $orders)
    if ($GamePath) { Test-X4ResearchOutput -Baseline 'valuation-9.json' -Arguments (@('value',$GamePath,$Sample9) + $sites) }
}
if ($Independent9) {
    Test-X4ResearchOutput -Baseline 'footprint-9b.json' -Arguments @('footprint',$Independent9)
    Test-X4ResearchOutput -Baseline 'independent-9.json' -Arguments @('snapshot',$Independent9)
}
if ($Earlier8) {
    Test-X4ResearchOutput -Baseline 'market-context-8.json' -Arguments @('context',$Earlier8,$Later8)
    if (!$GameOnly) {
        & node (Join-Path $PSScriptRoot 'lite-samples.mjs') $Later8 --check
        if ($LASTEXITCODE -ne 0) { throw '试盘样本复核失败' }
    }
    $traces = (Get-Content -LiteralPath (Join-Path $evidence 'traces-8.json') -Raw | ConvertFrom-Json).code
    Test-X4ResearchOutput -Baseline 'comparison-8.json' -Arguments @('compare',$Earlier8,$Later8)
    Test-X4ResearchOutput -Baseline 'traces-8.json' -Arguments (@('compare',$Earlier8,$Later8) + $traces)
}
if ($Sample9 -and $Independent9) {
    & node (Join-Path $PSScriptRoot 'coverage.mjs') $Sample9 $Independent9 --check
    if ($LASTEXITCODE -ne 0) { throw '候选企业复核失败' }
}
Write-Output '所选离线检查均通过。此命令不启动 X4，游戏运行表现需另行验证。'

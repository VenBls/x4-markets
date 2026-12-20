#requires -Version 7.2
# The output is a research build. No installation, copying into game folders or persistent settings.
[CmdletBinding()]
param([switch]$WithWeb)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Path $PSScriptRoot -Parent
$extension = Join-Path $root 'extension/x4m_exchange'
$files = @('content.xml','ui.xml','md/x4m_exchange.xml','ui/locale.lua','ui/market.lua')
if ($WithWeb) { $files += 'ui/live.lua' }
function Get-ExchangePackageBytes {
    param([string]$PartName)
    $path = Join-Path $extension $PartName
    if ($PartName -ne 'ui.xml') { return ,([IO.File]::ReadAllBytes($path)) }
    $ui = [IO.File]::ReadAllText($path)
    $anchor = '<file name="ui/market.lua"/>'
    if (!$ui.Contains($anchor) -or $ui.Contains('ui/live.lua')) { throw '扩展清单与公开版不一致' }
    if ($WithWeb) {
        $ui = $ui.Replace($anchor, $anchor + "`n    " + '<file name="ui/live.lua"/>')
    }
    return ,([Text.Encoding]::UTF8.GetBytes($ui))
}
$folder = Join-Path $root 'dist'
if (!(Test-Path -LiteralPath $folder)) {
    [void](New-Item -Path $folder -ItemType Directory)
}
$manifest = [xml](Get-Content -LiteralPath (Join-Path $extension 'content.xml') -Raw)
if ($manifest.content.id -ne 'x4m_exchange') { throw '扩展 ID 不匹配' }
$archive = Join-Path $folder $(if ($WithWeb) { 'x4m_exchange-with-web.zip' } else { 'x4m_exchange-research.zip' })
$memory = [IO.MemoryStream]::new()
$zip = [IO.Compression.ZipArchive]::new($memory,[IO.Compression.ZipArchiveMode]::Create,$true)
try {
    foreach ($part in $files) {
        $bytes = Get-ExchangePackageBytes $part
        $entry = $zip.CreateEntry("x4m_exchange/$part",[IO.Compression.CompressionLevel]::Optimal)
        $entry.LastWriteTime = [DateTimeOffset]::new(2026,12,20,0,0,0,[TimeSpan]::Zero)
        $writer = $entry.Open()
        try { $writer.Write($bytes,0,$bytes.Length) } finally { $writer.Dispose() }
    }
} finally { $zip.Dispose() }
try { [IO.File]::WriteAllBytes($archive,$memory.ToArray()) } finally { $memory.Dispose() }
$check = [IO.Compression.ZipFile]::OpenRead($archive)
try {
    if ($check.Entries.Count -ne $files.Count) { throw '包中出现了额外文件' }
    foreach ($part in $files) {
        $source = Get-ExchangePackageBytes $part
        $entry = $check.GetEntry("x4m_exchange/$part")
        $s = $entry.Open()
        $content = [IO.MemoryStream]::new()
        try {
            $s.CopyTo($content)
            if (![System.Linq.Enumerable]::SequenceEqual[byte]($source,$content.ToArray())) {
                throw "封装内容与源文件不符 $part"
            }
            Write-Output "$($entry.FullName) checked, $($entry.Length) bytes."
        } finally { $s.Dispose(); $content.Dispose() }
    }
} finally { $check.Dispose() }
Write-Output $archive

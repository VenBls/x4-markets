#requires -Version 7.2
[CmdletBinding()]
param()
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
if (!$IsWindows) { throw 'Windows 命名管道助手需在 Windows 上打包。' }
$root = Split-Path -Path $PSScriptRoot -Parent
$project = Join-Path $root 'live/X4Markets.Live.csproj'
$out = Join-Path $root 'dist/X4Markets.Live'
$archive = Join-Path $root 'dist/x4m-live-windows.zip'
& dotnet publish $project --configuration Release --nologo --output $out -p:DebugType=None -p:DebugSymbols=false
if ($LASTEXITCODE -ne 0) { throw '助手发布失败。请先关闭旧助手。' }
Copy-Item -LiteralPath (Join-Path $root 'live/README.md') -Destination (Join-Path $out 'README.md')
# Nothing from app data, test fixtures, or the existing output folder goes into the zip implicitly.
$files = @('README.md','X4Markets.Live.exe','X4Markets.Live.dll','X4Markets.Live.deps.json','X4Markets.Live.runtimeconfig.json')
$memory = [IO.MemoryStream]::new()
try {
    $zip = [IO.Compression.ZipArchive]::new($memory,[IO.Compression.ZipArchiveMode]::Create,$true)
    try {
        foreach ($part in $files) {
            $entry = $zip.CreateEntry("X4Markets.Live/$part", [IO.Compression.CompressionLevel]::Optimal)
            $entry.LastWriteTime = [DateTimeOffset]::new(2026,12,20,0,0,0,[TimeSpan]::Zero)
            $source = [IO.File]::ReadAllBytes((Join-Path $out $part))
            $writer = $entry.Open()
            try { $writer.Write($source,0,$source.Length) } finally { $writer.Dispose() }
        }
    } finally { $zip.Dispose() }
    [IO.File]::WriteAllBytes($archive, $memory.ToArray())
} finally { $memory.Dispose() }
$check = [IO.Compression.ZipFile]::OpenRead($archive)
try {
    if ($check.Entries.Count -ne $files.Count) { throw '文件数量不符。' }
    foreach ($part in $files) {
        $s = $check.GetEntry("X4Markets.Live/$part").Open()
        try {
            $digest = [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($s))
            if ($digest -ne (Get-FileHash -LiteralPath (Join-Path $out $part)).Hash) { throw "文件校验不符 $part" }
        } finally { $s.Dispose() }
    }
} finally { $check.Dispose() }
Write-Output "已核对 $($files.Count) 个文件。$archive"

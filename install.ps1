# 把 dsh-chaoxing 装进本机 DSH profile
# 用法：在解压目录里打开终端，运行
#   powershell -ExecutionPolicy Bypass -File .\install.ps1

$ErrorActionPreference = 'Stop'
$src = $PSScriptRoot
Write-Host "脚本目录: $src" -ForegroundColor DarkGray

$dshHome = Join-Path $env:USERPROFILE '.dsh'
$profilesDir = Join-Path $dshHome 'profiles'
Write-Host "DSH 目录: $profilesDir" -ForegroundColor DarkGray

if (-not (Test-Path $profilesDir)) {
    Write-Host "没找到 DSH profile 目录：$profilesDir" -ForegroundColor Red
    Write-Host "请先安装并启动一次 DeepSeek Harness。"
    exit 1
}

# 选 profile
$names = @(Get-ChildItem $profilesDir -Directory | Select-Object -ExpandProperty Name)
Write-Host ("发现 profile: " + ($names -join ', ')) -ForegroundColor DarkGray
if ($names.Count -eq 0) {
    Write-Host "profiles 目录是空的。" -ForegroundColor Red
    exit 1
}

$target = 'desktop'
if ($names -notcontains 'desktop') {
    $target = Read-Host ("要装进哪个？(" + ($names -join '/') + ", 回车用 " + $names[0] + ")")
    if ([string]::IsNullOrWhiteSpace($target)) { $target = $names[0] }
}
if ($names -notcontains $target) {
    Write-Host "没有这个 profile：$target" -ForegroundColor Red
    exit 1
}

$profilePath = Join-Path $profilesDir $target
Write-Host "目标 profile: $profilePath" -ForegroundColor DarkGray

# 1. 复制插件
$nodeModules = Join-Path $profilePath 'node_modules'
if (-not (Test-Path $nodeModules)) { New-Item -ItemType Directory -Path $nodeModules | Out-Null }
$dest = Join-Path $nodeModules 'dsh-chaoxing'
if (Test-Path $dest) { Remove-Item $dest -Recurse -Force }
New-Item -ItemType Directory -Path $dest | Out-Null
Copy-Item (Join-Path $src 'package.json') $dest -Force
Copy-Item (Join-Path $src 'cordis.patch.yml') $dest -Force
if (Test-Path (Join-Path $src 'README.md')) { Copy-Item (Join-Path $src 'README.md') $dest -Force }
Copy-Item (Join-Path $src 'lib') (Join-Path $dest 'lib') -Recurse -Force
if (Test-Path (Join-Path $src 'locale')) { Copy-Item (Join-Path $src 'locale') (Join-Path $dest 'locale') -Recurse -Force }
Write-Host "已复制到: $dest" -ForegroundColor Green

# 2. 改 cordis.patch.yml
$patchFile = Join-Path $profilePath 'cordis.patch.yml'
Write-Host "配置文件: $patchFile" -ForegroundColor DarkGray
if ([string]::IsNullOrWhiteSpace($patchFile)) {
    Write-Host "配置文件路径算不出来，跳过。" -ForegroundColor Red
    exit 1
}
if (-not (Test-Path $patchFile)) {
    New-Item -ItemType File -Path $patchFile | Out-Null
}

$existing = Get-Content -Path $patchFile -Raw -ErrorAction SilentlyContinue
if ($null -eq $existing) { $existing = '' }

if ($existing -match 'dsh-chaoxing') {
    Write-Host "配置里已经有 dsh-chaoxing，跳过" -ForegroundColor Yellow
} else {
    $block = "`r`n- insert:`r`n    - id: dsh-chaoxing`r`n      name: dsh-chaoxing`r`n      config:`r`n        port: 9222`r`n        maxMinutes: 200`r`n"
    Add-Content -Path $patchFile -Value $block -Encoding UTF8 -NoNewline
    Write-Host "已写入配置" -ForegroundColor Green
}

Write-Host ""
Write-Host "装好了。把 DSH 完全退出再打开，侧边栏会多一个「学习通刷课」。" -ForegroundColor Cyan

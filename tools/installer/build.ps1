# Task 89: the installer, SuzuriMD-Setup-<version>-x64.exe, from the same publish output as the zip.
# Needs Inno Setup 6 (winget install JRSoftware.InnoSetup). ASCII-only on purpose (Windows PowerShell 5.1).
#   powershell -ExecutionPolicy Bypass -File tools\installer\build.ps1 [-Version 1.0.0] [-SkipPublish]
param([string]$Version = "1.0.0", [switch]$SkipPublish)
$ErrorActionPreference = 'Stop'
$root = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$iscc = @("$env:LOCALAPPDATA\Programs\Inno Setup 6\ISCC.exe", "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $iscc) { throw "ISCC.exe not found: winget install JRSoftware.InnoSetup" }
if (-not $SkipPublish) { & (Join-Path $root "tools\publish.ps1") -Version $Version; if (-not $?) { throw "publish failed" } }
if (-not (Test-Path "$root\dist\SuzuriMD\SuzuriMD.exe")) { throw "no publish output in dist\SuzuriMD" }
& $iscc /Q "/DVersion=$Version" "/DFileVersion=$($Version -replace '-.*$', '')" (Join-Path $PSScriptRoot "sumi.iss")
if ($LASTEXITCODE -ne 0) { throw "ISCC failed" }
$exe = Join-Path $root "dist\SuzuriMD-Setup-$Version-x64.exe"
"OK: $exe ($([math]::Round((Get-Item $exe).Length / 1MB, 1)) MB)"

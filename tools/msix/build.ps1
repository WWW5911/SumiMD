# Task 90: the Microsoft Store package (MSIX) — the same self-contained publish output as the zip, packed with
# tools\msix\AppxManifest.xml and the images make-assets.py draws. Unsigned: the Store signs what it publishes.
# For a local install test (Windows Sandbox only, never the developer's own profile) pass -TestCertificate <pfx>.
# ASCII-only on purpose (Windows PowerShell 5.1).
#
#   powershell -ExecutionPolicy Bypass -File tools\msix\build.ps1 -Version 1.0.0 `
#     -IdentityName <Package/Identity/Name> -Publisher "CN=<Package/Identity/Publisher>" -PublisherDisplayName <name>
#
# The defaults are the product's Store identity, kept on the SuzuriMD rename so the existing listing updates in place
# (Partner Center > Product management > Product identity; the listing's display name is SuzuriMD, the identity stays).
param(
  [string]$Version = "1.0.0",
  [string]$IdentityName = "Astria1108.SumiMD",
  [string]$Publisher = "CN=190F615C-2137-4B92-A016-4DBFC8BAE05A",
  [string]$PublisherDisplayName = "Astria1108",   # Partner Center: the account's publisher display name
  [string]$TestCertificate = "",
  [string]$TestPassword = "",
  [switch]$SkipPublish
)
$ErrorActionPreference = 'Stop'
$root = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$app = Join-Path $root "dist\SuzuriMD"
$stage = Join-Path $root "dist\msix\stage"
$msix = Join-Path $root "dist\SuzuriMD-$Version-x64.msix"
$kit = Get-ChildItem "${env:ProgramFiles(x86)}\Windows Kits\10\bin\*\x64\makeappx.exe" | Sort-Object FullName | Select-Object -Last 1
if (-not $kit) { throw "makeappx.exe not found: install the Windows SDK" }

if ($Version -notmatch '^\d+\.\d+\.\d+$') { throw "Version must be a.b.c (the package adds .0)" }
if (-not $SkipPublish) { & (Join-Path $root "tools\publish.ps1") -Version $Version; if (-not $?) { throw "publish failed" } }
if (-not (Test-Path "$app\SuzuriMD.exe")) { throw "no publish output in $app" }

if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }
New-Item -ItemType Directory $stage | Out-Null
Copy-Item "$app\*" $stage -Recurse
Remove-Item "$stage\README.txt" -ErrorAction SilentlyContinue   # the zip's note; the Store listing says it instead
& python (Join-Path $PSScriptRoot "make-assets.py") "$stage\Assets"
if ($LASTEXITCODE -ne 0) { throw "make-assets.py failed (needs Python with Pillow)" }

$esc = { param($s) [Security.SecurityElement]::Escape($s) }
$manifest = [IO.File]::ReadAllText((Join-Path $PSScriptRoot "AppxManifest.xml"))
$manifest = $manifest.Replace('$IdentityName$', (& $esc $IdentityName)).Replace('$Publisher$', (& $esc $Publisher)).
  Replace('$PublisherDisplayName$', (& $esc $PublisherDisplayName)).Replace('$Version$', "$Version.0")
[IO.File]::WriteAllText("$stage\AppxManifest.xml", $manifest, (New-Object Text.UTF8Encoding $false))

if (Test-Path $msix) { Remove-Item $msix -Force }
& $kit.FullName pack /d $stage /p $msix /o | Select-Object -Last 3
if ($LASTEXITCODE -ne 0) { throw "makeappx pack failed" }

if ($TestCertificate) {
  # A signed copy beside it, for an install test; the unsigned one is what goes to the Store.
  $test = $msix -replace '\.msix$', '-test.msix'
  Copy-Item $msix $test -Force
  $sign = Join-Path $kit.DirectoryName "signtool.exe"
  & $sign sign /fd SHA256 /f $TestCertificate /p $TestPassword $test | Select-Object -Last 1
  if ($LASTEXITCODE -ne 0) { throw "signtool failed" }
  "OK (test, signed): $test"
}
"OK: $msix ($([math]::Round((Get-Item $msix).Length / 1MB, 1)) MB)"

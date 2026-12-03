# Builds a version others can use: self-contained (no .NET or Windows App SDK install needed),
# unpackaged, x64, zipped. Recipients need only Windows 10 1809+/11 x64 with the WebView2
# runtime (built into Windows 11; present on up-to-date Windows 10).
#
#   powershell -ExecutionPolicy Bypass -File tools\publish.ps1
#
param([string]$Version = "1.0.0")
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$out  = Join-Path $root "dist\MdViewerr"
$zip  = Join-Path $root "dist\MdViewerr-$Version-win-x64.zip"

if (Test-Path $out) { Remove-Item $out -Recurse -Force }
dotnet publish "$root\src\MdViewerr\MdViewerr.csproj" -c Release -f net10.0-windows10.0.19041.0 -r win-x64 `
  -p:WindowsPackageType=None `
  -p:SelfContained=true `
  -p:WindowsAppSDKSelfContained=true `
  -p:ApplicationDisplayVersion=$Version `
  -o $out
if ($LASTEXITCODE -ne 0) { throw "publish failed" }

Copy-Item "$PSScriptRoot\README-dist.txt" "$out\README.txt"
if (Test-Path $zip) { Remove-Item $zip -Force }
Compress-Archive -Path "$out\*" -DestinationPath $zip -CompressionLevel Optimal
"OK: $zip ($([math]::Round((Get-Item $zip).Length / 1MB, 1)) MB)"

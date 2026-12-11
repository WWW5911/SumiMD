# Builds a version others can use: self-contained (no .NET or Windows App SDK install needed),
# unpackaged, x64, zipped. Recipients need only Windows 10 1809+/11 x64 with the WebView2
# runtime (built into Windows 11; present on up-to-date Windows 10).
#
#   powershell -ExecutionPolicy Bypass -File tools\publish.ps1
#
#   -Version 1.0.0-beta.1: a prerelease. Windows' file version takes the numbers (1.0.0); the zip, About and the
#   diagnostic info carry the whole label.
param([string]$Version = "1.0.0")
$ErrorActionPreference = 'Stop'
if ($Version -notmatch '^(\d+\.\d+\.\d+)(-[0-9A-Za-z.]+)?$') { throw "Version must look like 1.2.3 or 1.2.3-beta.1" }
$numeric = $Matches[1]
$root = Split-Path $PSScriptRoot -Parent
$out  = Join-Path $root "dist\SuzuriMD"
$zip  = Join-Path $root "dist\SuzuriMD-$Version-win-x64.zip"

if (Test-Path $out) { Remove-Item $out -Recurse -Force }
dotnet publish "$root\src\MdViewerr\MdViewerr.csproj" -c Release -f net10.0-windows10.0.19041.0 -r win-x64 `
  -p:WindowsPackageType=None `
  -p:SelfContained=true `
  -p:WindowsAppSDKSelfContained=true `
  -p:ApplicationDisplayVersion=$numeric `
  -p:InformationalVersion=$Version `
  -o $out
if ($LASTEXITCODE -ne 0) { throw "publish failed" }

Copy-Item "$PSScriptRoot\README-dist.txt" "$out\README.txt"
Copy-Item "$root\LICENSE" "$out\LICENSE.txt"
Copy-Item "$root\THIRD-PARTY-NOTICES.txt" "$out\THIRD-PARTY-NOTICES.txt"
if (Test-Path $zip) { Remove-Item $zip -Force }
# Retried: right after the publish writes ~800 files, a scanner (e.g. Defender) can still hold one open, and
# Compress-Archive then fails with "being used by another process" (seen twice; the retry always succeeded).
for ($try = 1; ; $try++) {
  try { Compress-Archive -Path "$out\*" -DestinationPath $zip -CompressionLevel Optimal -ErrorAction Stop; break }
  catch {
    if ($try -ge 4) { throw }
    Remove-Item $zip -Force -ErrorAction SilentlyContinue
    Start-Sleep -Seconds (3 * $try)
  }
}
"OK: $zip ($([math]::Round((Get-Item $zip).Length / 1MB, 1)) MB)"

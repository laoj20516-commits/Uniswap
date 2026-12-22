# Sync repo Clash Verge Rev profile scripts -> default Roaming install (edit -Dest if you use another data dir).
# Cross-platform equivalent: yarn sync:clash-verge-rev  (see tools/sync-to-verge.cjs)
param(
    [string]$Dest = (Join-Path $env:APPDATA "io.github.clash-verge-rev.clash-verge-rev\profiles")
)
$Src = Join-Path $PSScriptRoot "profiles"
if (-not (Test-Path $Src)) { throw "Missing: $Src" }
New-Item -ItemType Directory -Force -Path $Dest | Out-Null
Copy-Item (Join-Path $Src "Merge.yaml") (Join-Path $Dest "Merge.yaml") -Force
Copy-Item (Join-Path $Src "swmqCVqEyh6Z.js") (Join-Path $Dest "swmqCVqEyh6Z.js") -Force
Copy-Item (Join-Path $Src "Script.js") (Join-Path $Dest "Script.js") -Force
Write-Host "Synced Merge.yaml + swmqCVqEyh6Z.js + Script.js -> $Dest"

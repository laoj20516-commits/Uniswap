# S06-06/S06-08: consecutive full regression rounds under the S06-05 production-access guard.
# Usage (from packages\syncnode-v2.4): powershell -File work\s06\run-rounds.ps1 -Rounds 10
param([int]$Rounds = 10, [string]$OutDir = (Join-Path $PSScriptRoot 'rounds'))
$ErrorActionPreference = 'Continue'
$g = $OutDir
New-Item -ItemType Directory -Force $g | Out-Null
$v24 = Split-Path (Split-Path $PSScriptRoot)
$tron = Join-Path (Split-Path $v24) 'sync-node-tron'
$env:S06_REAL_LOCALAPPDATA = $env:LOCALAPPDATA
$env:S06_REAL_USERPROFILE = $env:USERPROFILE
$env:S06_REPO_PACKAGES = Split-Path $v24
$guard = 'file:///' + ((Join-Path $PSScriptRoot 'prod-access-guard.mjs') -replace '\\', '/')
$summary = Join-Path $g 'summary.txt'
"rounds started $(Get-Date -Format s)" | Set-Content $summary
foreach ($i in 1..$Rounds) {
  $env:S06_GUARD_LOG = Join-Path $g "round$i-guard.jsonl"
  $env:NODE_OPTIONS = "--import=$guard"
  $s = Get-Date
  Push-Location $v24
  node --test --test-timeout=300000 "test-v25/*.test.mjs" "test/*.test.mjs" "tests/*.test.mjs" "mdm/tests/*.test.mjs" "automation/r548/tests/*.test.mjs" *> (Join-Path $g "round$i-v24-v25-r548.tap")
  Pop-Location
  Push-Location $tron
  node --test --test-timeout=300000 "test-node/*.test.mjs" *> (Join-Path $g "round$i-test-node.tap")
  Pop-Location
  Remove-Item Env:NODE_OPTIONS
  $line = "round $i $([int]((Get-Date)-$s).TotalSeconds)s"
  foreach ($t in "round$i-v24-v25-r548", "round$i-test-node") {
    $counts = (Select-String -Path (Join-Path $g "$t.tap") -Pattern '^# (tests|pass|fail|skipped|cancelled|todo) ' | ForEach-Object { $_.Line -replace '^# ', '' }) -join ' '
    $line += " | $t $counts"
  }
  $hits = if (Test-Path $env:S06_GUARD_LOG) { (Get-Content $env:S06_GUARD_LOG | Where-Object { $_ -notmatch 'tron-policy' } | Measure-Object).Count } else { 0 }
  $line += " | guard-hits-outside-public-vector $hits"
  $line | Add-Content $summary
}
"rounds finished $(Get-Date -Format s)" | Add-Content $summary

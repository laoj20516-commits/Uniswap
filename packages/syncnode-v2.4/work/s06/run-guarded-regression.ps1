# S06-05/S06-08: full regression with the production-access audit preload. Usage: run-guarded-regression.ps1 <label>
param([string]$Label = 'guard')
$ErrorActionPreference = 'Continue'
$g = $PSScriptRoot
$pkg = Split-Path (Split-Path $g -Parent) -Parent
$log = Join-Path $g "$Label.jsonl"
Remove-Item $log -ErrorAction SilentlyContinue
$env:S06_GUARD_LOG = $log
$env:S06_REAL_LOCALAPPDATA = $env:LOCALAPPDATA
$env:S06_REAL_USERPROFILE = $env:USERPROFILE
$env:S06_REPO_PACKAGES = Split-Path $pkg -Parent
$env:NODE_OPTIONS = '--import=' + ([Uri](Join-Path $g 'prod-access-guard.mjs')).AbsoluteUri
try {
  Push-Location $pkg
  $s = Get-Date
  node --test "test-v25/*.test.mjs" "test/*.test.mjs" "tests/*.test.mjs" "mdm/tests/*.test.mjs" "automation/r548/tests/*.test.mjs" *> (Join-Path $g "$Label-v24-v25-r548.tap")
  "v2.4 suites $([int]((Get-Date)-$s).TotalSeconds)s"
  Pop-Location
  Push-Location (Join-Path (Split-Path $pkg -Parent) 'sync-node-tron')
  $s = Get-Date
  node --test "test-node/*.test.mjs" *> (Join-Path $g "$Label-test-node.tap")
  "test-node $([int]((Get-Date)-$s).TotalSeconds)s"
  Pop-Location
} finally {
  Remove-Item Env:NODE_OPTIONS -ErrorAction SilentlyContinue
}
foreach ($t in "$Label-v24-v25-r548", "$Label-test-node") {
  "$t " + ((Select-String -Path (Join-Path $g "$t.tap") -Pattern '^# (tests|pass|fail|skipped|todo|cancelled) ' | ForEach-Object Line) -join ' ')
}
"guard entries: " + ((Get-Content $log -ErrorAction SilentlyContinue | Measure-Object).Count)

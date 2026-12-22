param([string]$Python = 'C:\Program Files\Python310\python.exe')
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
if (-not (Test-Path -LiteralPath $Python)) { throw "Python not found: $Python" }
node tools\fetch-upstream.mjs
Push-Location web
try {
  if (Test-Path package-lock.json) { npm ci --ignore-scripts }
  else { npm install --ignore-scripts }
} finally { Pop-Location }
& $Python -B tools\run_acceptance.py
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
& $Python -B tools\package_release.py
exit $LASTEXITCODE

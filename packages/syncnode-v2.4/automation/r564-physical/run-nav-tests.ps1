# Offline unit tests; setup is an explicit separate operation.
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
if (!(Test-Path -LiteralPath '.venv\Scripts\python.exe')) {
  Write-Error 'Run npm run r564:setup first.'
  exit 2
}
$env:PYTHONPATH = $PSScriptRoot
& '.\.venv\Scripts\python.exe' -m unittest discover -s tests -v
exit $LASTEXITCODE

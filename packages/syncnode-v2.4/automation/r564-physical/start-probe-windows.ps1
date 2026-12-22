# Hardware probe only — no taps. Production probe entry for R5.64.
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
if (!(Test-Path .venv\Scripts\python.exe)) {
  Write-Error 'Run npm run r564:setup first.'
  exit 2
}
if (!(Test-Path navigation.yaml)) {
  Write-Host 'No real navigation.yaml. Run r564:site inventory and commission the site first. No example copied.'
  exit 2
}
& .\.venv\Scripts\python.exe -m controller.site_tools validate
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
& .\.venv\Scripts\python.exe -m controller.hardware_probe --config navigation.yaml
exit $LASTEXITCODE

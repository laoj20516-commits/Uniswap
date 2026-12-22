# R5.64 production entry: r562_navigation + r563_safety only (not controller.run allow-demo).
param([switch]$Probe)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
if ($Probe) {
  & (Join-Path $PSScriptRoot 'start-probe-windows.ps1')
  exit $LASTEXITCODE
}
if (!(Test-Path .venv\Scripts\python.exe)) {
  Write-Error 'Run npm run r564:setup first.'
  exit 2
}
if (!(Test-Path navigation.yaml)) {
  Write-Host 'Real navigation.yaml required. No example configuration copied.'
  exit 2
}
& .\.venv\Scripts\python.exe -m controller.site_tools validate
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
& .\.venv\Scripts\python.exe -m controller.r562_navigation --config navigation.yaml @args
exit $LASTEXITCODE

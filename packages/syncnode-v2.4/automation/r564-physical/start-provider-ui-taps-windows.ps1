# Gated Provider UI taps. Requires operator-approved.flag = I_AUTHORIZE_PROVIDER_UI_TAPS_UNVERIFIED
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
if (!(Test-Path .venv\Scripts\python.exe)) {
  Write-Host 'Run npm run r564:setup first.'
  exit 2
}
if (!(Test-Path provider-ui-taps.yaml)) {
  Write-Host 'Missing provider-ui-taps.yaml — copy from provider-ui-taps.example.yaml only after real calibration/templates; do not guess.'
  exit 2
}
& .\.venv\Scripts\python.exe -m controller.r564_provider_ui_taps --config provider-ui-taps.yaml @args
exit $LASTEXITCODE

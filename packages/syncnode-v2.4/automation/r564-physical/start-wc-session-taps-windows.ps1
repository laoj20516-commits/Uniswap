# Gated WC session taps. Requires operator-approved.flag = I_AUTHORIZE_WC_SESSION_TAPS_UNVERIFIED
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
if (!(Test-Path .venv\Scripts\python.exe)) {
  Write-Host 'Run npm run r564:setup first.'
  exit 2
}
if (!(Test-Path wc-session-taps.yaml)) {
  Write-Host 'Missing wc-session-taps.yaml — copy from wc-session-taps.example.yaml only after real calibration/templates; do not guess.'
  exit 2
}
& .\.venv\Scripts\python.exe -m controller.r564_wc_session_taps --config wc-session-taps.yaml @args
exit $LASTEXITCODE

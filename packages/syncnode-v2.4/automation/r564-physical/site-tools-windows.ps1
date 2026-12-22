# Local commissioning only. No automatic dependency installation or physical motion.
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$taskPython = Join-Path $PSScriptRoot '.venv\Scripts\python.exe'
if (!(Test-Path -LiteralPath $taskPython)) {
  Write-Error 'Run setup-environment-windows.ps1 first.'
  exit 2
}
& $taskPython -m controller.site_tools @args
exit $LASTEXITCODE

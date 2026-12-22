$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
if (!(Test-Path -LiteralPath '.venv\Scripts\python.exe')) {
  py -3.10 -m venv .venv
  if ($LASTEXITCODE -ne 0) { throw 'Python 3.10+ environment creation failed' }
}
& '.\.venv\Scripts\python.exe' -m pip install -r requirements.txt
if ($LASTEXITCODE -ne 0) { throw 'Dependency installation failed; do not proceed to hardware' }
& '.\.venv\Scripts\python.exe' -m controller.site_tools inventory
exit $LASTEXITCODE

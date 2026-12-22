# Windows entry point for scripts/repo-sync.py
$ErrorActionPreference = "Stop"
$Script = Join-Path $PSScriptRoot "repo-sync.py"

if (Get-Command py -ErrorAction SilentlyContinue) {
    & py -3 $Script @args
    exit $LASTEXITCODE
}

if (Get-Command python -ErrorAction SilentlyContinue) {
    & python $Script @args
    exit $LASTEXITCODE
}

if (Get-Command python3 -ErrorAction SilentlyContinue) {
    & python3 $Script @args
    exit $LASTEXITCODE
}

Write-Error "Python 3 was not found. Install Python 3 and run this script again."
exit 1

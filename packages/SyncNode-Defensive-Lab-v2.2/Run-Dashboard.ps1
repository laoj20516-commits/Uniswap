param([string]$Python)
$ErrorActionPreference = 'Stop'
if (!$Python) {
    if (Get-Command python -ErrorAction SilentlyContinue) { $Python = 'python' }
    elseif (Get-Command py -ErrorAction SilentlyContinue) { $Python = 'py' }
    else { throw 'Python 3.10+ is required. Use -Python to specify its executable.' }
}
Push-Location -LiteralPath $PSScriptRoot
try {
    & $Python -B dashboard.py
    exit $LASTEXITCODE
} finally {
    Pop-Location
}


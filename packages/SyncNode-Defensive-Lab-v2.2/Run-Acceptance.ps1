param([string]$Python)
$ErrorActionPreference = 'Stop'
if (!$Python) {
    if (Get-Command python -ErrorAction SilentlyContinue) { $Python = 'python' }
    elseif (Get-Command py -ErrorAction SilentlyContinue) { $Python = 'py' }
    else { throw 'Python 3.10+ is required. Use -Python to specify its executable.' }
}
Push-Location -LiteralPath $PSScriptRoot
try {
    & $Python -B run_docker_acceptance.py
    $code = $LASTEXITCODE
    Write-Host "Acceptance exit code: $code"
    Write-Host 'Evidence: evidence/latest-docker-verdict.json'
    exit $code
} finally {
    Pop-Location
}


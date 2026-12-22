$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
node --permission --allow-fs-read=. start.mjs
exit $LASTEXITCODE

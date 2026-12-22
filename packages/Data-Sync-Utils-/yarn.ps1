$ErrorActionPreference = 'Stop'
$env:YARN_IGNORE_PATH = '1'
$runner = Join-Path $PSScriptRoot 'scripts\dev\run-yarn.cjs'
node $runner @args
exit $LASTEXITCODE

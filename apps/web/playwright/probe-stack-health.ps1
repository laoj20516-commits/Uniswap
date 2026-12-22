#Requires -Version 5.1
<#
.SYNOPSIS
  Fast local E2E stack probe that does not hang on Windows PowerShell.

.DESCRIPTION
  Bare `Invoke-WebRequest` without `-UseBasicParsing` uses WinINet/IE and can ignore
  `-TimeoutSec`, blocking on a progress/user-interaction UI forever. Always use this
  script or `yarn workspace @uniswap/interface playwright:diagnose:stack`.
#>
$ErrorActionPreference = 'Continue'
$ProgressPreference = 'SilentlyContinue'

function Probe-Get([string]$Label, [string]$Uri) {
  try {
    $res = Invoke-WebRequest -Uri $Uri -TimeoutSec 5 -UseBasicParsing
    Write-Host "$Label $($res.StatusCode)"
  } catch {
    Write-Host "$Label down"
  }
}

Probe-Get 'frontend/e2e-ready' 'http://127.0.0.1:3000/__dev/e2e-ready'
Probe-Get 'backend/health' 'http://127.0.0.1:4000/health'

try {
  $r = Invoke-RestMethod -Uri 'http://127.0.0.1:8545' -Method Post -ContentType 'application/json' `
    -Body '{"jsonrpc":"2.0","id":1,"method":"eth_blockNumber","params":[]}' -TimeoutSec 5
  Write-Host "anvil/block $($r.result)"
} catch {
  Write-Host 'anvil down'
}

Write-Host 'For a full probe: yarn workspace @uniswap/interface playwright:diagnose:stack'

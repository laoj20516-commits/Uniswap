# Deploy V4RouterWithNative using env: POOL_MANAGER, WETH9, RPC_URL, PRIVATE_KEY
# Usage (PowerShell):
#   $env:POOL_MANAGER = "0x..."; $env:WETH9 = "0x..."; $env:RPC_URL = "https://..."; $env:PRIVATE_KEY = "0x..."
#   .\script\deploy.ps1
# Or load .env (create from .env.example):
#   Get-Content .env | ForEach-Object { if ($_ -match '^([^#=]+)=(.*)$') { [Environment]::SetEnvironmentVariable($matches[1].Trim(), $matches[2].Trim(), 'Process') } }
#   .\script\deploy.ps1

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot\..

if (-not $env:RPC_URL) {
    Write-Error "RPC_URL is not set. Set it or load .env (see .env.example)."
    exit 1
}
if (-not $env:PRIVATE_KEY) {
    Write-Error "PRIVATE_KEY is not set. Set it or load .env (see .env.example)."
    exit 1
}

forge script script/DeployV4RouterWithNative.s.sol:DeployV4RouterWithNative `
    --broadcast `
    --rpc-url $env:RPC_URL `
    --private-key $env:PRIVATE_KEY

Write-Host "Done. Check broadcast/ for transaction receipts."

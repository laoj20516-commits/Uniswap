# Dot-source product OpenMinis session into the current PowerShell process.
# Usage:
#   . .\scripts\r545-ictrl-session-apply.ps1
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

# Clear Bridge Mock lab URL if present (not product path).
if ($env:SYNCNODE_ICTRL_BASE_URL -match '8794') {
  Remove-Item Env:SYNCNODE_ICTRL_BASE_URL -ErrorAction SilentlyContinue
  Write-Host 'CLEARED_MOCK_8794'
}

node scripts/r545-ictrl-session.mjs apply | Out-Null
$envFile = Join-Path $env:LOCALAPPDATA 'SyncNode\ictrl\session.env.ps1'
if (-not (Test-Path $envFile)) {
  throw "Missing $envFile — run: npm run r545:ictrl-session -- init"
}
. $envFile
Write-Host "APPLIED host=$env:SYNCNODE_ICTRL_BASE_URL backend=$env:SYNCNODE_ICTRL_BACKEND protocol=$env:SYNCNODE_ICTRL_PROTOCOL"
node scripts/r545-ictrl-session.mjs status

$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
if (-not $env:SYNCNODE_ADMIN_TOKEN -or $env:SYNCNODE_ADMIN_TOKEN.Length -lt 32) { throw 'Set SYNCNODE_ADMIN_TOKEN (32+ characters) first.' }
node src/server.mjs

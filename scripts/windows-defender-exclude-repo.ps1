#Requires -RunAsAdministrator
<#
  Adds a Windows Defender folder exclusion for this monorepo (reduces EPERM / file-lock noise during Jest, Yarn, etc.).

  Run in an elevated PowerShell (Run as administrator):
    Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass -Force
    & "D:\my-uniswap-interface-main\scripts\windows-defender-exclude-repo.ps1"

  List exclusions: Get-MpPreference | Select-Object -ExpandProperty ExclusionPath
  Remove (example): Remove-MpPreference -ExclusionPath "D:\my-uniswap-interface-main"
#>
$ErrorActionPreference = 'Stop'
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path

Add-MpPreference -ExclusionPath $repoRoot
Write-Host "Defender exclusion added: $repoRoot"

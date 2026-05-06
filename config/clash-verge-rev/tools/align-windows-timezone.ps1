#Requires -Version 5.1
<#
.SYNOPSIS
  将 Windows 系统时区改为与「主要使用地区」一致，使浏览器上报的 tz_name 与习惯相符。
  若你选择「接受平台以出口 IP 为准」，则不必改时区，只需在 Clash 里固定稳定出口（如 ttStack/手动选叶）。

  需要：以管理员身份运行 PowerShell（Set-TimeZone 需提升权限）。

.EXAMPLE
  .\align-windows-timezone.ps1 -ListPopular

.EXAMPLE
  .\align-windows-timezone.ps1 -Id 'Taipei Standard Time'
#>
param(
  [string]$Id,
  [switch]$ListPopular
)

$ErrorActionPreference = 'Stop'

if ($ListPopular) {
  Write-Host "Common Windows timezone IDs (use exact string with -Id):`n"
  @(
    'China Standard Time',
    'Taipei Standard Time',
    'Tokyo Standard Time',
    'Singapore Standard Time',
    'Pacific Standard Time',
    'Central Standard Time',
    'Eastern Standard Time',
    'GMT Standard Time',
    'UTC'
  ) | ForEach-Object { Write-Host "  $_" }
  Write-Host "`nFull list: tzutil /l"
  exit 0
}

if (-not $Id) {
  Write-Host @"
Usage (run PowerShell as Administrator):
  .\align-windows-timezone.ps1 -ListPopular
  .\align-windows-timezone.ps1 -Id 'Taipei Standard Time'

After change, verify: Get-TimeZone
"@
  exit 1
}

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
  [Security.Principal.WindowsBuiltInRole]::Administrator
)
if (-not $isAdmin) {
  Write-Error 'Run this script as Administrator (Set-TimeZone requires elevation).'
  exit 1
}

Set-TimeZone -Id $Id
Get-TimeZone | Format-List Id, DisplayName, BaseUtcOffset

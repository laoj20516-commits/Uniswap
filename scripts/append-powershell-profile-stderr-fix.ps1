# One-shot: append PSNativeCommandUseErrorActionPreference to user profiles (idempotent).
# - Windows PowerShell 5.1: Documents\WindowsPowerShell\Microsoft.PowerShell_profile.ps1
# - PowerShell 7+:       Documents\PowerShell\Microsoft.PowerShell_profile.ps1
# Run: powershell -NoProfile -ExecutionPolicy Bypass -File scripts/append-powershell-profile-stderr-fix.ps1

$ErrorActionPreference = 'Stop'
$marker = 'PSNativeCommandUseErrorActionPreference (Uniswap monorepo / Jest stderr)'

$block = @"

# $marker
# Native tools (e.g. Jest) write PASS lines to stderr; PowerShell 7.2+ otherwise surfaces NativeCommandError.
`$PSNativeCommandUseErrorActionPreference = `$false
"@

function Ensure-ProfileSnippet {
  param([string]$ProfilePath)

  $profileDir = Split-Path -Parent $ProfilePath
  if (!(Test-Path -LiteralPath $profileDir)) {
    New-Item -ItemType Directory -Path $profileDir -Force | Out-Null
  }

  $already =
    (Test-Path -LiteralPath $ProfilePath) -and
    (Select-String -LiteralPath $ProfilePath -SimpleMatch $marker -Quiet)

  if ($already) {
    Write-Host "Already present in: $ProfilePath"
    return
  }

  Add-Content -LiteralPath $ProfilePath -Value $block -Encoding utf8
  Write-Host "Appended to: $ProfilePath"
}

# Current host profile (e.g. Windows PowerShell when invoked from powershell.exe)
Ensure-ProfileSnippet -ProfilePath $PROFILE

# PowerShell 7 profile path (when user installs pwsh later — often different folder than 5.1)
$ps7Profile = Join-Path $env:USERPROFILE 'Documents\PowerShell\Microsoft.PowerShell_profile.ps1'
if (($PSVersionTable.PSEdition -eq 'Desktop') -or ($PROFILE -ne $ps7Profile)) {
  Ensure-ProfileSnippet -ProfilePath $ps7Profile
}

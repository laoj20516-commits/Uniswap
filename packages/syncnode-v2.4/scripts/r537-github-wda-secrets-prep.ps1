# Encode Apple signing materials for GitHub Actions secrets (local machine).
# Place files then run:
#   $env:WDA_P12 = 'C:\path\dev.p12'
#   $env:WDA_P12_PASS = '...'
#   $env:WDA_MOBILEPROVISION = 'C:\path\wda.mobileprovision'
#   $env:WDA_TEAM_ID = 'XXXXXXXXXX'   # optional → also APPLE_TEAM_ID secret
#   powershell -File packages/syncnode-v2.4/scripts/r537-github-wda-secrets-prep.ps1
#
# Prints base64 blobs to %USERPROFILE%\SyncNodeEvidence\R537\github-secrets\ (NOT committed).
# Then (with gh authenticated):
#   gh secret set APPLE_CERTIFICATE_P12_BASE64 < cert.b64.txt
#   gh secret set APPLE_CERTIFICATE_PASSWORD -b "$env:WDA_P12_PASS"
#   gh secret set APPLE_PROVISIONING_PROFILE_BASE64 < profile.b64.txt
#   gh secret set KEYCHAIN_PASSWORD -b "syncnode-wda-ci"
#   gh secret set APPLE_TEAM_ID -b "$env:WDA_TEAM_ID"
#   gh workflow run r537-build-signed-wda.yml

$ErrorActionPreference = 'Stop'
$OutDir = Join-Path $env:USERPROFILE 'SyncNodeEvidence\R537\github-secrets'
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

if (-not $env:WDA_P12 -or -not (Test-Path $env:WDA_P12)) {
  Write-Host 'BLOCKED: set WDA_P12 to your .p12 path'
  exit 2
}
if (-not $env:WDA_MOBILEPROVISION -or -not (Test-Path $env:WDA_MOBILEPROVISION)) {
  Write-Host 'BLOCKED: set WDA_MOBILEPROVISION to your .mobileprovision path'
  exit 3
}
if (-not $env:WDA_P12_PASS) {
  Write-Host 'BLOCKED: set WDA_P12_PASS'
  exit 4
}

[IO.File]::WriteAllText((Join-Path $OutDir 'APPLE_CERTIFICATE_P12_BASE64.txt'), [Convert]::ToBase64String([IO.File]::ReadAllBytes($env:WDA_P12)))
[IO.File]::WriteAllText((Join-Path $OutDir 'APPLE_PROVISIONING_PROFILE_BASE64.txt'), [Convert]::ToBase64String([IO.File]::ReadAllBytes($env:WDA_MOBILEPROVISION)))
Set-Content -Encoding ascii (Join-Path $OutDir 'APPLE_CERTIFICATE_PASSWORD.txt') $env:WDA_P12_PASS
Set-Content -Encoding ascii (Join-Path $OutDir 'KEYCHAIN_PASSWORD.txt') 'syncnode-wda-ci'
if ($env:WDA_TEAM_ID) {
  Set-Content -Encoding ascii (Join-Path $OutDir 'APPLE_TEAM_ID.txt') $env:WDA_TEAM_ID
}

Write-Host "Wrote encoded secrets under $OutDir"
Write-Host 'Next: gh secret set … then gh workflow run r537-build-signed-wda.yml'
Get-ChildItem $OutDir | Format-Table Name,Length

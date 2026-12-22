# Copies only the iOS sources, the unsigned build script, the canonical JSON check and the GitHub Actions workflow into
# a standalone folder, so the cloud build repository never contains the rest of this monorepo or any local secrets.
#   powershell -File packages/syncnode-v2.4/scripts/export-ios-build-repo.ps1 -Dest D:\syncnode-ios-build [-Update]
param([Parameter(Mandatory)][string]$Dest, [switch]$Update)
$ErrorActionPreference = 'Stop'
$pkg = Split-Path -Parent $PSScriptRoot
if (Test-Path $Dest) {
  if (-not $Update) { throw "$Dest already exists; use a new directory or pass -Update" }
  if (-not (Test-Path (Join-Path $Dest '.git'))) { throw "$Dest is not a git build repo (missing .git)" }
  foreach ($d in 'ios', 'scripts', '.github') {
    $p = Join-Path $Dest $d
    if (Test-Path $p) { Remove-Item $p -Recurse -Force }
  }
}
New-Item -ItemType Directory -Force -Path (Join-Path $Dest 'ios\ci\canonical'), (Join-Path $Dest 'scripts'), (Join-Path $Dest '.github\workflows') | Out-Null
Copy-Item (Join-Path $pkg 'ios\Sources') (Join-Path $Dest 'ios\Sources') -Recurse
$share = Join-Path $pkg 'ios\ShareExtension'
if (Test-Path $share) {
  Copy-Item $share (Join-Path $Dest 'ios\ShareExtension') -Recurse
}
Copy-Item (Join-Path $pkg 'ios\project.yml') (Join-Path $Dest 'ios\project.yml')
Copy-Item (Join-Path $pkg 'ios\ci\canonical\main.swift') (Join-Path $Dest 'ios\ci\canonical\main.swift')
Copy-Item (Join-Path $pkg 'ios\ci\canonical-fixture.json') (Join-Path $Dest 'ios\ci\canonical-fixture.json')
Copy-Item (Join-Path $pkg 'scripts\build-ios-unsigned.sh') (Join-Path $Dest 'scripts\build-ios-unsigned.sh')
Copy-Item (Join-Path $pkg 'ios\ci\build-ios.yml') (Join-Path $Dest '.github\workflows\build-ios.yml')
Set-Content -Path (Join-Path $Dest '.gitignore') -Value "ios/build/`nios/*.xcodeproj/" -Encoding ascii
Set-Content -Path (Join-Path $Dest '.gitattributes') -Value "*.sh text eol=lf`n*.yml text eol=lf`n*.swift text eol=lf`n*.json text eol=lf" -Encoding ascii
Get-ChildItem $Dest -Recurse -File | Where-Object { $_.FullName -notlike (Join-Path $Dest '.git\*') } | ForEach-Object {
  $_.FullName.Substring($Dest.Length + 1)
}

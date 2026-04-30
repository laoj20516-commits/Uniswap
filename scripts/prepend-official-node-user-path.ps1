#Requires -Version 5.1
# Thin wrapper: delegates to the machine-local PATH helper (keeps repo portable).
$delegate = Join-Path $env:USERPROFILE 'Scripts\Prepend-OfficialNode-UserPath.ps1'
if (-not (Test-Path -LiteralPath $delegate)) {
  Write-Error "Missing $delegate — copy Prepend-OfficialNode-UserPath.ps1 into your ``%USERPROFILE%\Scripts`` folder."
}
& $delegate @args

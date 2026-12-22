$ErrorActionPreference = 'SilentlyContinue'
$targets = @(
  'd:\my-uniswap-interface-main\packages\syncnode-security-mechanism-lab-v3\upstream\trees\openssl',
  'd:\my-uniswap-interface-main\packages\syncnode-security-mechanism-lab-v3\upstream\trees\tlaplus',
  'd:\my-uniswap-interface-main\packages\syncnode-security-mechanism-lab-v3\upstream\trees\opa',
  'd:\my-uniswap-interface-main\packages\syncnode-device-trust-verification-lab\upstream\trees',
  'd:\my-uniswap-interface-main\packages\SyncNode-Bypass-Security-Lab-v1.0\upstream',
  'C:\Users\Administrator\AppData\Local\Temp\playwright_chromiumdev_profile-pbYZaj',
  'C:\Users\Administrator\.cursor\projects\d-my-uniswap-interface-main\agent-tools'
)
foreach ($t in $targets) {
  if (Test-Path -LiteralPath $t) {
    Write-Host "Removing $t"
    Remove-Item -LiteralPath $t -Recurse -Force
  }
}
Get-ChildItem 'C:\Users\Administrator\AppData\Local\Temp' -File -ErrorAction SilentlyContinue |
  Where-Object { $_.Length -gt 5MB } |
  ForEach-Object {
    Clear-Content -LiteralPath $_.FullName -ErrorAction SilentlyContinue
    Write-Host "Truncated $($_.Name)"
  }

$d = Get-PSDrive D
$c = Get-PSDrive C
$out = @(
  "D FreeGB=$([math]::Round($d.Free/1GB,2)) UsedGB=$([math]::Round($d.Used/1GB,2))",
  "C FreeGB=$([math]::Round($c.Free/1GB,2))"
)
$out | Set-Content -Path 'd:\my-uniswap-interface-main\packages\syncnode-v2.4\automation\r548\evidence\disk-free.txt' -Encoding utf8
$out | ForEach-Object { Write-Host $_ }

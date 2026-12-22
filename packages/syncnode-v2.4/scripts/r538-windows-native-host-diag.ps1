# R5.38 Windows Native Host — wireless-first probe (G1–G4 signals).
# Daily path: NO USB. Bluetooth audio ≠ G1. Does not claim gate pass.
# Usage: powershell -File scripts/r538-windows-native-host-diag.ps1
$ErrorActionPreference = 'Continue'
$node = if (Test-Path 'D:\tools\node-v22.13.1-win-x64\node.exe') { 'D:\tools\node-v22.13.1-win-x64\node.exe' } else { 'node' }
$env:Path = "D:\tools\node-v22.13.1-win-x64;D:\tools\node-v22.13.1-win-x64\node_modules\.bin;$env:Path"

Write-Host '=== constraint: wireless daily / USB not required for G1 ==='
Write-Host '=== node ==='
& $node --version
Write-Host '=== appium ==='
appium --version 2>$null
Write-Host '=== drivers ==='
appium driver list --installed 2>&1 | Out-String
Write-Host '=== Apple Mobile Device Service ==='
Get-Service -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -match 'Apple' } |
  Format-Table Status, Name, DisplayName -AutoSize
Write-Host '=== USB VID_05AC (optional triage only; NOT a G1 pass) ==='
$usb = Get-PnpDevice -PresentOnly -ErrorAction SilentlyContinue | Where-Object { $_.InstanceId -match 'VID_05AC' }
if ($usb) { $usb | Format-Table Status, FriendlyName, InstanceId -AutoSize } else { Write-Host '(none — OK for wireless-first)' }
Write-Host '=== Bluetooth iPhone (NOT G1) ==='
Get-PnpDevice -PresentOnly -ErrorAction SilentlyContinue |
  Where-Object { $_.FriendlyName -match 'iPhone' } |
  Format-Table Status, Class, FriendlyName -AutoSize
Write-Host '=== ports Appium 4723 / Tunnel 43000 ==='
netstat -ano | Select-String 'LISTENING' | Select-String '4723|43000'
Write-Host '=== tunnel registry (if up) ==='
try {
  $r = Invoke-WebRequest -Uri 'http://127.0.0.1:43000/remotexpc/tunnels' -UseBasicParsing -TimeoutSec 3
  Write-Host $r.Content
} catch { Write-Host "tunnel registry not reachable: $($_.Exception.Message)" }
Write-Host '=== list-real-devices (needs newer xcuitest + paired wireless device) ==='
appium driver run xcuitest list-real-devices 2>&1 | Out-String
Write-Host '=== xcuitest remotexpc dep ==='
$pkg = Join-Path $env:USERPROFILE '.appium\node_modules\appium-xcuitest-driver\package.json'
if (Test-Path $pkg) {
  & $node -e "const p=require(process.env.USERPROFILE+'/.appium/node_modules/appium-xcuitest-driver/package.json'); const d=Object.keys(p.dependencies||{}); console.log(JSON.stringify({version:p.version,hasRemoteXpc:d.includes('appium-ios-remotexpc'),iosDeps:d.filter(k=>/ios|remote|wda/i.test(k))},null,2));"
} else { Write-Host 'xcuitest package.json not found under ~/.appium' }
Write-Host 'Done. G1 = wireless usbmux/Network UDID (no USB cable during acceptance). See R5.38-WINDOWS-NATIVE-HOST.zh.md'

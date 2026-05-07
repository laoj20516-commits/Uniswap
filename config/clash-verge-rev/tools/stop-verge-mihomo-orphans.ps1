# Stops stray Mihomo cores that keep ports 9097 / 7897 (and sometimes :53) busy after Verge UI exits.
# Usage: tray-exit Clash Verge Rev first, then: powershell -NoProfile -ExecutionPolicy Bypass -File tools/stop-verge-mihomo-orphans.ps1
$ErrorActionPreference = 'SilentlyContinue'
$names = @('verge-mihomo', 'mihomo')
foreach ($n in $names) {
  Get-Process -Name $n -ErrorAction SilentlyContinue | ForEach-Object {
    Write-Host "Stopping $($_.ProcessName) (PID $($_.Id))"
    Stop-Process -Id $_.Id -Force
  }
}
Write-Host 'Done. Start Clash Verge Rev again.'

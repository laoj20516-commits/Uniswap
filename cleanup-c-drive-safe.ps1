# C Drive Cleanup Script
# Run PowerShell as Administrator for full functionality

Write-Host "Starting C drive cleanup..." -ForegroundColor Green

# 1. Clean Windows temporary files
Write-Host "`n1. Cleaning Windows temporary files..." -ForegroundColor Yellow
$tempPath = $env:TEMP
$windowsTemp = "$env:SystemRoot\Temp"
if (Test-Path $tempPath) {
    Get-ChildItem -Path $tempPath -Recurse -ErrorAction SilentlyContinue | Remove-Item -Force -Recurse -ErrorAction SilentlyContinue
}
if (Test-Path $windowsTemp) {
    Get-ChildItem -Path $windowsTemp -Recurse -ErrorAction SilentlyContinue | Remove-Item -Force -Recurse -ErrorAction SilentlyContinue
}
Write-Host "Temporary files cleaned" -ForegroundColor Green

# 2. Clean system cache
Write-Host "`n2. Cleaning system cache..." -ForegroundColor Yellow
# DNS cache
try {
    & cmd /c "ipconfig /flushdns" 2>$null | Out-Null
} catch {
    # Ignore errors
}
# Prefetch files
$prefetchPath = "$env:SystemRoot\Prefetch"
if (Test-Path $prefetchPath) {
    Get-ChildItem $prefetchPath -ErrorAction SilentlyContinue | Remove-Item -Force -Recurse -ErrorAction SilentlyContinue
}
Write-Host "System cache cleaned" -ForegroundColor Green

# 3. Clean Recycle Bin
Write-Host "`n3. Cleaning Recycle Bin..." -ForegroundColor Yellow
Clear-RecycleBin -Force -ErrorAction SilentlyContinue
Write-Host "Recycle Bin cleaned" -ForegroundColor Green

# 4. Clean Windows Update files
Write-Host "`n4. Cleaning Windows Update files..." -ForegroundColor Yellow
try {
    Stop-Service -Name wuauserv -Force -ErrorAction SilentlyContinue
    $updatePath = "$env:SystemRoot\SoftwareDistribution\Download"
    if (Test-Path $updatePath) {
        Remove-Item "$updatePath\*" -Recurse -Force -ErrorAction SilentlyContinue
    }
    Start-Service -Name wuauserv -ErrorAction SilentlyContinue
} catch {
    Write-Host "Windows Update cleanup skipped (may require admin)" -ForegroundColor Yellow
}
Write-Host "Windows Update files cleaned" -ForegroundColor Green

# 5. Clean browser cache (Chrome, Edge)
Write-Host "`n5. Cleaning browser cache..." -ForegroundColor Yellow
$chromeCache = "$env:LOCALAPPDATA\Google\Chrome\User Data\Default\Cache"
$edgeCache = "$env:LOCALAPPDATA\Microsoft\Edge\User Data\Default\Cache"
if (Test-Path $chromeCache) {
    Get-ChildItem -Path $chromeCache -Recurse -ErrorAction SilentlyContinue | Remove-Item -Force -Recurse -ErrorAction SilentlyContinue
    Write-Host "Chrome cache cleaned" -ForegroundColor Green
}
if (Test-Path $edgeCache) {
    Get-ChildItem -Path $edgeCache -Recurse -ErrorAction SilentlyContinue | Remove-Item -Force -Recurse -ErrorAction SilentlyContinue
    Write-Host "Edge cache cleaned" -ForegroundColor Green
}

# 6. Clean npm cache
Write-Host "`n6. Cleaning npm cache..." -ForegroundColor Yellow
if (Get-Command npm -ErrorAction SilentlyContinue) {
    npm cache clean --force 2>$null
    Write-Host "npm cache cleaned" -ForegroundColor Green
}

# 7. Clean yarn cache
Write-Host "`n7. Cleaning yarn cache..." -ForegroundColor Yellow
if (Get-Command yarn -ErrorAction SilentlyContinue) {
    yarn cache clean 2>$null
    Write-Host "yarn cache cleaned" -ForegroundColor Green
}

# 8. Open Disk Cleanup tool
Write-Host "`n8. Opening Windows Disk Cleanup tool..." -ForegroundColor Yellow
Write-Host "Note: Disk Cleanup tool will open. Please select items to clean manually." -ForegroundColor Cyan
Start-Process cleanmgr.exe -ArgumentList "/d C:" -ErrorAction SilentlyContinue

# 9. Display disk space
Write-Host "`n9. Checking disk space..." -ForegroundColor Yellow
try {
    $disk = Get-WmiObject -Class Win32_LogicalDisk -Filter "DeviceID='C:'"
    $freeSpaceGB = [math]::Round($disk.FreeSpace / 1GB, 2)
    $totalSpaceGB = [math]::Round($disk.Size / 1GB, 2)
    $usedSpaceGB = [math]::Round(($disk.Size - $disk.FreeSpace) / 1GB, 2)
    $freePercent = [math]::Round(($disk.FreeSpace / $disk.Size) * 100, 2)

    Write-Host "`n=== C Drive Space Info ===" -ForegroundColor Cyan
    Write-Host "Total: $totalSpaceGB GB" -ForegroundColor White
    Write-Host "Used: $usedSpaceGB GB" -ForegroundColor White
    Write-Host "Free: $freeSpaceGB GB ($freePercent percent)" -ForegroundColor White
} catch {
    Write-Host "Could not retrieve disk space information" -ForegroundColor Yellow
}

Write-Host "`nCleanup completed!" -ForegroundColor Green


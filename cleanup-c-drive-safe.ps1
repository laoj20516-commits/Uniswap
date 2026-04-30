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
$wuaName = 'wuauserv'
$updatePath = "$env:SystemRoot\SoftwareDistribution\Download"

$svc = Get-Service -Name $wuaName -ErrorAction SilentlyContinue
if ($null -eq $svc) {
    Write-Host "  [FAIL] Service $wuaName not found; skipping Windows Update download folder cleanup." -ForegroundColor Red
} else {
    $stopOk = $false
    try {
        if ($svc.Status -ne 'Stopped') {
            Stop-Service -Name $wuaName -Force -WarningAction SilentlyContinue -ErrorAction Stop
            Start-Sleep -Seconds 2
        }
        $svc = Get-Service -Name $wuaName
        $stopOk = ($svc.Status -eq 'Stopped')
    } catch {
        Write-Host "  [FAIL] Could not stop ${wuaName}: $($_.Exception.Message)" -ForegroundColor Red
        Write-Host "         Run PowerShell as Administrator and try again." -ForegroundColor Yellow
    }

    $removeOk = $false
    if ($stopOk) {
        if (-not (Test-Path $updatePath)) {
            Write-Host "  [OK] Download folder does not exist; nothing to remove: $updatePath" -ForegroundColor Green
            $removeOk = $true
        } else {
            $items = @(Get-ChildItem -LiteralPath $updatePath -Force -ErrorAction SilentlyContinue)
            if ($items.Count -eq 0) {
                Write-Host "  [OK] Download folder is already empty: $updatePath" -ForegroundColor Green
                $removeOk = $true
            } else {
                try {
                    foreach ($item in $items) {
                        Remove-Item -LiteralPath $item.FullName -Recurse -Force -ErrorAction Stop
                    }
                    $removeOk = $true
                    Write-Host "  [OK] Cleared Windows Update download folder ($($items.Count) item(s))." -ForegroundColor Green
                } catch {
                    Write-Host "  [FAIL] Service was stopped but download folder could not be cleared: $($_.Exception.Message)" -ForegroundColor Red
                }
            }
        }
    } else {
        Write-Host "  [SKIP] Service is not stopped; did not delete files under $updatePath (avoids conflicting with Windows Update)." -ForegroundColor Yellow
    }

    $startOk = $false
    try {
        $svc = Get-Service -Name $wuaName
        if ($svc.Status -eq 'Running') {
            $startOk = $true
        } else {
            $maxAttempts = 5
            $pollTimeoutSec = 40
            for ($attempt = 1; $attempt -le $maxAttempts -and -not $startOk; $attempt++) {
                $svc = Get-Service -Name $wuaName
                if ($svc.Status -eq 'Running') {
                    $startOk = $true
                    break
                }

                # Only issue Start when stopped (or paused); if StartPending, just poll to avoid extra noise
                if ($svc.Status -ne 'StartPending') {
                    $null = Start-Service -Name $wuaName -WarningAction SilentlyContinue -ErrorAction SilentlyContinue
                }

                $deadline = (Get-Date).AddSeconds($pollTimeoutSec)
                while ((Get-Date) -lt $deadline) {
                    $svc = Get-Service -Name $wuaName
                    if ($svc.Status -eq 'Running') {
                        $startOk = $true
                        break
                    }
                    Start-Sleep -Milliseconds 500
                }

                if (-not $startOk -and $attempt -lt $maxAttempts) {
                    Write-Host "  [INFO] ${wuaName} not Running yet; retry $($attempt + 1)/$maxAttempts in 2s..." -ForegroundColor DarkGray
                    Start-Sleep -Seconds 2
                }
            }

            if (-not $startOk) {
                $svc = Get-Service -Name $wuaName
                Write-Host "  [FAIL] ${wuaName} did not reach Running (last status: $($svc.Status))." -ForegroundColor Red
                Write-Host "         Start the Windows Update service manually in Services.msc, or reboot." -ForegroundColor Yellow
            }
        }
    } catch {
        Write-Host "  [FAIL] Could not restart ${wuaName}: $($_.Exception.Message)" -ForegroundColor Red
        Write-Host "         Start the Windows Update service manually in Services.msc, or reboot." -ForegroundColor Yellow
    }

    if ($stopOk -and $removeOk -and $startOk) {
        Write-Host "  [SUMMARY] Windows Update cleanup finished (stop service -> clear Download -> restart service)." -ForegroundColor Green
    } elseif ($stopOk -and $removeOk -and -not $startOk) {
        Write-Host "  [SUMMARY] Download folder was cleared but the service did not return to Running; see messages above." -ForegroundColor Yellow
    } elseif (-not $stopOk) {
        Write-Host "  [SUMMARY] Windows Update cleanup incomplete (could not stop the service reliably)." -ForegroundColor Yellow
    } else {
        Write-Host "  [SUMMARY] Windows Update cleanup partially completed; see OK/FAIL lines above." -ForegroundColor Yellow
    }
}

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

# 8. Display disk space (before cleanmgr). Uses a background job with timeout so the script never hangs
#     on WMI (old issue) or on rare stalls when reading volume size (filter drivers, etc.).
Write-Host "`n8. Checking disk space..." -ForegroundColor Yellow
Write-Host "  (query runs in a background job; max wait 8 seconds)" -ForegroundColor DarkGray

$diskJob = Start-Job -ScriptBlock {
    $di = New-Object System.IO.DriveInfo('C')
    [PSCustomObject]@{
        Ready              = $di.IsReady
        TotalSize          = [double]$di.TotalSize
        AvailableFreeSpace = [double]$di.AvailableFreeSpace
        Error              = $null
    }
}

$sw = [System.Diagnostics.Stopwatch]::StartNew()
while ($diskJob.State -eq 'Running' -and $sw.Elapsed.TotalSeconds -lt 8) {
    Start-Sleep -Milliseconds 150
}

if ($diskJob.State -eq 'Running') {
    Stop-Job -Job $diskJob -Force -ErrorAction SilentlyContinue
    Remove-Job -Job $diskJob -Force -ErrorAction SilentlyContinue
    Write-Host "  [WARN] Disk space query timed out after 8s — skipped (not a WMI call; volume read stalled)." -ForegroundColor Yellow
    Write-Host "         You can check free space in Explorer or run: Get-PSDrive C" -ForegroundColor DarkGray
} else {
    try {
        $info = Receive-Job -Job $diskJob -ErrorAction Stop
        Remove-Job -Job $diskJob -Force -ErrorAction SilentlyContinue

        if ($null -eq $info -or -not $info.Ready) {
            Write-Host "  C: is not ready; skipping disk space display." -ForegroundColor Yellow
        } else {
            $total = $info.TotalSize
            $free = $info.AvailableFreeSpace
            $used = $total - $free
            $freeSpaceGB = [math]::Round($free / 1GB, 2)
            $totalSpaceGB = [math]::Round($total / 1GB, 2)
            $usedSpaceGB = [math]::Round($used / 1GB, 2)
            $freePercent = if ($total -gt 0) { [math]::Round(($free / $total) * 100, 2) } else { 0 }

            Write-Host "`n=== C Drive Space Info ===" -ForegroundColor Cyan
            Write-Host "Total: $totalSpaceGB GB" -ForegroundColor White
            Write-Host "Used: $usedSpaceGB GB" -ForegroundColor White
            Write-Host "Free: $freeSpaceGB GB ($freePercent percent)" -ForegroundColor White
        }
    } catch {
        Remove-Job -Job $diskJob -Force -ErrorAction SilentlyContinue
        Write-Host "Could not retrieve disk space: $($_.Exception.Message)" -ForegroundColor Yellow
    }
}

# 9. Open Disk Cleanup tool (after disk info so the UI does not hide script output)
Write-Host "`n9. Opening Windows Disk Cleanup tool..." -ForegroundColor Yellow
Write-Host "Note: Disk Cleanup will open. Select items to clean manually." -ForegroundColor Cyan
Start-Process cleanmgr.exe -ArgumentList "/d C:" -ErrorAction SilentlyContinue

Write-Host "`nCleanup completed!" -ForegroundColor Green


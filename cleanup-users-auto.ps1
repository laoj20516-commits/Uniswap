# Auto cleanup large items in C:\Users (non-interactive)
# This version automatically cleans safe items without confirmation

Write-Host "Auto cleaning specific large items in C:\Users...`n" -ForegroundColor Green

$totalFreed = 0

# 1. Clean Continue index (safe to delete, will regenerate)
Write-Host "1. Cleaning Continue index..." -ForegroundColor Yellow
$continueIndex = "$env:USERPROFILE\.continue\index\index.sqlite"
if (Test-Path $continueIndex) {
    $size = (Get-Item $continueIndex).Length
    $sizeGB = [math]::Round($size/1GB,2)
    Write-Host "  Found: $sizeGB GB" -ForegroundColor White
    Remove-Item -Path $continueIndex -Force -ErrorAction SilentlyContinue
    $totalFreed += $size
    Write-Host "  Cleaned (will regenerate automatically)" -ForegroundColor Green
}

# 2. Clean old Rust toolchains (keep only stable)
Write-Host "`n2. Cleaning old Rust toolchains..." -ForegroundColor Yellow
$rustupPath = "$env:USERPROFILE\.rustup\toolchains"
if (Test-Path $rustupPath) {
    $toolchains = Get-ChildItem $rustupPath -Directory -ErrorAction SilentlyContinue
    $oldToolchains = $toolchains | Where-Object { $_.Name -notlike "stable-*" }

    if ($oldToolchains) {
        foreach ($toolchain in $oldToolchains) {
            $size = (Get-ChildItem $toolchain.FullName -Recurse -ErrorAction SilentlyContinue |
                Measure-Object -Property Length -Sum -ErrorAction SilentlyContinue).Sum
            $sizeGB = [math]::Round($size/1GB,2)
            Write-Host "  Removing old toolchain: $($toolchain.Name) ($sizeGB GB)" -ForegroundColor White
            Remove-Item -Path $toolchain.FullName -Recurse -Force -ErrorAction SilentlyContinue
            $totalFreed += $size
        }
        Write-Host "  Cleaned (kept stable version)" -ForegroundColor Green
    } else {
        Write-Host "  No old toolchains found" -ForegroundColor Green
    }
}

# 3. Clean Cargo registry cache (safe to delete, can re-download)
Write-Host "`n3. Cleaning Cargo registry cache..." -ForegroundColor Yellow
$cargoCache = "$env:USERPROFILE\.cargo\registry\cache"
if (Test-Path $cargoCache) {
    $size = (Get-ChildItem $cargoCache -Recurse -ErrorAction SilentlyContinue |
        Measure-Object -Property Length -Sum -ErrorAction SilentlyContinue).Sum
    if ($size) {
        $sizeGB = [math]::Round($size/1GB,2)
        Write-Host "  Found: $sizeGB GB" -ForegroundColor White
        Remove-Item -Path $cargoCache -Recurse -Force -ErrorAction SilentlyContinue
        $totalFreed += $size
        Write-Host "  Cleaned (can be re-downloaded when needed)" -ForegroundColor Green
    }
}

# 4. Clean Gradle transforms cache (safe to delete)
Write-Host "`n4. Cleaning Gradle transforms cache..." -ForegroundColor Yellow
$gradleTransforms = "$env:USERPROFILE\.gradle\caches\*\transforms"
if (Test-Path "$env:USERPROFILE\.gradle\caches") {
    $transformDirs = Get-ChildItem "$env:USERPROFILE\.gradle\caches" -Directory -ErrorAction SilentlyContinue |
        ForEach-Object { Get-ChildItem $_.FullName -Directory -Filter "transforms" -ErrorAction SilentlyContinue }

    if ($transformDirs) {
        foreach ($transformDir in $transformDirs) {
            $size = (Get-ChildItem $transformDir.FullName -Recurse -ErrorAction SilentlyContinue |
                Measure-Object -Property Length -Sum -ErrorAction SilentlyContinue).Sum
            if ($size -gt 100MB) {
                $sizeGB = [math]::Round($size/1GB,2)
                Write-Host "  Found transforms: $sizeGB GB" -ForegroundColor White
                Remove-Item -Path $transformDir.FullName -Recurse -Force -ErrorAction SilentlyContinue
                $totalFreed += $size
            }
        }
        Write-Host "  Cleaned" -ForegroundColor Green
    }
}

# 5. List Desktop zip files (for manual review)
Write-Host "`n5. Desktop zip files (manual review recommended):" -ForegroundColor Yellow
$desktopPath = "$env:USERPROFILE\Desktop"
if (Test-Path $desktopPath) {
    $zipFiles = Get-ChildItem $desktopPath -Filter "*.zip" -Recurse -ErrorAction SilentlyContinue |
        Where-Object { $_.Length -gt 50MB } |
        Sort-Object Length -Descending

    if ($zipFiles) {
        foreach ($zip in $zipFiles) {
            $sizeGB = [math]::Round($zip.Length/1GB,2)
            Write-Host "  - $($zip.Name): $sizeGB GB" -ForegroundColor White
        }
        Write-Host "  Note: Review these files manually. Delete if not needed." -ForegroundColor Cyan
    } else {
        Write-Host "  No large zip files found" -ForegroundColor Green
    }
}

# Summary
$totalFreedGB = [math]::Round($totalFreed/1GB,2)
Write-Host "`n=== Summary ===" -ForegroundColor Cyan
Write-Host "Total space freed: $totalFreedGB GB" -ForegroundColor Green
Write-Host "`nAuto cleanup completed!" -ForegroundColor Green
Write-Host "Note: Desktop zip files were listed but not deleted. Review manually if needed." -ForegroundColor Yellow


# Cleanup specific large items in C:\Users
# Based on scan results

Write-Host "Cleaning specific large items in C:\Users...`n" -ForegroundColor Green

$totalFreed = 0

# 1. Clean Continue index (if not needed)
Write-Host "1. Cleaning Continue index..." -ForegroundColor Yellow
$continueIndex = "$env:USERPROFILE\.continue\index\index.sqlite"
if (Test-Path $continueIndex) {
    $size = (Get-Item $continueIndex).Length
    $sizeGB = [math]::Round($size/1GB,2)
    Write-Host "  Found: $sizeGB GB" -ForegroundColor White
    Write-Host "  Note: This is Continue AI tool's index. It will be regenerated." -ForegroundColor Cyan
    $confirm = Read-Host "  Type 'YES' to delete, or anything else to skip"
    if ($confirm -eq "YES") {
        Remove-Item -Path $continueIndex -Force -ErrorAction SilentlyContinue
        $totalFreed += $size
        Write-Host "  Cleaned" -ForegroundColor Green
    } else {
        Write-Host "  Skipped" -ForegroundColor Yellow
    }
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
            Write-Host "  Found old toolchain: $($toolchain.Name) ($sizeGB GB)" -ForegroundColor White
        }
        Write-Host "  Note: This will delete old Rust versions. Keep only stable version." -ForegroundColor Cyan
        $confirm = Read-Host "  Type 'YES' to delete old toolchains, or anything else to skip"
        if ($confirm -eq "YES") {
            foreach ($toolchain in $oldToolchains) {
                $size = (Get-ChildItem $toolchain.FullName -Recurse -ErrorAction SilentlyContinue |
                    Measure-Object -Property Length -Sum -ErrorAction SilentlyContinue).Sum
                Remove-Item -Path $toolchain.FullName -Recurse -Force -ErrorAction SilentlyContinue
                $totalFreed += $size
            }
            Write-Host "  Cleaned" -ForegroundColor Green
        } else {
            Write-Host "  Skipped" -ForegroundColor Yellow
        }
    } else {
        Write-Host "  No old toolchains found" -ForegroundColor Green
    }
}

# 3. Clean Gradle JDKs (keep only one)
Write-Host "`n3. Cleaning Gradle JDKs..." -ForegroundColor Yellow
$gradleJdks = "$env:USERPROFILE\.gradle\jdks"
if (Test-Path $gradleJdks) {
    $jdks = Get-ChildItem $gradleJdks -Directory -ErrorAction SilentlyContinue
    if ($jdks.Count -gt 1) {
        Write-Host "  Found $($jdks.Count) JDK installations" -ForegroundColor White
        foreach ($jdk in $jdks) {
            $size = (Get-ChildItem $jdk.FullName -Recurse -ErrorAction SilentlyContinue |
                Measure-Object -Property Length -Sum -ErrorAction SilentlyContinue).Sum
            $sizeGB = [math]::Round($size/1GB,2)
            Write-Host "    - $($jdk.Name): $sizeGB GB" -ForegroundColor White
        }
        Write-Host "  Note: You can keep the latest one and delete others." -ForegroundColor Cyan
        $confirm = Read-Host "  Type 'YES' to delete all except the latest, or anything else to skip"
        if ($confirm -eq "YES") {
            $latestJdk = $jdks | Sort-Object Name -Descending | Select-Object -First 1
            $oldJdks = $jdks | Where-Object { $_.FullName -ne $latestJdk.FullName }
            foreach ($jdk in $oldJdks) {
                $size = (Get-ChildItem $jdk.FullName -Recurse -ErrorAction SilentlyContinue |
                    Measure-Object -Property Length -Sum -ErrorAction SilentlyContinue).Sum
                Remove-Item -Path $jdk.FullName -Recurse -Force -ErrorAction SilentlyContinue
                $totalFreed += $size
            }
            Write-Host "  Cleaned (kept: $($latestJdk.Name))" -ForegroundColor Green
        } else {
            Write-Host "  Skipped" -ForegroundColor Yellow
        }
    } else {
        Write-Host "  Only one JDK found, keeping it" -ForegroundColor Green
    }
}

# 4. Clean Desktop zip files (if confirmed)
Write-Host "`n4. Checking Desktop for large zip files..." -ForegroundColor Yellow
$desktopPath = "$env:USERPROFILE\Desktop"
if (Test-Path $desktopPath) {
    $zipFiles = Get-ChildItem $desktopPath -Filter "*.zip" -Recurse -ErrorAction SilentlyContinue |
        Where-Object { $_.Length -gt 100MB } |
        Sort-Object Length -Descending

    if ($zipFiles) {
        Write-Host "  Found large zip files:" -ForegroundColor White
        foreach ($zip in $zipFiles) {
            $sizeGB = [math]::Round($zip.Length/1GB,2)
            Write-Host "    - $($zip.Name): $sizeGB GB" -ForegroundColor White
        }
        Write-Host "  Note: These are backup/archive files. Make sure you don't need them." -ForegroundColor Cyan
        $confirm = Read-Host "  Type 'YES' to delete all zip files, or anything else to skip"
        if ($confirm -eq "YES") {
            foreach ($zip in $zipFiles) {
                $size = $zip.Length
                Remove-Item -Path $zip.FullName -Force -ErrorAction SilentlyContinue
                $totalFreed += $size
            }
            Write-Host "  Cleaned" -ForegroundColor Green
        } else {
            Write-Host "  Skipped" -ForegroundColor Yellow
        }
    } else {
        Write-Host "  No large zip files found" -ForegroundColor Green
    }
}

# 5. Clean Cargo registry cache
Write-Host "`n5. Cleaning Cargo registry cache..." -ForegroundColor Yellow
$cargoCache = "$env:USERPROFILE\.cargo\registry\cache"
if (Test-Path $cargoCache) {
    $size = (Get-ChildItem $cargoCache -Recurse -ErrorAction SilentlyContinue |
        Measure-Object -Property Length -Sum -ErrorAction SilentlyContinue).Sum
    if ($size) {
        $sizeGB = [math]::Round($size/1GB,2)
        Write-Host "  Found: $sizeGB GB" -ForegroundColor White
        Write-Host "  Note: This will delete downloaded Rust packages. They can be re-downloaded." -ForegroundColor Cyan
        $confirm = Read-Host "  Type 'YES' to delete, or anything else to skip"
        if ($confirm -eq "YES") {
            Remove-Item -Path $cargoCache -Recurse -Force -ErrorAction SilentlyContinue
            $totalFreed += $size
            Write-Host "  Cleaned" -ForegroundColor Green
        } else {
            Write-Host "  Skipped" -ForegroundColor Yellow
        }
    }
}

# Summary
$totalFreedGB = [math]::Round($totalFreed/1GB,2)
Write-Host "`n=== Summary ===" -ForegroundColor Cyan
Write-Host "Total space freed: $totalFreedGB GB" -ForegroundColor Green
Write-Host "`nCleanup completed!" -ForegroundColor Green


# Cleanup Common Caches
# This script cleans various development tool caches

Write-Host "Cleaning common cache locations...`n" -ForegroundColor Green

$totalFreed = 0

# 1. npm cache
Write-Host "1. Cleaning npm cache..." -ForegroundColor Yellow
$npmCache = "$env:APPDATA\npm-cache"
if (Test-Path $npmCache) {
    $size = (Get-ChildItem $npmCache -Recurse -ErrorAction SilentlyContinue |
        Measure-Object -Property Length -Sum -ErrorAction SilentlyContinue).Sum
    if ($size) {
        $sizeGB = [math]::Round($size/1GB,2)
        Write-Host "  Found: $sizeGB GB" -ForegroundColor White
        Remove-Item -Path $npmCache -Recurse -Force -ErrorAction SilentlyContinue
        $totalFreed += $size
        Write-Host "  Cleaned" -ForegroundColor Green
    }
}

# 2. pip cache
Write-Host "`n2. Cleaning pip cache..." -ForegroundColor Yellow
$pipCache = "$env:LOCALAPPDATA\pip\cache"
if (Test-Path $pipCache) {
    $size = (Get-ChildItem $pipCache -Recurse -ErrorAction SilentlyContinue |
        Measure-Object -Property Length -Sum -ErrorAction SilentlyContinue).Sum
    if ($size) {
        $sizeGB = [math]::Round($size/1GB,2)
        Write-Host "  Found: $sizeGB GB" -ForegroundColor White
        Remove-Item -Path $pipCache -Recurse -Force -ErrorAction SilentlyContinue
        $totalFreed += $size
        Write-Host "  Cleaned" -ForegroundColor Green
    }
}

# 3. Gradle cache
Write-Host "`n3. Cleaning Gradle cache..." -ForegroundColor Yellow
$gradleCache = "$env:USERPROFILE\.gradle\caches"
if (Test-Path $gradleCache) {
    $size = (Get-ChildItem $gradleCache -Recurse -ErrorAction SilentlyContinue |
        Measure-Object -Property Length -Sum -ErrorAction SilentlyContinue).Sum
    if ($size) {
        $sizeGB = [math]::Round($size/1GB,2)
        Write-Host "  Found: $sizeGB GB" -ForegroundColor White
        # Keep wrapper cache, remove others
        Get-ChildItem $gradleCache -Directory -ErrorAction SilentlyContinue |
            Where-Object { $_.Name -ne "wrapper" } |
            Remove-Item -Recurse -Force -ErrorAction SilentlyContinue
        $totalFreed += $size
        Write-Host "  Cleaned (kept wrapper cache)" -ForegroundColor Green
    }
}

# 4. Maven repository
Write-Host "`n4. Cleaning Maven repository..." -ForegroundColor Yellow
$mavenRepo = "$env:USERPROFILE\.m2\repository"
if (Test-Path $mavenRepo) {
    $size = (Get-ChildItem $mavenRepo -Recurse -ErrorAction SilentlyContinue |
        Measure-Object -Property Length -Sum -ErrorAction SilentlyContinue).Sum
    if ($size) {
        $sizeGB = [math]::Round($size/1GB,2)
        Write-Host "  Found: $sizeGB GB" -ForegroundColor White
        Write-Host "  WARNING: This will delete all Maven dependencies!" -ForegroundColor Red
        $confirm = Read-Host "  Type 'YES' to continue, or anything else to skip"
        if ($confirm -eq "YES") {
            Remove-Item -Path $mavenRepo -Recurse -Force -ErrorAction SilentlyContinue
            $totalFreed += $size
            Write-Host "  Cleaned" -ForegroundColor Green
        } else {
            Write-Host "  Skipped" -ForegroundColor Yellow
        }
    }
}

# 5. Package Cache
Write-Host "`n5. Cleaning Package Cache..." -ForegroundColor Yellow
$packageCache = "$env:ProgramData\Package Cache"
if (Test-Path $packageCache) {
    $size = (Get-ChildItem $packageCache -Recurse -ErrorAction SilentlyContinue |
        Measure-Object -Property Length -Sum -ErrorAction SilentlyContinue).Sum
    if ($size) {
        $sizeGB = [math]::Round($size/1GB,2)
        Write-Host "  Found: $sizeGB GB" -ForegroundColor White
        Write-Host "  WARNING: This contains installer files. You may need to re-download installers." -ForegroundColor Red
        $confirm = Read-Host "  Type 'YES' to continue, or anything else to skip"
        if ($confirm -eq "YES") {
            Remove-Item -Path $packageCache -Recurse -Force -ErrorAction SilentlyContinue
            $totalFreed += $size
            Write-Host "  Cleaned" -ForegroundColor Green
        } else {
            Write-Host "  Skipped" -ForegroundColor Yellow
        }
    }
}

# 6. Rust cache (if exists)
Write-Host "`n6. Checking Rust cache..." -ForegroundColor Yellow
$rustCache = "$env:USERPROFILE\.cargo\registry\cache"
if (Test-Path $rustCache) {
    $size = (Get-ChildItem $rustCache -Recurse -ErrorAction SilentlyContinue |
        Measure-Object -Property Length -Sum -ErrorAction SilentlyContinue).Sum
    if ($size) {
        $sizeGB = [math]::Round($size/1GB,2)
        Write-Host "  Found: $sizeGB GB" -ForegroundColor White
        Remove-Item -Path $rustCache -Recurse -Force -ErrorAction SilentlyContinue
        $totalFreed += $size
        Write-Host "  Cleaned" -ForegroundColor Green
    }
}

# 7. Puppeteer cache
Write-Host "`n7. Cleaning Puppeteer cache..." -ForegroundColor Yellow
$puppeteerCache = "$env:USERPROFILE\.cache\puppeteer"
if (Test-Path $puppeteerCache) {
    $size = (Get-ChildItem $puppeteerCache -Recurse -ErrorAction SilentlyContinue |
        Measure-Object -Property Length -Sum -ErrorAction SilentlyContinue).Sum
    if ($size) {
        $sizeGB = [math]::Round($size/1GB,2)
        Write-Host "  Found: $sizeGB GB" -ForegroundColor White
        Remove-Item -Path $puppeteerCache -Recurse -Force -ErrorAction SilentlyContinue
        $totalFreed += $size
        Write-Host "  Cleaned" -ForegroundColor Green
    }
}

# Summary
$totalFreedGB = [math]::Round($totalFreed/1GB,2)
Write-Host "`n=== Summary ===" -ForegroundColor Cyan
Write-Host "Total space freed: $totalFreedGB GB" -ForegroundColor Green
Write-Host "`nCleanup completed!" -ForegroundColor Green


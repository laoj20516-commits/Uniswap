# Auto cleanup Desktop zip files (non-interactive)
# Deletes zip files that have matching extracted folders

Write-Host "Auto cleaning Desktop zip files...`n" -ForegroundColor Green

$desktopPath = "$env:USERPROFILE\Desktop"
if (-not (Test-Path $desktopPath)) {
    Write-Host "Desktop path not found: $desktopPath" -ForegroundColor Red
    exit
}

# Find all zip files
$zipFiles = Get-ChildItem $desktopPath -Filter "*.zip" -Recurse -ErrorAction SilentlyContinue |
    Sort-Object Length -Descending

if (-not $zipFiles) {
    Write-Host "No zip files found on Desktop." -ForegroundColor Green
    exit
}

Write-Host "=== Found Zip Files on Desktop ===" -ForegroundColor Cyan
$totalSize = 0
$deletedCount = 0
$deletedSize = 0
$keptFiles = @()

foreach ($zip in $zipFiles) {
    $sizeGB = [math]::Round($zip.Length/1GB,2)
    $sizeMB = [math]::Round($zip.Length/1MB,2)
    $totalSize += $zip.Length

    # Check if there's a folder with the same name (extracted)
    $possibleExtracted = $zip.DirectoryName + "\" + [System.IO.Path]::GetFileNameWithoutExtension($zip.Name)
    $hasExtracted = Test-Path $possibleExtracted -PathType Container

    if ($hasExtracted) {
        Write-Host "Deleting (has extracted folder): $($zip.Name) ($sizeGB GB)" -ForegroundColor Yellow
        Remove-Item -Path $zip.FullName -Force -ErrorAction SilentlyContinue
        $deletedCount++
        $deletedSize += $zip.Length
    } else {
        $keptFiles += [PSCustomObject]@{
            Name = $zip.Name
            "Size(GB)" = $sizeGB
            "Size(MB)" = $sizeMB
        }
    }
}

$deletedSizeGB = [math]::Round($deletedSize/1GB,2)
$totalSizeGB = [math]::Round($totalSize/1GB,2)

Write-Host "`n=== Summary ===" -ForegroundColor Cyan
Write-Host "Total zip files found: $($zipFiles.Count)" -ForegroundColor White
Write-Host "Deleted (had extracted folders): $deletedCount files ($deletedSizeGB GB)" -ForegroundColor Green
Write-Host "Kept (no extracted folder found): $($keptFiles.Count) files" -ForegroundColor Yellow

if ($keptFiles.Count -gt 0) {
    Write-Host "`n=== Files Kept (review manually) ===" -ForegroundColor Cyan
    $keptFiles | Format-Table -AutoSize
    Write-Host "Note: These files don't have matching extracted folders." -ForegroundColor Yellow
    Write-Host "Review them manually and delete if not needed." -ForegroundColor Yellow
}

Write-Host "`nCleanup completed!" -ForegroundColor Green


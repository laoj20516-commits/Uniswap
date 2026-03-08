# Cleanup Desktop zip files
# Lists and optionally deletes zip files on Desktop

Write-Host "Scanning Desktop for zip files...`n" -ForegroundColor Green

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
$fileList = @()

foreach ($zip in $zipFiles) {
    $sizeGB = [math]::Round($zip.Length/1GB,2)
    $sizeMB = [math]::Round($zip.Length/1MB,2)
    $totalSize += $zip.Length

    $fileInfo = [PSCustomObject]@{
        Name = $zip.Name
        Path = $zip.FullName
        "Size(GB)" = $sizeGB
        "Size(MB)" = $sizeMB
        Modified = $zip.LastWriteTime
        HasExtracted = $false
    }

    # Check if there's a folder with the same name (extracted)
    $possibleExtracted = $zip.DirectoryName + "\" + [System.IO.Path]::GetFileNameWithoutExtension($zip.Name)
    if (Test-Path $possibleExtracted -PathType Container) {
        $fileInfo.HasExtracted = $true
    }

    $fileList += $fileInfo
}

$fileList | Format-Table -AutoSize

$totalSizeGB = [math]::Round($totalSize/1GB,2)
Write-Host "Total size: $totalSizeGB GB`n" -ForegroundColor Yellow

# Show files that might have been extracted
$extractedFiles = $fileList | Where-Object { $_.HasExtracted -eq $true }
if ($extractedFiles) {
    Write-Host "=== Files that might have been extracted (safe to delete) ===" -ForegroundColor Cyan
    $extractedFiles | Format-Table Name, "Size(GB)", Modified -AutoSize
    Write-Host ""
}

# Ask for confirmation
Write-Host "Options:" -ForegroundColor Yellow
Write-Host "1. Delete all zip files" -ForegroundColor White
Write-Host "2. Delete only files that have been extracted (have matching folders)" -ForegroundColor White
Write-Host "3. Skip deletion" -ForegroundColor White
Write-Host ""

$choice = Read-Host "Enter choice (1/2/3)"

if ($choice -eq "1") {
    Write-Host "`nDeleting all zip files..." -ForegroundColor Yellow
    foreach ($zip in $zipFiles) {
        Write-Host "  Deleting: $($zip.Name)" -ForegroundColor White
        Remove-Item -Path $zip.FullName -Force -ErrorAction SilentlyContinue
    }
    Write-Host "`nDeleted $($zipFiles.Count) files, freed $totalSizeGB GB" -ForegroundColor Green
} elseif ($choice -eq "2") {
    Write-Host "`nDeleting extracted zip files only..." -ForegroundColor Yellow
    $deletedCount = 0
    $deletedSize = 0
    foreach ($file in $extractedFiles) {
        if (Test-Path $file.Path) {
            Write-Host "  Deleting: $($file.Name)" -ForegroundColor White
            $fileSize = (Get-Item $file.Path).Length
            Remove-Item -Path $file.Path -Force -ErrorAction SilentlyContinue
            $deletedCount++
            $deletedSize += $fileSize
        }
    }
    $deletedSizeGB = [math]::Round($deletedSize/1GB,2)
    Write-Host "`nDeleted $deletedCount files, freed $deletedSizeGB GB" -ForegroundColor Green
} else {
    Write-Host "`nSkipped deletion." -ForegroundColor Yellow
}

Write-Host "`nDone!" -ForegroundColor Green


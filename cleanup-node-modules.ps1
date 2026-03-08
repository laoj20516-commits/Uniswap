# Cleanup node_modules folders
# WARNING: This will delete all node_modules folders found on C drive
# Make sure you can reinstall dependencies if needed

Write-Host "WARNING: This script will delete all node_modules folders on C drive!" -ForegroundColor Red
Write-Host "Make sure you can reinstall dependencies with npm/yarn install`n" -ForegroundColor Yellow

$confirm = Read-Host "Type 'YES' to continue, or anything else to cancel"
if ($confirm -ne "YES") {
    Write-Host "Cancelled." -ForegroundColor Yellow
    exit
}

Write-Host "`nScanning for node_modules folders..." -ForegroundColor Green

$nodeModules = Get-ChildItem -Path C:\ -Directory -Filter "node_modules" -Recurse -ErrorAction SilentlyContinue

if (-not $nodeModules) {
    Write-Host "No node_modules folders found." -ForegroundColor Green
    exit
}

Write-Host "Found $($nodeModules.Count) node_modules folder(s)`n" -ForegroundColor Yellow

$totalSize = 0
foreach ($folder in $nodeModules) {
    $size = (Get-ChildItem $folder.FullName -Recurse -ErrorAction SilentlyContinue |
        Measure-Object -Property Length -Sum -ErrorAction SilentlyContinue).Sum
    $sizeGB = [math]::Round($size/1GB,2)
    $totalSize += $size

    Write-Host "Removing: $($folder.FullName) ($sizeGB GB)" -ForegroundColor Yellow
    Remove-Item -Path $folder.FullName -Recurse -Force -ErrorAction SilentlyContinue
}

$totalSizeGB = [math]::Round($totalSize/1GB,2)
Write-Host "`nTotal space freed: $totalSizeGB GB" -ForegroundColor Green
Write-Host "Cleanup completed!" -ForegroundColor Green


# Find large files that can be moved to another drive
# Helps identify files that are safe to move

param(
    [string]$TargetDrive = "D:",
    [int]$MinSizeGB = 1
)

Write-Host "Finding large files that can be moved to $TargetDrive...`n" -ForegroundColor Green
Write-Host "Minimum size: $MinSizeGB GB`n" -ForegroundColor Yellow

# Check if target drive exists
$targetDriveInfo = Get-WmiObject -Class Win32_LogicalDisk -Filter "DeviceID='$TargetDrive'" -ErrorAction SilentlyContinue
if (-not $targetDriveInfo) {
    Write-Host "Warning: Target drive $TargetDrive not found. Will still list files." -ForegroundColor Yellow
    if ($targetDriveInfo) {
        $targetFreeGB = [math]::Round($targetDriveInfo.FreeSpace / 1GB, 2)
        Write-Host "Target drive free space: $targetFreeGB GB`n" -ForegroundColor Cyan
    }
}

# Exclude system folders and program files
$excludePaths = @(
    "C:\Windows",
    "C:\Program Files",
    "C:\Program Files (x86)",
    "C:\ProgramData",
    "C:\System Volume Information",
    "C:\$Recycle.Bin",
    "C:\Users\*\AppData\Local\Microsoft\Windows\INetCache",
    "C:\Users\*\AppData\Local\Temp"
)

Write-Host "Scanning C drive (this may take a while)...`n" -ForegroundColor Yellow

# Find large files
$largeFiles = Get-ChildItem C:\ -Recurse -File -ErrorAction SilentlyContinue |
    Where-Object {
        $excluded = $false
        foreach ($exclude in $excludePaths) {
            if ($_.FullName -like $exclude) {
                $excluded = $true
                break
            }
        }
        -not $excluded -and $_.Length -gt ($MinSizeGB * 1GB)
    } |
    Sort-Object Length -Descending |
    Select-Object -First 50 FullName,
        @{Name="Size(GB)";Expression={[math]::Round($_.Length/1GB,2)}},
        @{Name="Size(MB)";Expression={[math]::Round($_.Length/1MB,2)}},
        LastWriteTime,
        Directory

if (-not $largeFiles) {
    Write-Host "No large files found (minimum $MinSizeGB GB)." -ForegroundColor Green
    exit
}

Write-Host "=== Large Files (Top 50) ===" -ForegroundColor Cyan
$largeFiles | Format-Table -AutoSize

# Group by directory
Write-Host "`n=== Large Files Grouped by Directory ===" -ForegroundColor Cyan
$byDirectory = $largeFiles | Group-Object { $_.Directory } |
    ForEach-Object {
        $totalSize = ($_.Group | Measure-Object -Property @{Expression={$_.Length}} -Sum).Sum
        [PSCustomObject]@{
            Directory = $_.Name
            FileCount = $_.Count
            "TotalSize(GB)" = [math]::Round($totalSize/1GB,2)
        }
    } |
    Sort-Object "TotalSize(GB)" -Descending |
    Select-Object -First 20

$byDirectory | Format-Table -AutoSize

# Calculate total size
$totalSize = ($largeFiles | Measure-Object -Property @{Expression={$_.Length}} -Sum).Sum
$totalSizeGB = [math]::Round($totalSize/1GB,2)

Write-Host "`nTotal size of files found: $totalSizeGB GB" -ForegroundColor Yellow

# Suggest safe files to move
Write-Host "`n=== Suggested Files to Move ===" -ForegroundColor Cyan
Write-Host "These file types are generally safe to move:" -ForegroundColor White
Write-Host "  - Video files (.mp4, .avi, .mkv, etc.)" -ForegroundColor Green
Write-Host "  - Archive files (.zip, .rar, .7z, etc.)" -ForegroundColor Green
Write-Host "  - Image files (.jpg, .png, .raw, etc.)" -ForegroundColor Green
Write-Host "  - Documents (.pdf, .docx, etc.)" -ForegroundColor Green
Write-Host "  - Backup files" -ForegroundColor Green
Write-Host "  - Downloaded files" -ForegroundColor Green
Write-Host ""
Write-Host "Avoid moving:" -ForegroundColor White
Write-Host "  - Program files (.exe, .dll in Program Files)" -ForegroundColor Red
Write-Host "  - System files" -ForegroundColor Red
Write-Host "  - Active project files (unless you update paths)" -ForegroundColor Red

# Create move script suggestion
Write-Host "`n=== Next Steps ===" -ForegroundColor Cyan
Write-Host "1. Review the files listed above" -ForegroundColor White
Write-Host "2. Identify files you want to move" -ForegroundColor White
Write-Host "3. Use this command to move files:" -ForegroundColor White
Write-Host "   Move-Item -Path `"<source>`" -Destination `"$TargetDrive\<destination>`"" -ForegroundColor Yellow
Write-Host ""
Write-Host "Or create symbolic links (files stay on C: but appear on D:):" -ForegroundColor White
Write-Host "   New-Item -ItemType SymbolicLink -Path `"$TargetDrive\<name>`" -Target `"<source>`"" -ForegroundColor Yellow

Write-Host "`nScan completed!" -ForegroundColor Green


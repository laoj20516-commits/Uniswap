# Scan C:\Users folder for large files and folders
# This helps identify what's taking up space in the Users directory

Write-Host "Scanning C:\Users for large items...`n" -ForegroundColor Green
Write-Host "This may take several minutes...`n" -ForegroundColor Yellow

# Scan large folders in Users
Write-Host "=== Large Folders in C:\Users ===" -ForegroundColor Cyan
$userFolders = Get-ChildItem C:\Users -Directory -ErrorAction SilentlyContinue |
    ForEach-Object {
        $size = (Get-ChildItem $_.FullName -Recurse -ErrorAction SilentlyContinue |
            Measure-Object -Property Length -Sum -ErrorAction SilentlyContinue).Sum
        if ($size -gt 500MB) {
            [PSCustomObject]@{
                Path = $_.FullName
                "Size(GB)" = [math]::Round($size/1GB,2)
                "Size(MB)" = [math]::Round($size/1MB,2)
            }
        }
    } |
    Sort-Object "Size(GB)" -Descending

$userFolders | Format-Table -AutoSize

# Scan for large files in Users (excluding common system folders)
Write-Host "`n=== Large Files in C:\Users (Top 30) ===" -ForegroundColor Cyan
$excludePaths = @(
    "C:\Users\*\AppData\Local\Microsoft\Windows\INetCache",
    "C:\Users\*\AppData\Local\Temp",
    "C:\Users\*\AppData\Roaming\Microsoft\Windows\Recent"
)

$largeFiles = Get-ChildItem C:\Users -Recurse -File -ErrorAction SilentlyContinue |
    Where-Object {
        $excluded = $false
        foreach ($exclude in $excludePaths) {
            if ($_.FullName -like $exclude) {
                $excluded = $true
                break
            }
        }
        -not $excluded -and $_.Length -gt 100MB
    } |
    Sort-Object Length -Descending |
    Select-Object -First 30 FullName,
        @{Name="Size(GB)";Expression={[math]::Round($_.Length/1GB,2)}},
        @{Name="Size(MB)";Expression={[math]::Round($_.Length/1MB,2)}},
        LastWriteTime

$largeFiles | Format-Table -AutoSize

# Check common large locations
Write-Host "`n=== Common Large Locations ===" -ForegroundColor Cyan
$commonLocations = @(
    @{Path="$env:USERPROFILE\.cache";Name="User Cache"},
    @{Path="$env:USERPROFILE\.gradle";Name="Gradle"},
    @{Path="$env:USERPROFILE\.rustup";Name="Rustup"},
    @{Path="$env:USERPROFILE\.cargo";Name="Cargo"},
    @{Path="$env:USERPROFILE\.npm";Name="npm global"},
    @{Path="$env:USERPROFILE\AppData\Local\Temp";Name="User Temp"},
    @{Path="$env:USERPROFILE\Desktop";Name="Desktop"},
    @{Path="$env:USERPROFILE\Downloads";Name="Downloads"},
    @{Path="$env:USERPROFILE\Documents";Name="Documents"}
)

foreach ($loc in $commonLocations) {
    if (Test-Path $loc.Path) {
        $size = (Get-ChildItem $loc.Path -Recurse -ErrorAction SilentlyContinue |
            Measure-Object -Property Length -Sum -ErrorAction SilentlyContinue).Sum
        if ($size -gt 100MB) {
            Write-Host "$($loc.Name): $([math]::Round($size/1GB,2)) GB" -ForegroundColor White
        }
    }
}

Write-Host "`nScan completed!" -ForegroundColor Green


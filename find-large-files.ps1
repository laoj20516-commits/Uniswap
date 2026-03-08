# Find Large Files and Folders on C Drive
# This script helps identify what's taking up space

Write-Host "Scanning C drive for large files and folders..." -ForegroundColor Green
Write-Host "This may take a few minutes...`n" -ForegroundColor Yellow

# Find largest files (top 30)
Write-Host "=== Top 30 Largest Files ===" -ForegroundColor Cyan
$largeFilesRaw = Get-ChildItem C:\ -Recurse -File -ErrorAction SilentlyContinue |
    Where-Object { $_.Length -gt 100MB } |
    Sort-Object Length -Descending |
    Select-Object -First 30

$largeFiles = $largeFilesRaw | Select-Object FullName,
    @{Name="Size(GB)";Expression={[math]::Round($_.Length/1GB,2)}},
    @{Name="Size(MB)";Expression={[math]::Round($_.Length/1MB,2)}},
    LastWriteTime

$largeFiles | Format-Table -AutoSize
$totalLargeFiles = ($largeFilesRaw | Measure-Object -Property Length -Sum).Sum
Write-Host "Total size of top 30 files: $([math]::Round($totalLargeFiles/1GB,2)) GB`n" -ForegroundColor Yellow

# Find largest folders (excluding system folders)
Write-Host "=== Top 20 Largest Folders ===" -ForegroundColor Cyan
$excludePaths = @(
    "C:\Windows",
    "C:\Program Files\Windows",
    "C:\ProgramData",
    "C:\System Volume Information",
    "C:\$Recycle.Bin"
)

$largeFolders = Get-ChildItem C:\ -Directory -ErrorAction SilentlyContinue |
    Where-Object {
        $excluded = $false
        foreach ($exclude in $excludePaths) {
            if ($_.FullName -like "$exclude*") {
                $excluded = $true
                break
            }
        }
        -not $excluded
    } |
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
    Sort-Object "Size(GB)" -Descending |
    Select-Object -First 20

$largeFolders | Format-Table -AutoSize

# Find node_modules folders
Write-Host "`n=== node_modules Folders ===" -ForegroundColor Cyan
$nodeModulesData = Get-ChildItem -Path C:\ -Directory -Filter "node_modules" -Recurse -ErrorAction SilentlyContinue |
    ForEach-Object {
        $size = (Get-ChildItem $_.FullName -Recurse -ErrorAction SilentlyContinue |
            Measure-Object -Property Length -Sum -ErrorAction SilentlyContinue).Sum
        [PSCustomObject]@{
            Path = $_.FullName
            SizeBytes = $size
            "Size(GB)" = [math]::Round($size/1GB,2)
            "Size(MB)" = [math]::Round($size/1MB,2)
        }
    } |
    Sort-Object "Size(GB)" -Descending

if ($nodeModulesData) {
    $nodeModules = $nodeModulesData | Select-Object Path, "Size(GB)", "Size(MB)"
    $nodeModules | Format-Table -AutoSize
    $totalNodeModules = ($nodeModulesData | Measure-Object -Property SizeBytes -Sum).Sum
    Write-Host "Total node_modules size: $([math]::Round($totalNodeModules/1GB,2)) GB" -ForegroundColor Yellow
} else {
    Write-Host "No node_modules folders found" -ForegroundColor Green
}

# Check common cache locations
Write-Host "`n=== Common Cache Locations ===" -ForegroundColor Cyan
$cacheLocations = @(
    @{Path="$env:APPDATA\npm-cache";Name="npm cache"},
    @{Path="$env:APPDATA\yarn\cache";Name="yarn cache"},
    @{Path="$env:LOCALAPPDATA\pip\cache";Name="pip cache"},
    @{Path="$env:USERPROFILE\.nuget\packages";Name="NuGet packages"},
    @{Path="$env:USERPROFILE\.gradle\caches";Name="Gradle cache"},
    @{Path="$env:USERPROFILE\.m2\repository";Name="Maven repository"},
    @{Path="$env:LOCALAPPDATA\Temp";Name="User Temp"},
    @{Path="$env:ProgramData\Package Cache";Name="Package Cache"}
)

foreach ($cache in $cacheLocations) {
    if (Test-Path $cache.Path) {
        $size = (Get-ChildItem $cache.Path -Recurse -ErrorAction SilentlyContinue |
            Measure-Object -Property Length -Sum -ErrorAction SilentlyContinue).Sum
        if ($size -gt 10MB) {
            Write-Host "$($cache.Name): $([math]::Round($size/1GB,2)) GB" -ForegroundColor White
        }
    }
}

Write-Host "`nScan completed!" -ForegroundColor Green


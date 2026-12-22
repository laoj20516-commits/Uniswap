# Report what is using space on C: (read-only). Does NOT delete anything.
# Run from any folder. For "Windows" folder size, use Settings > System > Storage (full scan is very slow).
#
# After you see the report: run cleanup-c-drive-safe.ps1 (as Administrator) for safe temp/cache cleanup;
# move large files from Downloads/Desktop to D: or E: manually.
#
# AppData drill-down (Local / Roaming / LocalLow) shows which app folders are largest. Read-only.

[CmdletBinding()]
param(
    # Skip measuring each first-level folder under your profile (faster; you still get fixed cache paths + C: summary).
    [switch]$SkipProfileFolders,

    # Skip AppData\Local|Roaming|LocalLow subfolder scan (saves time; you lose the main breakdown).
    [switch]$SkipAppDataBreakdown,

    # Only show drive info + fixed cache paths + AppData breakdown + C:\Users size + tips (no full profile folder list).
    [switch]$Quick,

    # How many lines to show in the "largest first-level profile folders" table.
    [int]$Top = 30,

    # How many subfolders to list per AppData tier (Local, Roaming, LocalLow).
    [int]$AppDataTop = 40
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Continue'

function Format-Size([long]$Bytes) {
    if ($Bytes -ge 1GB) { return ('{0:N2} GB' -f ($Bytes / 1GB)) }
    if ($Bytes -ge 1MB) { return ('{0:N2} MB' -f ($Bytes / 1MB)) }
    if ($Bytes -ge 1KB) { return ('{0:N2} KB' -f ($Bytes / 1KB)) }
    return "$Bytes B"
}

function Get-DirectorySizeBytes([string]$LiteralPath) {
    if (-not (Test-Path -LiteralPath $LiteralPath)) { return $null }
    $sum = 0L
    Get-ChildItem -LiteralPath $LiteralPath -Recurse -File -Force -ErrorAction SilentlyContinue |
        ForEach-Object { $sum += $_.Length }
    return $sum
}

function Write-AppDataTierSubfolders {
    param(
        [Parameter(Mandatory)][string]$Title,
        [Parameter(Mandatory)][string]$RootPath,
        [int]$TakeTop = 40
    )
    if (-not (Test-Path -LiteralPath $RootPath)) {
        Write-Host "`n--- $Title --- (path missing: $RootPath)" -ForegroundColor DarkGray
        return
    }
    Write-Host "`n--- $Title ---" -ForegroundColor Yellow
    Write-Host "Root: $RootPath" -ForegroundColor DarkGray
    $list = New-Object System.Collections.Generic.List[object]
    Get-ChildItem -LiteralPath $RootPath -Directory -Force -ErrorAction SilentlyContinue | ForEach-Object {
        Write-Host "  Measuring: $($_.Name) ..." -ForegroundColor DarkGray
        $sz = Get-DirectorySizeBytes -LiteralPath $_.FullName
        if ($null -ne $sz) {
            $full = [System.IO.Path]::GetFullPath($_.FullName)
            $list.Add([PSCustomObject]@{ Name = $_.Name; Path = $full; SizeBytes = $sz })
        }
    }
    # Same folder can appear twice if 8.3 / reparse edge cases; also avoids duplicate-looking lines from line wrap.
    $deduped = $list | Group-Object -Property Path | ForEach-Object { $_.Group | Select-Object -First 1 }
    $deduped | Sort-Object SizeBytes -Descending | Select-Object -First $TakeTop | ForEach-Object {
        Write-Host ("  {0}  {1}" -f (Format-Size $_.SizeBytes), $_.Name) -ForegroundColor White
        Write-Host ("      {0}" -f $_.Path) -ForegroundColor DarkGray
    }
}

Write-Host "`n========== C: drive summary ==========" -ForegroundColor Cyan
try {
    $di = New-Object System.IO.DriveInfo('C')
    if (-not $di.IsReady) {
        Write-Host "C: is not ready." -ForegroundColor Red
        exit 1
    }
    $total = [double]$di.TotalSize
    $free = [double]$di.AvailableFreeSpace
    $used = $total - $free
    Write-Host "Total:   $(Format-Size ([long]$total))" -ForegroundColor White
    Write-Host "Used:    $(Format-Size ([long]$used))" -ForegroundColor White
    Write-Host "Free:    $(Format-Size ([long]$free))  ($([math]::Round(($free / $total) * 100, 2))%)" -ForegroundColor $(if (($free / $total) -lt 0.1) { 'Red' } else { 'Green' })
} catch {
    Write-Host "Could not read C: drive: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}

Write-Host "`n--- Fixed locations (common space hogs / safe cleanup targets) ---" -ForegroundColor Yellow
$fixed = @(
    @{ Label = 'User TEMP (%TEMP%)'; Path = $env:TEMP }
    @{ Label = 'Windows Temp'; Path = "$env:SystemRoot\Temp" }
    @{ Label = 'Local\Temp'; Path = "$env:LOCALAPPDATA\Temp" }
    @{ Label = 'Windows Update downloads'; Path = "$env:SystemRoot\SoftwareDistribution\Download" }
    @{ Label = 'Recycle Bin (estimate only)'; Path = '$null' }
    @{ Label = 'Chrome cache (Default)'; Path = "$env:LOCALAPPDATA\Google\Chrome\User Data\Default\Cache" }
    @{ Label = 'Edge cache (Default)'; Path = "$env:LOCALAPPDATA\Microsoft\Edge\User Data\Default\Cache" }
    @{ Label = 'npm cache'; Path = $(if (Get-Command npm -ErrorAction SilentlyContinue) { (npm config get cache 2>$null).Trim() } else { $null }) }
)

foreach ($item in $fixed) {
    if ($item.Path -eq '$null') { continue }
    if ([string]::IsNullOrWhiteSpace($item.Path)) { continue }
    $sz = Get-DirectorySizeBytes -LiteralPath $item.Path
    if ($null -eq $sz) {
        Write-Host ("  {0,-32} (missing or no access)" -f $item.Label) -ForegroundColor DarkGray
    } else {
        Write-Host ("  {0,-32} {1}" -f $item.Label, (Format-Size $sz)) -ForegroundColor White
    }
}

if (Test-Path -LiteralPath "$env:USERPROFILE\.cursor") {
    $cz = Get-DirectorySizeBytes -LiteralPath "$env:USERPROFILE\.cursor"
    Write-Host ("  {0,-32} {1}" -f 'Cursor (.cursor in profile)', (Format-Size $cz)) -ForegroundColor White
}

Write-Host "`n--- Yarn / pnpm (if present) ---" -ForegroundColor Yellow
if (Test-Path -LiteralPath (Join-Path $env:USERPROFILE '.yarn')) {
    $y = Get-DirectorySizeBytes -LiteralPath (Join-Path $env:USERPROFILE '.yarn')
    if ($null -ne $y) { Write-Host ("  {0,-32} {1}" -f 'USERPROFILE\.yarn', (Format-Size $y)) -ForegroundColor White }
}
$pnpmHome = Join-Path $env:USERPROFILE '.pnpm-store'
if (Test-Path -LiteralPath $pnpmHome) {
    $p = Get-DirectorySizeBytes -LiteralPath $pnpmHome
    Write-Host ("  {0,-32} {1}" -f 'USERPROFILE\.pnpm-store', (Format-Size $p)) -ForegroundColor White
}

$localLow = Join-Path $env:USERPROFILE 'AppData\LocalLow'

if (-not $SkipAppDataBreakdown) {
    Write-Host "`n========== AppData breakdown (first-level subfolders) ==========" -ForegroundColor Cyan
    Write-Host "Shows which apps use space under AppData. Same data as Storage drill-down, via script." -ForegroundColor DarkGray
    Write-AppDataTierSubfolders -Title 'AppData\Local' -RootPath $env:LOCALAPPDATA -TakeTop $AppDataTop
    Write-AppDataTierSubfolders -Title 'AppData\Roaming' -RootPath $env:APPDATA -TakeTop $AppDataTop
    Write-AppDataTierSubfolders -Title 'AppData\LocalLow' -RootPath $localLow -TakeTop $AppDataTop
}

if ($Quick) {
    Write-Host "`n(-Quick: skipped full profile folder list. Use full run or omit -Quick to measure every top-level folder under the profile.)" -ForegroundColor DarkGray
    Write-Host "`n========== Next steps ==========" -ForegroundColor Cyan
    Write-Host "1. Settings > System > Storage > C: - see Apps, Temporary files, Documents." -ForegroundColor White
    Write-Host "2. Move large files from Downloads/Desktop to D: or E: (your D/E have more free space)." -ForegroundColor White
    Write-Host "3. Run .\cleanup-c-drive-safe.ps1 as Administrator." -ForegroundColor White
    Write-Host ""
    Write-Host "`n--- C: root (first-level only, rough) ---" -ForegroundColor Yellow
    Write-Host "Users folder total:" -ForegroundColor DarkGray
    $usersSize = Get-DirectorySizeBytes -LiteralPath 'C:\Users'
    if ($null -ne $usersSize) {
        Write-Host ("  C:\Users  {0}" -f (Format-Size $usersSize)) -ForegroundColor White
    }
    exit 0
}

if ($SkipProfileFolders) {
    Write-Host "`n(-SkipProfileFolders: skipped per-folder profile scan.)" -ForegroundColor DarkGray
} else {
    Write-Host "`n--- Largest folders: first level under your profile (AppData omitted if breakdown above ran) ---" -ForegroundColor Yellow
    Write-Host "Path: $env:USERPROFILE" -ForegroundColor DarkGray
    Write-Host "(May take several minutes.)`n" -ForegroundColor DarkGray

    $rows = New-Object System.Collections.Generic.List[object]
    Get-ChildItem -LiteralPath $env:USERPROFILE -Directory -Force -ErrorAction SilentlyContinue | ForEach-Object {
        if ($_.Name -eq 'AppData' -and -not $SkipAppDataBreakdown) {
            Write-Host "  Skipping: AppData (see AppData breakdown above)" -ForegroundColor DarkGray
            return
        }
        Write-Host "  Measuring: $($_.Name) ..." -ForegroundColor DarkGray
        $sz = Get-DirectorySizeBytes -LiteralPath $_.FullName
        if ($null -ne $sz) {
            $rows.Add([PSCustomObject]@{
                Name      = $_.Name
                Path      = [System.IO.Path]::GetFullPath($_.FullName)
                SizeBytes = $sz
            })
        }
    }

    $rows | Group-Object -Property Path | ForEach-Object { $_.Group | Select-Object -First 1 } |
        Sort-Object SizeBytes -Descending | Select-Object -First $Top | ForEach-Object {
            Write-Host ("  {0}  {1}" -f (Format-Size $_.SizeBytes), $_.Name) -ForegroundColor White
            Write-Host ("      {0}" -f $_.Path) -ForegroundColor DarkGray
        }
}

Write-Host "`n--- C: root (first-level only, rough) ---" -ForegroundColor Yellow
Write-Host "Not scanning entire Windows (too slow). Users folder total:" -ForegroundColor DarkGray
$usersSize = Get-DirectorySizeBytes -LiteralPath 'C:\Users'
if ($null -ne $usersSize) {
    Write-Host ("  C:\Users  {0}" -f (Format-Size $usersSize)) -ForegroundColor White
}

Write-Host "`n========== What to do next ==========" -ForegroundColor Cyan
Write-Host "1. Biggest wins: delete or MOVE to D:/E: - Downloads, Videos, old installers, duplicate project zips." -ForegroundColor White
Write-Host "2. Apps: Settings > Apps - uninstall what you do not use." -ForegroundColor White
Write-Host "3. Run: .\cleanup-c-drive-safe.ps1  (Administrator) - temp, browser cache, npm/yarn cache, etc." -ForegroundColor White
Write-Host "4. Optional: WinDirStat or TreeSize for deeper trees under paths listed in AppData breakdown." -ForegroundColor White
Write-Host ""

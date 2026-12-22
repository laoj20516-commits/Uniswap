# Keep only what you need for THIS repo: survey (and optionally remove) other project folders.
#
# Default behavior: DRY RUN — lists folders next to this repo (same parent as $KeepRepo) and does NOT delete.
# Deletes only run when you pass -DoDelete (still asks y/N per folder).
#
# By default it also scans common dev folders under %USERPROFILE% (e.g. source\repos, Projects, Desktop\code) if they exist.
# It never lists/deletes the top of your profile (no AppData\… as a scan root). Use -NoDefaultUserScan to skip user defaults.
# For caches / temp / global node_modules on C:, use cleanup-c-drive-safe.ps1 or cleanup-caches.ps1 instead.

[CmdletBinding()]
param(
    # Absolute path to the repo you want to KEEP (must exist).
    [string]$KeepRepo = 'D:\my-uniswap-interface-main',

    # Extra roots to scan (e.g. other drives). Parent of $KeepRepo is always included.
    [string[]]$AdditionalScanRoots = @(),

    # Skip slow size calculation; only print folder names.
    [switch]$Quick,

    # When set, you will be prompted per candidate folder whether to delete (still never touches $KeepRepo).
    [switch]$DoDelete,

    # Do not add default %USERPROFILE%\… dev folders (source\repos, Projects, …).
    [switch]$NoDefaultUserScan,

    # When scanning a drive root (e.g. D:\), still list $RECYCLE.BIN / System Volume Information, etc.
    [switch]$NoDriveRootSystemFilter
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Normalize-PathFull([string]$Path) {
    # "D:" alone resolves to the current directory on that drive (PWD), not D:\ — breaks comparisons and scan roots.
    $p = $Path.Trim()
    if ($p -match '^[A-Za-z]:$') {
        $p = $p + '\'
    }
    $resolved = (Resolve-Path -LiteralPath $p).Path
    # Never TrimEnd('\') down to bare "D:" — that form is ambiguous and breaks Get-ChildItem / Resolve-Path.
    $trimmed = $resolved.TrimEnd([char]'\', [char]'/')
    if ($trimmed.Length -eq 2 -and $trimmed -match '^[A-Za-z]:$') {
        return $trimmed + '\'
    }
    return $trimmed
}

function Get-DirectorySizeBytes([string]$LiteralPath) {
    $sum = 0L
    Get-ChildItem -LiteralPath $LiteralPath -Recurse -File -Force -ErrorAction SilentlyContinue |
        ForEach-Object { $sum += $_.Length }
    return $sum
}

function Format-Size([long]$Bytes) {
    if ($Bytes -ge 1GB) { return ('{0:N2} GB' -f ($Bytes / 1GB)) }
    if ($Bytes -ge 1MB) { return ('{0:N2} MB' -f ($Bytes / 1MB)) }
    if ($Bytes -ge 1KB) { return ('{0:N2} KB' -f ($Bytes / 1KB)) }
    return "$Bytes B"
}

function Test-IsDriveLetterRootPath([string]$NormalizedRoot) {
    return $NormalizedRoot -match '^[A-Za-z]:\\$'
}

# True if $Candidate is the same folder as $Root or a subfolder (handles junctions: both resolve to one path).
function Test-IsSameOrUnderPath([string]$Root, [string]$Candidate) {
    $r = [System.IO.Path]::GetFullPath((Normalize-PathFull $Root))
    $c = [System.IO.Path]::GetFullPath((Normalize-PathFull $Candidate))
    if ([string]::Equals($c, $r, [StringComparison]::OrdinalIgnoreCase)) {
        return $true
    }
    $sep = [System.IO.Path]::DirectorySeparatorChar
    return $c.StartsWith($r + $sep, [StringComparison]::OrdinalIgnoreCase)
}

if (-not (Test-Path -LiteralPath $KeepRepo)) {
    Write-Host "KeepRepo does not exist: $KeepRepo" -ForegroundColor Red
    Write-Host "Edit -KeepRepo or run this script from your clone." -ForegroundColor Yellow
    exit 1
}

$keepFull = Normalize-PathFull $KeepRepo
# Prefer .NET parent so we always get D:\ for a repo in the drive root, never bare "D:" (see Normalize-PathFull).
$parent = ([System.IO.DirectoryInfo]$keepFull).Parent.FullName

# Skip listing these names when the scan root is a drive letter root (D:\) — not "other projects", usually not safe to delete here.
$DriveRootExcludedFolderNames = [System.Collections.Generic.HashSet[string]]::new(
    [StringComparer]::OrdinalIgnoreCase
)
foreach ($n in @(
        '$RECYCLE.BIN',
        '$Recycle.Bin',
        'System Volume Information',
        'Recovery',
        '$SysReset',
        'MSOCache',
        'PerfLogs'
    )) {
    [void]$DriveRootExcludedFolderNames.Add($n)
}

# Under %USERPROFILE%, only these subpaths are scanned (if they exist). Avoids listing AppData, Downloads, etc.
$DefaultUserProfileRelativeRoots = @(
    'source\repos',
    'Projects',
    'repos',
    'dev',
    'Developer',
    'code',
    'Desktop\code',
    'Documents\GitHub'
)

$scanRoots = New-Object System.Collections.Generic.HashSet[string]
[void]$scanRoots.Add((Normalize-PathFull $parent))

$defaultUserRoots = New-Object System.Collections.Generic.List[string]
if (-not $NoDefaultUserScan) {
    $profileBase = $env:USERPROFILE
    if (-not [string]::IsNullOrWhiteSpace($profileBase) -and (Test-Path -LiteralPath $profileBase)) {
        foreach ($rel in $DefaultUserProfileRelativeRoots) {
            $candidate = Join-Path $profileBase $rel
            if (Test-Path -LiteralPath $candidate) {
                $defaultUserRoots.Add((Normalize-PathFull $candidate))
            }
        }
    }
}

foreach ($extra in ($defaultUserRoots + $AdditionalScanRoots)) {
    if ([string]::IsNullOrWhiteSpace($extra)) { continue }
    if (-not (Test-Path -LiteralPath $extra)) {
        Write-Host "[SKIP] Scan root not found: $extra" -ForegroundColor Yellow
        continue
    }
    [void]$scanRoots.Add((Normalize-PathFull $extra))
}

# A profile path (e.g. %USERPROFILE%\code) may be a junction to the same folder as KeepRepo; Resolve-Path
# makes it identical to $keepFull. Never use the repo root itself as a scan root or we list .git, node_modules, etc.
$rootsToRemove = New-Object System.Collections.Generic.List[string]
foreach ($r in $scanRoots) {
    if ((Normalize-PathFull $r) -eq $keepFull) {
        $rootsToRemove.Add($r)
    }
}
foreach ($r in $rootsToRemove) {
    [void]$scanRoots.Remove($r)
}

Write-Host "`n=== cleanup-except-current-repo ===" -ForegroundColor Cyan
Write-Host "KEEP (never deleted here): $keepFull" -ForegroundColor Green
foreach ($r in $rootsToRemove) {
    Write-Host "[INFO] Skipped scan root same as KeepRepo (e.g. junction to this repo): $r" -ForegroundColor DarkGray
}
if (-not $NoDefaultUserScan) {
    Write-Host "Default user scan: ON (profile: $env:USERPROFILE)" -ForegroundColor DarkGray
    Write-Host "  Subpaths if present: $($DefaultUserProfileRelativeRoots -join ', ')" -ForegroundColor DarkGray
} else {
    Write-Host "Default user scan: OFF (-NoDefaultUserScan)" -ForegroundColor DarkGray
}
Write-Host "Scan roots:" -ForegroundColor White
$scanRoots | Sort-Object | ForEach-Object { Write-Host "  $_" }
Write-Host "Mode: $(if ($DoDelete) { 'DELETE (per-folder confirm)' } else { 'DRY RUN (list only)' })" -ForegroundColor $(if ($DoDelete) { 'Yellow' } else { 'Green' })
if ($Quick) { Write-Host "Size: skipped (-Quick)" -ForegroundColor DarkGray }
if (-not $NoDriveRootSystemFilter) {
    Write-Host "Drive root filter: ON (hide system folders like `$RECYCLE.BIN under D:\) - use -NoDriveRootSystemFilter to show all" -ForegroundColor DarkGray
} else {
    Write-Host "Drive root filter: OFF (-NoDriveRootSystemFilter)" -ForegroundColor DarkGray
}
Write-Host ""

$candidates = New-Object System.Collections.Generic.List[object]

foreach ($root in $scanRoots) {
    $rootNorm = Normalize-PathFull $root
    Get-ChildItem -LiteralPath $root -Directory -Force -ErrorAction SilentlyContinue | ForEach-Object {
        $full = $_.FullName
        if ((Normalize-PathFull $full) -eq $keepFull) { return }
        # Do not list folders inside the kept repo (wrong scan root or symlink edge cases).
        if (Test-IsSameOrUnderPath -Root $keepFull -Candidate $full) { return }

        if (-not $NoDriveRootSystemFilter) {
            if (Test-IsDriveLetterRootPath -NormalizedRoot $rootNorm) {
                if ($DriveRootExcludedFolderNames.Contains($_.Name)) { return }
            }
        }

        $size = $null
        if (-not $Quick) {
            try {
                $size = Get-DirectorySizeBytes -LiteralPath $full
            } catch {
                $size = $null
            }
        }

        $candidates.Add([PSCustomObject]@{
            Root   = $root
            Path   = $full
            Name   = $_.Name
            Size   = $size
        })
    }
}

if ($candidates.Count -eq 0) {
    Write-Host "No sibling folders found under scan roots (nothing to list besides KEEP repo)." -ForegroundColor Green
    exit 0
}

Write-Host "Candidates (NOT your KeepRepo): $($candidates.Count)" -ForegroundColor Yellow
Write-Host ""

foreach ($c in $candidates | Sort-Object Root, Name) {
    $line = if ($null -ne $c.Size) {
        "  [{0}] {1}  ({2})" -f (Split-Path -Leaf $c.Root), $c.Name, (Format-Size $c.Size)
    } else {
        "  [{0}] {1}" -f (Split-Path -Leaf $c.Root), $c.Name
    }
    Write-Host $line -ForegroundColor White
    Write-Host ("      {0}" -f $c.Path) -ForegroundColor DarkGray
}

if (-not $DoDelete) {
    Write-Host "`nDry run only. To delete interactively, run:" -ForegroundColor Cyan
    Write-Host "  .\cleanup-except-current-repo.ps1 -KeepRepo '$keepFull' -DoDelete" -ForegroundColor White
    Write-Host "  (omit default %USERPROFILE% dev folders: add -NoDefaultUserScan)" -ForegroundColor DarkGray
    if ($Quick) {
        Write-Host "Omit -Quick to show approximate folder sizes (slower)." -ForegroundColor DarkGray
    }
    exit 0
}

Write-Host "`n--- Delete phase (per folder) ---" -ForegroundColor Yellow
foreach ($c in $candidates | Sort-Object Root, Name) {
    Write-Host "`nRemove entire folder?`n  $($c.Path)" -ForegroundColor White
    $ans = Read-Host "Type y to DELETE, anything else to skip"
    if ($ans -eq 'y' -or $ans -eq 'Y') {
        try {
            Remove-Item -LiteralPath $c.Path -Recurse -Force -ErrorAction Stop
            Write-Host "  Deleted." -ForegroundColor Green
        } catch {
            Write-Host "  Failed: $($_.Exception.Message)" -ForegroundColor Red
        }
    } else {
        Write-Host "  Skipped." -ForegroundColor DarkGray
    }
}

Write-Host "`nDone." -ForegroundColor Green

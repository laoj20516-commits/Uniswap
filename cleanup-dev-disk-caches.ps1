# Free space: Cursor (AppData) caches, optional workspaceStorage, Yarn/npm, Chrome/Edge caches.
# Does NOT delete your project repo. Review -DryRun output before using -Execute.
#
# Close Cursor before -Execute (script will warn if Cursor.exe is running).
# Huge space under globalStorage is often state.vscdb + state.vscdb.backup (SQLite).
# -IncludeRemoveStateVscdbBackup: delete .backup only.
# -IncludeResetCursorStateDb: delete state.vscdb + .backup + -wal + -shm (full local state reset; Cursor closed).

[CmdletBinding()]
param(
    # List sizes and planned actions only; no deletes.
    [switch]$DryRun,

    # Actually remove folders / run cache clean commands (still asks for Cursor workspace step unless -Force).
    [switch]$Execute,

    # Also remove Roaming\Cursor\User\workspaceStorage (often tens of GB; resets per-workspace UI state). High impact.
    [switch]$IncludeCursorWorkspaceStorage,

    # Skip Yarn, npm, Chrome, Edge steps.
    [switch]$SkipPackageManagerAndBrowsers,

    # With -Execute: do not prompt for workspaceStorage (use only if you pass -IncludeCursorWorkspaceStorage).
    [switch]$Force,

    # With -Execute: delete only User\globalStorage\state.vscdb.backup (often ~50% of globalStorage; Cursor must be closed).
    [switch]$IncludeRemoveStateVscdbBackup,

    # With -Execute: delete state.vscdb, .backup, -wal, -shm under User\globalStorage (full reset of stored UI/workspace DB). Implies removing backup too. Prompts unless -Force.
    [switch]$IncludeResetCursorStateDb
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Get-DirectorySizeBytes([string]$LiteralPath) {
    if (-not (Test-Path -LiteralPath $LiteralPath)) { return $null }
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

function Remove-TreeIfExists {
    param(
        [Parameter(Mandatory)][string]$LiteralPath,
        [switch]$WhatIf
    )
    if (-not (Test-Path -LiteralPath $LiteralPath)) {
        return $false
    }
    if ($WhatIf) {
        $b = Get-DirectorySizeBytes -LiteralPath $LiteralPath
        $s = if ($null -eq $b) { '?' } else { (Format-Size $b) }
        Write-Host "  [WHATIF] Would remove: $LiteralPath  (~$s)" -ForegroundColor Cyan
        return $true
    }
    try {
        Remove-Item -LiteralPath $LiteralPath -Recurse -Force -ErrorAction Stop
        Write-Host "  [OK] Removed: $LiteralPath" -ForegroundColor Green
    } catch {
        Write-Host "  [SKIP] Could not remove (in use or permissions): $LiteralPath`n         $($_.Exception.Message)" -ForegroundColor Yellow
    }
    return $true
}

$cursorRoaming = Join-Path $env:APPDATA 'Cursor'
$cursorLocal = Join-Path $env:LOCALAPPDATA 'Cursor'

# Electron/Chromium-style caches under Cursor (safe to delete; app recreates).
$cursorRoamingRelSafe = @(
    'Cache',
    'CachedData',
    'CachedExtensions',
    'CachedExtensionVSIXs',
    'Code Cache',
    'Crashpad',
    'DawnGraphiteCache',
    'DawnWebGPUCache',
    'GPUCache',
    'logs',
    'blob_storage',
    'Service Worker',
    'Session Storage',
    'Shared Dictionary',
    'Network'
)

$cursorLocalRelSafe = @(
    'Cache',
    'CachedData',
    'Code Cache',
    'GPUCache',
    'DawnGraphiteCache',
    'DawnWebGPUCache',
    'logs'
)

$workspaceStorageRel = 'User\workspaceStorage'

Write-Host "`n=== cleanup-dev-disk-caches ===" -ForegroundColor Cyan
if (-not $Execute -and -not $DryRun) {
    Write-Host "Use -DryRun to preview, or -Execute to apply (see -IncludeCursorWorkspaceStorage for large Roaming\Cursor workspace data)." -ForegroundColor Yellow
    exit 0
}

$whatIf = -not $Execute
if ($whatIf) {
    Write-Host "Mode: DRY RUN (no changes)" -ForegroundColor Yellow
} else {
    Write-Host "Mode: EXECUTE" -ForegroundColor Yellow
}

$cursorProcs = Get-Process -Name 'Cursor' -ErrorAction SilentlyContinue
if ($cursorProcs -and -not $whatIf) {
    Write-Host "`n[WARN] Cursor is running. Close all Cursor windows, then re-run, or you may get file locks." -ForegroundColor Red
    if (-not $Force) {
        $a = Read-Host "Type YES to continue anyway"
        if ($a -ne 'YES') { exit 1 }
    }
}

# Whole-folder size reports (e.g. 60+ GB under Roaming\Cursor) usually live under User\ (extensions, globalStorage), not only workspaceStorage.
if ($whatIf -and (Test-Path -LiteralPath $cursorRoaming)) {
    Write-Host "`n--- Roaming\Cursor: first-level sizes (where the bulk of GB usually are) ---" -ForegroundColor Yellow
    $tier = New-Object System.Collections.Generic.List[object]
    Get-ChildItem -LiteralPath $cursorRoaming -Force -ErrorAction SilentlyContinue |
        Where-Object { $_.PSIsContainer } | ForEach-Object {
            Write-Host "  Measuring: $($_.Name) ..." -ForegroundColor DarkGray
            $b = Get-DirectorySizeBytes -LiteralPath $_.FullName
            if ($null -ne $b) {
                $tier.Add([PSCustomObject]@{ Name = $_.Name; SizeBytes = $b })
            }
        }
    $tier | Sort-Object SizeBytes -Descending | ForEach-Object {
        Write-Host ("  {0,-28} {1}" -f $_.Name, (Format-Size $_.SizeBytes)) -ForegroundColor White
    }
    Write-Host ""

    $cursorUser = Join-Path $cursorRoaming 'User'
    if (Test-Path -LiteralPath $cursorUser) {
        Write-Host "--- Roaming\Cursor\User: first-level (split of the ~65 GB User\ folder) ---" -ForegroundColor Yellow
        $userTier = New-Object System.Collections.Generic.List[object]
        Get-ChildItem -LiteralPath $cursorUser -Force -ErrorAction SilentlyContinue |
            Where-Object { $_.PSIsContainer } | ForEach-Object {
                Write-Host "  Measuring User\$($_.Name) ..." -ForegroundColor DarkGray
                $ub = Get-DirectorySizeBytes -LiteralPath $_.FullName
                if ($null -ne $ub) {
                    $userTier.Add([PSCustomObject]@{ Name = $_.Name; SizeBytes = $ub })
                }
            }
        $userTier | Sort-Object SizeBytes -Descending | ForEach-Object {
            $label = 'User\' + $_.Name
            Write-Host ("  {0,-34} {1}" -f $label, (Format-Size $_.SizeBytes)) -ForegroundColor White
        }
        Write-Host "  Hint: Uninstall unused extensions in Cursor, or delete one subfolder under globalStorage (Cursor closed)." -ForegroundColor DarkGray
        Write-Host ""

        $globalStorage = Join-Path $cursorUser 'globalStorage'
        if (Test-Path -LiteralPath $globalStorage) {
            Write-Host "--- Roaming\Cursor\User\globalStorage: per entry (find which extension uses GB) ---" -ForegroundColor Yellow
            Write-Host "  Close Cursor for accurate sizes (files may be locked while the app runs)." -ForegroundColor DarkGray
            $gsTier = New-Object System.Collections.Generic.List[object]
            Get-ChildItem -LiteralPath $globalStorage -Force -ErrorAction SilentlyContinue |
                Where-Object { $_.PSIsContainer } | ForEach-Object {
                    Write-Host "  Measuring globalStorage\$($_.Name) ..." -ForegroundColor DarkGray
                    $gb = Get-DirectorySizeBytes -LiteralPath $_.FullName
                    if ($null -ne $gb) {
                        $gsTier.Add([PSCustomObject]@{ Name = $_.Name; SizeBytes = $gb })
                    }
                }

            $rootFiles = @(Get-ChildItem -LiteralPath $globalStorage -File -Force -ErrorAction SilentlyContinue)
            [long]$rootFileSum = 0L
            foreach ($f in $rootFiles) {
                $rootFileSum += $f.Length
            }

            [long]$sumSub = 0L
            foreach ($row in $gsTier) {
                $sumSub += $row.SizeBytes
            }
            $totalGs = Get-DirectorySizeBytes -LiteralPath $globalStorage
            [long]$residual = 0L
            if ($null -ne $totalGs) {
                $residual = [long]$totalGs - $sumSub - $rootFileSum
                if ($residual -lt 0L) { $residual = 0L }
            }

            $gsTier | Sort-Object SizeBytes -Descending | Select-Object -First 40 | ForEach-Object {
                Write-Host ("  {0,-42} {1}" -f $_.Name, (Format-Size $_.SizeBytes)) -ForegroundColor White
            }

            if ($rootFileSum -gt 0L) {
                Write-Host "  --- Files directly under globalStorage\ (not inside subfolders) ---" -ForegroundColor Yellow
                $rootFiles | Sort-Object Length -Descending | Select-Object -First 25 | ForEach-Object {
                    Write-Host ("  {0,-42} {1}" -f $_.Name, (Format-Size $_.Length)) -ForegroundColor White
                }
            }

            if ($null -ne $totalGs) {
                Write-Host ("  [Sanity] globalStorage total {0}; subfolders sum {1}; root files {2}; unaccounted ~ {3}" -f `
                    (Format-Size $totalGs), (Format-Size $sumSub), (Format-Size $rootFileSum), (Format-Size $residual)) -ForegroundColor Cyan
            }
            if ($residual -gt 1GB) {
                Write-Host "  [NOTE] Large unaccounted size often means reparse points, sparse files, or locked paths. Check with Cursor closed." -ForegroundColor Yellow
            }
            Write-Host "  Folder names are often publisher.extension - match in Cursor Extensions, then uninstall or delete that folder." -ForegroundColor DarkGray
            $backupOnly = Join-Path $globalStorage 'state.vscdb.backup'
            if (Test-Path -LiteralPath $backupOnly) {
                $bl = (Get-Item -LiteralPath $backupOnly).Length
                Write-Host "  [TIP] state.vscdb + .backup are SQLite state. Backup only: -Execute -IncludeRemoveStateVscdbBackup. Full reset (main DB+backup+WAL): -Execute -IncludeResetCursorStateDb (Cursor closed)." -ForegroundColor Magenta
            }
            Write-Host ""
        }
    }
}

# --- Cursor Roaming ---
Write-Host "`n--- Cursor Roaming: $cursorRoaming ---" -ForegroundColor Yellow
if (-not (Test-Path -LiteralPath $cursorRoaming)) {
    Write-Host "  (folder missing)" -ForegroundColor DarkGray
} else {
    foreach ($rel in $cursorRoamingRelSafe) {
        $p = Join-Path $cursorRoaming $rel
        [void](Remove-TreeIfExists -LiteralPath $p -WhatIf:$whatIf)
    }

    $ws = Join-Path $cursorRoaming $workspaceStorageRel
    if ($IncludeCursorWorkspaceStorage) {
        if ($whatIf) {
            $b = Get-DirectorySizeBytes -LiteralPath $ws
            if ($null -ne $b) {
                Write-Host "  [WHATIF] Would remove workspaceStorage: $ws  (~$(Format-Size $b))" -ForegroundColor Magenta
            }
        } else {
            if (-not $Force) {
                Write-Host "`nAbout to delete workspaceStorage (per-workspace state, large):`n  $ws" -ForegroundColor Magenta
                $c = Read-Host "Type DELETE_WS to remove workspaceStorage, or Enter to skip"
                if ($c -eq 'DELETE_WS') {
                    [void](Remove-TreeIfExists -LiteralPath $ws -WhatIf:$false)
                } else {
                    Write-Host "  Skipped workspaceStorage." -ForegroundColor DarkGray
                }
            } else {
                [void](Remove-TreeIfExists -LiteralPath $ws -WhatIf:$false)
            }
        }
    } elseif ($whatIf) {
        if (Test-Path -LiteralPath $ws) {
            $b = Get-DirectorySizeBytes -LiteralPath $ws
            if ($null -ne $b) {
                Write-Host "  [INFO] Not removing workspaceStorage (~$(Format-Size $b)). Use -IncludeCursorWorkspaceStorage." -ForegroundColor DarkGray
                Write-Host "  [INFO] Most GB are under User\ - see Roaming\Cursor\User breakdown in DryRun output above." -ForegroundColor DarkGray
            }
        }
    }
}

$globalStorageForState = Join-Path $env:APPDATA 'Cursor\User\globalStorage'
$stateBackupFile = Join-Path $globalStorageForState 'state.vscdb.backup'
$stateMainFile = Join-Path $globalStorageForState 'state.vscdb'
$stateWalFile = Join-Path $globalStorageForState 'state.vscdb-wal'
$stateShmFile = Join-Path $globalStorageForState 'state.vscdb-shm'

if ($IncludeResetCursorStateDb) {
    Write-Host "`n--- Reset: User\globalStorage\state.vscdb* (SQLite + backup + WAL/SHM) ---" -ForegroundColor Yellow
    $statePaths = @($stateBackupFile, $stateMainFile, $stateWalFile, $stateShmFile)
    if ($whatIf) {
        $anyState = $false
        foreach ($p in $statePaths) {
            if (Test-Path -LiteralPath $p) {
                $anyState = $true
                $plen = (Get-Item -LiteralPath $p).Length
                Write-Host "  [WHATIF] Would delete: $p  (~$(Format-Size $plen))" -ForegroundColor Magenta
            }
        }
        if (-not $anyState) {
            Write-Host "  (no state.vscdb* files found)" -ForegroundColor DarkGray
        }
    } else {
        if (-not $Force) {
            Write-Host "Deletes main DB + backup + journal files. Cursor recreates a fresh DB on next launch. Extensions may need to re-sync settings." -ForegroundColor Red
            $confirmReset = Read-Host "Type RESET_CURSOR_STATE to continue, or Enter to skip this step"
            if ($confirmReset -ne 'RESET_CURSOR_STATE') {
                Write-Host "  Skipped state DB reset." -ForegroundColor DarkGray
            } else {
                foreach ($p in $statePaths) {
                    if (Test-Path -LiteralPath $p) {
                        try {
                            Remove-Item -LiteralPath $p -Force -ErrorAction Stop
                            Write-Host "  [OK] Deleted $(Split-Path -Leaf $p)" -ForegroundColor Green
                        } catch {
                            Write-Host "  [SKIP] $(Split-Path -Leaf $p): $($_.Exception.Message)" -ForegroundColor Yellow
                        }
                    }
                }
            }
        } else {
            foreach ($p in $statePaths) {
                if (Test-Path -LiteralPath $p) {
                    try {
                        Remove-Item -LiteralPath $p -Force -ErrorAction Stop
                        Write-Host "  [OK] Deleted $(Split-Path -Leaf $p)" -ForegroundColor Green
                    } catch {
                        Write-Host "  [SKIP] $(Split-Path -Leaf $p): $($_.Exception.Message)" -ForegroundColor Yellow
                    }
                }
            }
        }
    }
} elseif ($IncludeRemoveStateVscdbBackup) {
    Write-Host "`n--- Optional: User\globalStorage\state.vscdb.backup only ---" -ForegroundColor Yellow
    if ($whatIf) {
        if (Test-Path -LiteralPath $stateBackupFile) {
            $blen = (Get-Item -LiteralPath $stateBackupFile).Length
            Write-Host "  [WHATIF] Would delete file: $stateBackupFile  (~$(Format-Size $blen))" -ForegroundColor Magenta
        } else {
            Write-Host "  (state.vscdb.backup not found)" -ForegroundColor DarkGray
        }
    } else {
        if (-not (Test-Path -LiteralPath $stateBackupFile)) {
            Write-Host "  (state.vscdb.backup not found)" -ForegroundColor DarkGray
        } else {
            try {
                Remove-Item -LiteralPath $stateBackupFile -Force -ErrorAction Stop
                Write-Host "  [OK] Deleted state.vscdb.backup" -ForegroundColor Green
            } catch {
                Write-Host "  [SKIP] $($_.Exception.Message)" -ForegroundColor Yellow
            }
        }
    }
}

# --- Cursor Local ---
Write-Host "`n--- Cursor Local: $cursorLocal ---" -ForegroundColor Yellow
if (-not (Test-Path -LiteralPath $cursorLocal)) {
    Write-Host "  (folder missing)" -ForegroundColor DarkGray
} else {
    foreach ($rel in $cursorLocalRelSafe) {
        $p = Join-Path $cursorLocal $rel
        [void](Remove-TreeIfExists -LiteralPath $p -WhatIf:$whatIf)
    }
}

if ($SkipPackageManagerAndBrowsers) {
    Write-Host "`n--- Skipped Yarn/npm/Chrome/Edge (-SkipPackageManagerAndBrowsers) ---" -ForegroundColor DarkGray
} else {
    Write-Host "`n--- Yarn / npm ---" -ForegroundColor Yellow
    if ($whatIf) {
        Write-Host "  [WHATIF] Would run: yarn cache clean" -ForegroundColor Cyan
        Write-Host "  [WHATIF] Would run: npm cache clean --force" -ForegroundColor Cyan
    } else {
        if (Get-Command yarn -ErrorAction SilentlyContinue) {
            try {
                & yarn cache clean 2>$null
                Write-Host "  [OK] yarn cache clean" -ForegroundColor Green
            } catch {
                Write-Host "  [WARN] yarn cache clean: $($_.Exception.Message)" -ForegroundColor Yellow
            }
        } else {
            Write-Host "  (yarn not in PATH)" -ForegroundColor DarkGray
        }
        if (Get-Command npm -ErrorAction SilentlyContinue) {
            try {
                & npm cache clean --force 2>$null
                Write-Host "  [OK] npm cache clean --force" -ForegroundColor Green
            } catch {
                Write-Host "  [WARN] npm cache: $($_.Exception.Message)" -ForegroundColor Yellow
            }
        } else {
            Write-Host "  (npm not in PATH)" -ForegroundColor DarkGray
        }
    }

    Write-Host "`n--- Chrome / Edge default profile Cache ---" -ForegroundColor Yellow
    $chromeCache = "$env:LOCALAPPDATA\Google\Chrome\User Data\Default\Cache"
    $edgeCache = "$env:LOCALAPPDATA\Microsoft\Edge\User Data\Default\Cache"
    foreach ($label in @(
            @{ N = 'Chrome'; P = $chromeCache }
            @{ N = 'Edge'; P = $edgeCache }
        )) {
        if ($whatIf) {
            [void](Remove-TreeIfExists -LiteralPath $label.P -WhatIf:$true)
        } else {
            [void](Remove-TreeIfExists -LiteralPath $label.P -WhatIf:$false)
        }
    }
}

Write-Host "`nDone. If you freed Cursor caches only, reopen Cursor; extensions may re-download metadata." -ForegroundColor Green
Write-Host "This script does not remove Microsoft Store app data, nvm binaries, or your repositories." -ForegroundColor DarkGray
Write-Host ""

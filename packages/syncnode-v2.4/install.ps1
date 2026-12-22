[CmdletBinding(SupportsShouldProcess)]
param(
    [string]$TargetPackage = 'D:\my-uniswap-interface-main\packages\syncnode-v2.4',
    [string]$PackageRoot = $PSScriptRoot,
    [string]$BackupDirectory
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'rc2-overlay.ps1')
$target = (Resolve-Path -LiteralPath $TargetPackage).ProviderPath
if (-not (Test-Path -LiteralPath (Join-Path $target 'server/v25-workflow.mjs') -PathType Leaf)) {
    throw 'The target must be the existing syncnode-v2.4 package.'
}
if (-not $BackupDirectory) { $BackupDirectory = Join-Path $target '.syncnode-rc2-rollback' }
$BackupDirectory = [IO.Path]::GetFullPath($BackupDirectory)
$source = (Resolve-Path -LiteralPath (Join-Path $PackageRoot 'payload')).ProviderPath
$manifestFile = Join-Path $PackageRoot 'RC2-MANIFEST.json'
$manifest = Get-Rc2Manifest $manifestFile
$backupManifest = Join-Path $BackupDirectory 'RC2-MANIFEST.json'
$readyFile = Join-Path $BackupDirectory 'backup.complete'
$hasBackup = Test-Path -LiteralPath $readyFile -PathType Leaf

if ($hasBackup) {
    if ((Get-Content -LiteralPath $readyFile -Raw).Trim() -ne $target -or
        (Get-Rc2Hash $backupManifest) -ne (Get-Rc2Hash $manifestFile)) {
        throw 'The backup belongs to a different target or release.'
    }
} elseif (Test-Path -LiteralPath $BackupDirectory) {
    throw 'The backup path already exists. Choose an unused directory or use a complete RC2 backup.'
}

foreach ($entry in $manifest.files) {
    $dest = Resolve-Rc2Path $target $entry.path
    $incoming = Resolve-Rc2Path $source $entry.path
    if ((Get-Rc2Hash $incoming) -ne $entry.after) { throw "Invalid payload hash for $($entry.path)." }
    $current = Get-Rc2Hash $dest
    if ($hasBackup) {
        $saved = Resolve-Rc2Path (Join-Path $BackupDirectory 'original') $entry.path
        if ((Get-Rc2Hash $saved) -ne $entry.before -or ($current -ne $entry.before -and $current -ne $entry.after)) {
            throw "Backup or target has changed for $($entry.path)."
        }
    } elseif ($current -ne $entry.before) {
        throw "Target differs from the RC2 baseline at $($entry.path). No files were replaced."
    }
}

if (-not $PSCmdlet.ShouldProcess($target, 'Back up and install the RC2 source overlay')) { return }

$ProgressPreference = 'SilentlyContinue'
if (-not $hasBackup) {
    New-Item -Path (Join-Path $BackupDirectory 'original') -ItemType Directory -Force | Out-Null
    foreach ($entry in $manifest.files) {
        if ($entry.before) {
            Copy-Rc2File (Resolve-Rc2Path $target $entry.path) (Resolve-Rc2Path (Join-Path $BackupDirectory 'original') $entry.path) $entry.before
        }
    }
    Copy-Rc2File $manifestFile $backupManifest (Get-Rc2Hash $manifestFile)
    [IO.File]::WriteAllText($readyFile, $target, [Text.UTF8Encoding]::new($false))
}
foreach ($entry in $manifest.files) {
    Copy-Rc2File (Resolve-Rc2Path $source $entry.path) (Resolve-Rc2Path $target $entry.path) $entry.after
}
Write-Output "RC2 installed. Rollback backup: $BackupDirectory"

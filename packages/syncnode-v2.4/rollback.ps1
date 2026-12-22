[CmdletBinding(SupportsShouldProcess)]
param(
    [string]$TargetPackage = 'D:\my-uniswap-interface-main\packages\syncnode-v2.4',
    [string]$BackupDirectory
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'rc2-overlay.ps1')
$target = (Resolve-Path -LiteralPath $TargetPackage).ProviderPath
if (-not $BackupDirectory) { $BackupDirectory = Join-Path $target '.syncnode-rc2-rollback' }
$BackupDirectory = (Resolve-Path -LiteralPath $BackupDirectory).ProviderPath
$ready = Get-Content -LiteralPath (Join-Path $BackupDirectory 'backup.complete') -Raw
if ($ready.Trim() -ne $target) { throw 'The backup belongs to a different target.' }
$manifest = Get-Rc2Manifest (Join-Path $BackupDirectory 'RC2-MANIFEST.json')
$original = Join-Path $BackupDirectory 'original'

foreach ($entry in $manifest.files) {
    $dest = Resolve-Rc2Path $target $entry.path
    $saved = Resolve-Rc2Path $original $entry.path
    $current = Get-Rc2Hash $dest
    if ((Get-Rc2Hash $saved) -ne $entry.before -or ($current -ne $entry.before -and $current -ne $entry.after)) {
        throw "Backup or target has changed for $($entry.path). No files were restored."
    }
}
if (-not $PSCmdlet.ShouldProcess($target, 'Restore original RC2 overlay files')) { return }
foreach ($entry in $manifest.files) {
    $dest = Resolve-Rc2Path $target $entry.path
    if ($entry.before) {
        Copy-Rc2File (Resolve-Rc2Path $original $entry.path) $dest $entry.before
    } elseif ((Get-Rc2Hash $dest) -eq $entry.after) {
        Remove-Item -LiteralPath $dest
    }
}
Write-Output "RC2 rollback completed. Backup retained at $BackupDirectory."

function Get-Rc2Manifest([string]$File) {
    $release = Get-Content -LiteralPath $File -Raw | ConvertFrom-Json
    if ($release.release -ne 'SyncNode V4.1 RC2' -or -not $release.files) { throw 'Invalid RC2 manifest.' }
    $seen = @{}
    foreach ($entry in $release.files) {
        if ($entry.path -notmatch '^[A-Za-z0-9][A-Za-z0-9._-]*(/[A-Za-z0-9][A-Za-z0-9._-]*)*$' -or
            $seen.ContainsKey($entry.path) -or $entry.after -notmatch '^[A-Fa-f0-9]{64}$' -or
            ($entry.before -and $entry.before -notmatch '^[A-Fa-f0-9]{64}$')) {
            throw 'Invalid RC2 manifest entry.'
        }
        $seen[$entry.path] = $true
    }
    return $release
}

function Resolve-Rc2Path([string]$Base, [string]$Relative) {
    $absoluteBase = [IO.Path]::GetFullPath($Base).TrimEnd([char[]]'\/')
    $item = $absoluteBase
    foreach ($part in $Relative.Split('/')) {
        $item = Join-Path $item $part
        $existing = Get-Item -LiteralPath $item -Force -ErrorAction SilentlyContinue
        if ($existing -and ($existing.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            throw "Links and junctions are unsupported in the overlay path: $item"
        }
    }
    $resolved = [IO.Path]::GetFullPath($item)
    if (-not $resolved.StartsWith($absoluteBase + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
        throw "Path escapes overlay directory: $Relative"
    }
    return $resolved
}

function Get-Rc2Hash([string]$File) {
    if (Test-Path -LiteralPath $File -PathType Container) { throw "Expected a file: $File" }
    if (Test-Path -LiteralPath $File -PathType Leaf) { return (Get-FileHash -LiteralPath $File -Algorithm SHA256).Hash.ToLowerInvariant() }
    return $null
}

function Copy-Rc2File([string]$From, [string]$To, [string]$Hash) {
    if ((Get-Rc2Hash $To) -eq $Hash) { return }
    if ((Get-Rc2Hash $From) -ne $Hash) { throw "Source hash changed: $From" }
    $parent = Split-Path -Parent $To
    [IO.Directory]::CreateDirectory($parent) | Out-Null
    $stage = Join-Path $parent ('.rc2-' + [Guid]::NewGuid().ToString('N') + '.tmp')
    try {
        [IO.File]::Copy($From, $stage)
        if ((Get-Rc2Hash $stage) -ne $Hash) { throw "Staged file hash mismatch: $To" }
        if ([IO.File]::Exists($To)) { [IO.File]::Replace($stage, $To, ($stage + '.bak')) }
        else { [IO.File]::Move($stage, $To) }
    } finally {
        if ([IO.File]::Exists($stage)) { [IO.File]::Delete($stage) }
        if ([IO.File]::Exists($stage + '.bak')) { [IO.File]::Delete($stage + '.bak') }
    }
}

# SyncNode v1.4.1 Offline Path Inspector — Windows test entry.
# 1) Verifies SHA256SUMS of the delivered files (originals must stay unmodified).
# 2) Runs tests/run.py (Java class from the Android source tree vs Python reference).
# Needs a full JDK (javac) and Python 3; a JRE-only java.exe is not enough.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot

function Find-Tool([string]$name, [string[]]$candidates) {
  foreach ($c in $candidates) { if ($c -and (Test-Path (Join-Path $c "$name.exe"))) { return $c } }
  $cmd = Get-Command $name -ErrorAction SilentlyContinue
  if ($cmd -and $cmd.Source -notlike '*WindowsApps*') { return Split-Path -Parent $cmd.Source }
  throw "$name not found. Install it or set SYNCNODE_JDK_BIN / SYNCNODE_PYTHON_DIR."
}

$jdkCandidates = @($env:SYNCNODE_JDK_BIN) + (Get-ChildItem 'C:\Program Files\Java', 'C:\Program Files\Eclipse Adoptium' -Directory -Filter 'jdk*' -ErrorAction SilentlyContinue | Sort-Object Name -Descending | ForEach-Object { Join-Path $_.FullName 'bin' })
$pyCandidates = @($env:SYNCNODE_PYTHON_DIR) + (Get-ChildItem 'C:\Program Files', "$env:LOCALAPPDATA\Programs\Python" -Directory -Filter 'Python3*' -ErrorAction SilentlyContinue | Sort-Object Name -Descending | ForEach-Object { $_.FullName })
$jdkBin = Find-Tool 'javac' $jdkCandidates
$pyDir = Find-Tool 'python' $pyCandidates
$env:PATH = "$jdkBin;$pyDir;$env:PATH"

$ok = 0; $bad = 0
foreach ($line in Get-Content (Join-Path $root 'SHA256SUMS')) {
  if ($line -match '^([0-9a-f]{64})\s+\./(.+)$') {
    $actual = (Get-FileHash -Algorithm SHA256 (Join-Path $root $Matches[2])).Hash.ToLower()
    if ($actual -eq $Matches[1]) { $ok++ } else { $bad++; Write-Host "SHA256 MISMATCH $($Matches[2])" }
  }
}
Write-Host "SHA256SUMS $ok/$($ok + $bad) PASS"
if ($bad -gt 0) { exit 1 }

& (Join-Path $jdkBin 'javac.exe') -version
& (Join-Path $pyDir 'python.exe') --version
Push-Location $root
try {
  & (Join-Path $pyDir 'python.exe') tests/run.py
  exit $LASTEXITCODE
} finally {
  Pop-Location
}

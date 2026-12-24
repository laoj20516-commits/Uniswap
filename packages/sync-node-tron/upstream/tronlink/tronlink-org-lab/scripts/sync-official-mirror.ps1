# Sync tronlink.org homepage into this lab folder — HTML kept byte-faithful to live.
# Usage: powershell -File scripts/sync-official-mirror.ps1
$ErrorActionPreference = 'Continue'
$lab = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
$base = 'https://www.tronlink.org'
$tmpHtml = Join-Path $env:TEMP 'tronlink-org-live.html'

Write-Host "lab=$lab"
Invoke-WebRequest "$base/" -OutFile $tmpHtml -UserAgent $ua -UseBasicParsing -TimeoutSec 60

function Resolve-SitePath([string]$fromFileRel, [string]$ref) {
  $ref = $ref.Trim().Trim('"').Trim("'")
  if ([string]::IsNullOrWhiteSpace($ref)) { return $null }
  if ($ref -match '^(data:|mailto:|javascript:|#|blob:)') { return $null }
  if ($ref -match '^https?://') {
    if ($ref -notmatch 'tronlink\.org/') { return $null }
    return (($ref -replace '^https?://(www\.)?tronlink\.org', '') -split '[?#]')[0]
  }
  $ref = ($ref -split '[?#]')[0]
  if ($ref.StartsWith('/')) { return $ref }
  $fromDir = ''
  if (-not [string]::IsNullOrWhiteSpace($fromFileRel)) {
    $fromDir = [string](Split-Path $fromFileRel -Parent)
    if ($fromDir -eq '.') { $fromDir = '' }
  }
  $parts = New-Object System.Collections.Generic.List[string]
  if ($fromDir) {
    foreach ($s in ($fromDir -replace '\\', '/').Split('/')) {
      if ($s) { [void]$parts.Add($s) }
    }
  }
  foreach ($seg in ($ref -replace '\\', '/').Split('/')) {
    if ($seg -eq '' -or $seg -eq '.') { continue }
    if ($seg -eq '..') {
      if ($parts.Count) { $parts.RemoveAt($parts.Count - 1) }
      continue
    }
    [void]$parts.Add($seg)
  }
  return '/' + ($parts -join '/')
}

$queue = New-Object System.Collections.Generic.Queue[string]
$seen = New-Object System.Collections.Generic.HashSet[string]
function EnqueuePath([string]$sitePath) {
  if (-not $sitePath) { return }
  if ($sitePath -eq '/' -or $sitePath.EndsWith('/')) { return }
  if ($sitePath -notmatch '\.(js|css|png|jpe?g|gif|svg|webp|woff2?|ttf|eot|pdf|txt|ico|map)$') { return }
  if ($seen.Add($sitePath)) { $queue.Enqueue($sitePath) }
}

$live = Get-Content $tmpHtml -Raw
# Assets referenced with ?v=… keep their file name when upstream replaces them; always re-fetch those.
$forceRefresh = New-Object System.Collections.Generic.HashSet[string]
foreach ($m in [regex]::Matches($live, '(?:href|src)=["'']([^"'']+)["'']')) {
  $sitePath = Resolve-SitePath '' $m.Groups[1].Value
  if ($sitePath -and $m.Groups[1].Value.Contains('?')) { [void]$forceRefresh.Add($sitePath) }
  EnqueuePath $sitePath
}

$downloaded = 0
$failed = New-Object System.Collections.Generic.List[string]
while ($queue.Count -gt 0 -and $downloaded -lt 800) {
  $path = $queue.Dequeue()
  $rel = $path.TrimStart('/')
  $dest = Join-Path $lab ($rel -replace '/', [IO.Path]::DirectorySeparatorChar)
  if (-not (Test-Path $dest) -or $forceRefresh.Contains($path)) {
    $dir = Split-Path $dest -Parent
    if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }
    try {
      Invoke-WebRequest ($base + $path) -OutFile $dest -UserAgent $ua -UseBasicParsing -TimeoutSec 60
      $downloaded++
    } catch {
      [void]$failed.Add($path)
      continue
    }
  }
  if ($path -match '\.(css|js)$' -and (Test-Path $dest)) {
    $txt = Get-Content $dest -Raw -ErrorAction SilentlyContinue
    if (-not $txt) { continue }
    foreach ($m in [regex]::Matches($txt, 'url\((?:["'']?)([^"''\)]+)')) {
      EnqueuePath (Resolve-SitePath $rel $m.Groups[1].Value)
    }
  }
}

$libFonts = Join-Path $lab 'lib/fonts'
$fonts = Join-Path $lab 'fonts'
if (Test-Path $libFonts) {
  New-Item -ItemType Directory -Force -Path $fonts | Out-Null
  Copy-Item (Join-Path $libFonts '*') $fonts -Force
}

# Keep HTML identical to live (no viewport/banner/path rewrites).
$utf8 = New-Object System.Text.UTF8Encoding $false
[IO.File]::WriteAllText((Join-Path $lab 'index.html'), $live, $utf8)

# Local stub for official /dlDetails/ links (HTML stays official).
$dl = Join-Path $lab 'dlDetails'
New-Item -ItemType Directory -Force -Path $dl | Out-Null
$dlHtml = @'
<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="refresh" content="0; url=../unified-lab/login.html" />
  <title>Install · Lab stub</title>
</head>
<body>
  <p>
    Lab stub for <code>/dlDetails/</code> →
    <a href="../unified-lab/login.html">Mock Login</a>
    (MOCK · FINAL_RELEASE=BLOCKED).
  </p>
</body>
</html>
'@
[IO.File]::WriteAllText((Join-Path $dl 'index.html'), $dlHtml, $utf8)

$knownOfficialAbsent = @(
  '/home/images/download.svg',
  '/home/images/right-active.svg',
  '/home/images/right-icon.svg'
)
$uniqFailed = $failed | Sort-Object -Unique
$skippedOfficial = @($uniqFailed | Where-Object { $knownOfficialAbsent -contains $_ })
$unexpected = @($uniqFailed | Where-Object { $knownOfficialAbsent -notcontains $_ })

Write-Host "downloaded=$downloaded seen=$($seen.Count) skipped_official_404=$($skippedOfficial.Count) unexpected_fail=$($unexpected.Count)"
if ($skippedOfficial.Count) {
  Write-Host 'SKIPPED (official 404 — expected):'
  $skippedOfficial | ForEach-Object { Write-Host "  $_" }
}
if ($unexpected.Count) {
  Write-Host 'UNEXPECTED FAIL:'
  $unexpected | ForEach-Object { Write-Host "  $_" }
  exit 1
}
Write-Host 'MIRROR_OK (index.html == live official HTML)'

# Lab adaptations (/tronlab/ path prefix, header menu buttons) on top of the official HTML.
node (Join-Path $PSScriptRoot 'apply-lab-patches.mjs')
if ($LASTEXITCODE -ne 0) { exit 1 }

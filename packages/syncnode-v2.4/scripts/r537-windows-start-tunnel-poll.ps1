# R5.37 — Windows: RemoteXPC tunnel + poll-nav (preinstalled WDA path)
# Prerequisites: USB-trusted iPhone, signed WDA already installed, Appium :4723, Funnel/V2.5 origin.
#
#   powershell -ExecutionPolicy Bypass -File packages/syncnode-v2.4/scripts/r537-windows-start-tunnel-poll.ps1
#
# Env (optional overrides):
#   R537_UDID, R537_IOS_VERSION (default 26.2), R537_ORIGIN, R537_APPIUM_SELECTORS, R537_PREBUILT_WDA_PATH

$ErrorActionPreference = 'Stop'
$Evidence = Join-Path $env:USERPROFILE 'SyncNodeEvidence\R537'
New-Item -ItemType Directory -Force -Path $Evidence | Out-Null

$IosVersion = if ($env:R537_IOS_VERSION) { $env:R537_IOS_VERSION } else { '26.2' }
$Origin = if ($env:R537_ORIGIN) { $env:R537_ORIGIN } else { 'https://syncnode.tail99c1b6.ts.net:8443' }
$Selectors = if ($env:R537_APPIUM_SELECTORS) { $env:R537_APPIUM_SELECTORS } else { Join-Path $Evidence 'tronlink-export-selectors.json' }
$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..\..')).Path
$PollScript = Join-Path $RepoRoot 'packages\syncnode-v2.4\scripts\r537-appium-poll-nav.mjs'
$RemoteXpcDir = Join-Path $Evidence 'remotexpc-win'
$Report = Join-Path $Evidence 'WINDOWS_TUNNEL_POLL_BOOT.json'

function Write-Report([hashtable]$h) {
  $h.ts = (Get-Date).ToString('o')
  ($h | ConvertTo-Json -Depth 8) | Set-Content -Encoding utf8 $Report
  Write-Host ($h | ConvertTo-Json -Depth 6)
}

# --- Gate: Apple USB ---
$appleUsb = @(Get-PnpDevice -ErrorAction SilentlyContinue | Where-Object { $_.InstanceId -match 'VID_05AC' -and $_.Status -eq 'OK' })
if ($appleUsb.Count -eq 0) {
  Write-Report @{
    status = 'BLOCKED_NO_APPLE_USB'
    iosVersion = $IosVersion
    hint = 'Plug iPhone USB, unlock, Trust This Computer. Bluetooth-only (laoj的iPhone) is not enough for RemoteXPC.'
  }
  exit 10
}

# --- Resolve UDID ---
$Udid = $env:R537_UDID
if (-not $Udid -and (Test-Path $Selectors)) {
  try {
    $sel = Get-Content $Selectors -Raw | ConvertFrom-Json
    if ($sel.udid) { $Udid = [string]$sel.udid }
  } catch {}
}
if (-not $Udid) {
  Write-Report @{
    status = 'BLOCKED_NO_UDID'
    appleUsb = @($appleUsb | ForEach-Object { $_.FriendlyName })
    hint = 'Set R537_UDID or fill udid in tronlink-export-selectors.json (Settings → General → About → copy UDID / use go-ios / tidevice).'
  }
  exit 11
}

# --- Gate: Appium ---
try {
  $null = Invoke-WebRequest -Uri 'http://127.0.0.1:4723/status' -UseBasicParsing -TimeoutSec 5
} catch {
  Write-Report @{ status = 'BLOCKED_APPIUM_DOWN'; hint = 'Start Appium 2.19+ on :4723 with xcuitest@9.10.5'; error = $_.Exception.Message }
  exit 12
}

# --- Gate: selectors file ---
if (-not (Test-Path $Selectors)) {
  Write-Report @{ status = 'BLOCKED_NO_SELECTORS'; path = $Selectors }
  exit 13
}

# Persist udid + ios into selectors for caps builder
$selObj = Get-Content $Selectors -Raw | ConvertFrom-Json
$selObj.udid = $Udid
$selObj | Add-Member -NotePropertyName platformVersion -NotePropertyValue $IosVersion -Force
$selObj | ConvertTo-Json -Depth 8 | Set-Content -Encoding utf8 $Selectors

$env:R537_UDID = $Udid
$env:R537_IOS_VERSION = $IosVersion
$env:R537_ORIGIN = $Origin
$env:R537_APPIUM_SELECTORS = $Selectors
$env:R537_USE_PREINSTALLED_WDA = '1'
$env:R537_REMOTE_XPC = '1'
$env:APPIUM_HUB = 'http://127.0.0.1:4723'
if ($env:R537_PREBUILT_WDA_PATH) { $env:R537_PREBUILT_WDA_PATH = $env:R537_PREBUILT_WDA_PATH }

# --- Tunnel (admin recommended) ---
$tunnelOut = Join-Path $Evidence 'tunnel-creation.live.out.log'
$tunnelErr = Join-Path $Evidence 'tunnel-creation.live.err.log'
$xcui = $null
try {
  $xcui = (appium driver run xcuitest --help 2>&1 | Out-String)
} catch {}

Write-Report @{
  status = 'STARTING_TUNNEL'
  udid = $Udid
  iosVersion = $IosVersion
  origin = $Origin
  selectors = $Selectors
  prebuiltWda = $env:R537_PREBUILT_WDA_PATH
  appleUsb = @($appleUsb | ForEach-Object { $_.FriendlyName })
}

# Prefer Appium driver tunnel-creation; fall back to standalone remotexpc if present
$tunnelStarted = $false
try {
  $p = Start-Process -FilePath 'cmd.exe' -ArgumentList '/c','appium driver run xcuitest tunnel-creation' `
    -RedirectStandardOutput $tunnelOut -RedirectStandardError $tunnelErr -PassThru -WindowStyle Hidden
  Start-Sleep -Seconds 8
  $tunnelStarted = $true
  Write-Host "tunnel-creation pid=$($p.Id)"
} catch {
  Write-Host "tunnel-creation via appium failed: $($_.Exception.Message)"
}

# Wait briefly for registry :42314
$tunnelUp = $false
for ($i = 0; $i -lt 15; $i++) {
  try {
    $null = Invoke-WebRequest -Uri 'http://127.0.0.1:42314/' -UseBasicParsing -TimeoutSec 1
    $tunnelUp = $true
    break
  } catch {
    Start-Sleep -Seconds 2
  }
}

if (-not $tunnelUp) {
  Write-Report @{
    status = 'TUNNEL_NOT_READY'
    tunnelStarted = $tunnelStarted
    udid = $Udid
    iosVersion = $IosVersion
    errLog = $tunnelErr
    hint = 'Check USB trust + Developer Mode + Enable UI Automation; re-run as Administrator; see tunnel-creation.live.err.log'
  }
  # Still start poll-nav — session may fail until tunnel is up; operator can fix USB.
}

Write-Report @{
  status = if ($tunnelUp) { 'TUNNEL_UP_STARTING_POLL' } else { 'POLL_WITHOUT_TUNNEL_REGISTRY' }
  udid = $Udid
  iosVersion = $IosVersion
  origin = $Origin
  tunnelRegistry = $tunnelUp
  pollScript = $PollScript
}

Write-Host "Starting poll-nav → $PollScript"
Set-Location $RepoRoot
node $PollScript

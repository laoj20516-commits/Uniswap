# SyncNode Windows stack — correct boot order for V2.4 + V2.5 (+ optional R5.37 Appium on this PC).
#
#   powershell -ExecutionPolicy Bypass -File packages/syncnode-v2.4/scripts/start-stack-windows.ps1
#   powershell -ExecutionPolicy Bypass -File ...\start-stack-windows.ps1 -StatusOnly
#   powershell -ExecutionPolicy Bypass -File ...\start-stack-windows.ps1 -WithAppium
#   powershell -ExecutionPolicy Bypass -File ...\start-stack-windows.ps1 -Restart
#
# R5.37 Mac/wireless navigation does NOT run Appium on Windows for production wireless.
# On Mac: scripts/r537-mac-wireless-bootstrap.sh → Appium :4723 → r537-mac-wireless-host.mjs
# Windows USB/tunnel lab path only: -WithAppium then r537-windows-start-tunnel-poll.ps1

[CmdletBinding()]
param(
  [switch]$Restart,
  [switch]$StatusOnly,
  [switch]$WithAppium,
  [switch]$AllowBroadcast
)

$ErrorActionPreference = 'Stop'
$Pkg = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$ToolsRoot = Join-Path $Pkg 'tools'
$ToolsBin = Join-Path $ToolsRoot 'node_modules\.bin'
$PkgBin = Join-Path $Pkg 'node_modules\.bin'
# Node: SYNCNODE_NODE_DIR → tools/node → upstream-capable D:\tools\… → PATH
# wallet-cli engines: >=22.23.4 <23 || >=24.22.1 <25 || >=26.12.1
$NodeDir = $null
if ($env:SYNCNODE_NODE_DIR) { $NodeDir = $env:SYNCNODE_NODE_DIR }
elseif (Test-Path (Join-Path $ToolsRoot 'node\node.exe')) { $NodeDir = Join-Path $ToolsRoot 'node' }
elseif (Test-Path 'D:\tools\node-v24.22.1-win-x64\node.exe') { $NodeDir = 'D:\tools\node-v24.22.1-win-x64' }
elseif (Test-Path 'D:\tools\node-v22.23.4-win-x64\node.exe') { $NodeDir = 'D:\tools\node-v22.23.4-win-x64' }
elseif (Test-Path 'D:\tools\node-v22.13.1-win-x64\node.exe') { $NodeDir = 'D:\tools\node-v22.13.1-win-x64' }
$Node = if ($NodeDir) { Join-Path $NodeDir 'node.exe' } else { $null }
if (-not $Node -or -not (Test-Path $Node)) {
  $cmd = Get-Command node -ErrorAction SilentlyContinue
  if (-not $cmd) { throw "node.exe not found. Set SYNCNODE_NODE_DIR, or place Node under tools\node, or install Node 22." }
  $Node = $cmd.Source
  $NodeDir = Split-Path $Node -Parent
}
# Unified data home: %LOCALAPPDATA%\SyncNode\{v24,v25} (or SYNCNODE_HOME). Fallback to SyncNodeV24/V25.
$DataHome = if ($env:SYNCNODE_HOME) { $env:SYNCNODE_HOME } else { Join-Path $env:LOCALAPPDATA 'SyncNode' }
$LegacyV24 = Join-Path $env:LOCALAPPDATA 'SyncNodeV24'
$LegacyV25 = Join-Path $env:LOCALAPPDATA 'SyncNodeV25'
$UseUnified = (Test-Path (Join-Path $DataHome 'home.json')) -or (Test-Path (Join-Path $DataHome 'v24')) -or (Test-Path (Join-Path $DataHome 'v25'))
if ($UseUnified) {
  $V24Root = Join-Path $DataHome 'v24'
  $V25Root = Join-Path $DataHome 'v25'
} else {
  $V24Root = $LegacyV24
  $V25Root = $LegacyV25
}
# Prefer unified tip. Stale V25_CONFIG / DATA_DIR pointing at SyncNodeV24|V25 (same junction target) are rewritten.
function Test-SamePath([string]$a, [string]$b) {
  if (-not $a -or -not $b) { return $false }
  try { return ((Resolve-Path -LiteralPath $a -ErrorAction Stop).Path -ieq (Resolve-Path -LiteralPath $b -ErrorAction Stop).Path) } catch { return ($a -ieq $b) }
}
function Test-UnderRoot([string]$candidate, [string]$root) {
  if (-not $candidate -or -not $root) { return $false }
  $c = [System.IO.Path]::GetFullPath($candidate).TrimEnd('\')
  $r = [System.IO.Path]::GetFullPath($root).TrimEnd('\')
  return $c.StartsWith($r + '\', [System.StringComparison]::OrdinalIgnoreCase) -or ($c -ieq $r)
}
$UnifiedV25Config = Join-Path $V25Root 'v25.local.json'
$V25Config = $UnifiedV25Config
$ConfigRewrote = $false
if ($env:V25_CONFIG) {
  $fromEnv = $env:V25_CONFIG
  if ($UseUnified -and (Test-UnderRoot $fromEnv $LegacyV25)) {
    $V25Config = $UnifiedV25Config
    $ConfigRewrote = -not (Test-SamePath $fromEnv $UnifiedV25Config)
  } elseif (-not (Test-SamePath $fromEnv $UnifiedV25Config)) {
    # Explicit custom config outside legacy/default tip — keep it.
    $V25Config = $fromEnv
  }
}
$AdminTokenFile = Join-Path $V24Root 'secrets\relay-admin-token.txt'
$DataDir = Join-Path $V24Root 'data'
if (-not $env:SYNCNODE_WALLET_SESSION_DB) {
  $env:SYNCNODE_WALLET_SESSION_DB = Join-Path $DataHome 'wallet-sessions\sessions.sqlite'
}
if ($env:DATA_DIR -and $UseUnified -and (Test-UnderRoot $env:DATA_DIR $LegacyV24)) {
  $env:DATA_DIR = $DataDir
}
$env:V25_CONFIG = $V25Config
$Evidence = Join-Path $env:USERPROFILE 'SyncNodeEvidence\R537'
Write-Host "DATA_HOME=$(if ($UseUnified) { $DataHome } else { 'LEGACY SyncNodeV24/V25' })"
if ($ConfigRewrote) { Write-Host "V25_CONFIG rewritten → $V25Config (was legacy SyncNodeV25 tip)" }
else { Write-Host "V25_CONFIG=$V25Config" }
$Report = Join-Path $Evidence 'WINDOWS_STACK_BOOT.json'
$RelayOut = Join-Path $env:TEMP 'syncnode-v24-out.log'
$RelayErr = Join-Path $env:TEMP 'syncnode-v24-err.log'
$V25Out = Join-Path $env:TEMP 'syncnode-v25-out.log'
$V25Err = Join-Path $env:TEMP 'syncnode-v25-err.log'
$AppiumOut = Join-Path $env:TEMP 'syncnode-appium-out.log'
$AppiumErr = Join-Path $env:TEMP 'syncnode-appium-err.log'
$AppiumBat = Join-Path $env:TEMP 'start-syncnode-appium.cmd'
$V25Bat = Join-Path $env:TEMP 'start-syncnode-v25.cmd'

New-Item -ItemType Directory -Force -Path $Evidence | Out-Null

function Get-NodeMainPids([string]$pattern) {
  Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -and ($_.CommandLine -match $pattern) }
}

function Test-PortListen([int]$Port) {
  $null -ne (Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1)
}

function Get-HttpsCode([string]$Url) {
  try { return (curl.exe -sk -o NUL -w '%{http_code}' --connect-timeout 3 --max-time 8 $Url) } catch { return '000' }
}

function Get-HttpCode([string]$Url) {
  try { return (curl.exe -s -o NUL -w '%{http_code}' --connect-timeout 3 --max-time 8 $Url) } catch { return '000' }
}

function Get-StackStatus {
  $relayPid = (Get-NodeMainPids 'server\\main\.mjs|server/main\.mjs' | Select-Object -First 1).ProcessId
  $v25Pid = (Get-NodeMainPids 'server\\v25-main\.mjs|server/v25-main\.mjs' | Select-Object -First 1).ProcessId
  $appiumPid = $null
  $appiumListen = Test-PortListen 4723
  if ($appiumListen) {
    $appiumPid = (Get-NetTCPConnection -LocalPort 4723 -State Listen -ErrorAction SilentlyContinue |
      Select-Object -First 1 -ExpandProperty OwningProcess)
  }
  $relayHttp = Get-HttpsCode 'https://127.0.0.1:8443/pwa/'
  $v25Http = Get-HttpsCode 'https://127.0.0.1:8785/api/status'
  $appiumHttp = if ($appiumListen) { Get-HttpCode 'http://127.0.0.1:4723/status' } else { '000' }
  $mainPath = $null
  if ($v25Http -eq '200') {
    try {
      $st = curl.exe -sk https://127.0.0.1:8785/api/r536/status | ConvertFrom-Json
      $mainPath = $st.mainPath
    } catch {}
  }
  return [ordered]@{
    ts = (Get-Date).ToString('o')
    dataHome = [ordered]@{
      mode = $(if ($UseUnified) { 'UNIFIED' } else { 'LEGACY' })
      home = $(if ($UseUnified) { $DataHome } else { $null })
      v24Root = $V24Root
      v25Root = $V25Root
      v25Config = $V25Config
      configRewroteFromLegacy = $ConfigRewrote
    }
    relay = [ordered]@{
      port = 8443
      listening = (Test-PortListen 8443)
      pid = $relayPid
      httpPwa = $relayHttp
      ready = ((Test-PortListen 8443) -and $relayHttp -eq '200')
    }
    v25 = [ordered]@{
      port = 8785
      listening = (Test-PortListen 8785)
      pid = $v25Pid
      httpStatus = $v25Http
      ready = ((Test-PortListen 8785) -and $v25Http -eq '200')
      mainPath = $mainPath
      config = $V25Config
    }
    appium = [ordered]@{
      port = 4723
      listening = $appiumListen
      pid = $appiumPid
      httpStatus = $appiumHttp
      ready = ($appiumListen -and $appiumHttp -eq '200')
      role = 'WINDOWS_LAB_OR_USB_TUNNEL_ONLY'
      macWireless = 'Start Appium on Mac (r537-mac-wireless-bootstrap.sh), not this Windows process'
    }
  }
}

function Write-StackReport($status) {
  ($status | ConvertTo-Json -Depth 8) | Set-Content -Encoding utf8 $Report
  Write-Host ($status | ConvertTo-Json -Depth 6)
}

function Stop-StackProcesses([switch]$IncludeAppium) {
  $patterns = @('server\\main\.mjs|server/main\.mjs', 'server\\v25-main\.mjs|server/v25-main\.mjs')
  foreach ($pat in $patterns) {
    Get-NodeMainPids $pat | ForEach-Object {
      Write-Host "STOP $($_.ProcessId) $($_.CommandLine)"
      Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
    }
  }
  if ($IncludeAppium) {
    Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue |
      Where-Object { $_.CommandLine -and ($_.CommandLine -match 'appium') } |
      ForEach-Object {
        Write-Host "STOP APPIUM $($_.ProcessId)"
        Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
      }
  }
  Start-Sleep -Seconds 2
}

function Resolve-R548SignerBase58 {
  if ($env:SYNCNODE_SIGNER_BASE58) { return $env:SYNCNODE_SIGNER_BASE58 }
  if ($env:R536_SIGNER_BASE58) { return $env:R536_SIGNER_BASE58 }
  # Production Independent Signer S from live V2.5 signerDir (stable address)
  return 'TR1AvmM1APDtN5TA4FegpbUp657QUVWVwi'
}

function Apply-R548Env {
  $signer = Resolve-R548SignerBase58
  $env:SYNCNODE_R548_NILE = if ($env:SYNCNODE_R548_NILE) { $env:SYNCNODE_R548_NILE } else { '1' }
  $env:SYNCNODE_SIGNER_BASE58 = $signer
  if (-not $env:DEVICE_APPROVAL_OWNER) {
    $env:DEVICE_APPROVAL_OWNER = 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd'
  }
  if (-not $env:R545_OWNER_BASE58) {
    $env:R545_OWNER_BASE58 = $env:DEVICE_APPROVAL_OWNER
  }
  # Same public WC Cloud id as .env.defaults / packages/syncnode-wallet
  if (-not $env:SYNCNODE_WALLETCONNECT_PROJECT_ID) {
    if ($env:WALLETCONNECT_PROJECT_ID) {
      $env:SYNCNODE_WALLETCONNECT_PROJECT_ID = $env:WALLETCONNECT_PROJECT_ID
    } elseif ($env:REACT_APP_WALLET_CONNECT_PROJECT_ID) {
      $env:SYNCNODE_WALLETCONNECT_PROJECT_ID = $env:REACT_APP_WALLET_CONNECT_PROJECT_ID
    } elseif ($env:NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID) {
      $env:SYNCNODE_WALLETCONNECT_PROJECT_ID = $env:NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID
    } else {
      $env:SYNCNODE_WALLETCONNECT_PROJECT_ID = '398a2bac5ff40183817ea231d03b79ca'
    }
  }
  Write-Host "R548_NILE_WORKFLOW=$($env:SYNCNODE_R548_NILE) WALLETCONNECT_CONFIGURED=$([bool]$env:SYNCNODE_WALLETCONNECT_PROJECT_ID)"
  Write-Host 'RC2 query networks: Mainnet (read-only), Nile (test lab). RC2 broadcast: disabled.'
}

function Start-Relay {
  if (-not (Test-Path $AdminTokenFile)) { throw "Missing ADMIN_TOKEN file: $AdminTokenFile" }
  if (-not (Test-Path $V25Config)) { throw "Missing V25_CONFIG: $V25Config" }
  Apply-R548Env
  $env:ADMIN_TOKEN = (Get-Content $AdminTokenFile -Raw).Trim()
  $env:DATA_DIR = $DataDir
  $env:PORT = '8443'
  $env:BIND = '127.0.0.1'
  $env:DEVICE_WEBAUTHN_ORIGIN = if ($env:DEVICE_WEBAUTHN_ORIGIN) { $env:DEVICE_WEBAUTHN_ORIGIN } else { 'https://syncnode.tail99c1b6.ts.net:8443' }
  $env:DEVICE_WEBAUTHN_RP_ID = if ($env:DEVICE_WEBAUTHN_RP_ID) { $env:DEVICE_WEBAUTHN_RP_ID } else { 'syncnode.tail99c1b6.ts.net' }
  Remove-Item Env:V25_ALLOW_BROADCAST -ErrorAction SilentlyContinue
  if (Test-Path $RelayOut) { Remove-Item $RelayOut -Force -ErrorAction SilentlyContinue }
  if (Test-Path $RelayErr) { Remove-Item $RelayErr -Force -ErrorAction SilentlyContinue }
  $p = Start-Process -FilePath $Node -ArgumentList 'server\main.mjs' -WorkingDirectory $Pkg `
    -RedirectStandardOutput $RelayOut -RedirectStandardError $RelayErr -PassThru -WindowStyle Hidden
  Write-Host "RELAY_STARTED $($p.Id)"
  return $p.Id
}

function Start-V25 {
  Apply-R548Env
  $pathLine = "set PATH=$NodeDir;$ToolsBin;$PkgBin;%PATH%"
  $broadcast = if ($AllowBroadcast -or $env:V25_ALLOW_BROADCAST -eq 'true') { 'set V25_ALLOW_BROADCAST=true' } else { 'set V25_ALLOW_BROADCAST=' }
  $r548Nile = "set SYNCNODE_R548_NILE=$($env:SYNCNODE_R548_NILE)"
  $r548Signer = "set SYNCNODE_SIGNER_BASE58=$($env:SYNCNODE_SIGNER_BASE58)"
  $ownerA = "set DEVICE_APPROVAL_OWNER=$($env:DEVICE_APPROVAL_OWNER)"
  $ownerA2 = "set R545_OWNER_BASE58=$($env:R545_OWNER_BASE58)"
  # Public WalletConnect Cloud projectId (32-hex); fail-closed in UI when unset.
  $wcProject = if ($env:SYNCNODE_WALLETCONNECT_PROJECT_ID) { "set SYNCNODE_WALLETCONNECT_PROJECT_ID=$($env:SYNCNODE_WALLETCONNECT_PROJECT_ID)" } else { 'set SYNCNODE_WALLETCONNECT_PROJECT_ID=' }
  @"
$pathLine
set V25_CONFIG=$V25Config
$broadcast
$r548Nile
$r548Signer
$ownerA
$ownerA2
$wcProject
cd /d $Pkg
"$Node" server\v25-main.mjs > "$V25Out" 2> "$V25Err"
"@ | Set-Content -Path $V25Bat -Encoding ASCII
  Start-Process -FilePath 'cmd.exe' -ArgumentList "/c `"$V25Bat`"" -WindowStyle Hidden | Out-Null
  $wcFlag = if ($env:SYNCNODE_WALLETCONNECT_PROJECT_ID) { 'WC=on' } else { 'WC=off' }
  Write-Host "V25_START_BAT $V25Bat (PATH includes tools\.bin; R5.48 Nile prepare armed; $wcFlag)"
}

function Start-AppiumWindows {
  $appiumJs = Join-Path $NodeDir 'node_modules\appium\index.js'
  if (-not (Test-Path $appiumJs)) {
    $npmAppium = Join-Path $env:APPDATA 'npm\node_modules\appium\index.js'
    if (Test-Path $npmAppium) { $appiumJs = $npmAppium }
  }
  if (-not (Test-Path $appiumJs)) {
    throw "Appium not found under $NodeDir\node_modules\appium. Install Appium 2.19+ with xcuitest driver."
  }
  @"
set PATH=$NodeDir;%PATH%
set APPIUM_HOME=%USERPROFILE%\.appium
"$Node" "$appiumJs" --address 127.0.0.1 --port 4723 --base-path / --log-timestamp --local-timezone > "$AppiumOut" 2> "$AppiumErr"
"@ | Set-Content -Path $AppiumBat -Encoding ASCII
  Start-Process -FilePath 'cmd.exe' -ArgumentList "/c `"$AppiumBat`"" -WindowStyle Hidden | Out-Null
  Write-Host "APPIUM_START_BAT $AppiumBat (Windows lab / USB tunnel only)"
}

function Wait-Ready([scriptblock]$Probe, [int]$Seconds = 40, [string]$Label = 'service') {
  for ($i = 0; $i -lt $Seconds; $i++) {
    Start-Sleep -Seconds 1
    if (& $Probe) {
      Write-Host "$Label OK t=$i"
      return $true
    }
  }
  Write-Host "$Label NOT_READY"
  return $false
}

# --- Status only ---
if ($StatusOnly) {
  $status = Get-StackStatus
  Write-StackReport $status
  if (-not ($status.relay.ready -and $status.v25.ready)) { exit 1 }
  exit 0
}

# --- Restart / start ---
$needStart = $Restart -or -not (Test-PortListen 8443) -or -not (Test-PortListen 8785)
if ($needStart) {
  Stop-StackProcesses -IncludeAppium:$WithAppium
  Start-Relay | Out-Null
  Start-V25
  if ($WithAppium) { Start-AppiumWindows }
} elseif ($WithAppium -and -not (Test-PortListen 4723)) {
  Start-AppiumWindows
} else {
  Write-Host 'Stack already listening; use -Restart to reload code.'
}

$relayOk = Wait-Ready { (Get-HttpsCode 'https://127.0.0.1:8443/pwa/') -eq '200' } 40 'RELAY'
$v25Ok = Wait-Ready { (Get-HttpsCode 'https://127.0.0.1:8785/api/status') -eq '200' } 45 'V25'
$appiumOk = $true
if ($WithAppium) {
  $appiumOk = Wait-Ready { (Get-HttpCode 'http://127.0.0.1:4723/status') -eq '200' } 40 'APPIUM'
}

$status = Get-StackStatus
$status.boot = [ordered]@{
  restart = [bool]$Restart
  withAppium = [bool]$WithAppium
  allowBroadcast = [bool]($AllowBroadcast -or $env:V25_ALLOW_BROADCAST -eq 'true')
  relayOk = $relayOk
  v25Ok = $v25Ok
  appiumOk = $appiumOk
  note = 'Mac/wireless R5.37: Appium+host on Mac. Windows -WithAppium is lab/USB tunnel only.'
}
Write-StackReport $status

if (-not ($relayOk -and $v25Ok -and $appiumOk)) {
  if (-not $relayOk) {
    Write-Host '--- relay err ---'
    Get-Content $RelayErr -Tail 40 -ErrorAction SilentlyContinue
  }
  if (-not $v25Ok) {
    Write-Host '--- v25 err ---'
    Get-Content $V25Err -Tail 40 -ErrorAction SilentlyContinue
  }
  if ($WithAppium -and -not $appiumOk) {
    Write-Host '--- appium err ---'
    Get-Content $AppiumErr -Tail 40 -ErrorAction SilentlyContinue
  }
  exit 1
}
exit 0

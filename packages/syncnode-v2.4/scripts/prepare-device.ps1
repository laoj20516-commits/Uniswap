param([Parameter(Mandatory=$true)][string]$Serial,[string]$Sdk=(Join-Path $PSScriptRoot '../.toolchain/sdk'))
$ErrorActionPreference='Stop'
$adb=Join-Path $Sdk 'platform-tools/adb.exe'
$apk=Join-Path $PSScriptRoot '../artifacts/syncnode-v2.4-debug.apk'
if (!(Test-Path -LiteralPath $apk)) { throw 'Build the SyncNode debug APK first' }
function Invoke-Device([string[]]$Arguments) {
 $output=& $adb -s $Serial @Arguments 2>&1
 if ($LASTEXITCODE -ne 0) { throw ($output -join "`n") }
 return ($output -join "`n").Trim()
}
if ((Invoke-Device -Arguments @('get-state')) -ne 'device') { throw 'The selected device must be connected and authorized' }
$fingerprint=Invoke-Device -Arguments @('shell','getprop','ro.build.fingerprint')
$sdkLevel=Invoke-Device -Arguments @('shell','getprop','ro.build.version.sdk')
if ([int]$sdkLevel -lt 28) { throw 'Android API 28 or newer is required' }
$signature=& (Join-Path $Sdk 'build-tools/35.0.0/apksigner.bat') verify --verbose --print-certs $apk 2>&1
if ($LASTEXITCODE -ne 0) { throw 'APK signature check failed' }
Invoke-Device -Arguments @('install','-r',$apk) | Write-Host
Invoke-Device -Arguments @('shell','am','start','-W','-n','com.syncnode.test/.MainActivity') | Write-Host
$packageDump=Invoke-Device -Arguments @('shell','dumpsys','package','com.syncnode.test')
if ($packageDump -notmatch 'versionName=2\.4\b') { throw 'Installed SyncNode version mismatch' }
$reports=Join-Path $PSScriptRoot '../reports'
New-Item -ItemType Directory -Force -Path $reports | Out-Null
@{ timestamp=(Get-Date).ToUniversalTime().ToString('o');serial=$Serial;fingerprint=$fingerprint;sdk=[int]$sdkLevel;apkSha256=(Get-FileHash -LiteralPath $apk -Algorithm SHA256).Hash;packageId='com.syncnode.test';versionName='2.4';installation='passed';httpsPairing='pending user confirmation';deviceAcceptance='pending' } | ConvertTo-Json | Set-Content -Encoding utf8 (Join-Path $reports 'device-preparation.json')
$packageDump | Set-Content -Encoding utf8 (Join-Path $reports 'installed-syncnode-package.txt')
Write-Host 'App installed and opened. Confirm pairing in the App, start its session, then dispatch DEVICE_INFO from the manager.'

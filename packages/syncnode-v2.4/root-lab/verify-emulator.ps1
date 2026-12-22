param([Parameter(Mandatory=$true)][ValidatePattern('^emulator-[0-9]+$')][string]$Serial,[string]$Adb='adb')
$ErrorActionPreference='Stop'
function Read-Adb([string[]]$Arguments) { $value = & $Adb -s $Serial @Arguments; if ($LASTEXITCODE -ne 0) { throw 'ADB failed' }; return ($value -join "
").Trim() }
$qemu=Read-Adb -Arguments @('shell','getprop','ro.kernel.qemu')
$avdName=Read-Adb -Arguments @('emu','avd','name')
if ($avdName -match '^SyncNode_App_') { throw 'Refusing to use the independent App acceptance AVD as Root Lab' }
$kind=Read-Adb -Arguments @('shell','getprop','ro.build.type')
if ($qemu -ne '1' -or $kind -notin @('userdebug','eng')) { throw 'Refusing: requires an emulator with userdebug/eng build' }
$fingerprint=Read-Adb -Arguments @('shell','getprop','ro.build.fingerprint')
Read-Adb -Arguments @('root') | Write-Host
Read-Adb -Arguments @('wait-for-device') | Out-Null
$uid=Read-Adb -Arguments @('shell','id','-u')
$selinux=Read-Adb -Arguments @('shell','getenforce')
$report=@{ environment='independent-root-lab'; serial=$Serial; fingerprint=$fingerprint; buildType=$kind; uid=$uid; uidZero=($uid -eq '0'); selinux=$selinux; timestamp=(Get-Date).ToUniversalTime().ToString('o') }
$report | ConvertTo-Json | Set-Content -Encoding utf8 (Join-Path $PSScriptRoot 'root-lab-result.json')
if ($uid -ne '0') { throw 'Root Lab UID 0 verification failed' }

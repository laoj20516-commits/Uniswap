param([ValidateRange(5554,5682)][int]$Port=5580,[switch]$InstallImage,[switch]$Wait)
$ErrorActionPreference='Stop'
if ($Port % 2) { throw 'Emulator console port must be even' }
$root=Split-Path $PSScriptRoot -Parent
$sdk=Join-Path $root '.toolchain/sdk'
$manifest=Get-Content -Raw (Join-Path $root 'provenance/android-toolchain.json') | ConvertFrom-Json
$env:JAVA_HOME=Join-Path $root ('.toolchain/jdk/'+$manifest.jdkDirectory)
$env:ANDROID_HOME=$sdk
$env:ANDROID_SDK_ROOT=$sdk
$env:ANDROID_USER_HOME=Join-Path $root '.android-user'
$env:ANDROID_AVD_HOME=Join-Path $env:ANDROID_USER_HOME 'avd'
$adb=Join-Path $sdk 'platform-tools/adb.exe'
$serial="emulator-$Port"
$state=& $adb -s $serial get-state 2>$null
if ($LASTEXITCODE -eq 0 -and $state -eq 'device') {
 $name=& $adb -s $serial emu avd name
 if (($name -join "`n") -notmatch '^SyncNode_App_API35') { throw 'That port belongs to a different emulator' }
 Write-Host "$serial is already ready"
 return
}
$image='system-images;android-35;default;x86_64'
if ($InstallImage) {
 & (Join-Path $sdk 'cmdline-tools/17.0/bin/sdkmanager.bat') --sdk_root=$sdk $image
 if ($LASTEXITCODE -ne 0) { throw 'Emulator image installation failed' }
}
if (!(Test-Path -LiteralPath (Join-Path $sdk 'system-images/android-35/default/x86_64/package.xml'))) { throw 'Run again with -InstallImage after SDK setup' }
$emulator=Join-Path $sdk 'emulator/emulator.exe'
if (!(Test-Path -LiteralPath $emulator)) { throw 'Android SDK emulator package is required' }
$avd=Join-Path $env:ANDROID_AVD_HOME 'SyncNode_App_API35.avd'
New-Item -ItemType Directory -Force -Path $env:ANDROID_AVD_HOME | Out-Null
if (!(Test-Path -LiteralPath (Join-Path $avd 'config.ini'))) {
 'no' | & (Join-Path $sdk 'cmdline-tools/17.0/bin/avdmanager.bat') create avd --name SyncNode_App_API35 --package $image --device pixel_2 --path $avd
 if ($LASTEXITCODE -ne 0) { throw 'AVD creation failed' }
}
$existingPid=Join-Path $root '.toolchain/emulator.pid'
if (Test-Path -LiteralPath $existingPid) {
 $emulatorPid=[int](Get-Content -LiteralPath $existingPid)
 $existing=Get-Process -Id $emulatorPid -ErrorAction SilentlyContinue
 if ($existing -and $existing.Path -eq $emulator) { throw 'The package emulator is already starting; wait for boot instead of starting another' }
}
$process=Start-Process -FilePath $emulator -ArgumentList @('-avd','SyncNode_App_API35','-port',"$Port",'-no-window','-no-audio','-no-boot-anim','-no-snapshot','-gpu','swiftshader_indirect','-memory','2048') -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $root '.toolchain/emulator.log') -RedirectStandardError (Join-Path $root '.toolchain/emulator-error.log')
$process.Id | Set-Content -LiteralPath $existingPid
Write-Host "Started $serial (PID $($process.Id)); this is the App test AVD, not Root Lab"
if ($Wait) {
 $deadline=(Get-Date).AddMinutes(4)
 do {
  $boot=& $adb -s $serial shell getprop sys.boot_completed 2>$null
  if ($LASTEXITCODE -eq 0 -and $boot -eq '1') { Write-Host "$serial boot completed"; return }
  Start-Sleep -Seconds 3
 } while ((Get-Date) -lt $deadline)
 throw 'Emulator boot timed out; inspect .toolchain/emulator*.log'
}

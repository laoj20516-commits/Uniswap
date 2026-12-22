param([Parameter(Mandatory=$true)][string]$Jdk17,[Parameter(Mandatory=$true)][string]$Sdk,[switch]$RefreshVerification)
$ErrorActionPreference='Stop'
if (!(Test-Path -LiteralPath (Join-Path $Jdk17 'bin/javac.exe'))) { throw 'A full JDK 17 is required' }
if (!(Test-Path -LiteralPath (Join-Path $Sdk 'platforms/android-35/android.jar'))) { throw 'Install SDK platform 35 and build-tools 35.0.0 first' }
$env:JAVA_HOME=$Jdk17
$env:ANDROID_HOME=$Sdk
$env:ANDROID_SDK_ROOT=$Sdk
$env:GRADLE_USER_HOME=Join-Path $PSScriptRoot '../.toolchain/gradle-cache'
$env:ANDROID_USER_HOME=Join-Path $PSScriptRoot '../.android-user'
$env:ANDROID_SDK_HOME=$null
$env:PATH=(Join-Path $Jdk17 'bin')+';'+$env:PATH
# Windows AF_UNIX connections fail with some 8.3 TEMP paths; use an absolute long path.
$buildTemp=Join-Path (Split-Path $PSScriptRoot -Parent) '.toolchain/tmp'
New-Item -ItemType Directory -Force -Path $buildTemp | Out-Null
$env:TEMP=(Resolve-Path -LiteralPath $buildTemp).Path
$env:TMP=$env:TEMP
if (!(Test-Path -LiteralPath (Join-Path $Sdk 'build-tools/35.0.0/apksigner.bat'))) { throw 'Android build-tools 35.0.0 required' }
$javaVersion = & (Join-Path $Jdk17 'bin/javac.exe') -version 2>&1
if ("$javaVersion" -notmatch 'javac 17\.') { throw 'Select a full JDK version 17' }
Push-Location (Join-Path $PSScriptRoot '../mobile')
try {
 $buildArgs=@('--no-daemon','--console=plain','--stacktrace','--max-workers=2','assembleDebug','lintDebug','testDebugUnitTest')
 if ($RefreshVerification) { $buildArgs+=@('--write-verification-metadata','sha256','--write-locks') }
 & .\gradlew.bat @buildArgs
 if ($LASTEXITCODE -ne 0) { throw 'Android build failed' }
 $apk=Join-Path (Get-Location) 'app/build/outputs/apk/debug/app-debug.apk'
 $artifacts=Join-Path $PSScriptRoot '../artifacts'
 New-Item -ItemType Directory -Force -Path $artifacts | Out-Null
 $signature=& (Join-Path $Sdk 'build-tools/35.0.0/apksigner.bat') verify --verbose --print-certs $apk 2>&1
 if ($LASTEXITCODE -ne 0) { throw 'APK signature verification failed' }
 $signature | Set-Content -Encoding utf8 (Join-Path $artifacts 'apk-signature.txt')
 Copy-Item -LiteralPath $apk -Destination (Join-Path $artifacts 'syncnode-v2.4-debug.apk')
 @{ packageId='com.syncnode.test';versionName='2.4';build='debug';sha256=(Get-FileHash -LiteralPath $apk -Algorithm SHA256).Hash;builtAt=(Get-Date).ToUniversalTime().ToString('o');deviceAcceptance='pending';jdk="$javaVersion" } | ConvertTo-Json | Set-Content -Encoding utf8 (Join-Path $artifacts 'android-build.json')
} finally { Pop-Location }

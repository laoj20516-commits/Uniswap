param([switch]$InstallSdk,[string]$ExistingLicenseDirectory)
$ErrorActionPreference='Stop'
$packageRoot=Split-Path $PSScriptRoot -Parent
$manifest=Get-Content -Raw (Join-Path $packageRoot 'provenance/android-toolchain.json') | ConvertFrom-Json
$tools=Join-Path $packageRoot '.toolchain'
New-Item -ItemType Directory -Force -Path (Join-Path $tools 'downloads') | Out-Null
foreach ($item in $manifest.downloads) {
 $archive=Join-Path $tools ('downloads/'+$item.name)
 if (!(Test-Path -LiteralPath $archive)) {
  & curl.exe --fail --location --retry 3 --connect-timeout 30 --max-time 1800 --output ($archive+'.partial') $item.url
  if ($LASTEXITCODE -ne 0) { throw "Download failed: $($item.name)" }
  Move-Item -LiteralPath ($archive+'.partial') -Destination $archive
 }
 if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant() -ne $item.sha256) { throw "Checksum mismatch: $($item.name)" }
}
$jdk=Join-Path $tools ('jdk/'+$manifest.jdkDirectory)
if (!(Test-Path -LiteralPath (Join-Path $jdk 'bin/javac.exe'))) { Expand-Archive -LiteralPath (Join-Path $tools 'downloads/jdk.zip') -DestinationPath (Join-Path $tools 'jdk') }
$sdk=Join-Path $tools 'sdk'
$commandLine=Join-Path $sdk 'cmdline-tools/17.0'
if (!(Test-Path -LiteralPath (Join-Path $commandLine 'bin/sdkmanager.bat'))) {
 $staging=Join-Path $tools 'sdk-tools-unpacked'
 Expand-Archive -LiteralPath (Join-Path $tools 'downloads/cmdline-tools.zip') -DestinationPath $staging
 New-Item -ItemType Directory -Force -Path (Join-Path $sdk 'cmdline-tools') | Out-Null
 $unpacked=(Resolve-Path (Join-Path $staging 'cmdline-tools')).Path
 if (!$unpacked.StartsWith([IO.Path]::GetFullPath($tools)+[IO.Path]::DirectorySeparatorChar)) { throw 'Unexpected extraction path' }
 if (![IO.Path]::GetFullPath($commandLine).StartsWith([IO.Path]::GetFullPath($tools)+[IO.Path]::DirectorySeparatorChar)) { throw 'Unexpected installation path' }
 Move-Item -LiteralPath $unpacked -Destination $commandLine
}
if ($InstallSdk) {
 $env:JAVA_HOME=$jdk
 $env:ANDROID_USER_HOME=Join-Path $packageRoot '.android-user'
 if ($ExistingLicenseDirectory) {
  $license=Join-Path $ExistingLicenseDirectory 'android-sdk-license'
  if (!(Test-Path -LiteralPath $license)) { throw 'The supplied existing SDK license file is missing' }
  New-Item -ItemType Directory -Force -Path (Join-Path $sdk 'licenses') | Out-Null
  Copy-Item -LiteralPath $license -Destination (Join-Path $sdk 'licenses/android-sdk-license')
 }
 & (Join-Path $commandLine 'bin/sdkmanager.bat') --sdk_root=$sdk @($manifest.sdkPackages)
 if ($LASTEXITCODE -ne 0) { throw 'SDK installation failed' }
}
Write-Host "JDK17: $jdk"
Write-Host "SDK: $sdk"

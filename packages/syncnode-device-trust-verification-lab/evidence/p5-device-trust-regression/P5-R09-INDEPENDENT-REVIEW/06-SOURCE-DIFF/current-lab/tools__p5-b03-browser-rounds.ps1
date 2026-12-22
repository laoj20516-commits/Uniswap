param(
  [Parameter(Mandatory)][string]$OutDir,
  [Parameter(Mandatory)][string]$Stage,          # label, e.g. alone / concurrent / diag-stress
  [int]$Rounds = 20,
  [int]$Par = 1,                                  # parallel instances per round
  [string]$TestFile = 'test-v25/explicit-migration-browser.test.mjs',
  [int]$CpuBurners = 0                            # background CPU load workers during the stage (discovery only)
)
# No automatic retry: every run is recorded exactly once. A round is INVALID only when the host was suspended
# (wall clock differs from node's reported duration by > 60 s); invalid rounds are recorded and re-run as a NEW round index
# until $Rounds valid rounds exist (the invalid ones stay in the summary).
$ErrorActionPreference = 'Continue'
$root = 'd:\my-uniswap-interface-main\packages\syncnode-v2.4'
New-Item -ItemType Directory -Force $OutDir | Out-Null
$summary = Join-Path $OutDir "SUMMARY-$Stage.tsv"
if (-not (Test-Path $summary)) { "stage`tround`tinstance`tvalid`tpass`tfail`tcancelled`tERR_ABORTED`tECONNRESET`tduration_ms`twall_ms`tfreeMB_start" | Set-Content $summary -Encoding ascii }
$burners = @()
for ($i = 0; $i -lt $CpuBurners; $i++) {
  $burners += Start-Process -FilePath node -ArgumentList '-e', 'for(;;){Math.sqrt(Math.random())}' -WindowStyle Hidden -PassThru
}
try {
  $valid = 0; $round = 0
  while ($valid -lt $Rounds) {
    $round++
    $freeMB = [int]((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory / 1024)
    $sw = [Diagnostics.Stopwatch]::StartNew()
    $procs = @()
    for ($k = 1; $k -le $Par; $k++) {
      $log = Join-Path $OutDir ("{0}-{1:00}-{2}.log" -f $Stage, $round, $k)
      $err = $log + '.err'
      $p = Start-Process -FilePath node -ArgumentList '--test', $TestFile -WorkingDirectory $root -RedirectStandardOutput $log -RedirectStandardError $err -WindowStyle Hidden -PassThru
      $procs += [pscustomobject]@{Proc = $p; Log = $log; Err = $err; Idx = $k}
    }
    foreach ($x in $procs) { $x.Proc.WaitForExit() }
    $wall = $sw.ElapsedMilliseconds
    $rows = @(); $roundValid = $true; $maxDur = 0
    foreach ($x in $procs) {
      Get-Content $x.Err -ErrorAction SilentlyContinue | Add-Content $x.Log
      Remove-Item $x.Err -ErrorAction SilentlyContinue
      $text = Get-Content $x.Log -Raw
      $dur = 0; if ($text -match '(?m)^# duration_ms ([\d.]+)') { $dur = [double]$Matches[1] }
      $pass = 0; if ($text -match '(?m)^# pass (\d+)') { $pass = [int]$Matches[1] }
      $fail = 0; if ($text -match '(?m)^# fail (\d+)') { $fail = [int]$Matches[1] }
      $canc = 0; if ($text -match '(?m)^# cancelled (\d+)') { $canc = [int]$Matches[1] }
      $abort = ([regex]::Matches($text, 'ERR_ABORTED')).Count
      $reset = ([regex]::Matches($text, 'ECONNRESET')).Count
      if ($dur -gt $maxDur) { $maxDur = $dur }
      $rows += "$Stage`t$round`t$($x.Idx)`t@@V@@`t$pass`t$fail`t$canc`t$abort`t$reset`t$([int]$dur)`t$wall`t$freeMB"
    }
    if ([Math]::Abs($wall - $maxDur) -gt 60000 -or $wall -gt 900000) { $roundValid = $false }
    $flag = if ($roundValid) { 'True' } else { 'False' }
    $rows | % { $_.Replace('@@V@@', $flag) } | Add-Content $summary -Encoding ascii
    if ($roundValid) { $valid++ }
  }
  'DONE' | Add-Content $summary -Encoding ascii
} finally {
  foreach ($b in $burners) { try { Stop-Process -Id $b.Id -Force -ErrorAction SilentlyContinue } catch {} }
}

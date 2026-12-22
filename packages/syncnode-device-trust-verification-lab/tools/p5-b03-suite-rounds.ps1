param(
  [Parameter(Mandatory)][string]$OutDir,
  [Parameter(Mandatory)][string]$Stage,
  [Parameter(Mandatory)][string]$Cwd,
  [Parameter(Mandatory)][string[]]$Files,
  [int]$Rounds = 5,
  [int]$MaxExtra = 6,                 # additional rounds allowed to replace INVALID (host suspend) rounds
  [string]$ExtraArgs = ''             # e.g. --test-concurrency=1
)
# Every round is recorded exactly once; there is NO retry of failing tests. A round is INVALID only if wall time and
# node's reported duration disagree by > 60 s (host suspend / clock jump) or wall time > 15 min; invalid rounds stay in the
# summary and are replaced by a new round index.
$ErrorActionPreference = 'Continue'
New-Item -ItemType Directory -Force $OutDir | Out-Null
Set-Location $Cwd
$env:TEMP = 'C:\Users\Administrator\AppData\Local\Temp\syncnode-tests'; $env:TMP = $env:TEMP
New-Item -ItemType Directory -Force $env:TEMP | Out-Null
$summary = Join-Path $OutDir "SUMMARY-$Stage.tsv"
if (-not (Test-Path $summary)) { "stage`tround`tvalid`ttests`tpass`tfail`tcancelled`tECONNRESET`tERR_ABORTED`tduration_ms`twall_ms`tfailset_sha256_8`tfailed_tests" | Set-Content $summary -Encoding utf8 }
$valid = 0; $i = 0
while ($valid -lt $Rounds -and $i -lt ($Rounds + $MaxExtra)) {
  $i++
  $log = Join-Path $OutDir ("{0}-{1:00}.log" -f $Stage, $i)
  $sw = [Diagnostics.Stopwatch]::StartNew()
  $argList = @('--test', '--test-reporter=spec')
  if ($ExtraArgs) { $argList += ($ExtraArgs -split ' ') }
  $argList += $Files
  node @argList *> $log
  $sw.Stop()
  $t = Get-Content $log -Raw
  $g = { param($p) [regex]::Match($t, $p).Groups[1].Value }
  $dur = [double](& $g 'ℹ duration_ms ([\d.]+)')
  $ok = ([Math]::Abs($dur - $sw.ElapsedMilliseconds) -lt 60000) -and ($sw.ElapsedMilliseconds -lt 900000)
  $reset = ([regex]::Matches($t, 'ECONNRESET|EPIPE|ECONNREFUSED|socket hang up')).Count
  $abort = ([regex]::Matches($t, 'ERR_ABORTED')).Count
  # failing test names are listed once more under "failing tests:"
  $idx = $t.LastIndexOf('failing tests:')
  $names = @()
  if ($idx -ge 0) { $names = [regex]::Matches($t.Substring($idx), '(?m)^✖ (.+?) \(\d[\d.]*ms\)\r?$') | % { $_.Groups[1].Value.Trim() } | Sort-Object -Unique }
  $sha = [BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash([Text.Encoding]::UTF8.GetBytes(($names -join '|')))).Replace('-', '').ToLower().Substring(0, 8)
  "$Stage`t$i`t$ok`t$(& $g 'ℹ tests (\d+)')`t$(& $g 'ℹ pass (\d+)')`t$(& $g 'ℹ fail (\d+)')`t$(& $g 'ℹ cancelled (\d+)')`t$reset`t$abort`t$dur`t$($sw.ElapsedMilliseconds)`t$sha`t$($names -join ' || ')" | Add-Content $summary -Encoding utf8
  if ($ok) { $valid++ }
}
'DONE' | Add-Content $summary -Encoding utf8

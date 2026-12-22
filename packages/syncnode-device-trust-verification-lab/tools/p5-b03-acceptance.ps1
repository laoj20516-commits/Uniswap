# P5 Batch03 acceptance orchestrator (BS01-BS12 execution part). Sequential on purpose: no stage may load another.
# No retries; every result is kept. Run from anywhere.
$ErrorActionPreference = 'Continue'
$lab = 'd:\my-uniswap-interface-main\packages\syncnode-device-trust-verification-lab'
$v2 = 'd:\my-uniswap-interface-main\packages\syncnode-v2.4'
$out = "$lab\evidence\p5-device-trust-regression\batch03\acceptance"
New-Item -ItemType Directory -Force $out | Out-Null
$suite = "$lab\tools\p5-b03-suite-rounds.ps1"
$browser = "$lab\tools\p5-b03-browser-rounds.ps1"
$stamp = { (Get-Date).ToString('s') }
function Mark($m) { "$(& $stamp) $m" | Add-Content "$out\PROGRESS.txt" -Encoding utf8 }

# BS01 + BS02 (lab guard test p17)
Mark 'BS01-BS02 start'
Set-Location $lab
node --test --test-reporter=spec test/p17-batch03-test-infra-guards.test.mjs *> "$out\BS01-BS02-p17.log"

# BS03: 100 rounds, deterministic-time regression of the verifyBinding test (single process per round, no retry)
Mark 'BS03 start'
Set-Location $v2
"round`texit`tpass`tfail" | Set-Content "$out\SUMMARY-BS03.tsv" -Encoding ascii
for ($i = 1; $i -le 100; $i++) {
  $t = node --test --test-name-pattern='verifyBinding only accepts' test-v25/device-binding-http.test.mjs 2>&1 | Out-String
  $p = [regex]::Match($t, '(?m)^# pass (\d+)').Groups[1].Value; $f = [regex]::Match($t, '(?m)^# fail (\d+)').Groups[1].Value
  "$i`t$LASTEXITCODE`t$p`t$f" | Add-Content "$out\SUMMARY-BS03.tsv" -Encoding ascii
  if ($f -ne '0') { $t | Set-Content "$out\BS03-failed-round-$i.log" -Encoding utf8 }
}
'DONE' | Add-Content "$out\SUMMARY-BS03.tsv" -Encoding ascii

# BS04: browser alone x20 (ORIGINAL test file), BS05: browser concurrent x20 (3 simultaneous instances per round)
Mark 'BS04 start'
& $browser -OutDir "$out\BS04" -Stage BS04-browser-alone -Rounds 20 -Par 1
Mark 'BS05 start'
& $browser -OutDir "$out\BS05" -Stage BS05-browser-concurrent -Rounds 20 -Par 3

# BS06: lab default parallel x10 ; BS07: lab serial x5
$labFiles = ((node -e "console.log(require('$($lab.Replace('\','/'))/package.json').scripts.test)") -split ' ') | ? { $_ -like 'test/*.mjs' }
Mark 'BS06 start'
& $suite -OutDir "$out\BS06" -Stage BS06-lab-parallel -Cwd $lab -Files $labFiles -Rounds 10 -MaxExtra 3
Mark 'BS07 start'
& $suite -OutDir "$out\BS07" -Stage BS07-lab-serial -Cwd $lab -Files $labFiles -Rounds 5 -MaxExtra 3 -ExtraArgs '--test-concurrency=1'

# BS08 / BS09 / BS10 (== ST02 / ST03 / ST04 re-acceptance)
Mark 'BS08 start'
& $suite -OutDir "$out\BS08" -Stage BS08-r535-single -Cwd $v2 -Files @('test-v25/password-unlock-http-r535.test.mjs') -Rounds 10 -MaxExtra 5
Mark 'BS09 start'
& $suite -OutDir "$out\BS09" -Stage BS09-r535-concurrent -Cwd $v2 -Files @('test-v25/key-import-http.test.mjs', 'test-v25/password-unlock-http-r535.test.mjs', 'test-v25/r52-http.test.mjs', 'test-v25/v3-keystore-landing.test.mjs') -Rounds 20 -MaxExtra 10
Mark 'BS10 start'
& $suite -OutDir "$out\BS10" -Stage BS10-full -Cwd $v2 -Files @('test-v25/*.test.mjs') -Rounds 5 -MaxExtra 4
Mark 'ALL DONE'

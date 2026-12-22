$ErrorActionPreference = 'Continue'
$lab = 'd:\my-uniswap-interface-main\packages\syncnode-device-trust-verification-lab'
$out = "$lab\evidence\p5-device-trust-regression\batch03\acceptance"
$suite = "$lab\tools\p5-b03-suite-rounds.ps1"
function Mark($m) { "$((Get-Date).ToString('s')) $m" | Add-Content "$out\PROGRESS.txt" -Encoding utf8 }
Mark 'RERUN (after AT09 readiness fixes): BS01-BS02 start'
Set-Location $lab
node --test --test-reporter=spec test/p17-batch03-test-infra-guards.test.mjs *> "$out\BS01-BS02-p17.log"
$labFiles = ((node -e "console.log(require('$($lab.Replace('\','/'))/package.json').scripts.test)") -split ' ') | ? { $_ -like 'test/*.mjs' }
Mark 'RERUN BS06 start'
& $suite -OutDir "$out\BS06" -Stage BS06-lab-parallel -Cwd $lab -Files $labFiles -Rounds 10 -MaxExtra 3
Mark 'RERUN BS07 start'
& $suite -OutDir "$out\BS07" -Stage BS07-lab-serial -Cwd $lab -Files $labFiles -Rounds 5 -MaxExtra 3 -ExtraArgs '--test-concurrency=1'
Mark 'RERUN DONE'

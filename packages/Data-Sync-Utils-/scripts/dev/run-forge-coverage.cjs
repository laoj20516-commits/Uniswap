/**
 * Runs `forge coverage` and demotes Foundry's expected coverage accuracy
 * notice so Windows PowerShell does not surface it as NativeCommandError.
 */
const { spawnSync } = require('child_process');

const EXTRA_ARGS = process.argv.slice(2);

// Only deployable contracts count; Permit2Deployer/Forwarder are local-dev-only.
const COVERAGE_EXCLUDE_REGEX = '(test/|contracts/mocks/|script/|node_modules/|Permit2Deployer|Permit2Forwarder)';
const hasCoverageFilter = EXTRA_ARGS.some(
  (arg) => arg === '--no-match-coverage' || arg === '--match-coverage'
);
const COVERAGE_FILTER_ARGS = hasCoverageFilter
  ? []
  : ['--no-match-coverage', COVERAGE_EXCLUDE_REGEX];

const BENIGN_PATTERNS = [
  /optimizer settings and `viaIR` have been disabled/i,
  /If you encounter "stack too deep"/i,
  /consider using `--ir-minimum`/i,
];

function isBenignLine(line) {
  return BENIGN_PATTERNS.some((pattern) => pattern.test(line));
}

const result = spawnSync(
  'forge',
  ['coverage', '--threads', '1', '--report', 'summary', ...COVERAGE_FILTER_ARGS, ...EXTRA_ARGS],
  {
    encoding: 'utf8',
    // forge is a native .exe; a shell would split the coverage regex on `|`.
    shell: false,
    env: process.env,
    maxBuffer: 64 * 1024 * 1024,
  }
);

if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}

if (result.stdout) {
  process.stdout.write(result.stdout);
}

let sawBenign = false;
const stderr = result.stderr || '';
for (const line of stderr.split(/\r?\n/)) {
  if (!line) {
    continue;
  }
  if (isBenignLine(line)) {
    sawBenign = true;
    continue;
  }
  console.error(line);
}

if (sawBenign) {
  console.log(
    '[forge coverage] Foundry disables optimizer/viaIR for accurate coverage (expected).'
  );
}

process.exit(result.status == null ? 1 : result.status);

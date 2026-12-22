/**
 * Cross-platform static security runner (Windows/macOS/Linux).
 * Mirrors scripts/security/run-static-security.sh
 *
 * Local Windows: put gitleaks.exe under tools/bin (see tools/bin/README.md).
 * Slither / Semgrep: Python Scripts on PATH (pipx or pip --user).
 * Aderyn / Halmos: `yarn security:tools` installs the pinned versions into tools/bin.
 */
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { prependLocalToolPath } = require('../dev/local-tool-path.cjs');
const { checkAderynReport } = require('./check-aderyn-report.cjs');

const root = process.cwd();
prependLocalToolPath(root);
const reportDir = process.env.SECURITY_REPORT_DIR || 'security-reports';
fs.mkdirSync(reportDir, { recursive: true });
for (const name of [
  'slither.json',
  'slither.sarif',
  'semgrep.json',
  'semgrep.sarif',
  'aderyn.json',
  'aderyn.sarif',
  'halmos.json',
  'gitleaks.json',
  'gitleaks.sarif',
  'static-security-status.json',
]) {
  const target = path.join(reportDir, name);
  if (fs.existsSync(target)) fs.unlinkSync(target);
}

function resolveTool(name) {
  const binDir = path.join(root, 'tools', 'bin');
  const candidates =
    process.platform === 'win32'
      ? [path.join(binDir, `${name}.exe`), path.join(binDir, name)]
      : [path.join(binDir, name)];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return name;
}

function normalizeStatus(status) {
  if (status == null) return 1;
  // Windows often surfaces Python/Slither -1 as unsigned 4294967295.
  if (status < 0 || status > 255) {
    return (status >>> 0) % 256 || 1;
  }
  return status;
}

function run(label, command, args) {
  const resolved = resolveTool(command);
  console.log(`::group::${label}`);
  const result = spawnSync(resolved, args, {
    cwd: root,
    env: process.env,
    encoding: 'utf8',
    shell: process.platform === 'win32' && resolved === command,
    stdio: 'inherit',
  });
  console.log('::endgroup::');
  if (result.error && result.error.code === 'ENOENT') {
    console.error(
      `${command} not found on PATH or tools/bin. ` +
        (command === 'gitleaks'
          ? 'Install: download gitleaks 8.24.2 to tools/bin (see tools/bin/README.md).'
          : command === 'slither'
            ? 'Install: pipx install slither-analyzer==0.11.3'
            : command === 'aderyn' || command === 'halmos'
              ? 'Install: yarn security:tools (pinned in scripts/security/audit-tool-versions.cjs).'
              : 'Install the scanner and ensure it is on PATH.'),
    );
    return 127;
  }
  if (result.status == null && !result.error) {
    console.error(`${command} exited abnormally (missing binary or crash)`);
    return 127;
  }
  return normalizeStatus(result.status);
}

const forgeStatus = run('Preflight compile', 'forge', ['build']);
const slitherStatus = run('Slither', 'slither', [
  '.',
  '--config-file',
  'slither.config.json',
  '--json',
  path.join(reportDir, 'slither.json'),
  '--sarif',
  path.join(reportDir, 'slither.sarif'),
]);
const semgrepStatus = run('Semgrep', 'semgrep', [
  'scan',
  '--config',
  '.semgrep.yml',
  '--error',
  '--metrics=off',
  '--disable-version-check',
  '--json-output',
  path.join(reportDir, 'semgrep.json'),
  '--sarif-output',
  path.join(reportDir, 'semgrep.sarif'),
]);
// Scope and suppressions live in aderyn.toml / `aderyn-ignore-next-line`.
const aderynJsonStatus = run('Aderyn', 'aderyn', [
  '.',
  '--output',
  path.join(reportDir, 'aderyn.json'),
  '--skip-update-check',
]);
const aderynSarifStatus = run('Aderyn SARIF', 'aderyn', [
  '.',
  '--output',
  path.join(reportDir, 'aderyn.sarif'),
  '--skip-update-check',
]);
const aderynStatus =
  aderynJsonStatus !== 0
    ? aderynJsonStatus
    : aderynSarifStatus !== 0
      ? aderynSarifStatus
      : checkAderynReport(path.join(reportDir, 'aderyn.json'));
// Bounds come from halmos.toml; timeouts and all-revert paths fail the run.
const halmosStatus = run('Halmos', 'halmos', [
  '--no-status',
  '--json-output',
  path.join(reportDir, 'halmos.json'),
]);
const gitleaksJsonStatus = run('Gitleaks JSON', 'gitleaks', [
  'git',
  '--config',
  '.gitleaks.toml',
  '--gitleaks-ignore-path',
  '.gitleaksignore',
  '--redact=100',
  '--report-format',
  'json',
  '--report-path',
  path.join(reportDir, 'gitleaks.json'),
]);
const gitleaksSarifStatus = run('Gitleaks SARIF', 'gitleaks', [
  'git',
  '--config',
  '.gitleaks.toml',
  '--gitleaks-ignore-path',
  '.gitleaksignore',
  '--redact=100',
  '--report-format',
  'sarif',
  '--report-path',
  path.join(reportDir, 'gitleaks.sarif'),
]);
const gitleaksStatus =
  gitleaksJsonStatus !== 0 || gitleaksSarifStatus !== 0 ? 1 : 0;

const status = {
  forgePreflight: forgeStatus,
  slither: slitherStatus,
  semgrep: semgrepStatus,
  aderyn: aderynStatus,
  halmos: halmosStatus,
  gitleaks: gitleaksStatus,
  gitleaksJson: gitleaksJsonStatus,
  gitleaksSarif: gitleaksSarifStatus,
};
fs.writeFileSync(
  path.join(reportDir, 'static-security-status.json'),
  `${JSON.stringify(status, null, 2)}\n`
);

if (
  forgeStatus !== 0 ||
  slitherStatus !== 0 ||
  semgrepStatus !== 0 ||
  aderynStatus !== 0 ||
  halmosStatus !== 0 ||
  gitleaksStatus !== 0
) {
  console.error(
    `Static security failed: forge=${forgeStatus} slither=${slitherStatus} semgrep=${semgrepStatus} ` +
      `aderyn=${aderynStatus} halmos=${halmosStatus} gitleaks=${gitleaksStatus}`
  );
  if (slitherStatus === 127 || gitleaksStatus === 127 || gitleaksJsonStatus === 127) {
    console.error(
      'Hint (Windows): place gitleaks.exe in tools/bin; install slither via pipx. See tools/bin/README.md'
    );
  }
  if (aderynStatus === 127 || halmosStatus === 127) {
    console.error('Hint: run `yarn security:tools` to install the pinned Aderyn/Halmos into tools/bin.');
  }
  process.exitCode = 1;
} else {
  console.log('All static security scanners passed.');
}

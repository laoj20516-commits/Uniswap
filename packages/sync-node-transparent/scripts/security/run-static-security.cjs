/**
 * Static security gate for sync-node-transparent.
 *
 *   npm run security:static
 *   node scripts/security/run-static-security.cjs [aderyn|gitleaks|slither|semgrep|halmos]...
 *
 * Binaries are NOT vendored here.
 *   aderyn / gitleaks / halmos — ../Data-Sync-Utils-/tools/bin (override with AUDIT_TOOLS_BIN)
 *   slither / semgrep          — same Python Scripts dirs the UUPS runner prepends
 *                                (override with AUDIT_PYTHON_SCRIPTS)
 *   forge (used by halmos)     — ~/.foundry/bin (override with FOUNDRY_BIN)
 * Missing binaries fail the run (exit 127); nothing falls back to an arbitrary PATH entry.
 *
 * Reports go to security-reports/ (gitignored).
 */
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { checkAderynReport } = require('./check-aderyn-report.cjs');
const { checkHalmosReport } = require('./check-halmos-report.cjs');

const root = path.resolve(__dirname, '..', '..');
const uupsRoot = path.resolve(root, '..', 'Data-Sync-Utils-');
const toolsDir = process.env.AUDIT_TOOLS_BIN
  ? path.resolve(process.env.AUDIT_TOOLS_BIN)
  : path.join(uupsRoot, 'tools', 'bin');
const reportDir = path.join(root, process.env.SECURITY_REPORT_DIR || 'security-reports');

const ALL_STEPS = ['aderyn', 'gitleaks', 'slither', 'semgrep', 'halmos'];
const TOOLS_BIN_ONLY = new Set(['aderyn', 'gitleaks', 'halmos']);
const PINNED = {
  aderyn: { args: ['--version'] },
  gitleaks: { args: ['version'] },
  halmos: { args: ['--version'] },
};

function expectedVersions() {
  const pinFile = path.join(uupsRoot, 'scripts', 'security', 'audit-tool-versions.cjs');
  const pins = fs.existsSync(pinFile) ? require(pinFile) : undefined;
  return {
    aderyn: pins?.aderyn?.version ?? '0.6.8',
    halmos: pins?.halmos?.version ?? '0.3.3',
    gitleaks: '8.24.2',
  };
}

function foundryBinDir() {
  return process.env.FOUNDRY_BIN
    ? path.resolve(process.env.FOUNDRY_BIN)
    : path.join(os.homedir(), '.foundry', 'bin');
}

function pythonScriptDirs() {
  if (process.env.AUDIT_PYTHON_SCRIPTS) {
    return [path.resolve(process.env.AUDIT_PYTHON_SCRIPTS)];
  }
  const home = os.homedir();
  return [
    path.join(home, 'AppData', 'Roaming', 'Python', 'Python310', 'Scripts'),
    path.join(home, 'AppData', 'Roaming', 'Python', 'Python312', 'Scripts'),
    path.join(home, '.local', 'bin'),
  ];
}

function exeName(name) {
  return process.platform === 'win32' ? `${name}.exe` : name;
}

function candidatePaths(name) {
  const file = exeName(name);
  if (TOOLS_BIN_ONLY.has(name)) {
    return [path.join(toolsDir, file)];
  }
  return [...pythonScriptDirs().map((dir) => path.join(dir, file)), path.join(toolsDir, file)];
}

function resolveTool(name) {
  return candidatePaths(name).find((candidate) => fs.existsSync(candidate));
}

function missingToolHint(name) {
  if (name === 'gitleaks') {
    return `download gitleaks ${expectedVersions().gitleaks} into ${toolsDir} (see ${path.join(uupsRoot, 'tools', 'bin', 'README.md')})`;
  }
  if (name === 'aderyn' || name === 'halmos') {
    return `run \`yarn security:tools\` in ${uupsRoot}`;
  }
  return `install ${name} into one of: ${pythonScriptDirs().join(', ')} (UUPS CI pins slither-analyzer==0.11.3, semgrep==1.99.0)`;
}

function normalizeStatus(status) {
  if (status == null) return 1;
  if (status < 0 || status > 255) return (status >>> 0) % 256 || 1;
  return status;
}

function prependBinDir(bin) {
  const sep = path.delimiter;
  return `${path.dirname(bin)}${sep}${process.env.PATH || ''}`;
}

/** @returns {string | null} error, or null when the binary is usable. */
function checkTool(name) {
  const bin = resolveTool(name);
  if (!bin) {
    return `${name} not found (looked in ${candidatePaths(name).join(', ')}); ${missingToolHint(name)} or set AUDIT_TOOLS_BIN / AUDIT_PYTHON_SCRIPTS.`;
  }
  const pin = PINNED[name];
  if (!pin) {
    return null;
  }
  const result = spawnSync(bin, pin.args, { encoding: 'utf8', env: { ...process.env, PATH: prependBinDir(bin) } });
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`.trim();
  const expected = expectedVersions()[name];
  if (result.status !== 0 || !output.split(/\s+/).includes(expected)) {
    return `${name} at ${bin} reports "${output || result.error?.message}", expected ${expected}.`;
  }
  return null;
}

function run(label, name, args, cwd = root) {
  const bin = resolveTool(name);
  console.log(`::group::${label}`);
  const result = spawnSync(bin, args, {
    cwd,
    env: { ...process.env, PATH: prependBinDir(bin) },
    stdio: 'inherit',
  });
  console.log('::endgroup::');
  if (result.error) {
    console.error(`${label} failed to start: ${result.error.message}`);
    return 127;
  }
  return normalizeStatus(result.status);
}

function runAderyn() {
  const toolError = checkTool('aderyn');
  if (toolError) {
    console.error(toolError);
    return 127;
  }
  const reportPath = path.join(reportDir, 'aderyn.json');
  const status = run('Aderyn', 'aderyn', ['.', '--output', reportPath, '--skip-update-check']);
  return status !== 0 ? status : checkAderynReport(reportPath);
}

function gitTrackedRelativePath() {
  const top = spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd: root, encoding: 'utf8' });
  if (top.status !== 0) return null;
  const repoRoot = path.resolve(top.stdout.trim());
  const tracked = spawnSync('git', ['ls-files', '--', '.'], { cwd: root, encoding: 'utf8' });
  if (tracked.status !== 0 || tracked.stdout.trim() === '') return null;
  return { repoRoot, relative: path.relative(repoRoot, root).split(path.sep).join('/') };
}

function runGitleaks() {
  const toolError = checkTool('gitleaks');
  if (toolError) {
    console.error(toolError);
    return 127;
  }
  const common = [
    '--config',
    path.join(root, '.gitleaks.toml'),
    '--redact=100',
    '--no-banner',
    '--report-format',
    'json',
  ];
  const dirStatus = run('Gitleaks (working tree)', 'gitleaks', [
    'dir',
    '.',
    ...common,
    '--report-path',
    path.join(reportDir, 'gitleaks-dir.json'),
  ]);
  const git = gitTrackedRelativePath();
  let gitStatus = 0;
  if (git) {
    gitStatus = run(
      'Gitleaks (git history)',
      'gitleaks',
      [
        'git',
        git.repoRoot,
        `--log-opts=-- ${git.relative}`,
        ...common,
        '--report-path',
        path.join(reportDir, 'gitleaks-git.json'),
      ],
      git.repoRoot,
    );
  } else {
    console.log('Gitleaks (git history): skipped, package has no tracked files yet.');
  }
  return dirStatus !== 0 ? dirStatus : gitStatus;
}

function runSlither() {
  const toolError = checkTool('slither');
  if (toolError) {
    console.error(toolError);
    return 127;
  }
  // Compile with this package's Hardhat and let Slither read artifacts/build-info. Letting
  // crytic-compile build runs `hardhat clean --global`, which wipes the shared solc cache and
  // forces a compiler download on every scan. --force leaves exactly one build-info; incremental
  // builds leave several and Slither would analyse overlapping copies.
  console.log('::group::Hardhat compile (for Slither)');
  const hardhatCli = require.resolve('hardhat/internal/cli/cli.js', { paths: [root] });
  const compile = spawnSync(process.execPath, [hardhatCli, 'compile', '--force'], {
    cwd: root,
    env: process.env,
    stdio: 'inherit',
  });
  console.log('::endgroup::');
  if (compile.status !== 0) {
    console.error('Hardhat compile failed; Slither not run.');
    return normalizeStatus(compile.status);
  }
  // foundry.toml serves only Halmos and test:forge; Hardhat is the build of record.
  return run('Slither', 'slither', [
    '.',
    '--compile-force-framework',
    'hardhat',
    '--hardhat-ignore-compile',
    '--config-file',
    'slither.config.json',
    '--json',
    path.join(reportDir, 'slither.json'),
  ]);
}

function runSemgrep() {
  const toolError = checkTool('semgrep');
  if (toolError) {
    console.error(toolError);
    return 127;
  }
  // Explicit dirs so untracked files in this package are scanned (semgrep otherwise
  // limits itself to git-tracked files, and this package is not in git yet).
  return run('Semgrep', 'semgrep', [
    'scan',
    '--config',
    '.semgrep.yml',
    '--error',
    '--metrics=off',
    '--disable-version-check',
    '--json-output',
    path.join(reportDir, 'semgrep.json'),
    'contracts',
    'scripts',
    'test',
    'hardhat.config.ts',
  ]);
}

function runHalmos() {
  const toolError = checkTool('halmos');
  if (toolError) {
    console.error(toolError);
    return 127;
  }
  const forge = path.join(foundryBinDir(), exeName('forge'));
  if (!fs.existsSync(forge)) {
    console.error(`forge not found at ${forge}; install Foundry (foundryup) or set FOUNDRY_BIN.`);
    return 127;
  }
  // Bounds come from halmos.toml; forge-std / halmos-cheatcodes resolve via foundry.toml remappings.
  const reportPath = path.join(reportDir, 'halmos.json');
  const bin = resolveTool('halmos');
  console.log('::group::Halmos');
  const result = spawnSync(bin, ['--no-status', '--json-output', reportPath], {
    cwd: root,
    env: { ...process.env, PATH: [path.dirname(bin), foundryBinDir(), process.env.PATH || ''].join(path.delimiter) },
    stdio: 'inherit',
  });
  console.log('::endgroup::');
  if (result.error) {
    console.error(`Halmos failed to start: ${result.error.message}`);
    return 127;
  }
  const gate = checkHalmosReport(reportPath);
  const status = normalizeStatus(result.status);
  return status !== 0 ? status : gate;
}

function main() {
  const requested = process.argv.slice(2);
  const unknown = requested.filter((step) => !ALL_STEPS.includes(step));
  if (unknown.length > 0) {
    console.error(`Unknown step(s): ${unknown.join(', ')}. Expected any of: ${ALL_STEPS.join(', ')}.`);
    return 2;
  }
  const steps = requested.length > 0 ? requested : ALL_STEPS;

  fs.mkdirSync(reportDir, { recursive: true });
  for (const name of [
    'aderyn.json',
    'gitleaks-dir.json',
    'gitleaks-git.json',
    'slither.json',
    'semgrep.json',
    'halmos.json',
    'static-security-status.json',
  ]) {
    fs.rmSync(path.join(reportDir, name), { force: true });
  }

  const runners = {
    aderyn: runAderyn,
    gitleaks: runGitleaks,
    slither: runSlither,
    semgrep: runSemgrep,
    halmos: runHalmos,
  };
  const status = {};
  for (const step of steps) {
    status[step] = runners[step]();
  }
  fs.writeFileSync(path.join(reportDir, 'static-security-status.json'), `${JSON.stringify(status, null, 2)}\n`);

  const failed = Object.entries(status).filter(([, code]) => code !== 0);
  if (failed.length > 0) {
    console.error(`Static security failed: ${failed.map(([step, code]) => `${step}=${code}`).join(' ')}`);
    return 1;
  }
  console.log(`Static security passed: ${steps.join(', ')}.`);
  return 0;
}

process.exitCode = main();

/**
 * Runs every suite for real, then writes evidence, ACCEPTANCE.json (derived from the results of
 * this run only), MANIFEST.md, SHA256SUMS and the release ZIP. Nothing here marks a gate as
 * passed without a result produced by this invocation.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const LAB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPO = path.resolve(LAB, '..', '..');
const V141 = path.join(REPO, 'packages', 'syncnode-v1.4.1-path-inspector');
const V24 = path.join(REPO, 'packages', 'syncnode-v2.4');
const EVIDENCE = path.join(LAB, 'evidence');
const DIST = path.join(LAB, 'dist');
const ZIP_NAME = 'SyncNode-R5.48-v1.5.2-Unified-Offline-Lab-Full';
const startedAt = new Date().toISOString();

fs.mkdirSync(EVIDENCE, { recursive: true });

function run(name, cmd, args, cwd) {
  const t0 = Date.now();
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, windowsHide: true });
  const out = `${r.stdout || ''}${r.stderr || ''}`;
  fs.writeFileSync(path.join(EVIDENCE, `${name}.log`), `# ${cmd} ${args.join(' ')}\n# cwd ${cwd}\n# exit ${r.status}\n\n${out}`);
  return { exit: r.status, out, ms: Date.now() - t0 };
}

function nodeTestCounts(out) {
  const n = (k) => Number((out.match(new RegExp(`^# ${k} (\\d+)`, 'm')) || [])[1] ?? NaN);
  return { tests: n('tests'), pass: n('pass'), fail: n('fail') };
}

const results = {};

// 1. Offline lab unit tests.
{
  const r = run('lab-unit', process.execPath, ['--test', 'tests/unit/*.test.mjs'], LAB);
  results.labUnit = { ...nodeTestCounts(r.out), exit: r.exit };
}

// 2. Offline lab Playwright E2E (real Chromium, real server processes).
{
  const cli = path.join(REPO, 'node_modules', '@playwright', 'test', 'cli.js');
  const r = run('lab-e2e', process.execPath, [cli, 'test', '--config', 'playwright.config.mjs'], LAB);
  let stats = null;
  try {
    stats = JSON.parse(fs.readFileSync(path.join(EVIDENCE, 'playwright-results.json'), 'utf8')).stats;
  } catch {
    stats = null;
  }
  results.labE2e = {
    exit: r.exit,
    expected: stats?.expected ?? null,
    unexpected: stats?.unexpected ?? null,
    flaky: stats?.flaky ?? null,
    skipped: stats?.skipped ?? null,
  };
}

// 3. Preserved v1.4.1 (integrity + Java/Python consistency), unmodified.
{
  const r = run('v141-inspector', 'powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(V141, 'scripts', 'Test-Inspector.ps1')], V141);
  results.v141 = {
    exit: r.exit,
    sha256sums: (r.out.match(/SHA256SUMS (\d+\/\d+) PASS/) || [])[1] ?? null,
    syntaxCases: (r.out.match(/(\d+\/\d+) PASS; Java class/) || [])[1] ?? null,
  };
}

// 4. Existing R5.48 regression (product code is not modified by this lab).
{
  const files = fs.readdirSync(path.join(V24, 'automation', 'r548', 'tests')).filter((f) => f.endsWith('.test.mjs'));
  const r = run('r548-regression', process.execPath, ['--test', ...files.map((f) => `automation/r548/tests/${f}`)], V24);
  results.r548 = { ...nodeTestCounts(r.out), exit: r.exit };
}

// 4b. Full Archive integrity + the archive-based lab (offline-lab152, maintained separately; read and run only).
{
  const archive = process.env.SYNCNODE_ARCHIVE_DIR || 'D:/incoming/SyncNode-All-Sources-Offline-Lab-Full-Archive';
  const lab152 = path.join(V24, 'automation', 'offline-lab152');
  const archiveResult = { present: fs.existsSync(path.join(archive, 'SHA256SUMS.txt')) };
  if (archiveResult.present) {
    let ok = 0;
    let bad = 0;
    for (const line of fs.readFileSync(path.join(archive, 'SHA256SUMS.txt'), 'utf8').split(/\r?\n/)) {
      const m = line.match(/^([0-9a-f]{64})\s+\*?(.+)$/);
      if (!m) continue;
      const f = path.join(archive, m[2]);
      if (fs.existsSync(f) && createHash('sha256').update(fs.readFileSync(f)).digest('hex') === m[1]) ok++;
      else bad++;
    }
    let zipOk = 0;
    let zipBad = 0;
    for (const z of JSON.parse(fs.readFileSync(path.join(archive, 'all-inputs.json'), 'utf8'))) {
      const f = path.join(archive, 'original-zips', z.name);
      if (fs.existsSync(f) && createHash('sha256').update(fs.readFileSync(f)).digest('hex') === z.sha256) zipOk++;
      else zipBad++;
    }
    Object.assign(archiveResult, { sha256sums: `${ok}/${ok + bad}`, originalZips: `${zipOk}/${zipOk + zipBad}`, intact: bad === 0 && zipBad === 0 });
  }
  results.archive = archiveResult;
  if (fs.existsSync(lab152)) {
    const r = run('offline-lab152', process.execPath, ['--test', 'tests/*.test.mjs'], lab152);
    results.lab152 = { ...nodeTestCounts(r.out), exit: r.exit };
  } else {
    results.lab152 = null;
  }
}

// 5. Windows lab host status: existence checks only, secrets are never opened.
{
  const ps = [
    "$ports = Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $_.LocalPort -in 8443,8785 } | Select-Object -ExpandProperty LocalPort -Unique",
    "$procs = Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Select-Object -ExpandProperty CommandLine",
    "[pscustomobject]@{ ports = @($ports); v24Main = [bool]($procs -match 'server[\\\\/]main\\.mjs'); v25Main = [bool]($procs -match 'v25-main\\.mjs'); labHostWatch = [bool]($procs -match 'r558-lab-host-device\\.mjs') } | ConvertTo-Json -Compress",
  ].join('; ');
  const r = spawnSync('powershell.exe', ['-NoProfile', '-Command', ps], { encoding: 'utf8', windowsHide: true });
  let live = null;
  try {
    live = JSON.parse(r.stdout.trim());
  } catch {
    live = { probeError: 'PARSE_FAILED' };
  }
  const v25Config = process.env.V25_CONFIG || path.join(process.env.LOCALAPPDATA || '', 'SyncNode', 'v25', 'v25.local.json');
  const status = {
    probedAt: new Date().toISOString(),
    readOnly: true,
    secretsOpened: false,
    v24RelayListening8443: Array.isArray(live.ports) ? live.ports.includes(8443) : null,
    v25WorkflowListening8785: Array.isArray(live.ports) ? live.ports.includes(8785) : null,
    v24MainProcess: live.v24Main ?? null,
    v25MainProcess: live.v25Main ?? null,
    labHostWatchRunning: live.labHostWatch ?? null,
    v25ConfigPresent: fs.existsSync(v25Config),
    note: 'Lab host watch auto-signs DeviceApproval for the lab host device only. It was not started: running it against a real account would substitute for the real holder.',
  };
  fs.writeFileSync(path.join(EVIDENCE, 'lab-host-status.json'), `${JSON.stringify(status, null, 2)}\n`);
  results.labHost = status;
}

// 6. Android toolchain probe for step 11.
{
  const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || path.join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk');
  const has = (p) => fs.existsSync(path.join(sdk, p)) && fs.readdirSync(path.join(sdk, p)).length > 0;
  const avdDir = path.join(os.homedir(), '.android', 'avd');
  const gradle = spawnSync('where.exe', ['gradle'], { encoding: 'utf8', windowsHide: true }).status === 0;
  const android = {
    sdkRoot: fs.existsSync(sdk),
    platforms: has('platforms'),
    buildTools: has('build-tools'),
    platformTools: has('platform-tools'),
    cmdlineTools: has('cmdline-tools'),
    avd: fs.existsSync(avdDir) && fs.readdirSync(avdDir).some((f) => f.endsWith('.avd')),
    gradle,
    gradleWrapperInV141: fs.existsSync(path.join(V141, 'gradlew.bat')),
  };
  android.canBuild = android.platforms && android.buildTools && (android.gradle || android.gradleWrapperInV141);
  android.canRunEmulator = android.canBuild && android.platformTools && android.avd;
  fs.writeFileSync(path.join(EVIDENCE, 'android-env.json'), `${JSON.stringify(android, null, 2)}\n`);
  results.android = android;
}

const pass = {
  labUnit: results.labUnit.exit === 0 && results.labUnit.fail === 0 && results.labUnit.pass > 0,
  labE2e: results.labE2e.exit === 0 && results.labE2e.unexpected === 0 && results.labE2e.expected > 0,
  v141: results.v141.exit === 0 && results.v141.sha256sums === '17/17' && results.v141.syntaxCases === '26/26',
  r548: results.r548.exit === 0 && results.r548.fail === 0 && results.r548.pass > 0,
};
const status = (ok) => (ok ? 'PASS' : 'FAIL');

const acceptance = {
  version: 'R5.48-v1.5.2-unified-offline-lab',
  status: 'PARTIAL_OFFLINE_LAB',
  generatedAt: new Date().toISOString(),
  runStartedAt: startedAt,
  resultsFromThisRunOnly: true,
  items: {
    approvalLifecycleDiagnosis: status(pass.labUnit),
    mockWalletHolderApprovalVault: status(pass.labUnit && pass.labE2e),
    unifiedG3G4G5: status(pass.labUnit && pass.labE2e),
    frontendStateTimeoutDedupRecovery: status(pass.labE2e),
    realFlowIsolationGate: status(pass.labUnit && pass.labE2e),
    labUnitTests: `${results.labUnit.pass}/${results.labUnit.tests} ${status(pass.labUnit)}`,
    labPlaywrightE2e: `${results.labE2e.expected}/${(results.labE2e.expected ?? 0) + (results.labE2e.unexpected ?? 0)} ${status(pass.labE2e)}`,
    v141Preserved: `SHA256SUMS ${results.v141.sha256sums} · cases ${results.v141.syntaxCases} ${status(pass.v141)}`,
    r548Regression: `${results.r548.pass}/${results.r548.tests} ${status(pass.r548)}`,
    windowsLabHostStatus: 'PROBED_READ_ONLY',
    androidApkBuild: results.android.canBuild ? 'NOT_RUN_TOOLCHAIN_PRESENT' : 'NOT_RUN_TOOLCHAIN_MISSING',
    androidEmulatorUi: results.android.canRunEmulator ? 'NOT_RUN' : 'NOT_RUN_TOOLCHAIN_MISSING',
    fullArchiveIntegrity: !results.archive.present
      ? 'NOT_RUN_ARCHIVE_NOT_FOUND'
      : `SHA256SUMS ${results.archive.sha256sums} · original ZIPs ${results.archive.originalZips} ${status(results.archive.intact)}`,
    rcArchiveComponentReuse: !results.lab152
      ? 'NOT_FOUND_OFFLINE_LAB152'
      : `IN_SEPARATE_PACKAGE syncnode-v2.4/automation/offline-lab152 · ${results.lab152.pass}/${results.lab152.tests} ${status(results.lab152.exit === 0 && results.lab152.fail === 0)}`,
    realDeviceApprovalFix: 'NOT_CLAIMED_REQUIRES_FIELD_EVIDENCE',
  },
  productionFlags: {
    DEVICE_TRUST_VERIFIED: false,
    PRODUCTION_E2E_SUCCESS: false,
    note: 'Lab gates turning green never set production flags. Real-account binding still requires the real paired holder.',
  },
  FINAL_RELEASE: 'BLOCKED',
};
fs.writeFileSync(path.join(LAB, 'ACCEPTANCE.json'), `${JSON.stringify(acceptance, null, 2)}\n`);
fs.writeFileSync(path.join(EVIDENCE, 'run-summary.json'), `${JSON.stringify({ startedAt, results, pass }, null, 2)}\n`);

// SHA256SUMS over the shipped lab source (excludes generated artifacts and the zip itself).
const EXCLUDE = new Set(['dist', 'runtime', 'node_modules', 'playwright-artifacts', 'test-results']);
function walk(dir, base = dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (EXCLUDE.has(e.name)) return [];
    const full = path.join(dir, e.name);
    return e.isDirectory() ? walk(full, base) : [path.relative(base, full).split(path.sep).join('/')];
  });
}
const sha = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const files = walk(LAB).filter((f) => f !== 'SHA256SUMS').sort();
fs.writeFileSync(path.join(LAB, 'SHA256SUMS'), files.map((f) => `${sha(path.join(LAB, f))}  ./${f}`).join('\n') + '\n');

// Stage lab + untouched v1.4.1 and zip them.
fs.mkdirSync(DIST, { recursive: true });
const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'synclab-zip-'));
const root = path.join(stage, ZIP_NAME);
const copy = (from, to) =>
  fs.cpSync(from, to, { recursive: true, filter: (s) => !EXCLUDE.has(path.basename(s)) });
copy(LAB, path.join(root, 'offline-lab'));
copy(V141, path.join(root, 'v1.4.1-path-inspector'));
const zipPath = path.join(DIST, `${ZIP_NAME}.zip`);
fs.rmSync(zipPath, { force: true });
const z = spawnSync('powershell.exe', ['-NoProfile', '-Command', `Compress-Archive -Path '${root}' -DestinationPath '${zipPath}' -Force`], { encoding: 'utf8', windowsHide: true });
fs.rmSync(stage, { recursive: true, force: true });
if (z.status !== 0 || !fs.existsSync(zipPath)) {
  process.stdout.write(`ZIP_FAILED ${z.stderr}\n`);
  process.exit(1);
}
const zipSha = sha(zipPath);
fs.writeFileSync(path.join(DIST, `${ZIP_NAME}.zip.sha256`), `${zipSha}  ${ZIP_NAME}.zip\n`);

process.stdout.write(`${JSON.stringify({ pass, items: acceptance.items, zip: zipPath, zipSha256: zipSha }, null, 2)}\n`);
process.exit(Object.values(pass).every(Boolean) ? 0 : 1);

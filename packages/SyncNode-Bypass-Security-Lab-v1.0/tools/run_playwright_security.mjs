#!/usr/bin/env node
/** P07 runner: install Chromium (if needed) + execute browser security regression. */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const web = join(root, 'web');
const evidenceDir = join(root, 'evidence', 'f01-archive');
const browsersPath =
  process.env.PLAYWRIGHT_BROWSERS_PATH ||
  join('C:\\SyncNode-Bypass-Lab-backup', 'pw-browsers');

mkdirSync(browsersPath, { recursive: true });
mkdirSync(evidenceDir, { recursive: true });

function run(cmd, args, opts = {}) {
  const useShell = process.platform === 'win32' && /\.cmd$/i.test(cmd);
  return spawnSync(cmd, args, {
    encoding: 'utf8',
    shell: useShell,
    maxBuffer: 32 * 1024 * 1024,
    env: { ...process.env, PLAYWRIGHT_BROWSERS_PATH: browsersPath },
    ...opts,
  });
}

const pkg = JSON.parse(readFileSync(join(web, 'package.json'), 'utf8'));
const want = (pkg.devDependencies && pkg.devDependencies.playwright) || '1.66.0';
console.log('P07 playwright', want, 'browsersPath', browsersPath);

if (!existsSync(join(web, 'node_modules', 'playwright'))) {
  console.log('npm install playwright in web/');
  const inst = run(
    process.platform === 'win32' ? 'npm.cmd' : 'npm',
    ['install', '--no-save', '--no-package-lock', `playwright@${want}`],
    { cwd: web },
  );
  if (inst.status !== 0) {
    console.error(inst.stdout, inst.stderr);
    process.exit(1);
  }
}

console.log('install chromium only');
const instBr = run(
  process.platform === 'win32' ? 'npx.cmd' : 'npx',
  ['playwright', 'install', 'chromium'],
  { cwd: web },
);
if (instBr.status !== 0) {
  console.error(instBr.stdout, instBr.stderr);
  process.exit(1);
}

console.log('run security suite');
const suite = run(process.execPath, [join(web, 'playwright-security.mjs')], { cwd: web });
const out = (suite.stdout || '') + (suite.stderr || '');
console.log(out);
let parsed = null;
try {
  parsed = JSON.parse((suite.stdout || '').trim().split(/\n(?=\{)/).pop());
} catch {
  parsed = { ok: false, parseError: true, raw: out.slice(-2000) };
}

const report = {
  generatedAt: new Date().toISOString(),
  browsersPath,
  playwrightNpm: want,
  exitStatus: suite.status,
  suite: parsed,
};
writeFileSync(join(evidenceDir, 'playwright-security-report.json'), JSON.stringify(report, null, 2));

const manifestPath = join(root, 'UPSTREAM-MANIFEST.json');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const ok = suite.status === 0 && parsed && parsed.ok === true;
for (const c of manifest.components) {
  if (c.id !== 'playwright') continue;
  c.build = {
    attempted: true,
    ok,
    verdict: ok ? 'BROWSER_REGRESSION' : 'FAILED',
    detail: `playwright@${want} chromium security suite; passed=${parsed && parsed.passed}/${parsed && parsed.total}; browsersPath=${browsersPath}`,
  };
  c.statuses.BUILD_VERIFIED = ok;
  c.statuses.INTEGRATION_VERIFIED = ok;
  c.statuses.REGRESSION_VERIFIED = ok;
  c.integration = {
    status: ok ? 'BROWSER_SECURITY_REGRESSION' : 'FAILED',
    note: 'synthetic localhost fixture; denial paths asserted in Chromium; not real-wallet auth cracking',
  };
}
writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));

const f01Path = join(evidenceDir, 'f01-status.json');
const f01 = JSON.parse(readFileSync(f01Path, 'utf8'));
const verified = new Set(f01['F01-08_build_verified'] || []);
if (ok) verified.add('playwright');
f01['F01-08_build_verified'] = [...verified];
f01['F01-08_build_partial'] = (f01['F01-08_build_partial'] || []).filter((x) => x !== 'playwright');
f01['P07_playwright_security'] = ok ? 'PASS' : 'FAIL';
writeFileSync(f01Path, JSON.stringify(f01, null, 2));

console.log(JSON.stringify({ P07: ok ? 'PASS' : 'FAIL', browsersPath }, null, 2));
process.exit(ok ? 0 : 1);

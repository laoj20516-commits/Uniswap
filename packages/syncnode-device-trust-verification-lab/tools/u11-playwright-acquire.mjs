/**
 * U11 Playwright — reuse Bypass Lab upstream tree + pin npm 1.66.0.
 * Prefer existing browser caches (Bypass backup / ms-playwright). No Vue/PWA claim.
 */
import {createHash} from 'node:crypto';
import {execFileSync, spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {materializeOrReuse} from './lib/portable-tree.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const trees = path.join(root, 'upstream', 'trees');
const packDir = path.join(root, 'upstream', 'npm-pack');
const evidenceDir = path.join(root, 'evidence', 'u11-playwright');
const dest = path.join(trees, 'playwright');

const PIN = {
  id: 'U11',
  name: 'Playwright',
  layer: 'L09',
  officialSource: 'https://github.com/microsoft/playwright',
  npmPackage: 'playwright',
  version: '1.66.0',
  expectedCommit: 'f952c26fce719595f9ad6a95753685451dcf5e6d',
};

const REUSE = path.resolve(
  root,
  '../SyncNode-Bypass-Security-Lab-v1.0/upstream/playwright',
);

const BROWSER_CANDIDATES = [
  'C:\\SyncNode-Bypass-Lab-backup\\pw-browsers',
  path.join(process.env.USERPROFILE || '', 'AppData', 'Local', 'ms-playwright'),
];

function sha256File(p) {
  return createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

function ensureDir(d) {
  fs.mkdirSync(d, {recursive: true});
}

function readCommit(treePath) {
  const marker = path.join(treePath, 'SOURCE_COMMIT');
  if (fs.existsSync(marker)) return fs.readFileSync(marker, 'utf8').trim();
  try {
    if (fs.existsSync(path.join(treePath, '.git'))) {
      return execFileSync('git', ['-C', treePath, 'rev-parse', 'HEAD'], {encoding: 'utf8'}).trim();
    }
  } catch {
    /* ignore */
  }
  return null;
}

function linkTree(src) {
  ensureDir(trees);
  const r = materializeOrReuse(dest, src, {ensureDir});
  if (!r.ok) return r;
  return {...r, commit: readCommit(dest)};
}

function npmPack() {
  ensureDir(packDir);
  const r = spawnSync('npm', ['pack', `${PIN.npmPackage}@${PIN.version}`, '--json'], {
    cwd: packDir,
    encoding: 'utf8',
    shell: true,
  });
  if (r.status !== 0) return {ok: false, stderr: (r.stderr || r.stdout || '').slice(0, 2000)};
  const tgz = fs
    .readdirSync(packDir)
    .find((f) => f.startsWith('playwright-') && f.endsWith('.tgz') && f.includes(PIN.version));
  if (!tgz) return {ok: false, stderr: 'tgz missing'};
  return {ok: true, file: tgz, sha256: sha256File(path.join(packDir, tgz))};
}

ensureDir(evidenceDir);
ensureDir(path.join(root, 'upstream', 'manifests'));
ensureDir(path.join(root, 'upstream', 'licenses'));

console.error('[U11] reusing Bypass Playwright tree…');
const tree = fs.existsSync(REUSE)
  ? linkTree(REUSE)
  : {ok: false, stderr: `missing ${REUSE}`};
const pack = npmPack();

const browsersPath = BROWSER_CANDIDATES.find((p) => fs.existsSync(p)) || null;
const licenseSrc = tree.ok
  ? ['LICENSE', 'LICENSE.md'].map((n) => path.join(dest, n)).find((p) => fs.existsSync(p))
  : null;
if (licenseSrc) {
  fs.copyFileSync(licenseSrc, path.join(root, 'upstream', 'licenses', 'U11-PLAYWRIGHT-LICENSE.txt'));
}

const report = {
  id: 'U11',
  name: 'Playwright',
  officialSource: PIN.officialSource,
  version: PIN.version,
  obtainedAt: new Date().toISOString(),
  acquireMethod: 'reuse-bypass-tree+npm-pack',
  clone: {
    ok: tree.ok === true,
    reused: tree.reused === true,
    method: tree.method || null,
    commit: tree.commit || null,
    expectedCommit: PIN.expectedCommit,
    commitMatchesPin: tree.commit === PIN.expectedCommit,
    path: tree.ok ? 'upstream/trees/playwright' : null,
    reuseFrom: 'SyncNode-Bypass-Security-Lab-v1.0/upstream/playwright',
    error: tree.ok ? null : (tree.stderr || '').slice(0, 2000),
  },
  npmPack: {
    ok: pack.ok === true,
    file: pack.file || null,
    sha256: pack.sha256 || null,
  },
  browsersPath,
  license: licenseSrc
    ? {path: path.relative(root, licenseSrc).replace(/\\/g, '/'), sha256: sha256File(licenseSrc)}
    : null,
  SOURCE_ARCHIVED: tree.ok === true && pack.ok === true,
  UPSTREAM_VERIFIED: false,
  NATIVE_TEST: 'NOT_RUN',
  REPLACE_R5591: false,
  formalPassAdded: false,
  note: 'Junction reuse ≠ portable archive delivery. Vue3/PWA marked PENDING in suite.',
};

fs.writeFileSync(path.join(evidenceDir, 'U11-ACQUIRE.json'), `${JSON.stringify(report, null, 2)}\n`);
fs.writeFileSync(
  path.join(root, 'upstream', 'manifests', 'U11-PLAYWRIGHT-PIN.json'),
  `${JSON.stringify(
    {
      id: 'U11',
      name: 'Playwright',
      version: PIN.version,
      commit: tree.commit || null,
      npmTarballSha256: pack.sha256 || null,
      licenseSha256: report.license?.sha256 || null,
      browsersPath,
      officialSource: PIN.officialSource,
      SOURCE_ARCHIVED: report.SOURCE_ARCHIVED,
      UPSTREAM_VERIFIED: false,
      updatedAt: report.obtainedAt,
    },
    null,
    2,
  )}\n`,
);

console.log(
  JSON.stringify(
    {
      SOURCE_ARCHIVED: report.SOURCE_ARCHIVED,
      version: PIN.version,
      commit: tree.commit || null,
      browsersPath,
      npmPackSha256: pack.sha256 || null,
    },
    null,
    2,
  ),
);

if (!report.SOURCE_ARCHIVED) process.exitCode = 1;

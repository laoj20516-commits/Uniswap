/**
 * U03 JOSE — reuse Bypass Lab upstream/jose + pin jose@6.3.1.
 * Does not flip DEVICE_TRUST_VERIFIED; does not claim UPSTREAM_VERIFIED.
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
const evidenceDir = path.join(root, 'evidence', 'u03-jose');
const dest = path.join(trees, 'jose');

const PIN = {
  id: 'U03',
  name: 'JOSE',
  layer: 'L05',
  officialSource: 'https://github.com/panva/jose',
  npmPackage: 'jose',
  version: '6.3.1',
  expectedCommit: '58bb92ae61193d83eb6cb7dc4a538b435d9eb822',
};

const REUSE = path.resolve(root, '../SyncNode-Bypass-Security-Lab-v1.0/upstream/jose');

function sha256File(p) {
  return createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

function ensureDir(d) {
  fs.mkdirSync(d, {recursive: true});
}

function readCommit(treePath) {
  try {
    if (fs.existsSync(path.join(treePath, '.git'))) {
      return execFileSync('git', ['-C', treePath, 'rev-parse', 'HEAD'], {encoding: 'utf8'}).trim();
    }
  } catch {
    /* ignore */
  }
  const marker = path.join(treePath, 'SOURCE_COMMIT');
  if (fs.existsSync(marker)) return fs.readFileSync(marker, 'utf8').trim();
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
    .find((f) => f.startsWith('jose-') && f.endsWith('.tgz') && f.includes(PIN.version));
  if (!tgz) return {ok: false, stderr: 'tgz missing'};
  return {ok: true, file: tgz, sha256: sha256File(path.join(packDir, tgz))};
}

ensureDir(evidenceDir);
ensureDir(path.join(root, 'upstream', 'manifests'));
ensureDir(path.join(root, 'upstream', 'licenses'));

console.error('[U03] acquiring jose (reuse Bypass tree if present, else official clone)…');
function officialClone() {
  ensureDir(trees);
  if (fs.existsSync(path.join(dest, '.git'))) {
    return {ok: true, reused: true, commit: readCommit(dest), method: 'existing-official'};
  }
  if (fs.existsSync(dest)) fs.rmSync(dest, {recursive: true, force: true});
  const r = spawnSync(
    'git',
    ['clone', '--depth=1', '--branch', `v${PIN.version}`, PIN.officialSource, dest],
    {encoding: 'utf8'},
  );
  if (r.status !== 0) {
    return {ok: false, stderr: (r.stderr || r.stdout || '').slice(0, 2000)};
  }
  return {ok: true, reused: false, commit: readCommit(dest), method: 'official-shallow-clone'};
}
const tree = fs.existsSync(REUSE)
  ? {...linkTree(REUSE), reuseLabel: 'bypass-lab-v1'}
  : officialClone();
const pack = npmPack();

const licenseSrc = tree.ok
  ? ['LICENSE.md', 'LICENSE'].map((n) => path.join(dest, n)).find((p) => fs.existsSync(p))
  : null;
if (licenseSrc) {
  fs.copyFileSync(licenseSrc, path.join(root, 'upstream', 'licenses', 'U03-JOSE-LICENSE.md'));
}

const commitMatch = tree.commit === PIN.expectedCommit;
const report = {
  id: 'U03',
  name: 'JOSE',
  officialSource: PIN.officialSource,
  version: PIN.version,
  obtainedAt: new Date().toISOString(),
  acquireMethod: 'reuse-bypass-tree+npm-pack',
  clone: {
    ok: tree.ok === true,
    reused: tree.reused === true,
    method: tree.method || null,
    reuseLabel: tree.reuseLabel || null,
    commit: tree.commit || null,
    expectedCommit: PIN.expectedCommit,
    commitMatchesPin: commitMatch,
    path: tree.ok ? 'upstream/trees/jose' : null,
    error: tree.ok ? null : (tree.stderr || '').slice(0, 2000),
  },
  npmPack: {
    ok: pack.ok === true,
    file: pack.file || null,
    sha256: pack.sha256 || null,
  },
  license: licenseSrc
    ? {path: path.relative(root, licenseSrc).replace(/\\/g, '/'), sha256: sha256File(licenseSrc)}
    : null,
  SOURCE_ARCHIVED: tree.ok === true && pack.ok === true && commitMatch,
  UPSTREAM_VERIFIED: false,
  NATIVE_TEST: 'NOT_RUN',
  REPLACE_R5591: false,
  formalPassAdded: false,
  note: 'JOSE success ≠ DeviceApproval / Owner auth / DEVICE_TRUST_VERIFIED.',
};

fs.writeFileSync(path.join(evidenceDir, 'U03-ACQUIRE.json'), `${JSON.stringify(report, null, 2)}\n`);
fs.writeFileSync(
  path.join(root, 'upstream', 'manifests', 'U03-JOSE-PIN.json'),
  `${JSON.stringify(
    {
      id: 'U03',
      name: 'JOSE',
      version: PIN.version,
      commit: tree.commit || null,
      npmTarballSha256: pack.sha256 || null,
      licenseSha256: report.license?.sha256 || null,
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
      npmPackSha256: pack.sha256 || null,
    },
    null,
    2,
  ),
);

if (!report.SOURCE_ARCHIVED) process.exitCode = 1;

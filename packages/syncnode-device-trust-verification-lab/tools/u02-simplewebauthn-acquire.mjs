/**
 * U02 SimpleWebAuthn — reuse SMV/Bypass local trees + pin @simplewebauthn/server@14.2.0.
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
const evidenceDir = path.join(root, 'evidence', 'u02-simplewebauthn');
const dest = path.join(trees, 'simplewebauthn');

const PIN = {
  id: 'U02',
  name: 'SimpleWebAuthn',
  layer: 'L05',
  officialSource: 'https://github.com/MasterKale/SimpleWebAuthn',
  npmPackage: '@simplewebauthn/server',
  version: '14.2.0',
  tag: 'v14.2.0',
  expectedCommit: 'b1aa6ebe43917a012887de021b3488cf5af8fdf4',
};

const REUSE_CANDIDATES = [
  {
    label: 'smv-lab-v3',
    path: path.resolve(root, '../syncnode-security-mechanism-lab-v3/upstream/trees/simplewebauthn'),
  },
  {
    label: 'bypass-lab-v1',
    path: path.resolve(root, '../SyncNode-Bypass-Security-Lab-v1.0/upstream/simplewebauthn'),
  },
];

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
    .find((f) => f.includes('simplewebauthn-server') && f.endsWith('.tgz') && f.includes(PIN.version));
  if (!tgz) return {ok: false, stderr: 'tgz missing'};
  return {ok: true, file: tgz, sha256: sha256File(path.join(packDir, tgz))};
}

ensureDir(evidenceDir);
ensureDir(path.join(root, 'upstream', 'manifests'));
ensureDir(path.join(root, 'upstream', 'licenses'));

const reuse = REUSE_CANDIDATES.find((c) => fs.existsSync(c.path));
let tree = {ok: false, stderr: 'no local SimpleWebAuthn tree'};
if (reuse) {
  console.error(`[U02] reusing ${reuse.label}: ${reuse.path}`);
  tree = {...linkTree(reuse.path), reuseLabel: reuse.label};
}

const pack = npmPack();
const licenseSrc = tree.ok
  ? ['LICENSE.md', 'LICENSE'].map((n) => path.join(dest, n)).find((p) => fs.existsSync(p))
  : null;
if (licenseSrc) {
  fs.copyFileSync(licenseSrc, path.join(root, 'upstream', 'licenses', 'U02-SIMPLEWEBAUTHN-LICENSE.md'));
}

const commitMatch = tree.commit === PIN.expectedCommit;
const report = {
  id: 'U02',
  name: 'SimpleWebAuthn',
  officialSource: PIN.officialSource,
  version: PIN.version,
  tag: PIN.tag,
  obtainedAt: new Date().toISOString(),
  acquireMethod: 'reuse-local-tree+npm-pack',
  clone: {
    ok: tree.ok === true,
    reused: tree.reused === true,
    method: tree.method || null,
    reuseLabel: tree.reuseLabel || null,
    commit: tree.commit || null,
    expectedCommit: PIN.expectedCommit,
    commitMatchesPin: commitMatch,
    path: tree.ok ? 'upstream/trees/simplewebauthn' : null,
    error: tree.ok ? null : (tree.stderr || '').slice(0, 2000),
  },
  npmPack: {
    ok: pack.ok === true,
    package: PIN.npmPackage,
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
  note: 'WebAuthn device auth ≠ formal DEVICE_TRUST_VERIFIED / DeviceApproval / Owner auth.',
};

fs.writeFileSync(path.join(evidenceDir, 'U02-ACQUIRE.json'), `${JSON.stringify(report, null, 2)}\n`);
fs.writeFileSync(
  path.join(root, 'upstream', 'manifests', 'U02-SIMPLEWEBAUTHN-PIN.json'),
  `${JSON.stringify(
    {
      id: 'U02',
      name: 'SimpleWebAuthn',
      version: PIN.version,
      tag: PIN.tag,
      commit: tree.commit || null,
      npmPackage: PIN.npmPackage,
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
      reuseLabel: tree.reuseLabel || null,
      npmPackSha256: pack.sha256 || null,
    },
    null,
    2,
  ),
);

if (!report.SOURCE_ARCHIVED) process.exitCode = 1;

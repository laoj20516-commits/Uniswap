/**
 * U05 Zod — official source acquire + pin (Device Trust Verification Lab).
 * Mirrors SMV Lab v3 MS01 pattern: shallow clone, commit pin, license, digests.
 * Does not replace R5.59.1; does not flip DEVICE_TRUST_VERIFIED.
 */
import {createHash} from 'node:crypto';
import {execFileSync, spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const trees = path.join(root, 'upstream', 'trees');
const packDir = path.join(root, 'upstream', 'npm-pack');
const evidenceDir = path.join(root, 'evidence', 'u05-zod');
const dest = path.join(trees, 'zod');

const PIN = {
  id: 'U05',
  name: 'Zod',
  layer: 'L02',
  officialSource: 'https://github.com/colinhacks/zod',
  npmPackage: 'zod',
  version: '3.22.4',
  tag: 'v3.22.4',
  expectedCommit: 'e7a9b9b3033991be6b4225f1be21da39c250bbb0',
};

function sha256File(p) {
  return createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

function ensureDir(d) {
  fs.mkdirSync(d, {recursive: true});
}

function cloneOrReuse() {
  ensureDir(trees);
  if (fs.existsSync(path.join(dest, '.git'))) {
    const commit = execFileSync('git', ['-C', dest, 'rev-parse', 'HEAD'], {encoding: 'utf8'}).trim();
    return {ok: true, reused: true, commit, path: dest};
  }
  if (fs.existsSync(dest)) fs.rmSync(dest, {recursive: true, force: true});
  const r = spawnSync(
    'git',
    ['clone', '--depth=1', '--branch', PIN.tag, PIN.officialSource, dest],
    {encoding: 'utf8'},
  );
  if (r.status !== 0) {
    return {ok: false, reused: false, stderr: (r.stderr || r.stdout || '').slice(0, 2000)};
  }
  const commit = execFileSync('git', ['-C', dest, 'rev-parse', 'HEAD'], {encoding: 'utf8'}).trim();
  return {ok: true, reused: false, commit, path: dest};
}

function npmPack() {
  ensureDir(packDir);
  const r = spawnSync('npm', ['pack', `${PIN.npmPackage}@${PIN.version}`, '--json'], {
    cwd: packDir,
    encoding: 'utf8',
    shell: true,
  });
  if (r.status !== 0) {
    return {ok: false, stderr: (r.stderr || r.stdout || '').slice(0, 2000)};
  }
  const tgz = fs.readdirSync(packDir).find((f) => f.endsWith('.tgz') && f.includes(PIN.version));
  if (!tgz) return {ok: false, stderr: 'tgz not found after npm pack'};
  const abs = path.join(packDir, tgz);
  return {ok: true, file: tgz, sha256: sha256File(abs), path: abs};
}

const clone = cloneOrReuse();
const pack = npmPack();

const licensePath = path.join(dest, 'LICENSE');
const pkgPath = path.join(dest, 'package.json');
const commitMatch = clone.ok && clone.commit === PIN.expectedCommit;

const report = {
  id: PIN.id,
  name: PIN.name,
  layer: PIN.layer,
  officialSource: PIN.officialSource,
  version: PIN.version,
  tag: PIN.tag,
  expectedCommit: PIN.expectedCommit,
  obtainedAt: new Date().toISOString(),
  DNS_RESOLUTION_FAILED: false,
  clone: {
    ok: clone.ok === true,
    reused: clone.reused === true,
    commit: clone.commit || null,
    path: clone.ok ? 'upstream/trees/zod' : null,
    commitMatchesPin: commitMatch,
    error: clone.ok ? null : clone.stderr || 'clone failed',
  },
  npmPack: {
    ok: pack.ok === true,
    file: pack.file || null,
    sha256: pack.sha256 || null,
    path: pack.ok ? `upstream/npm-pack/${pack.file}` : null,
    error: pack.ok ? null : pack.stderr || 'pack failed',
  },
  license: fs.existsSync(licensePath)
    ? {path: 'upstream/trees/zod/LICENSE', sha256: sha256File(licensePath), spdx: 'MIT'}
    : null,
  packageJson: fs.existsSync(pkgPath)
    ? {path: 'upstream/trees/zod/package.json', sha256: sha256File(pkgPath)}
    : null,
  SOURCE_ARCHIVED: clone.ok === true && commitMatch,
  UPSTREAM_VERIFIED: false,
  NATIVE_TEST: 'NOT_RUN',
  BUILD: 'NOT_RUN',
  REPLACE_R5591: false,
  formalPassAdded: false,
  note: 'Tree is gitignored; this JSON + licenses/ are the portable pin evidence.',
};

ensureDir(evidenceDir);
ensureDir(path.join(root, 'upstream', 'manifests'));
ensureDir(path.join(root, 'upstream', 'licenses'));

if (report.license) {
  fs.copyFileSync(licensePath, path.join(root, 'upstream', 'licenses', 'U05-ZOD-LICENSE.txt'));
}

fs.writeFileSync(path.join(evidenceDir, 'U05-ACQUIRE.json'), `${JSON.stringify(report, null, 2)}\n`);
fs.writeFileSync(
  path.join(root, 'upstream', 'manifests', 'U05-ZOD-PIN.json'),
  `${JSON.stringify({
    id: 'U05',
    name: 'Zod',
    version: PIN.version,
    tag: PIN.tag,
    commit: clone.commit || null,
    expectedCommit: PIN.expectedCommit,
    commitMatchesPin: commitMatch,
    npmTarballSha256: pack.sha256 || null,
    licenseSha256: report.license?.sha256 || null,
    packageJsonSha256: report.packageJson?.sha256 || null,
    officialSource: PIN.officialSource,
    SOURCE_ARCHIVED: report.SOURCE_ARCHIVED,
    UPSTREAM_VERIFIED: false,
    updatedAt: report.obtainedAt,
  }, null, 2)}\n`,
);

console.log(JSON.stringify({
  SOURCE_ARCHIVED: report.SOURCE_ARCHIVED,
  commit: clone.commit,
  commitMatchesPin: commitMatch,
  npmPackSha256: pack.sha256 || null,
  DNS_RESOLUTION_FAILED: false,
}, null, 2));

if (!report.SOURCE_ARCHIVED) process.exitCode = 1;

/**
 * U12 Vitest — official shallow clone + npm pack pin (no sibling Lab tree available).
 * Does not replace node:test regression; does not flip DEVICE_TRUST_VERIFIED.
 */
import {createHash} from 'node:crypto';
import {execFileSync, spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const trees = path.join(root, 'upstream', 'trees');
const packDir = path.join(root, 'upstream', 'npm-pack');
const evidenceDir = path.join(root, 'evidence', 'u12-vitest');
const dest = path.join(trees, 'vitest');

const PIN = {
  id: 'U12',
  name: 'Vitest',
  layer: 'L09',
  officialSource: 'https://github.com/vitest-dev/vitest',
  npmPackage: 'vitest',
  version: '3.2.7',
  tag: 'v3.2.7',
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
    return {ok: true, reused: true, commit};
  }
  if (fs.existsSync(dest)) fs.rmSync(dest, {recursive: true, force: true});
  const attempts = [PIN.tag, `vitest@${PIN.version}`, PIN.version];
  let last = '';
  for (const branch of attempts) {
    const r = spawnSync(
      'git',
      ['clone', '--depth=1', '--branch', branch, PIN.officialSource, dest],
      {encoding: 'utf8'},
    );
    if (r.status === 0) {
      const commit = execFileSync('git', ['-C', dest, 'rev-parse', 'HEAD'], {encoding: 'utf8'}).trim();
      return {ok: true, reused: false, commit, tagUsed: branch};
    }
    last += `${branch}: ${(r.stderr || r.stdout || '').slice(0, 400)}\n`;
    if (fs.existsSync(dest)) fs.rmSync(dest, {recursive: true, force: true});
  }
  // fallback: tag tarball
  const archive = path.join(packDir, `vitest-${PIN.tag}.tar.gz`);
  ensureDir(packDir);
  const dl = spawnSync(
    'curl',
    ['-fsSL', '-L', '-o', archive, `${PIN.officialSource}/archive/refs/tags/${PIN.tag}.tar.gz`],
    {encoding: 'utf8'},
  );
  if (dl.status !== 0) {
    return {ok: false, stderr: last + (dl.stderr || '')};
  }
  const tmp = path.join(trees, `_vitest_extract_${Date.now()}`);
  ensureDir(tmp);
  const tar = spawnSync('tar', ['-xzf', archive, '-C', tmp], {encoding: 'utf8'});
  if (tar.status !== 0) return {ok: false, stderr: tar.stderr || tar.stdout || 'tar failed'};
  const inner = fs.readdirSync(tmp).find((n) => n.startsWith('vitest-')) || fs.readdirSync(tmp)[0];
  fs.renameSync(path.join(tmp, inner), dest);
  fs.rmSync(tmp, {recursive: true, force: true});
  return {ok: true, reused: false, commit: null, tagUsed: PIN.tag, method: 'tarball'};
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
    .find((f) => f.startsWith('vitest-') && f.endsWith('.tgz') && f.includes(PIN.version));
  if (!tgz) return {ok: false, stderr: 'tgz missing'};
  return {ok: true, file: tgz, sha256: sha256File(path.join(packDir, tgz))};
}

ensureDir(evidenceDir);
ensureDir(path.join(root, 'upstream', 'manifests'));
ensureDir(path.join(root, 'upstream', 'licenses'));

console.error('[U12] acquiring vitest…');
const clone = cloneOrReuse();
const pack = npmPack();

const licenseSrc = clone.ok
  ? ['LICENSE', 'LICENSE.md'].map((n) => path.join(dest, n)).find((p) => fs.existsSync(p))
  : null;
if (licenseSrc) {
  fs.copyFileSync(licenseSrc, path.join(root, 'upstream', 'licenses', 'U12-VITEST-LICENSE.txt'));
}

const report = {
  id: 'U12',
  name: 'Vitest',
  officialSource: PIN.officialSource,
  version: PIN.version,
  tag: PIN.tag,
  obtainedAt: new Date().toISOString(),
  acquireMethod: clone.method === 'tarball' ? 'github-tag-tarball+npm-pack' : 'shallow-clone+npm-pack',
  clone: {
    ok: clone.ok === true,
    reused: clone.reused === true,
    commit: clone.commit || null,
    tagUsed: clone.tagUsed || PIN.tag,
    path: clone.ok ? 'upstream/trees/vitest' : null,
    error: clone.ok ? null : (clone.stderr || '').slice(0, 2000),
  },
  npmPack: {
    ok: pack.ok === true,
    file: pack.file || null,
    sha256: pack.sha256 || null,
  },
  license: licenseSrc
    ? {path: path.relative(root, licenseSrc).replace(/\\/g, '/'), sha256: sha256File(licenseSrc)}
    : null,
  SOURCE_ARCHIVED: clone.ok === true && pack.ok === true,
  UPSTREAM_VERIFIED: false,
  NATIVE_TEST: 'NOT_RUN',
  REPLACE_R5591: false,
  formalPassAdded: false,
  note: 'Vitest orchestrates Lab module tests; does not replace node:test 50-case suite.',
};

fs.writeFileSync(path.join(evidenceDir, 'U12-ACQUIRE.json'), `${JSON.stringify(report, null, 2)}\n`);
fs.writeFileSync(
  path.join(root, 'upstream', 'manifests', 'U12-VITEST-PIN.json'),
  `${JSON.stringify(
    {
      id: 'U12',
      name: 'Vitest',
      version: PIN.version,
      tag: PIN.tag,
      commit: clone.commit || null,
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
      commit: clone.commit || null,
      npmPackSha256: pack.sha256 || null,
    },
    null,
    2,
  ),
);

if (!report.SOURCE_ARCHIVED) process.exitCode = 1;

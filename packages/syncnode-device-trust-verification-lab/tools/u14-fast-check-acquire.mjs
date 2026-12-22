/**
 * U14 fast-check — official source acquire + pin (Device Trust Verification Lab).
 * Does not replace R5.59.1; does not flip DEVICE_TRUST_VERIFIED; does not claim UPSTREAM_VERIFIED.
 */
import {createHash} from 'node:crypto';
import {execFileSync, spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const trees = path.join(root, 'upstream', 'trees');
const packDir = path.join(root, 'upstream', 'npm-pack');
const evidenceDir = path.join(root, 'evidence', 'u14-fast-check');
const dest = path.join(trees, 'fast-check');

const PIN = {
  id: 'U14',
  name: 'fast-check',
  layer: 'L09',
  officialSource: 'https://github.com/dubzzz/fast-check',
  npmPackage: 'fast-check',
  version: process.env.FAST_CHECK_PIN_VERSION || '4.11.0',
  tag: process.env.FAST_CHECK_PIN_TAG || '',
};

function sha256File(p) {
  return createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

function ensureDir(d) {
  fs.mkdirSync(d, {recursive: true});
}

function resolveTag(version) {
  if (PIN.tag) return PIN.tag;
  return version.startsWith('v') ? version : `v${version}`;
}

function cloneOrReuse(tag) {
  ensureDir(trees);
  if (fs.existsSync(path.join(dest, '.git'))) {
    const commit = execFileSync('git', ['-C', dest, 'rev-parse', 'HEAD'], {encoding: 'utf8'}).trim();
    return {ok: true, reused: true, commit};
  }
  if (fs.existsSync(dest)) fs.rmSync(dest, {recursive: true, force: true});
  const attempts = [tag, `fast-check@${PIN.version}`, PIN.version];
  let lastErr = '';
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
    lastErr += `${branch}: ${(r.stderr || r.stdout || '').slice(0, 400)}\n`;
    if (fs.existsSync(dest)) fs.rmSync(dest, {recursive: true, force: true});
  }
  return {ok: false, stderr: lastErr};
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
    .find((f) => f.startsWith('fast-check-') && f.endsWith('.tgz') && f.includes(PIN.version));
  if (!tgz) return {ok: false, stderr: 'tgz missing'};
  const abs = path.join(packDir, tgz);
  return {ok: true, file: tgz, sha256: sha256File(abs)};
}

const tag = resolveTag(PIN.version);
PIN.tag = tag;
const clone = cloneOrReuse(tag);
const pack = npmPack();

const licensePath = ['LICENSE', 'LICENSE.md', 'license']
  .map((n) => path.join(dest, n))
  .find((p) => fs.existsSync(p));

ensureDir(evidenceDir);
ensureDir(path.join(root, 'upstream', 'manifests'));
ensureDir(path.join(root, 'upstream', 'licenses'));

const report = {
  id: 'U14',
  name: 'fast-check',
  layer: 'L09',
  officialSource: PIN.officialSource,
  version: PIN.version,
  tag: PIN.tag,
  obtainedAt: new Date().toISOString(),
  clone: {
    ok: clone.ok === true,
    reused: clone.reused === true,
    commit: clone.commit || null,
    path: clone.ok ? 'upstream/trees/fast-check' : null,
    tagUsed: clone.tagUsed || PIN.tag,
    error: clone.ok ? null : (clone.stderr || '').slice(0, 2000),
  },
  npmPack: {
    ok: pack.ok === true,
    file: pack.file || null,
    sha256: pack.sha256 || null,
  },
  license: licensePath
    ? {path: path.relative(root, licensePath).replace(/\\/g, '/'), sha256: sha256File(licensePath)}
    : null,
  SOURCE_ARCHIVED: clone.ok === true && pack.ok === true,
  UPSTREAM_VERIFIED: false,
  NATIVE_TEST: 'NOT_RUN',
  REPLACE_R5591: false,
  formalPassAdded: false,
};

if (licensePath) {
  fs.copyFileSync(licensePath, path.join(root, 'upstream', 'licenses', 'U14-FAST-CHECK-LICENSE.txt'));
}

fs.writeFileSync(path.join(evidenceDir, 'U14-ACQUIRE.json'), `${JSON.stringify(report, null, 2)}\n`);
fs.writeFileSync(
  path.join(root, 'upstream', 'manifests', 'U14-FAST-CHECK-PIN.json'),
  `${JSON.stringify(
    {
      id: 'U14',
      name: 'fast-check',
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
      tag: PIN.tag,
      commit: clone.commit || null,
      npmPackSha256: pack.sha256 || null,
    },
    null,
    2,
  ),
);

if (!report.SOURCE_ARCHIVED) process.exitCode = 1;

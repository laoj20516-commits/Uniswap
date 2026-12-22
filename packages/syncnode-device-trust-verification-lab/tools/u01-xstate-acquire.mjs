/**
 * U01 XState — official source acquire + pin (Device Trust Verification Lab).
 */
import {createHash} from 'node:crypto';
import {execFileSync, spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const trees = path.join(root, 'upstream', 'trees');
const packDir = path.join(root, 'upstream', 'npm-pack');
const evidenceDir = path.join(root, 'evidence', 'u01-xstate');
const dest = path.join(trees, 'xstate');

const PIN = {
  id: 'U01',
  name: 'XState',
  layer: 'L01',
  officialSource: 'https://github.com/statelyai/xstate',
  npmPackage: 'xstate',
  // Pin resolved at acquire time if empty — set after npm view
  version: process.env.XSTATE_PIN_VERSION || '',
  tag: process.env.XSTATE_PIN_TAG || '',
};

function sha256File(p) {
  return createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

function ensureDir(d) {
  fs.mkdirSync(d, {recursive: true});
}

function resolveVersion() {
  if (PIN.version) return PIN.version;
  const r = spawnSync('npm', ['view', 'xstate', 'version'], {encoding: 'utf8', shell: true});
  if (r.status !== 0) throw new Error(r.stderr || 'npm view xstate failed');
  return r.stdout.trim();
}

function cloneTag(tag) {
  ensureDir(trees);
  if (fs.existsSync(path.join(dest, '.git'))) {
    const commit = execFileSync('git', ['-C', dest, 'rev-parse', 'HEAD'], {encoding: 'utf8'}).trim();
    return {ok: true, reused: true, commit};
  }
  if (fs.existsSync(dest)) fs.rmSync(dest, {recursive: true, force: true});
  const r = spawnSync(
    'git',
    ['clone', '--depth=1', '--branch', tag, PIN.officialSource, dest],
    {encoding: 'utf8'},
  );
  if (r.status !== 0) {
    // monorepo tags sometimes use xstate@x.y.z
    const alt = `xstate@${PIN.version}`;
    const r2 = spawnSync(
      'git',
      ['clone', '--depth=1', '--branch', alt, PIN.officialSource, dest],
      {encoding: 'utf8'},
    );
    if (r2.status !== 0) {
      return {ok: false, stderr: (r.stderr || '') + '\n' + (r2.stderr || '')};
    }
  }
  const commit = execFileSync('git', ['-C', dest, 'rev-parse', 'HEAD'], {encoding: 'utf8'}).trim();
  return {ok: true, reused: false, commit};
}

const version = resolveVersion();
PIN.version = version;
PIN.tag = PIN.tag || (version.startsWith('v') ? version : `v${version}`);

const clone = cloneTag(PIN.tag);
const ensurePack = () => {
  ensureDir(packDir);
  const r = spawnSync('npm', ['pack', `${PIN.npmPackage}@${PIN.version}`, '--json'], {
    cwd: packDir,
    encoding: 'utf8',
    shell: true,
  });
  if (r.status !== 0) return {ok: false, stderr: r.stderr || r.stdout};
  const tgz = fs.readdirSync(packDir).find((f) => f.startsWith('xstate-') && f.endsWith('.tgz'));
  if (!tgz) return {ok: false, stderr: 'tgz missing'};
  const abs = path.join(packDir, tgz);
  return {ok: true, file: tgz, sha256: sha256File(abs)};
};
const pack = ensurePack();

const licenseCandidates = ['LICENSE', 'LICENSE.md', 'license'].map((n) => path.join(dest, n));
const licensePath = licenseCandidates.find((p) => fs.existsSync(p)) || null;

ensureDir(evidenceDir);
ensureDir(path.join(root, 'upstream', 'manifests'));
ensureDir(path.join(root, 'upstream', 'licenses'));

const report = {
  id: 'U01',
  name: 'XState',
  officialSource: PIN.officialSource,
  version: PIN.version,
  tag: PIN.tag,
  obtainedAt: new Date().toISOString(),
  clone: {
    ok: clone.ok === true,
    reused: clone.reused === true,
    commit: clone.commit || null,
    path: clone.ok ? 'upstream/trees/xstate' : null,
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
  SOURCE_ARCHIVED: clone.ok === true,
  UPSTREAM_VERIFIED: false,
  NATIVE_TEST: 'NOT_RUN',
  REPLACE_R5591: false,
  formalPassAdded: false,
};

if (licensePath) {
  fs.copyFileSync(licensePath, path.join(root, 'upstream', 'licenses', 'U01-XSTATE-LICENSE.txt'));
}

fs.writeFileSync(path.join(evidenceDir, 'U01-ACQUIRE.json'), `${JSON.stringify(report, null, 2)}\n`);
fs.writeFileSync(
  path.join(root, 'upstream', 'manifests', 'U01-XSTATE-PIN.json'),
  `${JSON.stringify({
    id: 'U01',
    name: 'XState',
    version: PIN.version,
    tag: PIN.tag,
    commit: clone.commit || null,
    npmTarballSha256: pack.sha256 || null,
    licenseSha256: report.license?.sha256 || null,
    officialSource: PIN.officialSource,
    SOURCE_ARCHIVED: report.SOURCE_ARCHIVED,
    UPSTREAM_VERIFIED: false,
    updatedAt: report.obtainedAt,
  }, null, 2)}\n`,
);

console.log(JSON.stringify({
  SOURCE_ARCHIVED: report.SOURCE_ARCHIVED,
  version: PIN.version,
  tag: PIN.tag,
  commit: clone.commit || null,
  npmPackSha256: pack.sha256 || null,
}, null, 2));

if (!report.SOURCE_ARCHIVED) process.exitCode = 1;

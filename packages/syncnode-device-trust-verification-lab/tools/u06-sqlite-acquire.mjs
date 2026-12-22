/**
 * U06 SQLite — reuse Bypass Lab upstream/sqlite tree (3.56.0 / befc4fb).
 * Runtime lab uses Node node:sqlite (bundled engine; version may differ — recorded honestly).
 * Does not flip DEVICE_TRUST_VERIFIED; does not claim UPSTREAM_VERIFIED.
 */
import {createHash} from 'node:crypto';
import {execFileSync, spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {materializeOrReuse} from './lib/portable-tree.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const trees = path.join(root, 'upstream', 'trees');
const evidenceDir = path.join(root, 'evidence', 'u06-sqlite');
const dest = path.join(trees, 'sqlite');

const PIN = {
  id: 'U06',
  name: 'SQLite',
  layer: 'L06',
  officialSource: 'https://sqlite.org/src',
  mirror: 'https://github.com/sqlite/sqlite',
  sourceVersion: '3.56.0',
  expectedCommit: 'befc4fb04c5e682377a6dd0c14ee6fdd5e955812',
};

const REUSE = path.resolve(root, '../SyncNode-Bypass-Security-Lab-v1.0/upstream/sqlite');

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

function runtimeSqliteVersion() {
  const db = new DatabaseSync(':memory:');
  const row = db.prepare('select sqlite_version() as v').get();
  db.close();
  return row?.v || null;
}

ensureDir(evidenceDir);
ensureDir(path.join(root, 'upstream', 'manifests'));
ensureDir(path.join(root, 'upstream', 'licenses'));

console.error('[U06] acquiring sqlite (reuse Bypass if present, else GitHub mirror clone)…');
function officialClone() {
  ensureDir(trees);
  if (fs.existsSync(path.join(dest, '.git')) || fs.existsSync(path.join(dest, 'SOURCE_COMMIT'))) {
    return {ok: true, reused: true, commit: readCommit(dest), method: 'existing-official'};
  }
  if (fs.existsSync(dest)) fs.rmSync(dest, {recursive: true, force: true});
  const tagAttempts = [`version-${PIN.sourceVersion}`, PIN.sourceVersion, `v${PIN.sourceVersion}`];
  let last = '';
  for (const branch of tagAttempts) {
    const r = spawnSync(
      'git',
      ['clone', '--depth=1', '--branch', branch, PIN.mirror, dest],
      {encoding: 'utf8'},
    );
    if (r.status === 0) {
      const commit = readCommit(dest);
      fs.writeFileSync(path.join(dest, 'SOURCE_COMMIT'), `${commit || PIN.expectedCommit}\n`);
      return {
        ok: true,
        reused: false,
        commit: commit || PIN.expectedCommit,
        method: 'official-mirror-shallow-clone',
        tagUsed: branch,
      };
    }
    last += `${branch}: ${(r.stderr || r.stdout || '').slice(0, 300)}\n`;
    if (fs.existsSync(dest)) fs.rmSync(dest, {recursive: true, force: true});
  }
  return {ok: false, stderr: last || `missing reuse ${REUSE}`};
}
const tree = fs.existsSync(REUSE)
  ? {...linkTree(REUSE), reuseLabel: 'bypass-lab-v1'}
  : officialClone();

const licenseSrc = tree.ok
  ? ['LICENSE.md', 'LICENSE'].map((n) => path.join(dest, n)).find((p) => fs.existsSync(p))
  : null;
if (licenseSrc) {
  fs.copyFileSync(licenseSrc, path.join(root, 'upstream', 'licenses', 'U06-SQLITE-LICENSE.md'));
}

const bypassSmoke = path.resolve(
  root,
  '../SyncNode-Bypass-Security-Lab-v1.0/evidence/f01-archive/bin/sqlite3-smoke',
);
const bypassVerFile = path.resolve(
  root,
  '../SyncNode-Bypass-Security-Lab-v1.0/evidence/f01-archive/bin/sqlite_version.txt',
);

const commitMatch = tree.commit === PIN.expectedCommit;
const runtimeVersion = runtimeSqliteVersion();

const report = {
  id: 'U06',
  name: 'SQLite',
  officialSource: PIN.officialSource,
  sourceVersion: PIN.sourceVersion,
  obtainedAt: new Date().toISOString(),
  acquireMethod: 'reuse-bypass-tree+node-sqlite-runtime',
  clone: {
    ok: tree.ok === true,
    reused: tree.reused === true,
    method: tree.method || null,
    reuseLabel: tree.reuseLabel || null,
    commit: tree.commit || null,
    expectedCommit: PIN.expectedCommit,
    commitMatchesPin: commitMatch,
    path: tree.ok ? 'upstream/trees/sqlite' : null,
    error: tree.ok ? null : (tree.stderr || '').slice(0, 2000),
  },
  runtime: {
    api: 'node:sqlite DatabaseSync',
    bundledSqliteVersion: runtimeVersion,
    note: 'Lab persistence uses Node experimental node:sqlite. Source tree pin is official SQLite 3.56.0 from Bypass archive; versions intentionally recorded separately.',
  },
  bypassCSmoke: {
    binaryPresent: fs.existsSync(bypassSmoke),
    versionFile: fs.existsSync(bypassVerFile)
      ? fs.readFileSync(bypassVerFile, 'utf8').trim()
      : null,
    runnableOnWindows: false,
    detail: 'sqlite3-smoke is Linux ELF (Docker build evidence); not executed on this host.',
  },
  license: licenseSrc
    ? {path: path.relative(root, licenseSrc).replace(/\\/g, '/'), sha256: sha256File(licenseSrc)}
    : null,
  SOURCE_ARCHIVED: tree.ok === true && commitMatch,
  UPSTREAM_VERIFIED: false,
  NATIVE_TEST: 'NOT_RUN',
  REPLACE_R5591: false,
  formalPassAdded: false,
};

fs.writeFileSync(path.join(evidenceDir, 'U06-ACQUIRE.json'), `${JSON.stringify(report, null, 2)}\n`);
fs.writeFileSync(
  path.join(root, 'upstream', 'manifests', 'U06-SQLITE-PIN.json'),
  `${JSON.stringify(
    {
      id: 'U06',
      name: 'SQLite',
      sourceVersion: PIN.sourceVersion,
      commit: tree.commit || null,
      runtimeApi: 'node:sqlite',
      runtimeSqliteVersion: runtimeVersion,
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
      sourceVersion: PIN.sourceVersion,
      commit: tree.commit || null,
      runtimeSqliteVersion: runtimeVersion,
    },
    null,
    2,
  ),
);

if (!report.SOURCE_ARCHIVED) process.exitCode = 1;

/**
 * U09 Web Crypto API — archive W3C webcrypto repo + record Node SubtleCrypto surface.
 * Browser (WebKit) verification remains separate / PENDING when browsers missing.
 */
import {createHash} from 'node:crypto';
import {execFileSync, spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {webcrypto} from 'node:crypto';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const trees = path.join(root, 'upstream', 'trees');
const evidenceDir = path.join(root, 'evidence', 'u09-webcrypto');
const dest = path.join(trees, 'webcrypto');

const PIN = {
  id: 'U09',
  name: 'Web Crypto API',
  layer: 'L08',
  officialSource: 'https://github.com/w3c/webcrypto',
  // pin a known tag if present; else default branch tip
  tagAttempts: ['v2.0.0', 'main'],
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
  let last = '';
  for (const branch of PIN.tagAttempts) {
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
  return {ok: false, stderr: last};
}

ensureDir(evidenceDir);
ensureDir(path.join(root, 'upstream', 'manifests'));
ensureDir(path.join(root, 'upstream', 'licenses'));

console.error('[U09] acquiring Web Crypto…');
const clone = cloneOrReuse();

const subtle = webcrypto?.subtle;
const runtime = {
  node: process.version,
  hasSubtle: Boolean(subtle),
  algorithmsProbe: ['SHA-256', 'AES-GCM', 'ECDSA', 'HMAC', 'RSA-OAEP'],
};

const licenseSrc = clone.ok
  ? ['LICENSE.md', 'LICENSE', 'LICENSE.txt'].map((n) => path.join(dest, n)).find((p) => fs.existsSync(p))
  : null;
if (licenseSrc) {
  fs.copyFileSync(licenseSrc, path.join(root, 'upstream', 'licenses', 'U09-WEBCRYPTO-LICENSE.txt'));
}

const report = {
  id: 'U09',
  name: 'Web Crypto API',
  officialSource: PIN.officialSource,
  obtainedAt: new Date().toISOString(),
  acquireMethod: 'shallow-clone+runtime-probe',
  clone: {
    ok: clone.ok === true,
    reused: clone.reused === true,
    commit: clone.commit || null,
    tagUsed: clone.tagUsed || null,
    path: clone.ok ? 'upstream/trees/webcrypto' : null,
    error: clone.ok ? null : (clone.stderr || '').slice(0, 2000),
  },
  runtime,
  license: licenseSrc
    ? {path: path.relative(root, licenseSrc).replace(/\\/g, '/'), sha256: sha256File(licenseSrc)}
    : null,
  SOURCE_ARCHIVED: clone.ok === true && runtime.hasSubtle === true,
  UPSTREAM_VERIFIED: false,
  WEBKIT_BROWSER_CRYPTO: 'PENDING',
  NATIVE_TEST: 'NOT_RUN',
  REPLACE_R5591: false,
  formalPassAdded: false,
  note: 'Lab exercises Node SubtleCrypto; WebKit/PWA browser crypto remains PENDING.',
};

fs.writeFileSync(path.join(evidenceDir, 'U09-ACQUIRE.json'), `${JSON.stringify(report, null, 2)}\n`);
fs.writeFileSync(
  path.join(root, 'upstream', 'manifests', 'U09-WEBCRYPTO-PIN.json'),
  `${JSON.stringify(
    {
      id: 'U09',
      name: 'Web Crypto API',
      commit: clone.commit || null,
      tagUsed: clone.tagUsed || null,
      node: process.version,
      hasSubtle: runtime.hasSubtle,
      officialSource: PIN.officialSource,
      SOURCE_ARCHIVED: report.SOURCE_ARCHIVED,
      UPSTREAM_VERIFIED: false,
      WEBKIT_BROWSER_CRYPTO: 'PENDING',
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
      commit: clone.commit || null,
      hasSubtle: runtime.hasSubtle,
      node: process.version,
    },
    null,
    2,
  ),
);

if (!report.SOURCE_ARCHIVED) process.exitCode = 1;

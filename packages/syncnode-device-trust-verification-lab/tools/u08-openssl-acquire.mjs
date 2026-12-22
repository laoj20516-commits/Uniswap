/**
 * U08 OpenSSL — reuse SMV Lab openssl tree + pin Windows CLI (Git OpenSSL if present).
 * Source may be 4.x-dev while CLI/Node runtimes differ — versions recorded separately.
 */
import {createHash} from 'node:crypto';
import {execFileSync, spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {materializeOrReuse} from './lib/portable-tree.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const trees = path.join(root, 'upstream', 'trees');
const binDir = path.join(root, 'upstream', 'openssl-bin');
const evidenceDir = path.join(root, 'evidence', 'u08-openssl');
const dest = path.join(trees, 'openssl');

const REUSE = path.resolve(root, '../syncnode-security-mechanism-lab-v3/upstream/trees/openssl');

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
  return null;
}

function readSourceVersion(treePath) {
  const dat = path.join(treePath, 'VERSION.dat');
  if (!fs.existsSync(dat)) return null;
  const text = fs.readFileSync(dat, 'utf8');
  const major = text.match(/MAJOR=(\d+)/)?.[1];
  const minor = text.match(/MINOR=(\d+)/)?.[1];
  const patch = text.match(/PATCH=(\d+)/)?.[1];
  const pre = text.match(/PRE_RELEASE_TAG=([^\r\n]*)/)?.[1]?.trim() || '';
  if (!major) return null;
  return `${major}.${minor}.${patch}${pre ? `-${pre}` : ''}`;
}

function linkTree(src) {
  ensureDir(trees);
  const r = materializeOrReuse(dest, src, {ensureDir});
  if (!r.ok) return r;
  return {...r, commit: readCommit(dest)};
}

function pinCliBinary() {
  ensureDir(binDir);
  const candidates = [
    'C:\\Program Files\\Git\\usr\\bin\\openssl.exe',
    'C:\\Program Files\\Git\\mingw64\\bin\\openssl.exe',
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) {
      // Do not copy openssl.exe alone — Git build needs sibling DLLs.
      // Record absolute path + sha256; lab invokes this path directly.
      const pointer = path.join(binDir, 'OPENSSL_CLI_PATH.txt');
      fs.writeFileSync(pointer, `${c}\n`);
      const ver = spawnSync(c, ['version'], {encoding: 'utf8'});
      return {
        ok: true,
        path: c,
        pointer: 'upstream/openssl-bin/OPENSSL_CLI_PATH.txt',
        versionOut: `${ver.stdout || ''}${ver.stderr || ''}`.trim(),
        sha256: sha256File(c),
        note: 'Invoke Git OpenSSL in-place (DLL-dependent); not a portable single-exe pin.',
      };
    }
  }
  return {ok: false, stderr: 'No Git OpenSSL CLI found; lab will use node:crypto only'};
}

ensureDir(evidenceDir);
ensureDir(path.join(root, 'upstream', 'manifests'));
ensureDir(path.join(root, 'upstream', 'licenses'));

console.error('[U08] acquiring OpenSSL…');
const link = fs.existsSync(REUSE)
  ? linkTree(REUSE)
  : {ok: false, stderr: `reuse missing: ${REUSE}`};

const sourceVersion = link.ok ? readSourceVersion(dest) : null;
const cli = pinCliBinary();
const nodeOpenSsl = process.versions.openssl;

const licenseSrc = link.ok
  ? ['LICENSE.txt', 'LICENSE', 'LICENSE.md'].map((n) => path.join(dest, n)).find((p) => fs.existsSync(p))
  : null;
if (licenseSrc) {
  fs.copyFileSync(licenseSrc, path.join(root, 'upstream', 'licenses', 'U08-OPENSSL-LICENSE.txt'));
}

const report = {
  id: 'U08',
  name: 'OpenSSL',
  officialSource: 'https://github.com/openssl/openssl',
  sourceReuse: 'syncnode-security-mechanism-lab-v3/upstream/trees/openssl',
  sourceVersion,
  commit: link.commit || null,
  obtainedAt: new Date().toISOString(),
  acquireMethod: 'smv-junction+cli-copy',
  clone: {
    ok: link.ok === true,
    reused: link.reused === true,
    method: link.method || null,
    commit: link.commit || null,
    path: link.ok ? 'upstream/trees/openssl' : null,
    error: link.ok ? null : (link.stderr || '').slice(0, 2000),
  },
  cli,
  nodeOpenSsl,
  SOURCE_RUNTIME_MATCH: false,
  note: 'Source tree (often 4.x-dev) ≠ Git CLI ≠ Node bundled OpenSSL — versions recorded separately.',
  SOURCE_ARCHIVED: link.ok === true,
  UPSTREAM_VERIFIED: false,
  NATIVE_TEST: 'NOT_RUN',
  REPLACE_R5591: false,
  formalPassAdded: false,
};

fs.writeFileSync(path.join(evidenceDir, 'U08-ACQUIRE.json'), `${JSON.stringify(report, null, 2)}\n`);
fs.writeFileSync(
  path.join(root, 'upstream', 'manifests', 'U08-OPENSSL-PIN.json'),
  `${JSON.stringify(
    {
      id: 'U08',
      name: 'OpenSSL',
      sourceVersion,
      commit: link.commit || null,
      cliVersion: cli.versionOut || null,
      cliSha256: cli.sha256 || null,
      nodeOpenSsl,
      SOURCE_RUNTIME_MATCH: false,
      officialSource: 'https://github.com/openssl/openssl',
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
      sourceVersion,
      commit: link.commit || null,
      cliOk: cli.ok === true,
      nodeOpenSsl,
    },
    null,
    2,
  ),
);

if (!report.SOURCE_ARCHIVED) process.exitCode = 1;

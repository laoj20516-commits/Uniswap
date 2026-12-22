/**
 * U04 OPA — reuse local Lab upstream trees + pin official Windows runtime binary.
 * Prefers SMV Lab v3 tree, then Bypass Lab tree (no re-clone; disk-safe).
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
const binDir = path.join(root, 'upstream', 'opa-bin');
const evidenceDir = path.join(root, 'evidence', 'u04-opa');
const dest = path.join(trees, 'opa');

const PIN = {
  id: 'U04',
  name: 'OPA',
  layer: 'L04',
  officialSource: 'https://github.com/open-policy-agent/opa',
  runtimeVersion: '1.23.2',
  runtimeTag: 'v1.23.2',
  runtimeUrl:
    'https://github.com/open-policy-agent/opa/releases/download/v1.23.2/opa_windows_amd64.exe',
};

const REUSE_CANDIDATES = [
  {
    label: 'smv-lab-v3',
    path: path.resolve(root, '../syncnode-security-mechanism-lab-v3/upstream/trees/opa'),
    expectedCommit: '2a9196d117a0e4aca67eb4866dbda2cd445e19ee',
  },
  {
    label: 'bypass-lab-v1',
    path: path.resolve(root, '../SyncNode-Bypass-Security-Lab-v1.0/upstream/opa'),
    expectedCommit: '50c02e9189b47c49d953d4adca452478d15d9772',
  },
];

function sha256File(p) {
  return createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

function ensureDir(d) {
  fs.mkdirSync(d, {recursive: true});
}

function download(url, outPath) {
  ensureDir(path.dirname(outPath));
  const curl = spawnSync('curl', ['-fsSL', '-L', '-o', outPath, url], {encoding: 'utf8'});
  if (curl.status === 0 && fs.existsSync(outPath) && fs.statSync(outPath).size > 1_000_000) {
    return {ok: true};
  }
  const ps = spawnSync(
    'powershell',
    [
      '-NoProfile',
      '-Command',
      `Invoke-WebRequest -Uri '${url}' -OutFile '${outPath}' -UseBasicParsing`,
    ],
    {encoding: 'utf8'},
  );
  if (ps.status === 0 && fs.existsSync(outPath) && fs.statSync(outPath).size > 1_000_000) {
    return {ok: true};
  }
  return {ok: false, stderr: `${curl.stderr || ''}\n${ps.stderr || ps.stdout || ''}`};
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

function linkOrCopyTree(src) {
  ensureDir(trees);
  const r = materializeOrReuse(dest, src, {ensureDir});
  if (!r.ok) return r;
  return {...r, commit: readCommit(dest)};
}

function pickReuse() {
  for (const c of REUSE_CANDIDATES) {
    if (fs.existsSync(path.join(c.path, 'LICENSE')) || fs.existsSync(path.join(c.path, 'main.go'))) {
      return c;
    }
  }
  return null;
}

ensureDir(binDir);
ensureDir(evidenceDir);
ensureDir(path.join(root, 'upstream', 'manifests'));
ensureDir(path.join(root, 'upstream', 'licenses'));

const reuse = pickReuse();
let tree = {ok: false, stderr: 'no local OPA tree found in SMV or Bypass Lab'};
if (reuse) {
  console.error(`[U04] reusing ${reuse.label}: ${reuse.path}`);
  tree = linkOrCopyTree(reuse.path);
  tree.reuseLabel = reuse.label;
  tree.expectedCommit = reuse.expectedCommit;
  if (!tree.commit) tree.commit = reuse.expectedCommit;
}

const exePath = path.join(binDir, 'opa.exe');
let runtime = {ok: false};
if (fs.existsSync(exePath) && fs.statSync(exePath).size > 1_000_000) {
  runtime = {ok: true, reused: true, path: exePath, sha256: sha256File(exePath)};
} else {
  console.error('[U04] downloading official Windows opa.exe…');
  const d = download(PIN.runtimeUrl, exePath);
  runtime = d.ok
    ? {ok: true, reused: false, path: exePath, sha256: sha256File(exePath)}
    : {ok: false, stderr: d.stderr};
}

const licenseSrc = tree.ok
  ? ['LICENSE', 'LICENSE.md'].map((n) => path.join(dest, n)).find((p) => fs.existsSync(p))
  : null;
if (licenseSrc) {
  fs.copyFileSync(licenseSrc, path.join(root, 'upstream', 'licenses', 'U04-OPA-LICENSE.txt'));
}

const report = {
  id: 'U04',
  name: 'OPA',
  layer: 'L04',
  officialSource: PIN.officialSource,
  obtainedAt: new Date().toISOString(),
  acquireMethod: 'reuse-local-tree+official-windows-runtime',
  sourceTree: {
    ok: tree.ok === true,
    reuseLabel: tree.reuseLabel || null,
    method: tree.method || null,
    commit: tree.commit || null,
    expectedCommit: tree.expectedCommit || null,
    path: tree.ok ? 'upstream/trees/opa' : null,
    note: 'Source reused from sibling Lab tree (SMV preferred). Not a fresh clone.',
    error: tree.ok ? null : (tree.stderr || '').slice(0, 2000),
  },
  runtimeBinary: {
    ok: runtime.ok === true,
    version: PIN.runtimeVersion,
    tag: PIN.runtimeTag,
    url: PIN.runtimeUrl,
    path: runtime.ok ? 'upstream/opa-bin/opa.exe' : null,
    sha256: runtime.sha256 || null,
    reused: runtime.reused === true,
    note: 'Host has no Go; Bypass bin/opa is Linux ELF; Docker engine unavailable — use official Windows release binary for policy eval.',
    error: runtime.ok ? null : (runtime.stderr || '').slice(0, 2000),
  },
  license: licenseSrc
    ? {
        path: path.relative(root, licenseSrc).replace(/\\/g, '/'),
        sha256: sha256File(licenseSrc),
      }
    : null,
  SOURCE_ARCHIVED: tree.ok === true && runtime.ok === true,
  UPSTREAM_VERIFIED: false,
  NATIVE_TEST: 'NOT_RUN',
  REPLACE_R5591: false,
  formalPassAdded: false,
};

fs.writeFileSync(path.join(evidenceDir, 'U04-ACQUIRE.json'), `${JSON.stringify(report, null, 2)}\n`);
fs.writeFileSync(
  path.join(root, 'upstream', 'manifests', 'U04-OPA-PIN.json'),
  `${JSON.stringify(
    {
      id: 'U04',
      name: 'OPA',
      sourceCommit: report.sourceTree.commit,
      sourceReuse: report.sourceTree.reuseLabel,
      runtimeVersion: PIN.runtimeVersion,
      runtimeTag: PIN.runtimeTag,
      runtimeSha256: runtime.sha256 || null,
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
      sourceCommit: report.sourceTree.commit,
      reuseLabel: report.sourceTree.reuseLabel,
      runtimeVersion: PIN.runtimeVersion,
      runtimeSha256: runtime.sha256 || null,
    },
    null,
    2,
  ),
);

if (!report.SOURCE_ARCHIVED) process.exitCode = 1;

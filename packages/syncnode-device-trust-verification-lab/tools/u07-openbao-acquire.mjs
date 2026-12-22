/**
 * U07 OpenBao — official source shallow clone + Windows amd64 binary pin.
 * Does not flip DEVICE_TRUST_VERIFIED; does not claim UPSTREAM_VERIFIED.
 */
import {createHash} from 'node:crypto';
import {execFileSync, spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const trees = path.join(root, 'upstream', 'trees');
const binDir = path.join(root, 'upstream', 'openbao-bin');
const evidenceDir = path.join(root, 'evidence', 'u07-openbao');
const dest = path.join(trees, 'openbao');

const PIN = {
  id: 'U07',
  name: 'OpenBao',
  layer: 'L07',
  officialSource: 'https://github.com/openbao/openbao',
  version: '2.7.3',
  tag: 'v2.7.3',
  windowsZipUrl:
    'https://github.com/openbao/openbao/releases/download/v2.7.3/openbao_2.7.3_windows_amd64.zip',
  windowsZipSha256: '969e4872b21eeee7c9b4cd312e77027e624528ca7bc9dc2361311b97e34e6e90',
};

function sha256File(p) {
  return createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

function ensureDir(d) {
  fs.mkdirSync(d, {recursive: true});
}

function download(url, outPath) {
  ensureDir(path.dirname(outPath));
  if (fs.existsSync(outPath) && fs.statSync(outPath).size > 1_000_000) {
    return {ok: true, reused: true};
  }
  const curl = spawnSync('curl', ['-fsSL', '-L', '-o', outPath, url], {encoding: 'utf8'});
  if (curl.status === 0 && fs.existsSync(outPath) && fs.statSync(outPath).size > 1_000_000) {
    return {ok: true, reused: false};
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
    return {ok: true, reused: false};
  }
  return {ok: false, stderr: `${curl.stderr || ''}\n${ps.stderr || ps.stdout || ''}`};
}

function cloneOrReuse() {
  ensureDir(trees);
  if (fs.existsSync(path.join(dest, '.git'))) {
    const commit = execFileSync('git', ['-C', dest, 'rev-parse', 'HEAD'], {encoding: 'utf8'}).trim();
    return {ok: true, reused: true, commit};
  }
  if (fs.existsSync(dest)) fs.rmSync(dest, {recursive: true, force: true});
  const r = spawnSync(
    'git',
    ['clone', '--depth=1', '--branch', PIN.tag, PIN.officialSource, dest],
    {encoding: 'utf8'},
  );
  if (r.status === 0) {
    const commit = execFileSync('git', ['-C', dest, 'rev-parse', 'HEAD'], {encoding: 'utf8'}).trim();
    return {ok: true, reused: false, commit, tagUsed: PIN.tag};
  }
  return {ok: false, stderr: (r.stderr || r.stdout || '').slice(0, 2000)};
}

function extractBinary(zipPath) {
  ensureDir(binDir);
  const exe = path.join(binDir, 'bao.exe');
  if (fs.existsSync(exe) && fs.statSync(exe).size > 1_000_000) {
    return {ok: true, reused: true, exe};
  }
  const expand = spawnSync(
    'powershell',
    [
      '-NoProfile',
      '-Command',
      `Expand-Archive -Path '${zipPath}' -DestinationPath '${binDir}' -Force`,
    ],
    {encoding: 'utf8'},
  );
  if (expand.status !== 0) {
    return {ok: false, stderr: expand.stderr || expand.stdout || 'expand failed'};
  }
  // find bao.exe
  function findExe(dir) {
    for (const n of fs.readdirSync(dir)) {
      const p = path.join(dir, n);
      const st = fs.statSync(p);
      if (st.isDirectory()) {
        const f = findExe(p);
        if (f) return f;
      } else if (n.toLowerCase() === 'bao.exe') {
        return p;
      }
    }
    return null;
  }
  const found = findExe(binDir);
  if (!found) return {ok: false, stderr: 'bao.exe not found in zip'};
  if (path.resolve(found) !== path.resolve(exe)) {
    fs.copyFileSync(found, exe);
  }
  return {ok: true, reused: false, exe};
}

ensureDir(evidenceDir);
ensureDir(path.join(root, 'upstream', 'manifests'));
ensureDir(path.join(root, 'upstream', 'licenses'));

console.error('[U07] acquiring OpenBao…');
const clone = cloneOrReuse();
const zipPath = path.join(binDir, `openbao_${PIN.version}_windows_amd64.zip`);
const dl = download(PIN.windowsZipUrl, zipPath);
let zipSha = null;
let zipMatch = false;
let extract = {ok: false};
if (dl.ok) {
  zipSha = sha256File(zipPath);
  zipMatch = zipSha.toLowerCase() === PIN.windowsZipSha256.toLowerCase();
  if (zipMatch) extract = extractBinary(zipPath);
}

const licenseSrc = clone.ok
  ? ['LICENSE', 'LICENSE.txt', 'LICENSE.md'].map((n) => path.join(dest, n)).find((p) => fs.existsSync(p))
  : null;
if (licenseSrc) {
  fs.copyFileSync(licenseSrc, path.join(root, 'upstream', 'licenses', 'U07-OPENBAO-LICENSE.txt'));
}

const report = {
  id: 'U07',
  name: 'OpenBao',
  officialSource: PIN.officialSource,
  version: PIN.version,
  tag: PIN.tag,
  obtainedAt: new Date().toISOString(),
  acquireMethod: 'shallow-clone+windows-zip',
  clone: {
    ok: clone.ok === true,
    reused: clone.reused === true,
    commit: clone.commit || null,
    tagUsed: clone.tagUsed || PIN.tag,
    path: clone.ok ? 'upstream/trees/openbao' : null,
    error: clone.ok ? null : (clone.stderr || '').slice(0, 2000),
  },
  binary: {
    ok: extract.ok === true && zipMatch,
    zipSha256: zipSha,
    zipSha256Expected: PIN.windowsZipSha256,
    zipSha256Match: zipMatch,
    path: extract.ok ? 'upstream/openbao-bin/bao.exe' : null,
    downloadOk: dl.ok === true,
    error: extract.ok && zipMatch ? null : extract.stderr || dl.stderr || 'zip/hash/extract failed',
  },
  license: licenseSrc
    ? {path: path.relative(root, licenseSrc).replace(/\\/g, '/'), sha256: sha256File(licenseSrc)}
    : null,
  SOURCE_ARCHIVED: clone.ok === true && extract.ok === true && zipMatch,
  UPSTREAM_VERIFIED: false,
  NATIVE_TEST: 'NOT_RUN',
  REPLACE_R5591: false,
  formalPassAdded: false,
};

fs.writeFileSync(path.join(evidenceDir, 'U07-ACQUIRE.json'), `${JSON.stringify(report, null, 2)}\n`);
fs.writeFileSync(
  path.join(root, 'upstream', 'manifests', 'U07-OPENBAO-PIN.json'),
  `${JSON.stringify(
    {
      id: 'U07',
      name: 'OpenBao',
      version: PIN.version,
      tag: PIN.tag,
      commit: clone.commit || null,
      windowsZipSha256: zipSha,
      windowsZipSha256Expected: PIN.windowsZipSha256,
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
      zipSha256Match: zipMatch,
    },
    null,
    2,
  ),
);

if (!report.SOURCE_ARCHIVED) process.exitCode = 1;

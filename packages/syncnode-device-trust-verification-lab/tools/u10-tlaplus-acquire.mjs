/**
 * U10 TLA+ — official tag archive + tla2tools.jar pin (Device Trust Verification Lab).
 * Prefer GitHub tag tarball over full git clone (repo is large; host disk constrained).
 * Does not replace R5.59.1; does not flip DEVICE_TRUST_VERIFIED; does not claim UPSTREAM_VERIFIED.
 */
import {createHash} from 'node:crypto';
import {execFileSync, spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const trees = path.join(root, 'upstream', 'trees');
const toolDir = path.join(root, 'upstream', 'tlc');
const evidenceDir = path.join(root, 'evidence', 'u10-tlaplus');
const dest = path.join(trees, 'tlaplus');

const PIN = {
  id: 'U10',
  name: 'TLA+',
  layer: 'L03',
  officialSource: 'https://github.com/tlaplus/tlaplus',
  version: '1.8.0',
  tag: 'v1.8.0',
  archiveUrl: 'https://github.com/tlaplus/tlaplus/archive/refs/tags/v1.8.0.tar.gz',
  jarUrl: 'https://github.com/tlaplus/tlaplus/releases/download/v1.8.0/tla2tools.jar',
  // sha1 from upstream Clarke release notes
  jarSha1Expected: 'e7d7d8591a73fc3caaf03d7f10db883d9bf2665b',
};

function sha256File(p) {
  return createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

function sha1File(p) {
  return createHash('sha1').update(fs.readFileSync(p)).digest('hex');
}

function ensureDir(d) {
  fs.mkdirSync(d, {recursive: true});
}

function download(url, outPath) {
  ensureDir(path.dirname(outPath));
  const curl = spawnSync('curl', ['-fsSL', '-L', '-o', outPath, url], {encoding: 'utf8'});
  if (curl.status === 0 && fs.existsSync(outPath) && fs.statSync(outPath).size > 0) {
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
  if (ps.status === 0 && fs.existsSync(outPath) && fs.statSync(outPath).size > 0) {
    return {ok: true};
  }
  return {ok: false, stderr: `${curl.stderr || ''}\n${ps.stderr || ps.stdout || ''}`};
}

function resolveTagCommit() {
  const api = `https://api.github.com/repos/tlaplus/tlaplus/git/refs/tags/${PIN.tag}`;
  const r = spawnSync('curl', ['-fsSL', '-H', 'Accept: application/vnd.github+json', api], {
    encoding: 'utf8',
  });
  if (r.status !== 0) return null;
  try {
    const j = JSON.parse(r.stdout);
    // annotated tags point to tag object; peel via object.url if needed
    if (j.object?.type === 'commit') return j.object.sha;
    if (j.object?.type === 'tag' && j.object?.url) {
      const t = spawnSync('curl', ['-fsSL', '-H', 'Accept: application/vnd.github+json', j.object.url], {
        encoding: 'utf8',
      });
      if (t.status === 0) {
        const tj = JSON.parse(t.stdout);
        return tj.object?.sha || null;
      }
    }
    return j.object?.sha || null;
  } catch {
    return null;
  }
}

function extractArchive(archivePath) {
  ensureDir(trees);
  if (fs.existsSync(dest)) fs.rmSync(dest, {recursive: true, force: true});
  const tmp = path.join(trees, `_tlaplus_extract_${Date.now()}`);
  ensureDir(tmp);
  // tar.gz via tar (Windows 10+ has tar)
  const r = spawnSync('tar', ['-xzf', archivePath, '-C', tmp], {encoding: 'utf8'});
  if (r.status !== 0) {
    return {ok: false, stderr: r.stderr || r.stdout || 'tar failed'};
  }
  const kids = fs.readdirSync(tmp);
  const inner = kids.find((k) => k.startsWith('tlaplus-')) || kids[0];
  if (!inner) return {ok: false, stderr: 'empty archive'};
  fs.renameSync(path.join(tmp, inner), dest);
  fs.rmSync(tmp, {recursive: true, force: true});
  return {ok: true};
}

function archiveOrReuse(expectedCommit) {
  const marker = path.join(dest, 'LICENSE');
  if (fs.existsSync(marker) && fs.existsSync(path.join(dest, '.dtlab-pin.json'))) {
    const pin = JSON.parse(fs.readFileSync(path.join(dest, '.dtlab-pin.json'), 'utf8'));
    return {
      ok: true,
      reused: true,
      commit: pin.commit || expectedCommit,
      path: dest,
    };
  }
  const archivePath = path.join(toolDir, `tlaplus-${PIN.tag}.tar.gz`);
  if (!fs.existsSync(archivePath)) {
    const d = download(PIN.archiveUrl, archivePath);
    if (!d.ok) return {ok: false, stderr: d.stderr};
  }
  const ex = extractArchive(archivePath);
  if (!ex.ok) return ex;
  fs.writeFileSync(
    path.join(dest, '.dtlab-pin.json'),
    `${JSON.stringify({tag: PIN.tag, commit: expectedCommit, archiveUrl: PIN.archiveUrl}, null, 2)}\n`,
  );
  return {
    ok: true,
    reused: false,
    commit: expectedCommit,
    path: dest,
    archiveSha256: sha256File(archivePath),
  };
}

function fetchJar() {
  ensureDir(toolDir);
  const jarPath = path.join(toolDir, 'tla2tools.jar');
  if (fs.existsSync(jarPath)) {
    const sha1 = sha1File(jarPath);
    return {
      ok: sha1 === PIN.jarSha1Expected,
      reused: true,
      path: jarPath,
      sha1,
      sha256: sha256File(jarPath),
      error: sha1 === PIN.jarSha1Expected ? null : `sha1 mismatch: ${sha1}`,
    };
  }
  const d = download(PIN.jarUrl, jarPath);
  if (!d.ok) return {ok: false, stderr: d.stderr};
  const sha1 = sha1File(jarPath);
  return {
    ok: sha1 === PIN.jarSha1Expected,
    reused: false,
    path: jarPath,
    sha1,
    sha256: sha256File(jarPath),
    error: sha1 === PIN.jarSha1Expected ? null : `sha1 mismatch got=${sha1} expected=${PIN.jarSha1Expected}`,
  };
}

ensureDir(toolDir);
ensureDir(evidenceDir);
ensureDir(path.join(root, 'upstream', 'manifests'));
ensureDir(path.join(root, 'upstream', 'licenses'));

console.error('[U10] resolving tag commit…');
const commit = resolveTagCommit();
console.error(`[U10] commit=${commit || 'UNKNOWN'}`);

console.error('[U10] fetching tla2tools.jar…');
const jar = fetchJar();
console.error(`[U10] jar ok=${jar.ok} sha1=${jar.sha1 || jar.error}`);

console.error('[U10] fetching / extracting source archive…');
const tree = archiveOrReuse(commit);
console.error(`[U10] tree ok=${tree.ok} reused=${tree.reused}`);

const licensePath = ['LICENSE', 'LICENSE.md']
  .map((n) => path.join(dest, n))
  .find((p) => fs.existsSync(p));

const report = {
  id: 'U10',
  name: 'TLA+',
  layer: 'L03',
  officialSource: PIN.officialSource,
  version: PIN.version,
  tag: PIN.tag,
  obtainedAt: new Date().toISOString(),
  acquireMethod: 'github-tag-tarball+release-jar',
  clone: {
    ok: tree.ok === true,
    reused: tree.reused === true,
    commit: tree.commit || commit,
    path: tree.ok ? 'upstream/trees/tlaplus' : null,
    archiveSha256: tree.archiveSha256 || null,
    error: tree.ok ? null : (tree.stderr || '').slice(0, 2000),
  },
  tla2toolsJar: {
    ok: jar.ok === true,
    reused: jar.reused === true,
    url: PIN.jarUrl,
    path: jar.path ? path.relative(root, jar.path).replace(/\\/g, '/') : null,
    sha1: jar.sha1 || null,
    sha256: jar.sha256 || null,
    sha1Expected: PIN.jarSha1Expected,
    error: jar.error || jar.stderr || null,
  },
  license: licensePath
    ? {path: path.relative(root, licensePath).replace(/\\/g, '/'), sha256: sha256File(licensePath)}
    : null,
  SOURCE_ARCHIVED: tree.ok === true && jar.ok === true,
  UPSTREAM_VERIFIED: false,
  NATIVE_TEST: 'NOT_RUN',
  REPLACE_R5591: false,
  formalPassAdded: false,
  note: 'SOURCE_ARCHIVED = tag tarball extracted + tla2tools.jar sha1 match. Full git clone avoided for disk.',
};

if (licensePath) {
  fs.copyFileSync(licensePath, path.join(root, 'upstream', 'licenses', 'U10-TLAPLUS-LICENSE.txt'));
}

fs.writeFileSync(path.join(evidenceDir, 'U10-ACQUIRE.json'), `${JSON.stringify(report, null, 2)}\n`);
fs.writeFileSync(
  path.join(root, 'upstream', 'manifests', 'U10-TLAPLUS-PIN.json'),
  `${JSON.stringify(
    {
      id: 'U10',
      name: 'TLA+',
      version: PIN.version,
      tag: PIN.tag,
      commit: report.clone.commit || null,
      jarUrl: PIN.jarUrl,
      jarSha1: jar.sha1 || null,
      jarSha256: jar.sha256 || null,
      archiveUrl: PIN.archiveUrl,
      archiveSha256: report.clone.archiveSha256 || null,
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
      commit: report.clone.commit || null,
      jarSha1: jar.sha1 || null,
      jarOk: jar.ok === true,
      treeOk: tree.ok === true,
    },
    null,
    2,
  ),
);

if (!report.SOURCE_ARCHIVED) process.exitCode = 1;

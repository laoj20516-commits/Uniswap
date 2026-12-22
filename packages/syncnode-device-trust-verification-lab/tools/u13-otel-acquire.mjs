/**
 * U13 OpenTelemetry — official opentelemetry-js shallow clone + npm pack pins.
 * Runtime pin: SDK 2.12.1 (Node 22.13 lab host; 3.x requires >=22.15).
 * Does not flip DEVICE_TRUST_VERIFIED; does not claim UPSTREAM_VERIFIED.
 */
import {createHash} from 'node:crypto';
import {execFileSync, spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const trees = path.join(root, 'upstream', 'trees');
const packDir = path.join(root, 'upstream', 'npm-pack');
const evidenceDir = path.join(root, 'evidence', 'u13-otel');
const dest = path.join(trees, 'opentelemetry-js');

const PIN = {
  id: 'U13',
  name: 'OpenTelemetry',
  layer: 'L10',
  officialSource: 'https://github.com/open-telemetry/opentelemetry-js',
  tag: 'experimental/v0.208.0',
  sdkVersion: '2.12.1',
  apiVersion: '1.9.0',
  packages: [
    '@opentelemetry/api@1.9.0',
    '@opentelemetry/sdk-trace-base@2.12.1',
    '@opentelemetry/sdk-trace-node@2.12.1',
    '@opentelemetry/resources@2.12.1',
    '@opentelemetry/sdk-metrics@2.12.1',
  ],
  note: 'SDK 2.12.1 chosen for Node 22.13.1 lab host; OTel JS 3.x engine requires >=22.15.0.',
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

  // Prefer release tag that contains 2.12.1 SDK packages
  const attempts = ['v2.12.1', 'sdk-trace-node@2.12.1', PIN.tag];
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

  // Fallback: npm pack only + record gitHead from registry
  return {ok: false, stderr: last, npmOnlyFallback: true};
}

function npmPackAll() {
  ensureDir(packDir);
  const results = [];
  for (const spec of PIN.packages) {
    const r = spawnSync('npm', ['pack', spec, '--json'], {
      cwd: packDir,
      encoding: 'utf8',
      shell: true,
    });
    if (r.status !== 0) {
      results.push({spec, ok: false, stderr: (r.stderr || r.stdout || '').slice(0, 500)});
      continue;
    }
    const name = spec.split('@').slice(0, -1).join('@').replace('@', '').replace('/', '-');
    const ver = spec.split('@').pop();
    const tgz = fs
      .readdirSync(packDir)
      .filter((f) => f.endsWith('.tgz') && f.includes(ver))
      .find((f) => f.includes(name.replace('@opentelemetry-', 'opentelemetry-')) || f.includes(name));
    // npm pack names: opentelemetry-sdk-trace-node-2.12.1.tgz
    const alt = fs
      .readdirSync(packDir)
      .filter((f) => f.endsWith(`-${ver}.tgz`))
      .find((f) => {
        const pkg = spec.replace(/^@/, '').replace('/', '-');
        return f.startsWith(pkg) || f.includes(pkg.split('-').slice(-2).join('-'));
      });
    const file = tgz || alt;
    if (!file) {
      results.push({spec, ok: false, stderr: 'tgz not found'});
      continue;
    }
    results.push({spec, ok: true, file, sha256: sha256File(path.join(packDir, file))});
  }
  return results;
}

ensureDir(evidenceDir);
ensureDir(path.join(root, 'upstream', 'manifests'));
ensureDir(path.join(root, 'upstream', 'licenses'));

console.error('[U13] acquiring OpenTelemetry…');
let clone = cloneOrReuse();
if (!clone.ok && clone.npmOnlyFallback) {
  // Still archive via npm pack; record expected gitHead for sdk-trace-node
  const gh = spawnSync('npm', ['view', `@opentelemetry/sdk-trace-node@${PIN.sdkVersion}`, 'gitHead'], {
    encoding: 'utf8',
    shell: true,
  });
  clone = {
    ok: true,
    reused: false,
    commit: (gh.stdout || '').trim() || null,
    tagUsed: `npm:@opentelemetry/sdk-trace-node@${PIN.sdkVersion}`,
    method: 'npm-pack-only',
    note: 'git clone tags missed; SOURCE_ARCHIVED via npm pack + gitHead',
  };
}

const packs = npmPackAll();
const packsOk = packs.every((p) => p.ok);

const licenseSrc = fs.existsSync(path.join(dest, 'LICENSE'))
  ? path.join(dest, 'LICENSE')
  : fs.existsSync(path.join(dest, 'LICENSE.md'))
    ? path.join(dest, 'LICENSE.md')
    : null;
if (licenseSrc) {
  fs.copyFileSync(licenseSrc, path.join(root, 'upstream', 'licenses', 'U13-OTEL-LICENSE.txt'));
}

const report = {
  id: 'U13',
  name: 'OpenTelemetry',
  officialSource: PIN.officialSource,
  sdkVersion: PIN.sdkVersion,
  apiVersion: PIN.apiVersion,
  tag: clone.tagUsed || PIN.tag,
  obtainedAt: new Date().toISOString(),
  acquireMethod: clone.method || 'shallow-clone+npm-pack',
  clone: {
    ok: clone.ok === true,
    reused: clone.reused === true,
    commit: clone.commit || null,
    tagUsed: clone.tagUsed || null,
    path: fs.existsSync(dest) ? 'upstream/trees/opentelemetry-js' : null,
    error: clone.ok ? null : (clone.stderr || '').slice(0, 2000),
    note: clone.note || PIN.note,
  },
  npmPack: packs,
  license: licenseSrc
    ? {path: path.relative(root, licenseSrc).replace(/\\/g, '/'), sha256: sha256File(licenseSrc)}
    : null,
  SOURCE_ARCHIVED: packsOk,
  UPSTREAM_VERIFIED: false,
  NATIVE_TEST: 'NOT_RUN',
  NODE_ENGINE_NOTE: PIN.note,
  REPLACE_R5591: false,
  formalPassAdded: false,
};

fs.writeFileSync(path.join(evidenceDir, 'U13-ACQUIRE.json'), `${JSON.stringify(report, null, 2)}\n`);
fs.writeFileSync(
  path.join(root, 'upstream', 'manifests', 'U13-OTEL-PIN.json'),
  `${JSON.stringify(
    {
      id: 'U13',
      name: 'OpenTelemetry',
      sdkVersion: PIN.sdkVersion,
      apiVersion: PIN.apiVersion,
      commit: clone.commit || null,
      packages: PIN.packages,
      npmPackSha256: Object.fromEntries(packs.filter((p) => p.ok).map((p) => [p.spec, p.sha256])),
      licenseSha256: report.license?.sha256 || null,
      officialSource: PIN.officialSource,
      SOURCE_ARCHIVED: report.SOURCE_ARCHIVED,
      UPSTREAM_VERIFIED: false,
      NODE_ENGINE_NOTE: PIN.note,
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
      sdkVersion: PIN.sdkVersion,
      commit: clone.commit || null,
      packsOk,
    },
    null,
    2,
  ),
);

if (!report.SOURCE_ARCHIVED) process.exitCode = 1;

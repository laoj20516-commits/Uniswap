#!/usr/bin/env node
/**
 * P08 — SQLite archived C tree compile smoke (Docker gcc).
 * Does not mutate upstream/sqlite; builds in a container workdir.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const sqliteDir = join(root, 'upstream', 'sqlite');
const binDir = join(root, 'evidence', 'f01-archive', 'bin');
const evidenceDir = join(root, 'evidence', 'f01-archive');
const image = 'debian:bookworm-slim';

mkdirSync(binDir, { recursive: true });

function run(cmd, args, opts = {}) {
  return spawnSync(cmd, args, {
    encoding: 'utf8',
    shell: false,
    maxBuffer: 64 * 1024 * 1024,
    ...opts,
  });
}

const script = `
set -eux
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq --no-install-recommends gcc make libc6-dev tcl dos2unix
mkdir -p /tmp/sqlite-build
cp -a /src/. /tmp/sqlite-build/
cd /tmp/sqlite-build
# Windows checkout: CRLF + missing +x breaks autosetup / TCL codegen
find . -type f \\( -name '*.tcl' -o -name '*.sh' -o -name 'configure' -o -name 'auto.def' -o -path './autosetup/*' \\) -print0 | xargs -0 dos2unix -q
chmod -R a+x autosetup
chmod a+x configure
sh ./configure --disable-readline --disable-load-extension
make -j"$(nproc)" sqlite3
./sqlite3 :memory: "select sqlite_version();" | tee /out/sqlite_version.txt
cp ./sqlite3 /out/sqlite3-smoke
wc -c /out/sqlite3-smoke | tee /out/sqlite_smoke_size.txt
echo SMOKE_OK
`;

console.log('P08 pull/ensure', image);
const pull = run('docker', ['pull', image]);
if (pull.status !== 0) {
  console.error(pull.stderr || pull.stdout);
  process.exit(1);
}

console.log('P08 configure+make sqlite3 in container');
const r = run('docker', [
  'run',
  '--rm',
  '--network',
  'bridge',
  '-v',
  `${sqliteDir}:/src:ro`,
  '-v',
  `${binDir}:/out`,
  image,
  'bash',
  '-lc',
  script,
]);

const out = ((r.stdout || '') + (r.stderr || '')).trim();
console.log(out.slice(-2000));
const versionFile = join(binDir, 'sqlite_version.txt');
const binFile = join(binDir, 'sqlite3-smoke');
const ok =
  r.status === 0 &&
  existsSync(binFile) &&
  existsSync(versionFile) &&
  out.includes('SMOKE_OK');

const version = existsSync(versionFile) ? readFileSync(versionFile, 'utf8').trim() : null;
const report = {
  generatedAt: new Date().toISOString(),
  image,
  ok,
  status: r.status,
  version,
  binary: 'evidence/f01-archive/bin/sqlite3-smoke',
  detail: out.slice(-2500),
};
writeFileSync(join(evidenceDir, 'sqlite-c-smoke-report.json'), JSON.stringify(report, null, 2));

const manifestPath = join(root, 'UPSTREAM-MANIFEST.json');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
for (const c of manifest.components) {
  if (c.id !== 'sqlite') continue;
  c.build = {
    attempted: true,
    ok,
    verdict: ok ? 'C_COMPILE_SMOKE' : 'FAILED',
    detail: `docker ${image} ./configure --disable-tcl && make sqlite3; version=${version}`,
  };
  c.statuses.BUILD_VERIFIED = ok;
  c.statuses.INTEGRATION_VERIFIED = false;
  c.statuses.REGRESSION_VERIFIED = false;
  c.integration = {
    status: ok ? 'C_SMOKE_ONLY' : 'FAILED',
    note: 'C CLI smoke of archived tree; lab runtime still uses Python stdlib sqlite3 (RuntimeStore)',
  };
}
writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));

const f01Path = join(evidenceDir, 'f01-status.json');
const f01 = JSON.parse(readFileSync(f01Path, 'utf8'));
const verified = new Set(f01['F01-08_build_verified'] || []);
if (ok) verified.add('sqlite');
f01['F01-08_build_verified'] = [...verified];
f01['F01-08_build_partial'] = (f01['F01-08_build_partial'] || []).filter((x) => x !== 'sqlite');
f01.P08_sqlite_c_smoke = ok ? 'PASS' : 'FAIL';
writeFileSync(f01Path, JSON.stringify(f01, null, 2));

console.log(JSON.stringify({ P08: ok ? 'PASS' : 'FAIL', version }, null, 2));
process.exit(ok ? 0 : 1);

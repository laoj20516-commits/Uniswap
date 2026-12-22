/**
 * IR04 P0 — separate acceptance lanes for SQLite (source vs runtime) and
 * OpenSSL (source / CLI / Node). Does not conflate versions; does not formal PASS.
 */
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const reviewDir = path.join(root, 'review');
const evidenceDir = path.join(root, 'evidence', 'p0-remediation');

function readJson(p) {
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}
function writeJson(p, obj) {
  fs.mkdirSync(path.dirname(p), {recursive: true});
  fs.writeFileSync(p, `${JSON.stringify(obj, null, 2)}\n`);
}

const now = new Date().toISOString();
const u06 = readJson(path.join(root, 'upstream', 'manifests', 'U06-SQLITE-PIN.json'));
const u08 = readJson(path.join(root, 'upstream', 'manifests', 'U08-OPENSSL-PIN.json'));

let sqliteRuntime = null;
try {
  const {DatabaseSync} = await import('node:sqlite');
  const db = new DatabaseSync(':memory:');
  sqliteRuntime = db.prepare('select sqlite_version() as v').get()?.v || null;
  db.close?.();
} catch (e) {
  sqliteRuntime = `error:${String(e?.message || e)}`;
}

const nodeOpenSsl = process.versions.openssl || null;
let cliOpenSsl = null;
let cliPath = null;
const cliPointer = path.join(root, 'upstream', 'openssl-bin', 'OPENSSL_CLI_PATH.txt');
if (fs.existsSync(cliPointer)) {
  cliPath = fs.readFileSync(cliPointer, 'utf8').trim();
} else {
  cliPath = 'C:\\Program Files\\Git\\usr\\bin\\openssl.exe';
}
if (cliPath && fs.existsSync(cliPath)) {
  const v = spawnSync(cliPath, ['version'], {encoding: 'utf8'});
  cliOpenSsl = `${v.stdout || ''}${v.stderr || ''}`.trim();
}

const sourceTree = path.join(root, 'upstream', 'trees', 'sqlite');
const opensslTree = path.join(root, 'upstream', 'trees', 'openssl');

const sqliteLanes = {
  id: 'IR04-SQLITE-LANES',
  generatedAt: now,
  formalPass: false,
  UPSTREAM_VERIFIED: false,
  policy: 'Source tree and node:sqlite runtime MUST be accepted on separate lanes — never treat one as the other',
  lanes: [
    {
      lane: 'SOURCE',
      artifact: 'upstream/trees/sqlite',
      version: u06.sourceVersion || '3.56.0',
      commit: u06.commit || null,
      treePresent: fs.existsSync(sourceTree),
      acceptanceCriterion: 'Independent review of archived SQLite source pin + commit',
      labStatus: fs.existsSync(sourceTree) ? 'LAB_SOURCE_PRESENT' : 'SOURCE_MISSING',
      independentVerified: false,
    },
    {
      lane: 'RUNTIME',
      artifact: 'node:sqlite (Node built-in)',
      version: sqliteRuntime,
      node: process.version,
      acceptanceCriterion: 'Independent measurement of sqlite_version() on review host Node',
      labStatus: sqliteRuntime ? 'LAB_RUNTIME_MEASURED' : 'RUNTIME_ERROR',
      independentVerified: false,
    },
  ],
  conflationForbidden: true,
  versionsMatch: false,
  note: `Source ${u06.sourceVersion || '3.56.0'} ≠ runtime ${sqliteRuntime} — both recorded; neither promotes UPSTREAM_VERIFIED`,
};

const opensslLanes = {
  id: 'IR04-OPENSSL-LANES',
  generatedAt: now,
  formalPass: false,
  UPSTREAM_VERIFIED: false,
  policy: 'OpenSSL source tree, CLI binary, and Node runtime OpenSSL MUST be accepted on three separate lanes',
  lanes: [
    {
      lane: 'SOURCE',
      artifact: 'upstream/trees/openssl',
      version: u08.sourceVersion || '4.2.0-dev',
      commit: u08.commit || null,
      treePresent: fs.existsSync(opensslTree),
      acceptanceCriterion: 'Independent review of OpenSSL source pin (may be -dev tree)',
      labStatus: fs.existsSync(opensslTree) ? 'LAB_SOURCE_PRESENT' : 'SOURCE_MISSING',
      independentVerified: false,
    },
    {
      lane: 'CLI',
      artifact: cliPath,
      version: cliOpenSsl,
      acceptanceCriterion: 'Independent `openssl version` on review host CLI path',
      labStatus: cliOpenSsl ? 'LAB_CLI_MEASURED' : 'CLI_MISSING',
      independentVerified: false,
    },
    {
      lane: 'NODE_RUNTIME',
      artifact: 'process.versions.openssl',
      version: nodeOpenSsl,
      node: process.version,
      acceptanceCriterion: 'Independent Node process.versions.openssl on review host',
      labStatus: nodeOpenSsl ? 'LAB_NODE_MEASURED' : 'NODE_OPENSSL_UNKNOWN',
      independentVerified: false,
    },
  ],
  conflationForbidden: true,
  versionsMatch: false,
  note: 'Source / CLI / Node OpenSSL versions diverge by design on this host — accept each lane separately',
};

writeJson(path.join(reviewDir, 'IR04-SQLITE-LANES.json'), sqliteLanes);
writeJson(path.join(reviewDir, 'IR04-OPENSSL-LANES.json'), opensslLanes);
writeJson(path.join(evidenceDir, 'IR04-VERSION-LANES.json'), {
  generatedAt: now,
  sqlite: 'review/IR04-SQLITE-LANES.json',
  openssl: 'review/IR04-OPENSSL-LANES.json',
  formalPass: false,
});

console.log(
  JSON.stringify(
    {
      sqliteSource: sqliteLanes.lanes[0].version,
      sqliteRuntime: sqliteLanes.lanes[1].version,
      opensslSource: opensslLanes.lanes[0].version,
      opensslCli: opensslLanes.lanes[1].version,
      opensslNode: opensslLanes.lanes[2].version,
      formalPass: false,
    },
    null,
    2,
  ),
);

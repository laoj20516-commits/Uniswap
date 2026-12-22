/**
 * IR02—IR04 lab-side evidence (not independent formal verification).
 * Never sets UPSTREAM_VERIFIED / DEVICE_TRUST_VERIFIED / FINAL_RELEASE.
 */
import {createHash} from 'node:crypto';
import {execFileSync, spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const reviewDir = path.join(root, 'review');
const require = createRequire(import.meta.url);

function ensureDir(d) {
  fs.mkdirSync(d, {recursive: true});
}

function readJson(p) {
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function writeJson(p, obj) {
  fs.writeFileSync(p, `${JSON.stringify(obj, null, 2)}\n`);
}

function sha256File(p) {
  return createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

function isReparse(p) {
  try {
    if (fs.lstatSync(p).isSymbolicLink()) return true;
    if (process.platform !== 'win32') return false;
    const out = spawnSync(
      'powershell',
      [
        '-NoProfile',
        '-Command',
        `(Get-Item -LiteralPath '${p.replace(/'/g, "''")}' -Force).Attributes.ToString()`,
      ],
      {encoding: 'utf8'},
    );
    return /ReparsePoint/i.test(out.stdout || '');
  } catch {
    return false;
  }
}

function gitCommit(treePath) {
  try {
    if (fs.existsSync(path.join(treePath, '.git'))) {
      return execFileSync('git', ['-C', treePath, 'rev-parse', 'HEAD'], {encoding: 'utf8'}).trim();
    }
  } catch {
    /* ignore */
  }
  return null;
}

function npmInstalledVersion(spec) {
  try {
    const pkgPath = require.resolve(`${spec}/package.json`);
    return readJson(pkgPath).version;
  } catch {
    return null;
  }
}

ensureDir(reviewDir);
const now = new Date().toISOString();
const candidates = readJson(path.join(root, 'upstream', 'UPSTREAM-CANDIDATES.json'));

const TREE_BY_ID = {
  U01: 'xstate',
  U02: 'simplewebauthn',
  U03: 'jose',
  U04: 'opa',
  U05: 'zod',
  U06: 'sqlite',
  U07: 'openbao',
  U08: 'openssl',
  U09: 'webcrypto',
  U10: 'tlaplus',
  U11: 'playwright',
  U12: 'vitest',
  U13: 'opentelemetry-js',
  U14: 'fast-check',
};

const NPM_BY_ID = {
  U01: 'xstate',
  U02: '@simplewebauthn/server',
  U03: 'jose',
  U05: 'zod',
  U11: 'playwright',
  U12: 'vitest',
  U13: '@opentelemetry/sdk-trace-node',
  U14: 'fast-check',
};

const ACQUIRE_SCRIPT = {
  U01: 'u01:acquire',
  U02: 'u02:acquire',
  U03: 'u03:acquire',
  U04: 'u04:acquire',
  U05: 'u05:acquire',
  U06: 'u06:acquire',
  U07: 'u07:acquire',
  U08: 'u08:acquire',
  U09: 'u09:acquire',
  U10: 'u10:acquire',
  U11: 'u11:acquire',
  U12: 'u12:acquire',
  U13: 'u13:acquire',
  U14: 'u14:acquire',
};

// --- IR02 ---
const ir02Rows = [];
for (const c of candidates.components) {
  const pinPath = c.pinManifest ? path.join(root, c.pinManifest) : null;
  const pin = pinPath && fs.existsSync(pinPath) ? readJson(pinPath) : null;
  const treeName = TREE_BY_ID[c.id];
  const treePath = treeName ? path.join(root, 'upstream', 'trees', treeName) : null;
  const treeExists = treePath ? fs.existsSync(treePath) : false;
  const junction = treeExists ? isReparse(treePath) : false;
  const liveCommit = treeExists ? gitCommit(treePath) : null;
  const pinnedCommit = c.commit || c.sourceCommit || pin?.commit || null;
  const commitMatch =
    pinnedCommit && liveCommit ? pinnedCommit.toLowerCase() === liveCommit.toLowerCase() : null;
  const npmName = NPM_BY_ID[c.id];
  const npmVer = npmName ? npmInstalledVersion(npmName) : null;
  const expectedNpm = c.version || c.sdkVersion || pin?.version || pin?.sdkVersion || null;
  const npmMatch = npmVer && expectedNpm ? npmVer === expectedNpm || npmVer.startsWith(String(expectedNpm)) : null;
  const evidenceDir = c.evidence ? path.join(root, c.evidence) : null;
  const evidenceOk = evidenceDir ? fs.existsSync(evidenceDir) : false;

  ir02Rows.push({
    id: c.id,
    name: c.name,
    officialSource: c.officialSource,
    pinPresent: Boolean(pin),
    pinnedCommit,
    liveCommit,
    commitMatch,
    treeExists,
    junctionOrReparse: junction,
    npmPackage: npmName || null,
    npmInstalled: npmVer,
    npmExpected: expectedNpm,
    npmMatch,
    evidencePresent: evidenceOk,
    UPSTREAM_VERIFIED: false,
  });
}

const ir02CommitChecked = ir02Rows.filter((r) => r.commitMatch !== null);
const ir02CommitOk = ir02CommitChecked.filter((r) => r.commitMatch === true);
const ir02 = {
  id: 'IR02',
  name: 'Upstream authenticity (lab provenance)',
  generatedAt: now,
  status: 'LAB_PROVENANCE_REPORTED',
  pinCount: ir02Rows.filter((r) => r.pinPresent).length,
  components: ir02Rows,
  summary: {
    pinsPresent: `${ir02Rows.filter((r) => r.pinPresent).length}/14`,
    commitChecked: `${ir02CommitOk.length}/${ir02CommitChecked.length}`,
    evidenceDirs: `${ir02Rows.filter((r) => r.evidencePresent).length}/14`,
    junctions: ir02Rows.filter((r) => r.junctionOrReparse).map((r) => r.id),
  },
  UPSTREAM_VERIFIED: '0/14',
  note: 'Lab host checked pins/trees/npm versions. Independent remote authenticity / signature review still required.',
  formalPass: false,
};
writeJson(path.join(reviewDir, 'IR02-PROVENANCE.json'), ir02);

// --- IR03 ---
const treesDir = path.join(root, 'upstream', 'trees');
const treeEntries = fs.existsSync(treesDir)
  ? fs.readdirSync(treesDir).map((name) => {
      const p = path.join(treesDir, name);
      const junction = isReparse(p);
      let target = null;
      if (junction) {
        try {
          target = fs.readlinkSync(p);
        } catch {
          const ps = spawnSync(
            'powershell',
            [
              '-NoProfile',
              '-Command',
              `(Get-Item -LiteralPath '${p.replace(/'/g, "''")}').Target`,
            ],
            {encoding: 'utf8'},
          );
          target = (ps.stdout || '').trim() || null;
        }
      }
      return {
        name,
        path: `upstream/trees/${name}`,
        junctionOrReparse: junction,
        target,
        portableInReviewZip: false,
        reacquire: 'Use officialSource + npm run uXX:acquire (no sibling Lab absolute path required for official path)',
      };
    })
  : [];

const reacquireMap = {
  id: 'IR03-REACQUIRE-MAP',
  generatedAt: now,
  SELF_CONTAINED_PACKAGE: false,
  policy: 'Review Candidate does not inline junction trees. Off-host review must re-acquire via scripts below.',
  components: candidates.components.map((c) => ({
    id: c.id,
    name: c.name,
    officialSource: c.officialSource,
    acquireScript: ACQUIRE_SCRIPT[c.id] ? `npm run ${ACQUIRE_SCRIPT[c.id]}` : null,
    sourceReuseOptional: c.sourceReuse || null,
    note: c.sourceReuse
      ? 'Acquire prefers local reuse when present; falls back / documents official pin — do not require monorepo sibling for independent review'
      : 'Official shallow clone / pack path',
  })),
  trees: treeEntries,
  junctionCount: treeEntries.filter((t) => t.junctionOrReparse).length,
  status: treeEntries.some((t) => t.junctionOrReparse) ? 'OPEN_JUNCTIONS_PRESENT' : 'NO_JUNCTIONS',
  UPSTREAM_VERIFIED: false,
  formalPass: false,
};
writeJson(path.join(reviewDir, 'IR03-REACQUIRE-MAP.json'), reacquireMap);

const ir03 = {
  id: 'IR03',
  name: 'Junction independence',
  generatedAt: now,
  status: reacquireMap.status,
  junctionCount: reacquireMap.junctionCount,
  SELF_CONTAINED_PACKAGE: false,
  reacquireMap: 'review/IR03-REACQUIRE-MAP.json',
  mitigation: 'Portable path = officialSource + acquire scripts; Review ZIP intentionally omits trees',
  formalPass: false,
};
writeJson(path.join(reviewDir, 'IR03-JUNCTION.json'), ir03);

// --- IR04 ---
let sqliteRuntime = null;
try {
  const {DatabaseSync} = await import('node:sqlite');
  const db = new DatabaseSync(':memory:');
  const row = db.prepare('select sqlite_version() as v').get();
  sqliteRuntime = row?.v || null;
  db.close?.();
} catch (e) {
  sqliteRuntime = `error:${String(e?.message || e)}`;
}

const nodeOpenSsl = process.versions.openssl || null;
let cliOpenSsl = null;
const cliPointer = path.join(root, 'upstream', 'openssl-bin', 'OPENSSL_CLI_PATH.txt');
const cliPath = fs.existsSync(cliPointer)
  ? fs.readFileSync(cliPointer, 'utf8').trim()
  : 'C:\\Program Files\\Git\\usr\\bin\\openssl.exe';
if (fs.existsSync(cliPath)) {
  const v = spawnSync(cliPath, ['version'], {encoding: 'utf8'});
  cliOpenSsl = `${v.stdout || ''}${v.stderr || ''}`.trim();
}

const u06Pin = readJson(path.join(root, 'upstream', 'manifests', 'U06-SQLITE-PIN.json'));
const u08Pin = readJson(path.join(root, 'upstream', 'manifests', 'U08-OPENSSL-PIN.json'));

const ir04 = {
  id: 'IR04',
  name: 'Version consistency (measured skew)',
  generatedAt: now,
  status: 'RECORDED_SKEW_MUST_NOT_CONFLATE',
  SOURCE_RUNTIME_MATCH_ALL: false,
  items: [
    {
      id: 'U06',
      name: 'SQLite',
      sourceVersion: u06Pin.sourceVersion || u06Pin.version || '3.56.0',
      sourceCommit: u06Pin.commit || null,
      runtimeApi: 'node:sqlite',
      runtimeVersionMeasured: sqliteRuntime,
      match: false,
      severity: 'MUST_NOT_CONFLATE',
    },
    {
      id: 'U08',
      name: 'OpenSSL',
      sourceVersion: u08Pin.sourceVersion || '4.2.0-dev',
      sourceCommit: u08Pin.commit || null,
      cliMeasured: cliOpenSsl,
      nodeRuntimeMeasured: nodeOpenSsl,
      match: false,
      severity: 'MUST_NOT_CONFLATE',
    },
    {
      id: 'U07',
      name: 'OpenBao',
      modeDev: '-dev (legacy lab suite)',
      modeNonDev: fs.existsSync(path.join(root, 'evidence', 'u07-openbao', 'U07-OPENBAO-NONDEV-CHECK.json'))
        ? 'non-dev-file (lab experiment evidence present)'
        : 'non-dev-file PENDING — npm run u07:openbao:nondev',
      productionAcceptance: false,
      severity: 'DEV_AND_NONDEV_LAB_NOT_PRODUCTION',
    },
    {
      id: 'U13',
      name: 'OpenTelemetry',
      pinnedSdk: '2.12.1',
      node: process.version,
      note: '3.x engine requires >=22.15; lab pin is 2.12.1',
      severity: 'RECORD_ONLY',
    },
  ],
  UPSTREAM_VERIFIED: false,
  formalPass: false,
};
writeJson(path.join(reviewDir, 'IR04-VERSION-SKEW.json'), ir04);
writeJson(path.join(reviewDir, 'VERSION-SKEW-REPORT.json'), {
  ...ir04,
  id: 'VERSION-SKEW-REPORT',
  replacedBy: 'IR04-VERSION-SKEW.json',
});

// Patch IR01-IR16 matrix entries for 02-04
const matrixPath = path.join(reviewDir, 'IR01-IR16.json');
let matrix = fs.existsSync(matrixPath) ? readJson(matrixPath) : {items: []};
matrix.generatedAt = now;
matrix.UPSTREAM_VERIFIED = '0/14';
matrix.DEVICE_TRUST_VERIFIED = false;
matrix.FINAL_RELEASE = 'BLOCKED';
matrix.formalPassAdded = false;
const byId = Object.fromEntries((matrix.items || []).map((i) => [i.id, i]));
byId.IR02 = {
  id: 'IR02',
  name: 'Upstream authenticity',
  status: ir02.status,
  detail: ir02.summary,
  evidence: 'review/IR02-PROVENANCE.json',
  UPSTREAM_VERIFIED: '0/14',
  formalPass: false,
};
byId.IR03 = {
  id: 'IR03',
  name: 'Junction independence',
  status: ir03.status,
  junctionCount: ir03.junctionCount,
  evidence: 'review/IR03-REACQUIRE-MAP.json',
  SELF_CONTAINED_PACKAGE: false,
  formalPass: false,
};
byId.IR04 = {
  id: 'IR04',
  name: 'Version consistency',
  status: ir04.status,
  evidence: 'review/IR04-VERSION-SKEW.json',
  SOURCE_RUNTIME_MATCH_ALL: false,
  formalPass: false,
};
if (byId.IR14) {
  byId.IR14.VUE3_INTEGRATED = false;
  byId.IR14.VUE3_LAB_CONSOLE = fs.existsSync(path.join(root, 'web', 'console', 'index.html'));
  byId.IR14.status = byId.IR14.VUE3_LAB_CONSOLE ? 'PARTIAL_VUE3_CONSOLE' : 'OPEN';
}
matrix.items = Object.keys(byId)
  .sort()
  .map((k) => byId[k]);
matrix.summary = {
  reportedPassLike: matrix.items.filter((i) => String(i.status).includes('REPORTED_PASS')).map((i) => i.id),
  labEvidenceUpdated: ['IR02', 'IR03', 'IR04'],
  UPSTREAM_VERIFIED: '0/14',
};
writeJson(matrixPath, matrix);

// STATUS touch
const statusPath = path.join(root, 'STATUS.json');
const status = readJson(statusPath);
Object.assign(status, {
  CURRENT_COMPONENT: 'IR02-IR04',
  NEXT_COMPONENT: 'IR05_IR07',
  NEXT_PHASE: 'IR01_IR16_INDEPENDENT_REVIEW',
  IR02_STATUS: ir02.status,
  IR03_STATUS: ir03.status,
  IR04_STATUS: ir04.status,
  IR_REPORTED_PASS: '1/16',
  IR_INDEPENDENT_VERIFIED: '0/16',
  UPSTREAM_VERIFIED: '0/14',
  SELF_CONTAINED_PACKAGE: false,
  FINAL_RELEASE: 'BLOCKED',
  DEVICE_TRUST_VERIFIED: false,
  formalPassAdded: false,
  updatedAt: now,
});
writeJson(statusPath, status);

console.log(
  JSON.stringify(
    {
      IR02: ir02.status,
      pins: ir02.summary.pinsPresent,
      commits: ir02.summary.commitChecked,
      IR03: ir03.status,
      junctions: ir03.junctionCount,
      IR04: ir04.status,
      sqliteRuntime,
      nodeOpenSsl,
      UPSTREAM_VERIFIED: '0/14',
      formalPassAdded: false,
    },
    null,
    2,
  ),
);

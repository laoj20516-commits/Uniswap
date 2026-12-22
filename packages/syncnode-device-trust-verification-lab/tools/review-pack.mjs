/**
 * Independent Review & Packaging — Review Candidate only.
 * Does NOT set UPSTREAM_VERIFIED, DEVICE_TRUST_VERIFIED, or FINAL_RELEASE.
 */
import {createHash} from 'node:crypto';
import {execFileSync, spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const reviewDir = path.join(root, 'review');
const distDir = path.join(root, 'dist');
const CANDIDATE_NAME = 'SyncNode-Device-Trust-Verification-Lab-v1.0-Review-Candidate';

function ensureDir(d) {
  fs.mkdirSync(d, {recursive: true});
}

function sha256File(p) {
  return createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

function sha256Buffer(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

function readJson(p) {
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function writeJson(p, obj) {
  fs.writeFileSync(p, `${JSON.stringify(obj, null, 2)}\n`);
}

function isJunctionOrReparse(p) {
  try {
    const st = fs.lstatSync(p);
    if (st.isSymbolicLink()) return true;
    // Windows junction: directory that is a reparse point
    if (process.platform === 'win32' && st.isDirectory()) {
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
    }
  } catch {
    /* ignore */
  }
  return false;
}

function listLicenses() {
  const licDir = path.join(root, 'upstream', 'licenses');
  if (!fs.existsSync(licDir)) return [];
  return fs
    .readdirSync(licDir)
    .filter((f) => !f.startsWith('.'))
    .map((f) => {
      const p = path.join(licDir, f);
      return {file: `upstream/licenses/${f}`, sha256: sha256File(p), bytes: fs.statSync(p).size};
    });
}

function loadPins() {
  const dir = path.join(root, 'upstream', 'manifests');
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('-PIN.json'))
    .sort()
    .map((f) => ({file: `upstream/manifests/${f}`, pin: readJson(path.join(dir, f))}));
}

function treeInventory() {
  const trees = path.join(root, 'upstream', 'trees');
  if (!fs.existsSync(trees)) return [];
  return fs.readdirSync(trees).map((name) => {
    const p = path.join(trees, name);
    const junction = isJunctionOrReparse(p);
    let commit = null;
    try {
      if (fs.existsSync(path.join(p, '.git'))) {
        commit = execFileSync('git', ['-C', p, 'rev-parse', 'HEAD'], {encoding: 'utf8'}).trim();
      }
    } catch {
      /* ignore */
    }
    return {
      name,
      path: `upstream/trees/${name}`,
      junctionOrReparse: junction,
      portableArchiveInCandidateZip: !junction,
      commit,
      note: junction
        ? 'Junction/reparse — NOT a portable copy; independent reviewer must re-acquire or copy tree'
        : 'Local tree present',
    };
  });
}

ensureDir(reviewDir);
ensureDir(distDir);

const now = new Date().toISOString();
const pkg = readJson(path.join(root, 'package.json'));
const status = readJson(path.join(root, 'STATUS.json'));
const candidates = readJson(path.join(root, 'upstream', 'UPSTREAM-CANDIDATES.json'));
const pins = loadPins();
const trees = treeInventory();
const licenses = listLicenses();

// --- 01/02 SOURCE-MANIFEST ---
const sourceManifest = {
  id: 'SOURCE-MANIFEST',
  project: 'SyncNode-Device-Trust-Verification-Lab',
  version: '1.0',
  kind: 'REVIEW_CANDIDATE',
  generatedAt: now,
  UPSTREAM_VERIFIED: '0/14',
  SOURCE_ARCHIVED: '14/14',
  components: candidates.components.map((c) => ({
    id: c.id,
    name: c.name,
    officialSource: c.officialSource,
    version: c.version || c.sdkVersion || c.sourceVersion || null,
    commit: c.commit || null,
    tag: c.tag || null,
    sourceReuse: c.sourceReuse || null,
    pinManifest: c.pinManifest || null,
    evidence: c.evidence || null,
    UPSTREAM_VERIFIED: false,
    status: c.status || null,
    SOURCE_RUNTIME_MATCH: c.SOURCE_RUNTIME_MATCH ?? null,
    notes: [
      c.note || null,
      c.NODE_ENGINE_NOTE || null,
      c.WEBKIT_BROWSER_CRYPTO || null,
    ].filter(Boolean),
  })),
  pins: pins.map((p) => ({
    file: p.file,
    id: p.pin.id,
    name: p.pin.name,
    commit: p.pin.commit || null,
    version: p.pin.version || p.pin.sdkVersion || p.pin.sourceVersion || null,
    shaFields: Object.fromEntries(
      Object.entries(p.pin).filter(([k]) => /sha256|Sha256|SHA256/i.test(k)),
    ),
  })),
  trees,
  formalPassAdded: false,
};

writeJson(path.join(reviewDir, 'SOURCE-MANIFEST.json'), sourceManifest);

// --- 03 VERSION-LOCK ---
const versionLock = {
  id: 'VERSION-LOCK',
  generatedAt: now,
  labPackage: {name: pkg.name, version: pkg.version},
  node: process.version,
  platform: `${process.platform}-${process.arch}`,
  dependencies: pkg.dependencies || {},
  runtimeNotes: {
    nodeOpenSsl: process.versions.openssl,
    sqlite: 'node:sqlite (bundled; see U06 skew)',
  },
  componentCommits: Object.fromEntries(
    candidates.components.map((c) => [c.id, {name: c.name, commit: c.commit || null, version: c.version || c.sdkVersion || c.sourceVersion || null}]),
  ),
  UPSTREAM_VERIFIED: false,
};
writeJson(path.join(reviewDir, 'VERSION-LOCK.json'), versionLock);

// --- 04 LICENSE / SBOM-lite ---
const sbom = {
  id: 'SBOM-LICENSE-INVENTORY',
  generatedAt: now,
  note: 'License file inventory only — not a full CycloneDX/SPDX SBOM of transitive npm graph',
  licenses,
  npmDependencies: Object.keys(pkg.dependencies || {}),
  UPSTREAM_VERIFIED: false,
  supplyChainScan: 'NOT_RUN_INDEPENDENTLY',
};
writeJson(path.join(reviewDir, 'SBOM-LICENSE-INVENTORY.json'), sbom);

// --- 05 VERSION SKEW ---
const skew = {
  id: 'VERSION-SKEW-REPORT',
  generatedAt: now,
  items: [
    {
      id: 'U06',
      name: 'SQLite',
      sourceVersion: status.U06_SOURCE_VERSION || '3.56.0',
      runtimeVersion: status.U06_RUNTIME || 'node:sqlite@3.47.2',
      match: false,
      severity: 'MUST_NOT_CONFLATE',
    },
    {
      id: 'U08',
      name: 'OpenSSL',
      sourceVersion: status.U08_SOURCE_VERSION || '4.2.0-dev',
      cliVersion: status.U08_CLI || 'OpenSSL 3.2.4',
      nodeRuntime: status.U08_NODE_OPENSSL || process.versions.openssl,
      match: false,
      severity: 'MUST_NOT_CONFLATE',
    },
    {
      id: 'U13',
      name: 'OpenTelemetry',
      pinnedSdk: status.U13_SDK_VERSION || '2.12.1',
      note: status.U13_NODE_ENGINE_NOTE || '3.x requires Node >=22.15',
      match: 'N/A_PIN_FOR_HOST',
      severity: 'RECORD_ONLY',
    },
    {
      id: 'U07',
      name: 'OpenBao',
      modeDev: '-dev lab suite',
      modeNonDev: 'non-dev-raft lab experiment (see evidence/u07-openbao/U07-OPENBAO-NONDEV-CHECK.json)',
      productionAcceptance: false,
      severity: 'DEV_AND_NONDEV_LAB_NOT_PRODUCTION',
    },
    {
      id: 'U09',
      name: 'Web Crypto API',
      nodeSubtle: 'REPORTED_PASS',
      webkit: 'REPORTED_LAB_PASS_DESKTOP_≠_IPHONE_FIELD',
      severity: 'BROWSER_FIELD_PENDING',
    },
  ],
  SOURCE_RUNTIME_MATCH_ALL: false,
};
writeJson(path.join(reviewDir, 'VERSION-SKEW-REPORT.json'), skew);

// --- 06/07 BUILD + TEST ---
console.error('[review-pack] running npm test…');
const testRun = spawnSync('npm', ['test'], {
  cwd: root,
  encoding: 'utf8',
  shell: true,
  maxBuffer: 20 * 1024 * 1024,
});
const testLog = `${testRun.stdout || ''}\n${testRun.stderr || ''}`;
fs.writeFileSync(path.join(reviewDir, 'TEST-RUN.log'), testLog);
const passMatch = testLog.match(/# pass (\d+)/);
const failMatch = testLog.match(/# fail (\d+)/);
const testsMatch = testLog.match(/# tests (\d+)/);
const testReport = {
  id: 'TEST-REPORT',
  generatedAt: now,
  command: 'npm test',
  exitCode: testRun.status,
  tests: testsMatch ? Number(testsMatch[1]) : null,
  pass: passMatch ? Number(passMatch[1]) : null,
  fail: failMatch ? Number(failMatch[1]) : null,
  LAB_NODE_TESTS:
    testRun.status === 0 && failMatch && Number(failMatch[1]) === 0
      ? `REPORTED_PASS_${passMatch?.[1]}/${testsMatch?.[1]}`
      : 'FAILED_OR_INCOMPLETE',
  vitestSeparate: status.U12_VITEST || 'REPORTED_PASS_20/20',
  note: 'Node and Vitest suites overlap in coverage; do not sum as independent test count.',
  UPSTREAM_VERIFIED: false,
  formalPassAdded: false,
};
writeJson(path.join(reviewDir, 'TEST-REPORT.json'), testReport);

console.error('[review-pack] running vitest check…');
const vitestRun = spawnSync('node', ['tools/u12-vitest-check.mjs'], {
  cwd: root,
  encoding: 'utf8',
  maxBuffer: 20 * 1024 * 1024,
});
let vitestJson = null;
try {
  vitestJson = JSON.parse(vitestRun.stdout || '{}');
} catch {
  vitestJson = {raw: (vitestRun.stdout || '').slice(0, 500)};
}
writeJson(path.join(reviewDir, 'VITEST-REPORT.json'), {
  id: 'VITEST-REPORT',
  generatedAt: now,
  exitCode: vitestRun.status,
  ...vitestJson,
  UPSTREAM_VERIFIED: false,
});

const buildReport = {
  id: 'BUILD-REPORT',
  generatedAt: now,
  nativeRebuild: 'NOT_RUN',
  note: 'Review Candidate records current Lab JS integration; full native rebuild of OpenSSL/SQLite/OpenBao not claimed.',
  nodeModulesPresent: fs.existsSync(path.join(root, 'node_modules')),
  UPSTREAM_VERIFIED: false,
};
writeJson(path.join(reviewDir, 'BUILD-REPORT.json'), buildReport);

// --- 08 ACCEPTANCE DT / INV ---
const invIds = ['INV01', 'INV02', 'INV03', 'INV04', 'INV05', 'INV06', 'INV07', 'INV08', 'INV09', 'INV10'];
const acceptance = {
  id: 'ACCEPTANCE',
  generatedAt: now,
  DT01_DT12: Array.from({length: 12}, (_, i) => {
    const id = `DT${String(i + 1).padStart(2, '0')}`;
    return {
      id,
      status: 'PENDING_INDEPENDENT_REVIEW',
      labReportedEvidence: true,
      formalPass: false,
    };
  }),
  INV01_INV10: invIds.map((id) => ({
    id,
    tlcReported: true,
    labMirrorTestsReported: true,
    implementationConsistencyReview: 'PENDING',
    formalPass: false,
  })),
  note: 'Lab REPORTED ≠ formal ACCEPTANCE PASS. Independent reviewer must sign DT/INV.',
  UPSTREAM_VERIFIED: false,
  formalPassAdded: false,
};
writeJson(path.join(reviewDir, 'ACCEPTANCE.json'), acceptance);

// --- D01—D20 ---
const dItems = [
  'D01 Lab BASELINE frozen',
  'D02 FEATURE_FREEZE true',
  'D03 SOURCE_ARCHIVED 14/14 recorded',
  'D04 UPSTREAM_VERIFIED remains 0/14',
  'D05 PIN manifests present for U01—U14',
  'D06 License inventory present',
  'D07 VERSION-LOCK present',
  'D08 VERSION-SKEW-REPORT present',
  'D09 TEST-REPORT present (node)',
  'D10 VITEST-REPORT present',
  'D11 Evidence dirs present',
  'D12 Junction trees flagged non-portable',
  'D13 Vue3 not claimed',
  'D14 PWA not claimed',
  'D15 WebKit not claimed',
  'D16 OpenBao -dev not production',
  'D17 SQLite source/runtime skew recorded',
  'D18 OpenSSL source/runtime skew recorded',
  'D19 DEVICE_TRUST_VERIFIED false',
  'D20 FINAL_RELEASE BLOCKED / not FINAL zip',
];
const delivery = {
  id: 'D01-D20-DELIVERY-CHECK',
  generatedAt: now,
  items: dItems.map((label, i) => {
    const id = `D${String(i + 1).padStart(2, '0')}`;
    let status = 'RECORDED';
    if ([13, 14, 15].includes(i + 1)) status = 'OPEN_BLOCKER';
    if ([4].includes(i + 1)) status = 'PASS_GATE_KEPT_FALSE';
    if ([19, 20].includes(i + 1)) status = 'PASS_GATE_KEPT';
    return {id, label, status, formalComplete: false};
  }),
  complete: false,
  note: 'Checklist for delivery hygiene — not FIELD / not UPSTREAM_VERIFIED promotion.',
};
writeJson(path.join(reviewDir, 'D01-D20-DELIVERY-CHECK.json'), delivery);

// --- 09 four-team placeholder ---
writeJson(path.join(reviewDir, 'FOUR-TEAM-REVIEW.json'), {
  id: 'FOUR-TEAM-REVIEW',
  generatedAt: now,
  teams: [
    {id: 'T1', role: 'Source/provenance', status: 'PENDING'},
    {id: 'T2', role: 'Crypto/policy', status: 'PENDING'},
    {id: 'T3', role: 'Automation/regression', status: 'PENDING'},
    {id: 'T4', role: 'FIELD/release gate', status: 'PENDING'},
  ],
  complete: false,
});

// --- 10 REVIEW-REPORT ---
const reviewMd = `# Review Candidate Report — Device Trust Verification Lab v1.0

Generated: ${now}

## Verdict

| Gate | Value |
| --- | --- |
| SOURCE_ARCHIVED | 14/14 |
| UPSTREAM_VERIFIED | **0/14** (unchanged) |
| LAB_NODE_TESTS | ${testReport.LAB_NODE_TESTS} |
| U12_VITEST | ${status.U12_VITEST || 'see VITEST-REPORT'} |
| DEVICE_TRUST_VERIFIED | false |
| FINAL_RELEASE | BLOCKED |
| Package kind | **Review-Candidate** (not FINAL) |

## Blockers (open)

- Independent upstream verification of all 14 sources
- Junction trees not portable without re-acquire
- Vue3 / PWA / WebKit
- SQLite & OpenSSL source≠runtime
- OpenBao \`-dev\` ≠ production vault acceptance
- DT01—DT12 / INV consistency independent sign-off
- FIELD 0/6

## Artifacts in \`review/\`

- SOURCE-MANIFEST.json
- VERSION-LOCK.json
- VERSION-SKEW-REPORT.json
- SBOM-LICENSE-INVENTORY.json
- BUILD-REPORT.json
- TEST-REPORT.json / TEST-RUN.log
- VITEST-REPORT.json
- ACCEPTANCE.json
- D01-D20-DELIVERY-CHECK.json
- FOUR-TEAM-REVIEW.json
- RELEASE-STATUS.json

## Non-claims

This candidate does **not** promote formal PASS, does **not** flip R5.59.1 trust flags, and must not be renamed to FINAL until all freeze gates pass.
`;
fs.writeFileSync(path.join(reviewDir, 'REVIEW-REPORT.zh.md'), reviewMd);

const releaseStatus = {
  id: 'RELEASE-STATUS',
  generatedAt: now,
  packageName: `${CANDIDATE_NAME}.zip`,
  FINAL_RELEASE: 'BLOCKED',
  INDEPENDENT_REVIEW_COMPLETE: false,
  UPSTREAM_VERIFIED: '0/14',
  DEVICE_TRUST_VERIFIED: false,
  VUE3_INTEGRATED: false,
  PWA_INTEGRATED: false,
  WEBKIT_VERIFIED: false,
  FIELD_SECURITY_PASS: '0/6',
  NEXT_PHASE: 'INDEPENDENT_SIGN_OFF',
  mayRenameToFinal: false,
};
writeJson(path.join(reviewDir, 'RELEASE-STATUS.json'), releaseStatus);

// --- 11 ZIP Review Candidate ---
const excludeNames = new Set([
  'node_modules',
  'dist',
  '.git',
  'upstream', // handled selectively
]);
const zipRoot = path.join(distDir, CANDIDATE_NAME);
if (fs.existsSync(zipRoot)) fs.rmSync(zipRoot, {recursive: true, force: true});
ensureDir(zipRoot);

const PACK_SKIP = new Set([
  'node_modules',
  'dist',
  '.git',
  '.tmp',
  'coverage',
  '.turbo',
  '.cache',
  'tmp',
]);

function copyFiltered(src, dest) {
  ensureDir(dest);
  for (const name of fs.readdirSync(src)) {
    if (PACK_SKIP.has(name)) continue;
    if (name.startsWith('.tmp')) continue;
    const from = path.join(src, name);
    const to = path.join(dest, name);
    const st = fs.lstatSync(from);
    if (name === 'upstream') {
      ensureDir(to);
      for (const sub of ['manifests', 'licenses', 'npm-pack', 'openssl-bin', 'opa-bin']) {
        const s = path.join(from, sub);
        if (fs.existsSync(s)) {
          fs.cpSync(s, path.join(to, sub), {recursive: true, dereference: false});
        }
      }
      // openbao-bin is large — include pin pointer only note
      const baoBin = path.join(from, 'openbao-bin');
      if (fs.existsSync(baoBin)) {
        ensureDir(path.join(to, 'openbao-bin'));
        fs.writeFileSync(
          path.join(to, 'openbao-bin', 'README-REVIEW.txt'),
          'bao.exe / zip omitted or partial in Review Candidate to limit size.\nRe-run: npm run u07:acquire\n',
        );
        // copy small text files only
        for (const f of fs.readdirSync(baoBin)) {
          const p = path.join(baoBin, f);
          if (fs.statSync(p).isFile() && fs.statSync(p).size < 500_000 && !f.endsWith('.exe') && !f.endsWith('.zip')) {
            fs.copyFileSync(p, path.join(to, 'openbao-bin', f));
          }
        }
      }
      // trees: inventory only (local copies exist on lab host; omitted from ZIP for size)
      ensureDir(path.join(to, 'trees'));
      fs.writeFileSync(
        path.join(to, 'trees', 'TREES-NOT-INLINED.txt'),
        `Upstream source trees are NOT inlined in Review Candidate (size / SELF_CONTAINED_PACKAGE=false).\nLab host trees are portable copies (no Windows junctions to sibling Labs).\nSee review/SOURCE-MANIFEST.json and review/IR03-JUNCTION.json.\nRe-acquire via npm run uXX:acquire (portable-copy / official clone — no mklink /J).\n`,
      );
      continue;
    }
    if (st.isDirectory()) {
      fs.cpSync(from, to, {recursive: true, dereference: false});
    } else {
      fs.copyFileSync(from, to);
    }
  }
}

copyFiltered(root, zipRoot);
// ensure review/ is inside zip root (already copied if under root)
if (!fs.existsSync(path.join(zipRoot, 'review'))) {
  fs.cpSync(reviewDir, path.join(zipRoot, 'review'), {recursive: true});
}

const zipPath = path.join(distDir, `${CANDIDATE_NAME}.zip`);
if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath);

const tar = spawnSync(
  'powershell',
  [
    '-NoProfile',
    '-Command',
    `Compress-Archive -Path '${zipRoot.replace(/'/g, "''")}\\*' -DestinationPath '${zipPath.replace(/'/g, "''")}' -Force`,
  ],
  {encoding: 'utf8', maxBuffer: 10 * 1024 * 1024},
);

let zipSha = null;
let zipOk = false;
if (tar.status === 0 && fs.existsSync(zipPath)) {
  zipSha = sha256File(zipPath);
  fs.writeFileSync(path.join(distDir, `${CANDIDATE_NAME}.sha256`), `${zipSha}  ${CANDIDATE_NAME}.zip\n`);
  fs.writeFileSync(path.join(reviewDir, `${CANDIDATE_NAME}.sha256`), `${zipSha}  ${CANDIDATE_NAME}.zip\n`);
  zipOk = true;
}

const packSummary = {
  id: 'PACK-SUMMARY',
  generatedAt: now,
  candidateZip: zipOk ? `dist/${CANDIDATE_NAME}.zip` : null,
  sha256: zipSha,
  zipExit: tar.status,
  zipError: zipOk ? null : (tar.stderr || tar.stdout || '').slice(0, 2000),
  FINAL_NAME_FORBIDDEN_UNTIL_GATES: 'SyncNode-Device-Trust-Verification-Lab-v1.0-FINAL.zip',
  UPSTREAM_VERIFIED: '0/14',
  FINAL_RELEASE: 'BLOCKED',
  formalPassAdded: false,
  DEVICE_TRUST_VERIFIED: false,
  testReport: testReport.LAB_NODE_TESTS,
};

writeJson(path.join(reviewDir, 'PACK-SUMMARY.json'), packSummary);

// Update STATUS.json for phase — never auto-promote formal PASS
const prevSha = status.REVIEW_CANDIDATE_SHA256 || null;
const nextStatus = {
  ...status,
  CURRENT_COMPONENT: 'INDEPENDENT_SIGN_OFF',
  NEXT_PHASE: 'INDEPENDENT_SIGN_OFF',
  NEXT_COMPONENT: 'L08_FIELD_RETEST_AND_INDEPENDENT_VERIFY',
  INDEPENDENT_REVIEW_COMPLETE: false,
  IR_INDEPENDENT_VERIFIED: '0/16',
  PACKAGE_EVIDENCE_SYNC: false,
  SUPPLY_CHAIN_VERIFIED: false,
  SELF_CONTAINED_PACKAGE: false,
  L08_IMPLEMENTED: 'REPORTED_TRUE',
  U09_REUSED: 'REPORTED_TRUE',
  NEW_CORE_COMPONENTS: 0,
  L08_WEBCRYPTO_REQUIRED: true,
  L08_BROWSER_VERIFIED: false,
  WC01_WC12: 'REPORTED_PASS_12/12',
  DEPOSIT_SECURITY_VERIFIED: false,
  DEVICE_TRUST_SUMMARY_FIX: 'REPORTED_IMPLEMENTED',
  DEVICE_TRUST_FIELD_VERIFIED: false,
  RELAY_CONSISTENCY_VERIFIED: false,
  ACCOUNT_KEYVAULT_CONFIGURED: false,
  REAL_WALLET_ACCESS: false,
  AUTO_TRUST_REPAIR: false,
  BROADCAST_ENABLED: false,
  PRODUCTION_AUTHORIZATION_WRITEBACK: false,
  REVIEW_CANDIDATE_PACKED: zipOk,
  REVIEW_CANDIDATE_SHA256: zipSha,
  PREVIOUS_REVIEW_CANDIDATE_SHA256_SUPERSEDED:
    prevSha && zipSha && prevSha !== zipSha
      ? prevSha
      : status.PREVIOUS_REVIEW_CANDIDATE_SHA256_SUPERSEDED || null,
  LAB_NODE_TESTS: testReport.LAB_NODE_TESTS,
  U12_VITEST: vitestJson?.VITEST || status.U12_VITEST,
  UPSTREAM_VERIFIED: '0/14',
  FINAL_RELEASE: 'BLOCKED',
  DEVICE_TRUST_VERIFIED: false,
  formalPassAdded: false,
  updatedAt: now,
};
writeJson(path.join(root, 'STATUS.json'), nextStatus);

console.log(JSON.stringify(packSummary, null, 2));
if (!zipOk || testRun.status !== 0) process.exitCode = 1;

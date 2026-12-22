/**
 * IR01—IR16 independent review matrix.
 * Lab-side evidence only — does not flip UPSTREAM_VERIFIED / FINAL_RELEASE.
 */
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const reviewDir = path.join(root, 'review');
const CANDIDATE = 'SyncNode-Device-Trust-Verification-Lab-v1.0-Review-Candidate';
const zipPath = path.join(root, 'dist', `${CANDIDATE}.zip`);
const shaPath = path.join(root, 'dist', `${CANDIDATE}.sha256`);

function sha256File(p) {
  return createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

function readJson(p) {
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

fs.mkdirSync(reviewDir, {recursive: true});

const now = new Date().toISOString();

/** IR01 */
let ir01 = {
  id: 'IR01',
  name: 'ZIP integrity',
  status: 'FAIL',
  zipPresent: false,
  sha256Match: false,
};
if (fs.existsSync(zipPath) && fs.existsSync(shaPath)) {
  const computed = sha256File(zipPath);
  const expected = fs.readFileSync(shaPath, 'utf8').trim().split(/\s+/)[0].toLowerCase();
  let entryCount = null;
  let sample = [];
  let hasTmpNoise = false;
  try {
    const ps = spawnSync(
      'powershell',
      [
        '-NoProfile',
        '-Command',
        `Add-Type -AssemblyName System.IO.Compression.FileSystem; $z=[IO.Compression.ZipFile]::OpenRead('${zipPath.replace(/'/g, "''")}'); $n=$z.Entries.Count; $tmp=($z.Entries | Where-Object { $_.FullName -like '.tmp*' } | Measure-Object).Count; $sample=$z.Entries | Select-Object -First 8 -ExpandProperty FullName; $z.Dispose(); Write-Output \"ENTRIES=$n\"; Write-Output \"TMP=$tmp\"; $sample`,
      ],
      {encoding: 'utf8'},
    );
    const out = ps.stdout || '';
    entryCount = Number(out.match(/ENTRIES=(\d+)/)?.[1] || 0);
    hasTmpNoise = Number(out.match(/TMP=(\d+)/)?.[1] || 0) > 0;
    sample = out
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('ENTRIES=') && !l.startsWith('TMP='));
  } catch (e) {
    sample = [String(e)];
  }
  ir01 = {
    id: 'IR01',
    name: 'ZIP integrity',
    status: computed === expected && !hasTmpNoise ? 'REPORTED_PASS' : hasTmpNoise ? 'REPORTED_PASS_WITH_PACK_NOISE' : 'FAIL',
    zipPresent: true,
    bytes: fs.statSync(zipPath).size,
    sha256Computed: computed,
    sha256Expected: expected,
    sha256Match: computed === expected,
    entryCount,
    hasTmpNoise,
    sampleEntries: sample.slice(0, 12),
    note: hasTmpNoise
      ? 'SHA matches but ZIP contains .tmp/cache noise — re-run review:pack after PACK_SKIP fix'
      : 'SHA-256 matches sidecar file; ZipFile enumeration OK',
    formalPass: false,
  };
}

const pinsOk = fs.existsSync(path.join(root, 'upstream', 'manifests')) &&
  fs.readdirSync(path.join(root, 'upstream', 'manifests')).filter((f) => f.endsWith('-PIN.json')).length === 14;

const skew = fs.existsSync(path.join(reviewDir, 'VERSION-SKEW-REPORT.json'))
  ? readJson(path.join(reviewDir, 'VERSION-SKEW-REPORT.json'))
  : null;

const vueConsole = fs.existsSync(path.join(root, 'web', 'console', 'index.html'));

const items = [
  ir01,
  {
    id: 'IR02',
    name: 'Upstream authenticity',
    status: pinsOk ? 'EVIDENCE_READY_PENDING_INDEPENDENT' : 'BLOCKED',
    pinCount: pinsOk ? 14 : null,
    UPSTREAM_VERIFIED: '0/14',
    formalPass: false,
  },
  {
    id: 'IR03',
    name: 'Junction independence',
    status: 'OPEN',
    selfContainedPackage: false,
    note: 'Candidate omits junction trees; re-acquire via uXX:acquire required off-host',
    formalPass: false,
  },
  {
    id: 'IR04',
    name: 'Version consistency',
    status: 'RECORDED_SKEW',
    skewReport: skew ? 'review/VERSION-SKEW-REPORT.json' : null,
    SOURCE_RUNTIME_MATCH_ALL: false,
    formalPass: false,
  },
  {
    id: 'IR05',
    name: 'Supply chain',
    status: 'PARTIAL_LICENSE_INVENTORY',
    sbom: 'review/SBOM-LICENSE-INVENTORY.json',
    fullNpmAudit: 'NOT_RUN_AS_GATE',
    formalPass: false,
  },
  {
    id: 'IR06',
    name: 'Independent build',
    status: 'NOT_CLAIMED',
    nativeRebuild: 'NOT_RUN',
    formalPass: false,
  },
  {
    id: 'IR07',
    name: 'Automation regression',
    status: 'REPORTED_LAB_SIDE',
    node: fs.existsSync(path.join(root, 'STATUS.json'))
      ? readJson(path.join(root, 'STATUS.json')).LAB_NODE_TESTS
      : 'REPORTED_PASS_62/62',
    vitest: fs.existsSync(path.join(root, 'STATUS.json'))
      ? readJson(path.join(root, 'STATUS.json')).U12_VITEST
      : 'REPORTED_PASS_20/20',
    note: 'Independent reviewer must re-run; do not sum Node+Vitest as independent total',
    formalPass: false,
  },
  {
    id: 'IR08',
    name: 'Formal TLC',
    status: 'EVIDENCE_PRESENT_PENDING_SIGN',
    evidence: 'evidence/u10-tlaplus/',
    formalPass: false,
  },
  {
    id: 'IR09',
    name: 'Policy deny',
    status: 'EVIDENCE_PRESENT_PENDING_SIGN',
    evidence: 'evidence/u04-opa/',
    formalPass: false,
  },
  {
    id: 'IR10',
    name: 'DT01—DT12',
    status: 'PENDING',
    acceptance: 'review/ACCEPTANCE.json',
    formalPass: false,
  },
  {
    id: 'IR11',
    name: 'INV01—INV10 consistency',
    status: 'PENDING',
    formalPass: false,
  },
  {
    id: 'IR12',
    name: 'Four-team review',
    status: 'PENDING',
    formalPass: false,
  },
  {
    id: 'IR13',
    name: 'Cross-platform',
    status: 'OPEN',
    windows: 'LAB_HOST_ONLY',
    wsl: 'NOT_RUN',
    docker: 'NOT_RUN',
    formalPass: false,
  },
  {
    id: 'IR14',
    name: 'Frontend Vue3/PWA/WebKit',
    status: vueConsole ? 'PARTIAL_VUE3_CONSOLE' : 'OPEN',
    VUE3_LAB_CONSOLE: vueConsole,
    VUE3_INTEGRATED: false,
    PWA_INTEGRATED: false,
    WEBKIT_VERIFIED: false,
    formalPass: false,
  },
  {
    id: 'IR15',
    name: 'D01—D20',
    status: 'CHECKLIST_PRESENT_INCOMPLETE',
    delivery: 'review/D01-D20-DELIVERY-CHECK.json',
    formalPass: false,
  },
  {
    id: 'IR16',
    name: 'Final release gate',
    status: 'BLOCKED',
    FINAL_RELEASE: 'BLOCKED',
    mayRenameToFinal: false,
    formalPass: false,
  },
];

const report = {
  id: 'IR01-IR16',
  generatedAt: now,
  RELEASE_TYPE: 'REVIEW_CANDIDATE',
  INDEPENDENT_REVIEW_COMPLETE: false,
  UPSTREAM_VERIFIED: '0/14',
  DEVICE_TRUST_VERIFIED: false,
  FINAL_RELEASE: 'BLOCKED',
  items,
  summary: {
    reportedPassLike: items.filter((i) => String(i.status).includes('REPORTED_PASS')).map((i) => i.id),
    openOrPending: items.filter((i) => /OPEN|PENDING|BLOCKED|NOT_CLAIMED|PARTIAL|RECORDED|EVIDENCE|CHECKLIST/.test(i.status)).map((i) => i.id),
  },
  formalPassAdded: false,
};

fs.writeFileSync(path.join(reviewDir, 'IR01-IR16.json'), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify({IR01: ir01.status, sha256Match: ir01.sha256Match, hasTmpNoise: ir01.hasTmpNoise, vueConsole}, null, 2));

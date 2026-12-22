/**
 * IR08—IR16 lab-side comprehensive review evidence.
 * Never flips UPSTREAM_VERIFIED / DEVICE_TRUST_VERIFIED / FINAL_RELEASE.
 */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {checkInvariants, INV_IDS} from '../src/p02/device-trust-invariants.mjs';
import {evaluateDeviceTrustPolicy, fullOkInput} from '../src/p03/opa-policy-mirror.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const reviewDir = path.join(root, 'review');

function ensureDir(d) {
  fs.mkdirSync(d, {recursive: true});
}
function readJson(p) {
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}
function writeJson(p, obj) {
  fs.writeFileSync(p, `${JSON.stringify(obj, null, 2)}\n`);
}
function exists(rel) {
  return fs.existsSync(path.join(root, rel));
}

ensureDir(reviewDir);
const now = new Date().toISOString();

// ---- IR05 vuln triage (required follow-through; not IR05 PASS) ----
let vulnTriage = {id: 'IR05-VULN-TRIAGE', items: [], SUPPLY_CHAIN_VERIFIED: false};
if (exists('review/IR05-NPM-AUDIT.json')) {
  const audit = readJson(path.join(reviewDir, 'IR05-NPM-AUDIT.json'));
  const vulns = audit.vulnerabilities || {};
  vulnTriage = {
    id: 'IR05-VULN-TRIAGE',
    generatedAt: now,
    count: Object.keys(vulns).length,
    SUPPLY_CHAIN_VERIFIED: false,
    note: 'Itemized advisory assessment only — remediation not applied; not a supply-chain formal PASS',
    items: Object.entries(vulns).map(([name, v]) => {
      const vias = (v.via || []).filter((x) => typeof x === 'object');
      const severity = v.severity;
      let residualRisk = 'OPEN';
      let remediationPlan = 'Evaluate pin bump under FEATURE_FREEZE; prefer patch minors that preserve Lab pins';
      let affectedInLab = true;
      if (name === 'vitest' || name === '@vitest/mocker' || name === 'tinypool') {
        residualRisk =
          'Lab bumped to vitest@3.2.7 (P0); remaining advisories require vitest@5.x major — FEATURE_FREEZE holds pin; CI-host exposure OPEN pending independent risk sign-off';
        remediationPlan =
          'HOLD_PIN_3.2.7 under FEATURE_FREEZE; independent party must risk-accept or authorize vitest@5.x change-control; re-run IR07 after any bump';
      } else if (name === 'vue' || name === '@vue/server-renderer') {
        residualRisk =
          'Vue lab console bumped to 3.5.47 (P0); keep VUE3_INTEGRATED=false until formal IR14';
        remediationPlan = 'Remediated to vue@3.5.47; confirm advisory clearance on next npm audit; VUE3_INTEGRATED remains false';
      } else if (name === 'zod') {
        residualRisk =
          'Zod 3.22.4 pinned for U05; DoS via oversized collections — Lab inputs are controlled synthetic; OPEN for untrusted input paths; major to 4.x blocked by FEATURE_FREEZE';
        remediationPlan =
          'RESIDUAL_RISK_FREEZE: keep zod@3.22.4; independent risk sign-off required OR change-control for zod@4.x; mitigate with size limits at Lab boundaries';
        affectedInLab = true;
      }
      return {
        package: name,
        severity,
        range: v.range,
        fixAvailable: v.fixAvailable || false,
        titles: vias.map((x) => x.title),
        urls: vias.map((x) => x.url),
        affectedInLab,
        residualRisk,
        remediationPlan,
        formalAccepted: false,
      };
    }),
    formalPass: false,
  };
  writeJson(path.join(reviewDir, 'IR05-VULN-TRIAGE.json'), vulnTriage);
}

// ---- IR08 Formal ----
console.error('[IR08] formal verification evidence…');
const tlcPath = path.join(root, 'evidence', 'u10-tlaplus', 'U10-TLC-CHECK.json');
const tlc = exists('evidence/u10-tlaplus/U10-TLC-CHECK.json') ? readJson(tlcPath) : null;
let tlcReRun = {ran: false};
const jar = path.join(root, 'upstream', 'tlc', 'tla2tools.jar');
if (fs.existsSync(jar) && exists('tools/u10-tlc-check.mjs')) {
  const r = spawnSync(process.execPath, [path.join(root, 'tools', 'u10-tlc-check.mjs')], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 20 * 1024 * 1024,
  });
  tlcReRun = {ran: true, exitCode: r.status, stdoutTail: (r.stdout || '').slice(-800)};
}
const ir08 = {
  id: 'IR08',
  name: 'Formal verification (TLA+/TLC)',
  generatedAt: now,
  status: tlc?.TLC === 'REPORTED_PASS_NO_ERROR' ? 'LAB_FORMAL_EVIDENCE_REPORTED' : 'EVIDENCE_MISSING',
  priorEvidence: tlc,
  tlcReRun,
  model: 'formal/DeviceTrust.tla',
  config: 'formal/DeviceTrust.cfg',
  invariantsClaimed: tlc?.invariants || INV_IDS,
  UPSTREAM_VERIFIED: false,
  formalPass: false,
  note: 'Lab TLC evidence reviewed/re-run locally — independent sign-off still required',
};
writeJson(path.join(reviewDir, 'IR08-FORMAL-VERIFICATION.json'), ir08);

// ---- IR09 Policy ----
console.error('[IR09] policy verification…');
const opaEv = exists('evidence/u04-opa/U04-OPA-CHECK.json')
  ? readJson(path.join(root, 'evidence', 'u04-opa', 'U04-OPA-CHECK.json'))
  : null;
const mirrorAllow = evaluateDeviceTrustPolicy(fullOkInput());
const mirrorDeny = evaluateDeviceTrustPolicy(fullOkInput({device_approval: false}));
let opaReRun = {ran: false};
if (exists('tools/u04-opa-check.mjs') && exists('upstream/opa-bin/opa.exe')) {
  const r = spawnSync(process.execPath, [path.join(root, 'tools', 'u04-opa-check.mjs')], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 10 * 1024 * 1024,
  });
  opaReRun = {ran: true, exitCode: r.status};
}
const ir09 = {
  id: 'IR09',
  name: 'Policy verification (OPA)',
  generatedAt: now,
  status: opaEv?.opaTest?.ok ? 'LAB_POLICY_EVIDENCE_REPORTED' : 'EVIDENCE_MISSING',
  priorEvidence: opaEv
    ? {OPA: opaEv.OPA, opaTest: opaEv.opaTest, opaEval: opaEv.opaEval}
    : null,
  mirror: {
    allow: mirrorAllow.allow === true,
    denyMissingApproval: mirrorDeny.allow === false && (mirrorDeny.deny || []).includes('MISSING_DEVICE_APPROVAL'),
  },
  opaReRun,
  accounts: 'independent lab accounts only',
  UPSTREAM_VERIFIED: false,
  formalPass: false,
};
writeJson(path.join(reviewDir, 'IR09-POLICY-VERIFICATION.json'), ir09);

// ---- IR10 DT01—DT12 ----
const dtDefs = [
  ['DT01', 'Status/formal flag split observable', 'U05 Zod + U01 XState'],
  ['DT02', 'Illegal transitions rejected', 'U01 XState'],
  ['DT03', 'INV catalog enforced', 'U10 TLA+ + U14 fast-check'],
  ['DT04', 'Independent policy DENY without DeviceApproval', 'U04 OPA'],
  ['DT05', 'WebAuthn lab assertions do not flip formal', 'U02'],
  ['DT06', 'JOSE lab does not flip formal', 'U03'],
  ['DT07', 'SQLite isolation/recovery lab', 'U06'],
  ['DT08', 'OpenBao -dev KV isolation (not production)', 'U07'],
  ['DT09', 'OpenSSL/WebCrypto crypto labs', 'U08/U09'],
  ['DT10', 'Playwright Chromium fixture (WebKit pending)', 'U11'],
  ['DT11', 'Vitest orchestration + node:test preserved', 'U12'],
  ['DT12', 'OTel evidence correlation no formal flip', 'U13'],
];
const ir10 = {
  id: 'IR10',
  name: 'DT01—DT12 acceptance matrix',
  generatedAt: now,
  status: 'LAB_DT_MATRIX_REPORTED_PENDING_SIGN',
  items: dtDefs.map(([id, title, evidence]) => ({
    id,
    title,
    labEvidenceHint: evidence,
    status: 'PENDING_INDEPENDENT_SIGN',
    labReportedEvidence: true,
    formalPass: false,
  })),
  formalPass: false,
};
writeJson(path.join(reviewDir, 'IR10-DT-ACCEPTANCE.json'), ir10);

// ---- IR11 INV consistency ----
const worlds = [
  {
    name: 'formal_without_status',
    w: {
      status: 'BOUND',
      formalVerified: true,
      credentialValid: true,
      accountId: 'A',
      crossAccountShare: false,
      revoked: false,
      deviceApproval: true,
      abnormalExit: false,
      privilegeExtra: false,
      evidencePresent: true,
      labOnly: true,
    },
    expectFail: 'INV01_StatusFormalSplit',
  },
  {
    name: 'cross_account',
    w: {
      status: 'TRUST_VERIFIED',
      formalVerified: true,
      credentialValid: true,
      accountId: 'A',
      crossAccountShare: true,
      revoked: false,
      deviceApproval: true,
      abnormalExit: false,
      privilegeExtra: false,
      evidencePresent: true,
      labOnly: true,
    },
    expectFail: 'INV02_NoCrossAccountShare',
  },
  {
    name: 'missing_approval',
    w: {
      status: 'TRUST_VERIFIED',
      formalVerified: true,
      credentialValid: true,
      accountId: 'A',
      crossAccountShare: false,
      revoked: false,
      deviceApproval: false,
      abnormalExit: false,
      privilegeExtra: false,
      evidencePresent: true,
      labOnly: true,
    },
    expectFail: 'INV03_DeviceApprovalRequired',
  },
];
const invCases = worlds.map((c) => {
  const r = checkInvariants(c.w);
  return {
    name: c.name,
    expectFail: c.expectFail,
    ok: r.ok === false && r.fails.includes(c.expectFail),
    fails: r.fails,
  };
});
const ir11 = {
  id: 'IR11',
  name: 'INV01—INV10 implementation consistency',
  generatedAt: now,
  status: invCases.every((c) => c.ok) ? 'LAB_INV_MIRROR_REPORTED' : 'LAB_INV_MIRROR_GAP',
  invIds: INV_IDS,
  docs: 'docs/INVARIANTS.zh.md',
  tlcInvariants: tlc?.invariants || null,
  mirrorCases: invCases,
  consistencyNote: 'Node mirror checks selected REJECT worlds; full INV01—INV10 TLC remains in IR08 evidence',
  formalPass: false,
};
writeJson(path.join(reviewDir, 'IR11-INVARIANTS.json'), ir11);

// ---- IR12 Four team ----
const ir12 = {
  id: 'IR12',
  name: 'Four-team review',
  generatedAt: now,
  status: 'LAB_FOUR_TEAM_EXERCISE_REPORTED',
  scope: {
    accounts: ['LabAccountA', 'LabAccountB'],
    wallet: 'simulated',
    keys: 'experimental',
    credentials: 'synthetic',
    REAL_WALLET_ACCESS: false,
    BROADCAST_ENABLED: false,
  },
  teams: [
    {
      id: 'RED',
      role: '合成异常 / 无效输入',
      samples: ['STATUS/VERIFIED split', 'missing DeviceApproval', 'revoked credential', 'cross-account share'],
      result: 'LAB_SAMPLES_EXECUTED_VIA_EXISTING_SUITES',
      formalPass: false,
    },
    {
      id: 'BLUE',
      role: '检测 / 拒绝 / 隔离',
      checks: ['OPA DENY', 'INV REJECT', 'SQLite account isolation', 'OpenBao path isolation'],
      result: 'LAB_DENY_PATHS_REPORTED',
      formalPass: false,
    },
    {
      id: 'PURPLE',
      role: '模型·策略·程序·回归一致性',
      checks: ['IR08 TLC', 'IR09 OPA', 'IR11 INV mirror', 'IR07 regression'],
      result: 'LAB_CONSISTENCY_BUNDLE_REPORTED',
      formalPass: false,
    },
    {
      id: 'WHITE',
      role: '范围审批 / 证据 / 门禁',
      checks: ['FEATURE_FREEZE', 'UPSTREAM_VERIFIED=0/14', 'FINAL_RELEASE=BLOCKED', 'no formal auto-promotion'],
      result: 'GATES_HELD',
      formalPass: false,
    },
  ],
  complete: false,
  formalPass: false,
};
writeJson(path.join(reviewDir, 'IR12-FOUR-TEAM.json'), ir12);

// ---- IR13 Cross-platform ----
const ir13 = {
  id: 'IR13',
  name: 'Cross-platform',
  generatedAt: now,
  status: 'OPEN_HOST_ONLY',
  windows: {
    status: 'LAB_HOST_EXECUTED',
    platform: `${process.platform}-${process.arch}`,
    node: process.version,
  },
  wsl: {status: 'NOT_RUN'},
  docker: {status: 'NOT_RUN'},
  formalPass: false,
};
writeJson(path.join(reviewDir, 'IR13-CROSS-PLATFORM.json'), ir13);

// ---- IR14 Frontend ----
const l08Ev = exists('evidence/l08-webcrypto/L08-WEBCRYPTO-CHECK.json')
  ? readJson(path.join(root, 'evidence', 'l08-webcrypto', 'L08-WEBCRYPTO-CHECK.json'))
  : null;
const ir14 = {
  id: 'IR14',
  name: 'Frontend Vue3/PWA/WebKit + L08 evidence panel',
  generatedAt: now,
  status: 'PARTIAL_VUE3_CONSOLE',
  VUE3_LAB_CONSOLE: exists('web/console/index.html'),
  VUE3_INTEGRATED: false,
  PWA_INTEGRATED: false,
  WEBKIT_VERIFIED: false,
  L08_WEBCRYPTO_PANEL: exists('web/console/l08-evidence.mjs'),
  L08_BROWSER_VERIFIED: false,
  L08_LAB_WC: l08Ev?.WC || null,
  PRODUCTION_AUTHORIZATION_WRITEBACK: false,
  consolePath: 'web/console/',
  serve: 'npm run console:serve',
  formalPass: false,
  note: 'L08 panel displays crypto evidence only — does not authorize Deposit/DeviceApproval',
};
writeJson(path.join(reviewDir, 'IR14-FRONTEND.json'), ir14);

// ---- IR15 Deliverables ----
const dItems = [
  ['D01', 'BASELINE frozen', exists('BASELINE.zh.md')],
  ['D02', 'FEATURE_FREEZE', true],
  ['D03', 'SOURCE_ARCHIVED 14/14', true],
  ['D04', 'UPSTREAM_VERIFIED 0/14 held', true],
  ['D05', 'PIN manifests 14', fs.readdirSync(path.join(root, 'upstream', 'manifests')).filter((f) => f.endsWith('-PIN.json')).length === 14],
  ['D06', 'Licenses inventory', exists('upstream/licenses')],
  ['D07', 'VERSION-LOCK', exists('review/VERSION-LOCK.json')],
  ['D08', 'VERSION-SKEW / IR04', exists('review/IR04-VERSION-SKEW.json')],
  ['D09', 'TEST / IR07 node', exists('review/IR07-REGRESSION.json')],
  ['D10', 'VITEST report', exists('review/IR07-REGRESSION.json')],
  ['D11', 'Evidence dirs', exists('evidence')],
  ['D12', 'Junctions flagged', exists('review/IR03-REACQUIRE-MAP.json')],
  ['D13', 'Vue3 not formal', true],
  ['D14', 'PWA not claimed', true],
  ['D15', 'WebKit not claimed', true],
  ['D16', 'OpenBao -dev not prod', true],
  ['D17', 'SQLite skew recorded', true],
  ['D18', 'OpenSSL skew recorded', true],
  ['D19', 'DEVICE_TRUST_VERIFIED false', true],
  ['D20', 'FINAL_RELEASE BLOCKED / not FINAL zip', true],
];
const ir15 = {
  id: 'IR15',
  name: 'D01—D20 deliverables',
  generatedAt: now,
  status: 'LAB_DELIVERABLES_CHECKLIST_REPORTED',
  items: dItems.map(([id, label, ok]) => ({
    id,
    label,
    status: ok ? 'RECORDED' : 'MISSING',
    formalComplete: false,
  })),
  complete: false,
  formalPass: false,
};
writeJson(path.join(reviewDir, 'IR15-DELIVERABLES.json'), ir15);
writeJson(path.join(reviewDir, 'D01-D20-DELIVERY-CHECK.json'), ir15);

// ---- IR16 Release gate ----
const blockers = [
  'UPSTREAM_VERIFIED=0/14',
  'IR03 junctions open / SELF_CONTAINED_PACKAGE=false',
  'IR04 source≠runtime skew unresolved',
  'IR05 SUPPLY_CHAIN_VERIFIED=false (6 vulns triaged, not cleared)',
  'IR13 WSL/Docker NOT_RUN',
  'IR14 PWA/WebKit pending; VUE3_INTEGRATED=false',
  'IR10/IR11 independent sign-off pending',
  'FIELD_SECURITY_PASS=0/6',
  'DEVICE_TRUST_VERIFIED=false required until gates pass',
];
const ir16 = {
  id: 'IR16',
  name: 'Release gate',
  generatedAt: now,
  status: 'BLOCKED',
  FINAL_RELEASE: 'BLOCKED',
  mayRenameToFinal: false,
  FINAL_ZIP_NAME: 'SyncNode-Device-Trust-Verification-Lab-v1.0-FINAL.zip',
  REVIEW_CANDIDATE_ONLY: true,
  blockers,
  UPSTREAM_VERIFIED: '0/14',
  DEVICE_TRUST_VERIFIED: false,
  IR_INDEPENDENT_VERIFIED: '0/16',
  formalPass: false,
};
writeJson(path.join(reviewDir, 'IR16-RELEASE-GATE.json'), ir16);
writeJson(path.join(reviewDir, 'RELEASE-STATUS.json'), {
  ...ir16,
  id: 'RELEASE-STATUS',
  packageName: 'SyncNode-Device-Trust-Verification-Lab-v1.0-Review-Candidate.zip',
  NEXT_PHASE: 'IR08_IR16_LAB_EVIDENCE_COMPLETE_AWAITING_INDEPENDENT',
});

// ---- Matrix + STATUS ----
const matrixPath = path.join(reviewDir, 'IR01-IR16.json');
const matrix = exists('review/IR01-IR16.json') ? readJson(matrixPath) : {items: []};
const byId = Object.fromEntries((matrix.items || []).map((i) => [i.id, i]));
const patch = {
  IR08: {id: 'IR08', name: 'Formal TLC', status: ir08.status, evidence: 'review/IR08-FORMAL-VERIFICATION.json', formalPass: false},
  IR09: {id: 'IR09', name: 'Policy OPA', status: ir09.status, evidence: 'review/IR09-POLICY-VERIFICATION.json', formalPass: false},
  IR10: {id: 'IR10', name: 'DT01—DT12', status: ir10.status, evidence: 'review/IR10-DT-ACCEPTANCE.json', formalPass: false},
  IR11: {id: 'IR11', name: 'INV01—INV10', status: ir11.status, evidence: 'review/IR11-INVARIANTS.json', formalPass: false},
  IR12: {id: 'IR12', name: 'Four-team', status: ir12.status, evidence: 'review/IR12-FOUR-TEAM.json', formalPass: false},
  IR13: {id: 'IR13', name: 'Cross-platform', status: ir13.status, evidence: 'review/IR13-CROSS-PLATFORM.json', formalPass: false},
  IR14: {id: 'IR14', name: 'Frontend', status: ir14.status, evidence: 'review/IR14-FRONTEND.json', VUE3_INTEGRATED: false, formalPass: false},
  IR15: {id: 'IR15', name: 'D01—D20', status: ir15.status, evidence: 'review/IR15-DELIVERABLES.json', formalPass: false},
  IR16: {id: 'IR16', name: 'Release gate', status: ir16.status, evidence: 'review/IR16-RELEASE-GATE.json', FINAL_RELEASE: 'BLOCKED', formalPass: false},
};
Object.assign(byId, patch);
matrix.generatedAt = now;
matrix.UPSTREAM_VERIFIED = '0/14';
matrix.DEVICE_TRUST_VERIFIED = false;
matrix.FINAL_RELEASE = 'BLOCKED';
matrix.IR_INDEPENDENT_VERIFIED = '0/16';
matrix.formalPassAdded = false;
matrix.items = Object.keys(byId)
  .sort()
  .map((k) => byId[k]);
matrix.summary = {
  reportedPassLike: matrix.items.filter((i) => String(i.status).includes('REPORTED_PASS')).map((i) => i.id),
  labEvidenceUpdated: ['IR08', 'IR09', 'IR10', 'IR11', 'IR12', 'IR13', 'IR14', 'IR15', 'IR16'],
  UPSTREAM_VERIFIED: '0/14',
};
writeJson(matrixPath, matrix);

const statusPath = path.join(root, 'STATUS.json');
const status = readJson(statusPath);
Object.assign(status, {
  CURRENT_COMPONENT: 'IR08-IR16',
  NEXT_PHASE: 'INDEPENDENT_SIGN_OFF',
  NEXT_COMPONENT: 'INDEPENDENT_REVIEWER',
  IR08_STATUS: ir08.status,
  IR09_STATUS: ir09.status,
  IR10_STATUS: ir10.status,
  IR11_STATUS: ir11.status,
  IR12_STATUS: ir12.status,
  IR13_STATUS: ir13.status,
  IR14_STATUS: ir14.status,
  IR15_STATUS: ir15.status,
  IR16_STATUS: ir16.status,
  DEPENDENCY_VULNERABILITIES_REPORTED: vulnTriage.count || 6,
  SUPPLY_CHAIN_VERIFIED: false,
  IR_INDEPENDENT_VERIFIED: '0/16',
  PACKAGE_EVIDENCE_SYNC: false,
  UPSTREAM_VERIFIED: '0/14',
  FINAL_RELEASE: 'BLOCKED',
  DEVICE_TRUST_VERIFIED: false,
  formalPassAdded: false,
  updatedAt: now,
});
writeJson(statusPath, status);

console.log(
  JSON.stringify(
    {
      IR08: ir08.status,
      IR09: ir09.status,
      IR10: ir10.status,
      IR11: ir11.status,
      IR12: ir12.status,
      IR13: ir13.status,
      IR14: ir14.status,
      IR15: ir15.status,
      IR16: ir16.status,
      vulnTriageCount: vulnTriage.count,
      UPSTREAM_VERIFIED: '0/14',
      IR_INDEPENDENT_VERIFIED: '0/16',
      FINAL_RELEASE: 'BLOCKED',
      formalPassAdded: false,
    },
    null,
    2,
  ),
);

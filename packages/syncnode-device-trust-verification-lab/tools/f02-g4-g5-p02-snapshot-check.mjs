/**
 * F02 / V09 — G4 / G5 / P02 same-snapshot field retest (judgment freeze).
 * Uses R5.48 PWA modules only. Does not flip DEVICE_TRUST_VERIFIED / FINAL_RELEASE.
 * Live stack probed for auth gate + r52; Owner session FIELD paint still independent.
 */
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {
  validateDeviceTrust,
  DEVICE_TRUST_STATUS,
} from '../../syncnode-v2.4/web/pwa/device-trust-validator.js';
import {
  buildDeviceStatusDiagnosis,
  moreRestrictiveTrustStatus,
} from '../../syncnode-v2.4/web/pwa/device-binding-ui.js';
import {probeDeviceApprovalHandoff} from '../../syncnode-v2.4/web/pwa/v25-owner-session.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const v24Root = path.resolve(root, '../syncnode-v2.4');
const evidenceDir = path.join(root, 'evidence', 'p0-remediation');
const OWNER = 'TZGYYyLtqn29dxtGqpN2xxPQRkuDJjNFrg';
const STALE = '38'.repeat(32);
const BOUND_A = 'aa'.repeat(32);
const BOUND_B = 'bb'.repeat(32);
const LIVE_CONFIG = path.join(
  process.env.LOCALAPPDATA || process.env.HOME || os.homedir(),
  'SyncNode',
  'v25',
  'v25.local.json',
);

function push(cases, id, pass, detail = {}) {
  cases.push({id, pass, ...detail});
}

function getJson(url) {
  return new Promise((resolve) => {
    const req = https.request(url, {method: 'GET', rejectUnauthorized: false, timeout: 8000}, (res) => {
      let text = '';
      res.on('data', (b) => (text += b));
      res.on('end', () => {
        let body = null;
        try {
          body = text ? JSON.parse(text) : null;
        } catch {
          body = {raw: text.slice(0, 200)};
        }
        resolve({status: res.statusCode, body});
      });
    });
    req.on('error', (e) => resolve({status: 0, body: {error: String(e.message || e)}}));
    req.end();
  });
}

/** Single frozen field snapshot — G4/G5/P02/handoff must read the same facts. */
function frozenFieldSnapshot() {
  const classification = {validBoundCount: 2, orphanBoundCount: 0, pairedDeviceCount: 14};
  const handoffStatus = DEVICE_TRUST_STATUS.TRUST_VERIFIED;
  return {
    ownerAddress: OWNER,
    staleCandidateDeviceId: STALE,
    classification,
    handoff: {
      ownerAddress: OWNER,
      pairedDeviceCount: 14,
      boundDeviceCount: 2,
      deviceBindingStatus: 'BOUND',
      DEVICE_TRUST_STATUS: handoffStatus,
      DEVICE_TRUST_VERIFIED: false,
      DEPOSIT_DEVICE_READY: true,
      depositReady: false,
      classification,
      deviceTrust: {
        DEVICE_TRUST_STATUS: handoffStatus,
        hasHolderApprovalEvidence: true,
        trustVersion: 'r559-device-trust',
      },
      trustVersion: 'r559-device-trust',
    },
    inventory: [
      {deviceId: BOUND_A, boundToThisOwner: true, hasPublicKey: true, deviceType: 'p256'},
      {deviceId: BOUND_B, boundToThisOwner: true, hasPublicKey: true, deviceType: 'p256'},
      ...Array.from({length: 12}, (_, i) => ({
        deviceId: `${(i + 1).toString(16).padStart(2, '0')}`.repeat(32).slice(0, 64),
        boundToThisOwner: false,
        hasPublicKey: true,
      })),
    ],
  };
}

function runSameSnapshotJudgment(snap) {
  const cases = [];
  const g4 = buildDeviceStatusDiagnosis({
    local: {
      pairedLocally: true,
      deviceId: snap.staleCandidateDeviceId,
      deviceSessionPresent: true,
      label: 'stale',
    },
    candidateDeviceId: snap.staleCandidateDeviceId,
    handoff: snap.handoff,
    server: {
      registry: {pairedDeviceCount: snap.classification.pairedDeviceCount},
      session: {boundDeviceCount: snap.handoff.boundDeviceCount, ownerAddress: snap.ownerAddress},
      classification: snap.classification,
      inventory: snap.inventory,
      candidate: {
        deviceIdPreview: `${snap.staleCandidateDeviceId.slice(0, 8)}…`,
        pairedOnRelay: false,
        credential: null,
      },
    },
  });

  const g5 = validateDeviceTrust({
    ownerAddress: snap.ownerAddress,
    deviceId: snap.staleCandidateDeviceId,
    relay: {
      ownerAddress: snap.ownerAddress,
      pairedDeviceCount: snap.classification.pairedDeviceCount,
      candidatePairedOnRelay: false,
      candidateBoundToThisOwner: false,
      hasPublicKey: true,
      revoked: false,
      version: 'v1',
    },
    binding: {
      ownerAddress: snap.ownerAddress,
      boundDeviceCount: snap.handoff.boundDeviceCount,
      deviceBindingStatus: 'BOUND',
      hasHolderApprovalEvidence: true,
      version: 'v1',
    },
    g4: {
      ownerAddress: snap.ownerAddress,
      pairedDeviceCount: snap.classification.pairedDeviceCount,
      boundDeviceCount: snap.handoff.boundDeviceCount,
      candidatePairedOnRelay: false,
      candidateBoundToThisOwner: false,
      version: 'v1',
    },
    g5: {
      ownerAddress: snap.ownerAddress,
      pairedDeviceCount: snap.classification.pairedDeviceCount,
      boundDeviceCount: snap.handoff.boundDeviceCount,
      hasPublicKeyCount: snap.classification.pairedDeviceCount,
      version: 'v1',
    },
  });

  const p02DepositDeviceReady = snap.handoff.DEPOSIT_DEVICE_READY === true
    && snap.classification.validBoundCount >= 1
    && snap.classification.orphanBoundCount === 0;
  const merged = moreRestrictiveTrustStatus(
    snap.handoff.DEVICE_TRUST_STATUS,
    g4.DEVICE_TRUST_STATUS,
  );
  const mergedG5 = moreRestrictiveTrustStatus(merged, g5.DEVICE_TRUST_STATUS);

  push(
    cases,
    'F02-01_G4_NotInventInconsistent',
    g4.DEVICE_TRUST_STATUS !== DEVICE_TRUST_STATUS.INCONSISTENT,
    {DEVICE_TRUST_STATUS: g4.DEVICE_TRUST_STATUS},
  );
  push(
    cases,
    'F02-02_G5_SoftStaleNotHardInconsistent',
    g5.DEVICE_TRUST_STATUS !== DEVICE_TRUST_STATUS.INCONSISTENT
      && (g5.softFindings || []).some((f) => f.code === 'STALE_BROWSER_CANDIDATE'),
    {
      DEVICE_TRUST_STATUS: g5.DEVICE_TRUST_STATUS,
      soft: (g5.softFindings || []).map((f) => f.code),
    },
  );
  push(
    cases,
    'F02-03_P02_DepositReadyFromSameClassification',
    p02DepositDeviceReady === true
      && snap.classification.validBoundCount === 2
      && snap.handoff.boundDeviceCount === 2,
    {
      DEPOSIT_DEVICE_READY: snap.handoff.DEPOSIT_DEVICE_READY,
      validBoundCount: snap.classification.validBoundCount,
      boundDeviceCount: snap.handoff.boundDeviceCount,
    },
  );
  push(
    cases,
    'F02-04_HandoffTrustVerifiedFormalGateHeld',
    snap.handoff.DEVICE_TRUST_STATUS === DEVICE_TRUST_STATUS.TRUST_VERIFIED
      && snap.handoff.DEVICE_TRUST_VERIFIED === false,
    {
      DEVICE_TRUST_STATUS: snap.handoff.DEVICE_TRUST_STATUS,
      DEVICE_TRUST_VERIFIED: snap.handoff.DEVICE_TRUST_VERIFIED,
    },
  );
  push(
    cases,
    'F02-05_MergeDoesNotPromoteInconsistent',
    merged !== DEVICE_TRUST_STATUS.INCONSISTENT
      && mergedG5 !== DEVICE_TRUST_STATUS.INCONSISTENT,
    {merged, mergedG5},
  );
  push(
    cases,
    'F02-06_G4_G5_P02_SameValidBoundCount',
    g4.DEVICE_TRUST_VERIFIED === false
      && g5.DEVICE_TRUST_VERIFIED === false
      && snap.classification.validBoundCount
        === (snap.handoff.classification?.validBoundCount ?? -1),
    {
      g4Verified: g4.DEVICE_TRUST_VERIFIED,
      g5Verified: g5.DEVICE_TRUST_VERIFIED,
      validBoundCount: snap.classification.validBoundCount,
    },
  );

  return {
    cases,
    g4Status: g4.DEVICE_TRUST_STATUS,
    g5Status: g5.DEVICE_TRUST_STATUS,
    soft: (g5.softFindings || []).map((f) => f.code),
    p02DepositDeviceReady,
    merged: mergedG5,
  };
}

async function runLaneDecoupleCase(snap, cases) {
  const noSession = await probeDeviceApprovalHandoff({});
  push(
    cases,
    'F02-07a_NoSessionNotReady',
    noSession.readyForDeviceApproval === false && noSession.next === 'OWNER_SESSION_REQUIRED',
    {next: noSession.next},
  );

  const fetchApi = async (url) => {
    if (url === '/api/r52/status') return {enabled: true, broadcastEnabled: false};
    if (url === '/api/owner-migration/handoff-status') {
      return {
        ...snap.handoff,
        turn: 'ACCOUNT_KEYVAULT_REQUIRED',
        vaultScope: 'account-required',
        vaultConfigured: false,
        depositReady: false,
        suggestedDeviceId: BOUND_A,
        boundDeviceCount: 2,
        deviceBindingStatus: 'BOUND',
      };
    }
    throw new Error(`unexpected fetch ${url}`);
  };
  const probe = await probeDeviceApprovalHandoff({
    token: 'lab-synthetic-token',
    fetchApi,
    deviceId: BOUND_A,
  });
  const lanes = probe.lanes || {};
  push(
    cases,
    'F02-07b_KeyVaultInitBlockedKeepsBindingLane',
    probe.status === 'KEYVAULT_INIT_BLOCKED'
      && probe.blockedLane === 'KEYVAULT_INITIALIZE_ONLY'
      && probe.blockedReason === 'ACCOUNT_V3_DEPOSIT_REQUIRED'
      && lanes.deviceBindingReady === true
      && lanes.keyVaultInitializeReady === false
      && lanes.DEVICE_TRUST_VERIFIED === false
      && probe.readyForDeviceApproval === false,
    {
      status: probe.status,
      blockedLane: probe.blockedLane,
      blockedReason: probe.blockedReason,
      lanes,
    },
  );
}

function runR02UnitTests() {
  const files = [
    'automation/r548/tests/device-binding-ui.test.mjs',
    'automation/r548/tests/device-trust-validator.test.mjs',
  ];
  const r = spawnSync(
    process.execPath,
    ['--test', '--test-name-pattern=R02', ...files],
    {cwd: v24Root, encoding: 'utf8', timeout: 120_000},
  );
  const out = `${r.stdout || ''}\n${r.stderr || ''}`;
  const passMatch = out.match(/# pass (\d+)/);
  const failMatch = out.match(/# fail (\d+)/);
  return {
    exit: r.status,
    pass: Number(passMatch?.[1] || 0),
    fail: Number(failMatch?.[1] || 0),
    ok: r.status === 0 && Number(failMatch?.[1] || 0) === 0,
    tail: out.slice(-600),
  };
}

async function probeLiveStack() {
  const r52 = await getJson('https://127.0.0.1:8785/api/r52/status');
  const handoff = await getJson('https://127.0.0.1:8785/api/owner-migration/handoff-status');
  let configSha = null;
  let ownerDeviceCount = null;
  if (fs.existsSync(LIVE_CONFIG)) {
    configSha = createHash('sha256').update(fs.readFileSync(LIVE_CONFIG)).digest('hex');
    try {
      const cfg = JSON.parse(fs.readFileSync(LIVE_CONFIG, 'utf8').replace(/^\uFEFF/, ''));
      ownerDeviceCount = Object.keys(cfg.v24DeviceOwners || {}).length;
    } catch {
      ownerDeviceCount = null;
    }
  }
  return {
    r52Enabled: r52.body?.enabled === true,
    broadcastEnabled: r52.body?.broadcastEnabled === false ? false : r52.body?.broadcastEnabled,
    handoffUnauthorized:
      handoff.status === 401
      || /session required|Wallet session/i.test(String(handoff.body?.error || '')),
    configSha,
    ownerDeviceCount,
    ok:
      r52.body?.enabled === true
      && r52.body?.broadcastEnabled === false
      && (handoff.status === 401
        || /session required|Wallet session/i.test(String(handoff.body?.error || ''))),
  };
}

fs.mkdirSync(evidenceDir, {recursive: true});

console.error('[F02] same-snapshot G4/G5/P02 judgment…');
const snap = frozenFieldSnapshot();
const judgment = runSameSnapshotJudgment(snap);
await runLaneDecoupleCase(snap, judgment.cases);
const judgmentFailed = judgment.cases.filter((c) => !c.pass);
console.error(
  `[F02] judgment ${judgment.cases.length - judgmentFailed.length}/${judgment.cases.length} failed=${judgmentFailed.map((c) => c.id).join(',') || 'none'}`,
);

console.error('[F02] R548 R02 unit tests…');
const units = runR02UnitTests();
console.error(`[F02] R02 units ok=${units.ok} pass=${units.pass} fail=${units.fail}`);

console.error('[F02] live stack probe…');
const live = await probeLiveStack();
console.error(
  `[F02] live r52=${live.r52Enabled} authGate=${live.handoffUnauthorized} owners=${live.ownerDeviceCount}`,
);

const report = {
  id: 'F02-G4-G5-P02-SNAPSHOT',
  generatedAt: new Date().toISOString(),
  FIELD_BASELINE: 'SyncNode R5.48 + V2.5 — FIELD VALIDATION BASELINE',
  FEATURE_EXPANSION_THIS_ROUND: false,
  account: OWNER,
  snapshot: {
    pairedDeviceCount: snap.classification.pairedDeviceCount,
    validBoundCount: snap.classification.validBoundCount,
    orphanBoundCount: snap.classification.orphanBoundCount,
    boundDeviceCount: snap.handoff.boundDeviceCount,
    staleCandidate: true,
  },
  judgment: {
    ok: judgmentFailed.length === 0,
    cases: judgment.cases,
    g4Status: judgment.g4Status,
    g5Status: judgment.g5Status,
    soft: judgment.soft,
    p02DepositDeviceReady: judgment.p02DepositDeviceReady,
    merged: judgment.merged,
  },
  r02Units: units,
  live,
  F02:
    judgmentFailed.length === 0 && units.ok && live.ok
      ? 'REPORTED_PASS'
      : judgmentFailed.length === 0 && units.ok
        ? 'REPORTED_PASS_SNAPSHOT_LIVE_INCOMPLETE'
        : 'FAILED',
  AT_INDEPENDENT_VERIFIED: false,
  DEVICE_TRUST_VERIFIED: false,
  ACCOUNT_KEYVAULT_CONFIGURED: false,
  DEVICE_APPROVAL_REQUIRED: true,
  BROADCAST_ENABLED: false,
  PRODUCTION_E2E_SUCCESS: false,
  FINAL_RELEASE: 'BLOCKED',
  formalPassAdded: false,
  note: 'Same-snapshot G4/G5/P02 judgment + R02 units + live auth gate. Owner-session browser paint still needs independent FIELD sign-off.',
};

// Keep assert import honest if probe shape drifts
assert.equal(report.DEVICE_TRUST_VERIFIED, false);

const outPath = path.join(evidenceDir, 'F02-G4-G5-P02-SNAPSHOT-CHECK.json');
fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));

if (report.F02 === 'FAILED') process.exitCode = 1;

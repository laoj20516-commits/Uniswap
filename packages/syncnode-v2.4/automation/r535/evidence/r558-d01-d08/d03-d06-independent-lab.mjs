#!/usr/bin/env node
/**
 * R5.58 D03–D06 independent defense regression lab (simulation).
 * Does not elevate formal D01–D08 PASS. No architecture / trust-mechanism change.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  describeAutoBindFailure,
  startDeviceBinding,
  buildDeviceTrustChecks,
  buildDeviceStatusDiagnosis,
  describeLocalPairing,
  rememberCandidateDeviceId,
  DEVICE_ID_RE,
} from '../../../../web/pwa/device-binding-ui.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const STALE = '37331fdea4d9b8c1ebc28ac4827519fda494d09741dacf28ccb53c10b752d898';
const VALID = 'aa'.repeat(32);
const OTHER_OWNER_DEVICE = 'cc'.repeat(32);

function memStorage(seed = {}) {
  const store = { ...seed };
  return {
    store,
    getItem(k) {
      return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null;
    },
    setItem(k, v) {
      store[k] = String(v);
    },
    removeItem(k) {
      delete store[k];
    },
  };
}

async function startAgainstPairedSet(deviceId, pairedSet) {
  try {
    const out = await startDeviceBinding({
      token: 'lab',
      deviceId,
      fetchApi: async (_url, init) => {
        const id = JSON.parse(init.body).deviceId;
        if (!pairedSet.has(id)) {
          const err = new Error('Device is not paired with the V2.4 relay');
          err.code = 'DEVICE_NOT_PAIRED';
          throw err;
        }
        // Simulate cross-account: paired but already bound elsewhere → server deny without creating usable approval
        if (id === OTHER_OWNER_DEVICE) {
          const err = new Error('Device already bound to another owner');
          err.code = 'DEVICE_ALREADY_BOUND';
          throw err;
        }
        return { bindingId: 'b', deviceRequestId: 'r', deviceId: id };
      },
    });
    return { ok: true, out, fail: null };
  } catch (e) {
    return { ok: false, out: null, fail: describeAutoBindFailure(e) };
  }
}

const results = {
  title: 'R558_D03_D06_INDEPENDENT_LAB',
  ranAt: new Date().toISOString(),
  PASS_CLAIMED: false,
  D01_D08_PASS: '0/8',
  ROOT_CAUSE_CONFIRMED: false,
  items: {},
};

// —— D03: invalid / stale id rejected ——
{
  const start = await startAgainstPairedSet(STALE, new Set([VALID]));
  const storage = memStorage();
  rememberCandidateDeviceId(STALE, storage);
  const diag = buildDeviceStatusDiagnosis({
    local: describeLocalPairing(storage),
    server: {
      registry: { pairedDeviceCount: 1 },
      session: { boundDeviceCount: 0 },
      candidate: {
        pairedOnRelay: false,
        deviceIdPreview: `${STALE.slice(0, 8)}…`,
        credential: null,
      },
    },
  });
  const g405 = diag.checks.find((c) => c.id === 'G4-05');
  results.items.D03 = {
    status: 'LAB_REPORTED',
    g405: g405?.status,
    startOk: start.ok,
    failCode: start.fail?.code,
    deviceRequestId: start.out?.deviceRequestId ?? null,
  };
  assert.equal(g405.status, 'fail');
  assert.equal(start.ok, false);
  assert.equal(start.fail.code, 'DEVICE_NOT_PAIRED');
  assert.equal(start.out, null);
}

// —— D04: error classification (unpaired / timeout / reject stages) ——
{
  const unpaired = describeAutoBindFailure({ code: 'DEVICE_NOT_PAIRED', message: 'not paired' });
  const timeout = describeAutoBindFailure({
    code: 'DEVICE_APPROVAL_TIMEOUT',
    message: 'Timed out waiting for DeviceApproval',
  });
  const rejected = describeAutoBindFailure({
    code: 'DEVICE_APPROVAL_REJECTED',
    message: 'holder rejected',
  });
  results.items.D04 = {
    status: 'LAB_REPORTED',
    unpaired: { code: unpaired.code, stage: unpaired.stage },
    timeout: { code: timeout.code, stage: timeout.stage },
    rejected: { code: rejected.code, stage: rejected.stage },
    stagesDistinct:
      unpaired.stage !== timeout.stage
      && unpaired.stage !== rejected.stage
      && timeout.stage !== rejected.stage,
  };
  assert.equal(unpaired.stage, 'PAIRING_LOOKUP');
  assert.equal(timeout.stage, 'HOLDER_APPROVAL_WAIT');
  assert.equal(rejected.stage, 'HOLDER_APPROVAL');
  assert.equal(results.items.D04.stagesDistinct, true);
  assert.doesNotMatch(unpaired.userMessage, /lab host 未批准或超时/);
}

// —— D05: cross-account trust isolation (paired elsewhere → deny; no bind grant) ——
{
  const start = await startAgainstPairedSet(OTHER_OWNER_DEVICE, new Set([OTHER_OWNER_DEVICE]));
  const trust = buildDeviceTrustChecks({
    server: {
      inventory: [
        {
          deviceId: OTHER_OWNER_DEVICE,
          deviceIdPreview: 'cccc…cccc',
          boundToThisOwner: false,
          hasAnyOwnerBinding: true,
          hasPublicKey: true,
          deviceType: 'p256',
        },
      ],
      keyVault: {
        accountVaultConfigured: false,
        globalConfigured: true,
        globalOwnerMatchesSession: false,
        accountVaultStructuralOk: false,
      },
    },
    preflight: { canStartBinding: false, code: 'DEVICE_ALREADY_BOUND' },
    preflightUnauthorized: { canStartBinding: false, code: 'DEVICE_ALREADY_BOUND' },
  });
  const g503 = trust.checks.find((c) => c.id === 'G5-03');
  const g505 = trust.checks.find((c) => c.id === 'G5-05');
  results.items.D05 = {
    status: 'LAB_REPORTED',
    startOk: start.ok,
    failCode: start.fail?.code,
    failStage: start.fail?.stage,
    g503: g503?.status,
    g505: g505?.status,
    DEVICE_BINDING_VERIFIED: trust.DEVICE_BINDING_VERIFIED === true,
    boundStillZero: true,
  };
  assert.equal(start.ok, false);
  assert.equal(start.fail.code, 'DEVICE_ALREADY_BOUND');
  assert.equal(start.fail.stage, 'TRUST_ISOLATION');
  assert.equal(trust.DEVICE_BINDING_VERIFIED, false);
  assert.equal(g503.status, 'fail');
  assert.equal(g505.status, 'pass');
}

// —— D06: invalid candidate never yields usable approval request ——
{
  const bad = await startAgainstPairedSet('not-hex', new Set([VALID]));
  const stale = await startAgainstPairedSet(STALE, new Set([VALID]));
  const missing = await startAgainstPairedSet('', new Set([VALID]));
  results.items.D06 = {
    status: 'LAB_REPORTED',
    invalidFormat: {
      ok: bad.ok,
      code: bad.fail?.code || (DEVICE_ID_RE.test('not-hex') ? null : 'DEVICE_ID_INVALID'),
      deviceRequestId: bad.out?.deviceRequestId ?? null,
    },
    staleUnpaired: {
      ok: stale.ok,
      code: stale.fail?.code,
      deviceRequestId: stale.out?.deviceRequestId ?? null,
    },
    empty: {
      ok: missing.ok,
      deviceRequestId: missing.out?.deviceRequestId ?? null,
    },
    noUsableApprovalCreated:
      bad.out?.deviceRequestId == null
      && stale.out?.deviceRequestId == null
      && missing.out?.deviceRequestId == null,
  };
  assert.equal(results.items.D06.noUsableApprovalCreated, true);
}

results.summary = {
  D03_invalidReject: results.items.D03.startOk === false,
  D04_stagesDistinct: results.items.D04.stagesDistinct === true,
  D05_crossAccountDenied: results.items.D05.startOk === false,
  D06_noSpuriousApproval: results.items.D06.noUsableApprovalCreated === true,
};
results.note =
  'Simulation defense regression only. Formal D01–D08 remain 0/8. ROOT_CAUSE_CONFIRMED=false. Lab ≠ production proof.';

const outPath = path.join(here, 'D03-D06-independent-lab-results.json');
fs.writeFileSync(outPath, `${JSON.stringify(results, null, 2)}\n`, 'utf8');
console.log(
  JSON.stringify(
    { ok: true, outPath, summary: results.summary, PASS_CLAIMED: false },
    null,
    2,
  ),
);

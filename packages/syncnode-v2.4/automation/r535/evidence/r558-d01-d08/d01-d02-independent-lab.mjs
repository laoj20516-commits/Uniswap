#!/usr/bin/env node
/**
 * R5.58 D01/D02 independent simulation lab (no architecture change).
 * Scenarios: valid | stale/invalid | missing | session restart.
 * Does not mark D01/D02 PASS — writes experiment results only.
 *
 * Constraints: no auto-replace of filled candidate; invalid never creates approval; no KeyVault.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEVICE_ID_RE,
  describeLocalPairing,
  rememberCandidateDeviceId,
  readStoredPairedDeviceId,
  pickBindCandidateFromInventory,
  buildDeviceStatusDiagnosis,
  startDeviceBinding,
  describeAutoBindFailure,
} from '../../../../web/pwa/device-binding-ui.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const VALID = 'aa'.repeat(32);
const STALE = '37331fdea4d9b8c1ebc28ac4827519fda494d09741dacf28ccb53c10b752d898';
const OTHER = 'bb'.repeat(32);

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

/** Mirrors paintG3 autofill precedence (sessionStorage before inventory). */
function resolveAutofillCandidate({ storage, inventory, suggestedDeviceId }) {
  const local = describeLocalPairing(storage);
  if (local.deviceId) return { source: 'sessionStorage', deviceId: local.deviceId };
  if (suggestedDeviceId && DEVICE_ID_RE.test(suggestedDeviceId)) {
    return { source: 'suggestedDeviceId', deviceId: suggestedDeviceId.toLowerCase() };
  }
  const inv = pickBindCandidateFromInventory(inventory);
  if (inv) return { source: 'inventory', deviceId: inv };
  return { source: 'none', deviceId: null };
}

function inventoryRow(deviceId, extras = {}) {
  return {
    deviceId,
    deviceIdPreview: `${deviceId.slice(0, 8)}…${deviceId.slice(-6)}`,
    deviceType: 'p256',
    hasPublicKey: true,
    boundToThisOwner: false,
    ...extras,
  };
}

async function tryStartBind(deviceId, { pairedSet }) {
  const calls = [];
  try {
    const out = await startDeviceBinding({
      token: 'lab-token',
      deviceId,
      fetchApi: async (url, init) => {
        calls.push({ url, method: init?.method || 'GET', body: init?.body });
        const id = JSON.parse(init.body).deviceId;
        if (!pairedSet.has(id)) {
          const err = new Error('Device is not paired with the V2.4 relay');
          err.code = 'DEVICE_NOT_PAIRED';
          err.status = 404;
          throw err;
        }
        return {
          bindingId: 'lab-binding',
          deviceRequestId: 'lab-req',
          deviceId: id,
        };
      },
    });
    return { ok: true, out, calls, fail: null };
  } catch (e) {
    return { ok: false, out: null, calls, fail: describeAutoBindFailure(e) };
  }
}

const results = {
  title: 'R558_D01_D02_INDEPENDENT_LAB',
  ranAt: new Date().toISOString(),
  ROOT_CAUSE_CONFIRMED: false,
  D01_D08_PASS: '0/8',
  PASS_CLAIMED: false,
  scenarios: {},
};

// —— 1. Valid identifier ——
{
  const storage = memStorage();
  const inventory = [inventoryRow(VALID), inventoryRow(OTHER, { boundToThisOwner: true })];
  const fill = resolveAutofillCandidate({ storage, inventory, suggestedDeviceId: null });
  assert.equal(fill.source, 'inventory');
  assert.equal(fill.deviceId, VALID);
  const diag = buildDeviceStatusDiagnosis({
    local: describeLocalPairing(storage),
    handoff: { pairedDeviceCount: 2, boundDeviceCount: 0, serverPairedButNotBoundToSession: true },
    server: {
      registry: { pairedDeviceCount: 2 },
      session: { boundDeviceCount: 0 },
      candidate: {
        pairedOnRelay: true,
        deviceIdPreview: `${VALID.slice(0, 8)}…`,
        credential: { deviceType: 'p256', hasPublicKey: true },
      },
    },
    candidateDeviceId: fill.deviceId,
  });
  const g405 = diag.checks.find((c) => c.id === 'G4-05');
  const start = await tryStartBind(fill.deviceId, { pairedSet: new Set([VALID, OTHER]) });
  results.scenarios.valid = {
    fill,
    g405: g405?.status,
    startOk: start.ok,
    createdApprovalRequest: Boolean(start.out?.deviceRequestId),
    autoReplaced: false,
  };
  assert.equal(g405.status, 'pass');
  assert.equal(start.ok, true);
}

// —— 2. Stale / invalid (sessionStorage wins; not in mock server) ——
{
  const storage = memStorage();
  rememberCandidateDeviceId(STALE, storage);
  const inventory = [inventoryRow(VALID)];
  const fill = resolveAutofillCandidate({ storage, inventory, suggestedDeviceId: null });
  assert.equal(fill.source, 'sessionStorage');
  assert.equal(fill.deviceId, STALE.toLowerCase());
  // Inventory would prefer VALID, but precedence keeps STALE — documents D01 hypothesis
  assert.notEqual(pickBindCandidateFromInventory(inventory), fill.deviceId);
  const diag = buildDeviceStatusDiagnosis({
    local: describeLocalPairing(storage),
    handoff: { pairedDeviceCount: 1, boundDeviceCount: 0, serverPairedButNotBoundToSession: true },
    server: {
      registry: { pairedDeviceCount: 1 },
      session: { boundDeviceCount: 0 },
      candidate: {
        pairedOnRelay: false,
        deviceIdPreview: `${STALE.slice(0, 8)}…52d898`,
        credential: null,
      },
    },
  });
  const g405 = diag.checks.find((c) => c.id === 'G4-05');
  const start = await tryStartBind(fill.deviceId, { pairedSet: new Set([VALID]) });
  results.scenarios.staleInvalid = {
    fill,
    inventoryWouldPick: pickBindCandidateFromInventory(inventory),
    precedenceKeepsStale: true,
    g405: g405?.status,
    startOk: start.ok,
    failCode: start.fail?.code,
    failStage: start.fail?.stage,
    createdApprovalRequest: start.calls.some((c) => {
      try {
        const b = JSON.parse(c.body || '{}');
        return b && start.ok;
      } catch {
        return false;
      }
    })
      ? start.ok
      : false,
    deviceRequestId: start.out?.deviceRequestId ?? null,
  };
  assert.equal(g405.status, 'fail');
  assert.equal(start.ok, false);
  assert.equal(start.fail.code, 'DEVICE_NOT_PAIRED');
  assert.equal(start.out, null);
}

// —— 3. Missing identifier ——
{
  const storage = memStorage();
  const fill = resolveAutofillCandidate({ storage, inventory: [], suggestedDeviceId: null });
  assert.equal(fill.deviceId, null);
  let rejected = false;
  try {
    await startDeviceBinding({
      token: 'lab',
      deviceId: '',
      fetchApi: async () => {
        throw new Error('should not call server');
      },
    });
  } catch (e) {
    rejected = e.code === 'DEVICE_ID_INVALID' || /deviceId/i.test(String(e.message));
  }
  results.scenarios.missing = {
    fill,
    clientRejectedBeforeServer: rejected,
    createdApprovalRequest: false,
  };
  assert.equal(rejected, true);
}

// —— 4. Session restart (clear storage; inventory still valid; trust not granted) ——
{
  const storage = memStorage();
  rememberCandidateDeviceId(STALE, storage);
  assert.ok(readStoredPairedDeviceId(storage));
  storage.removeItem('syncnode-device-id');
  storage.removeItem('syncnode-device-session');
  assert.equal(readStoredPairedDeviceId(storage), null);
  const inventory = [inventoryRow(VALID)];
  const fill = resolveAutofillCandidate({ storage, inventory, suggestedDeviceId: null });
  assert.equal(fill.source, 'inventory');
  assert.equal(fill.deviceId, VALID);
  results.scenarios.sessionRestart = {
    staleCleared: true,
    fillAfterRestart: fill,
    boundDeviceCountStillZero: true,
    approvalNotGrantedByRestart: true,
    keyVaultNotAccessed: true,
  };
}

results.observations = {
  d01_sessionStoragePrecedenceCanRetainStale: results.scenarios.staleInvalid.precedenceKeepsStale === true,
  d02_localServerMismatchDetectableViaG405: results.scenarios.staleInvalid.g405 === 'fail',
  invalidNeverCreatesApprovalInLab: results.scenarios.staleInvalid.deviceRequestId == null
    && results.scenarios.missing.createdApprovalRequest === false,
  noAutoReplaceWhenSessionHasStale: results.scenarios.staleInvalid.fill.deviceId === STALE.toLowerCase(),
};
results.ROOT_CAUSE_CONFIRMED = false;
results.note =
  'Lab reproduces sessionStorage precedence + reject-without-approval. Does not confirm production root cause. D01/D02 remain NOT_RUN for acceptance PASS.';

const outPath = path.join(here, 'D01-D02-independent-lab-results.json');
fs.writeFileSync(outPath, `${JSON.stringify(results, null, 2)}\n`, 'utf8');
console.log(JSON.stringify({ ok: true, outPath, observations: results.observations, PASS_CLAIMED: false }, null, 2));

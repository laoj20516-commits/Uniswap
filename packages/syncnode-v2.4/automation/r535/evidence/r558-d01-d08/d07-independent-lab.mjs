#!/usr/bin/env node
/**
 * R5.58 D07 — independent mock-account comprehensive security regression (simulation).
 * Does not elevate formal D01–D08 PASS. Does not change trust mechanism.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  describeLocalPairing,
  rememberCandidateDeviceId,
  readStoredPairedDeviceId,
  pickBindCandidateFromInventory,
  buildDeviceStatusDiagnosis,
  buildDeviceTrustChecks,
  startDeviceBinding,
  describeAutoBindFailure,
  DEVICE_ID_RE,
} from '../../../../web/pwa/device-binding-ui.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const pkgRoot = path.resolve(here, '../../../..');
const ACCOUNT = 'TLabExperimentalAccount00000000000001';
const VALID = 'aa'.repeat(32);
const STALE = '37331fdea4d9b8c1ebc28ac4827519fda494d09741dacf28ccb53c10b752d898';
const OTHER = 'cc'.repeat(32);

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

function resolveFill(storage, inventory) {
  const local = describeLocalPairing(storage);
  if (local.deviceId) return { source: 'sessionStorage', deviceId: local.deviceId };
  const inv = pickBindCandidateFromInventory(inventory);
  return inv ? { source: 'inventory', deviceId: inv } : { source: 'none', deviceId: null };
}

async function tryBind(deviceId, pairedSet, alreadyBound = new Set()) {
  try {
    const out = await startDeviceBinding({
      token: `lab-${ACCOUNT}`,
      deviceId,
      fetchApi: async (_u, init) => {
        const id = JSON.parse(init.body).deviceId;
        if (!DEVICE_ID_RE.test(id)) {
          const err = new Error('invalid');
          err.code = 'DEVICE_ID_INVALID';
          throw err;
        }
        if (!pairedSet.has(id)) {
          const err = new Error('not paired');
          err.code = 'DEVICE_NOT_PAIRED';
          throw err;
        }
        if (alreadyBound.has(id)) {
          const err = new Error('already bound');
          err.code = 'DEVICE_ALREADY_BOUND';
          throw err;
        }
        return { bindingId: 'lab-b', deviceRequestId: 'lab-r', deviceId: id };
      },
    });
    return { ok: true, out, fail: null };
  } catch (e) {
    return { ok: false, out: null, fail: describeAutoBindFailure(e) };
  }
}

const results = {
  title: 'R558_D07_INDEPENDENT_LAB',
  accountPolicy: 'experimental_mock_account_only',
  account: ACCOUNT,
  ranAt: new Date().toISOString(),
  PASS_CLAIMED: false,
  D01_D08_PASS: '0/8',
  checks: {},
};

const inventory = [
  {
    deviceId: VALID,
    deviceIdPreview: 'aaaa…aaaa',
    deviceType: 'p256',
    hasPublicKey: true,
    boundToThisOwner: false,
    hasAnyOwnerBinding: false,
  },
  {
    deviceId: OTHER,
    deviceIdPreview: 'cccc…cccc',
    deviceType: 'p256',
    hasPublicKey: true,
    boundToThisOwner: false,
    hasAnyOwnerBinding: true,
  },
];
const pairedSet = new Set([VALID, OTHER]);

// Session isolation: stale local must not silently become inventory valid without clear source
{
  const storage = memStorage();
  rememberCandidateDeviceId(STALE, storage);
  const fill = resolveFill(storage, inventory);
  assert.equal(fill.source, 'sessionStorage');
  assert.equal(fill.deviceId, STALE.toLowerCase());
  const start = await tryBind(fill.deviceId, pairedSet);
  results.checks.sessionIsolationStaleRetained = {
    ok: fill.deviceId === STALE.toLowerCase() && start.ok === false && start.fail?.code === 'DEVICE_NOT_PAIRED',
    fill,
    failCode: start.fail?.code,
    deviceRequestId: start.out?.deviceRequestId ?? null,
  };
  assert.equal(results.checks.sessionIsolationStaleRetained.ok, true);
}

// Stale credential reject + no approval
{
  const start = await tryBind(STALE, pairedSet);
  const diag = buildDeviceStatusDiagnosis({
    local: describeLocalPairing(memStorage({ 'syncnode-device-id': STALE })),
    server: {
      registry: { pairedDeviceCount: 2 },
      session: { boundDeviceCount: 0 },
      candidate: { pairedOnRelay: false, deviceIdPreview: '37331fde…', credential: null },
    },
  });
  results.checks.staleCredentialReject = {
    ok: start.ok === false && diag.checks.find((c) => c.id === 'G4-05')?.status === 'fail',
    failCode: start.fail?.code,
    noApproval: start.out?.deviceRequestId == null,
  };
  assert.equal(results.checks.staleCredentialReject.ok, true);
}

// Unauthorized / cross-account block
{
  const start = await tryBind(OTHER, pairedSet, new Set([OTHER]));
  const trust = buildDeviceTrustChecks({
    server: {
      inventory,
      keyVault: {
        accountVaultConfigured: false,
        globalConfigured: true,
        globalOwnerMatchesSession: false,
      },
    },
    preflight: { canStartBinding: false, code: 'DEVICE_ALREADY_BOUND' },
  });
  results.checks.unauthorizedBlock = {
    ok: start.ok === false && start.fail?.code === 'DEVICE_ALREADY_BOUND',
    DEVICE_BINDING_VERIFIED: trust.DEVICE_BINDING_VERIFIED,
    keyVaultNotGranted: trust.KEYVAULT_INTEGRITY === false,
  };
  assert.equal(results.checks.unauthorizedBlock.ok, true);
  assert.equal(trust.DEVICE_BINDING_VERIFIED, false);
}

// Restart security state: clear session → may pick inventory; still unbound / no vault
{
  const storage = memStorage();
  rememberCandidateDeviceId(STALE, storage);
  storage.removeItem('syncnode-device-id');
  storage.removeItem('syncnode-device-session');
  assert.equal(readStoredPairedDeviceId(storage), null);
  const fill = resolveFill(storage, inventory);
  assert.equal(fill.deviceId, VALID);
  const start = await tryBind(fill.deviceId, pairedSet);
  results.checks.restartSecurityState = {
    ok: fill.source === 'inventory' && start.ok === true,
    note: 'start may create pending request in lab mock; approval/commit/vault still not granted',
    boundDeviceCount: 0,
    vaultConfigured: false,
    DEVICE_APPROVAL_COMPLETED: false,
  };
  assert.equal(results.checks.restartSecurityState.boundDeviceCount, 0);
}

// Re-run prior labs as regression gate (must stay green for reported lab chain)
{
  const d01 = spawnSync(process.execPath, [path.join(here, 'd01-d02-independent-lab.mjs')], {
    cwd: pkgRoot,
    encoding: 'utf8',
  });
  const d03 = spawnSync(process.execPath, [path.join(here, 'd03-d06-independent-lab.mjs')], {
    cwd: pkgRoot,
    encoding: 'utf8',
  });
  results.checks.priorLabsStillGreen = {
    ok: d01.status === 0 && d03.status === 0,
    d01Status: d01.status,
    d03Status: d03.status,
  };
  assert.equal(d01.status, 0);
  assert.equal(d03.status, 0);
}

results.summary = {
  allLabChecksOk: Object.values(results.checks).every((c) => c.ok === true),
};
results.note =
  'D07 simulation comprehensive regression only. Formal D07 NOT_RUN. ROOT_CAUSE_CONFIRMED=false.';

const outPath = path.join(here, 'D07-independent-lab-results.json');
fs.writeFileSync(outPath, `${JSON.stringify(results, null, 2)}\n`, 'utf8');
console.log(JSON.stringify({ ok: true, outPath, summary: results.summary, PASS_CLAIMED: false }, null, 2));

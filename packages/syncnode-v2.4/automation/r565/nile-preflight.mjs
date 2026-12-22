/**
 * R5.66 — production Nile read + prepare preflight (no broadcast).
 */
import { createHash } from 'node:crypto';
import { GateError, canonical } from './gate.mjs';
import { createProductionNileReader } from './v25-bridge.mjs';

const digest = (value) => createHash('sha256').update(canonical(value)).digest('hex');

/**
 * Read Nile account permissions for an explicit Base58 address.
 * @returns {{ network, endpoint, ownerAddress, fingerprint, owner_permission, active_permission, witness_permission }}
 */
export async function readNilePermissionSnapshot(account, opts = {}) {
  const reader = createProductionNileReader({ account, ...opts });
  const snap = await reader.read();
  const owner = snap.account.owner_permission;
  const actives = snap.account.active_permission || [];
  const witness = snap.account.witness_permission ?? null;
  if (!owner || !Array.isArray(actives)) throw new GateError('ACCOUNT_PERMISSIONS_UNAVAILABLE');
  return {
    network: snap.network,
    endpoint: snap.endpoint,
    ownerAddress: snap.ownerAddress,
    owner_permission: owner,
    active_permission: actives,
    witness_permission: witness,
    fingerprint: digest({ owner, actives, witness }),
    hasActive3: actives.some((a) => Number(a.id) === 3),
    PRODUCTION_E2E_SUCCESS: false,
  };
}

/**
 * Before building/signing Active #3: refuse when fingerprint drifted since V2.5 prepare.
 * `expectedFingerprint` is the prepare-time snapshot fingerprint (hex sha256).
 */
export async function preflightNileFingerprint({
  account,
  expectedFingerprint,
  fullHost,
  fetchImpl,
} = {}) {
  if (typeof expectedFingerprint !== 'string' || !/^[0-9a-fA-F]{64}$/.test(expectedFingerprint)) {
    throw new GateError('FINGERPRINT_REQUIRED');
  }
  const live = await readNilePermissionSnapshot(account, { fullHost, fetchImpl });
  if (live.fingerprint.toLowerCase() !== expectedFingerprint.toLowerCase()) {
    throw new GateError('OWNER_PERMISSION_STALE');
  }
  if (live.hasActive3) throw new GateError('ACTIVE_3_ALREADY_EXISTS');
  return {
    readyForOwnerSigning: true,
    account: live.ownerAddress,
    endpoint: live.endpoint,
    fingerprint: live.fingerprint,
    PRODUCTION_E2E_SUCCESS: false,
  };
}

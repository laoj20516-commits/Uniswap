/**
 * Optional Nile helpers for R5.48 (read account / build unsigned permission update).
 * Broadcast remains gated outside this module. Lazy-loads TronWeb so offline probe stays light.
 */
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const NILE = process.env.NILE_FULL_HOST || process.env.NILE_URL || 'https://nile.trongrid.io';

function loadTronWeb() {
  const require = createRequire(
    path.join(
      path.dirname(fileURLToPath(import.meta.url)),
      '../../../sync-node-tron/package.json',
    ),
  );
  return require('tronweb').TronWeb;
}

export async function fetchNileAccount(address, { fullHost = NILE, fetchImpl = globalThis.fetch } = {}) {
  const TronWeb = loadTronWeb();
  if (!TronWeb.isAddress(address)) {
    const err = new Error('INVALID_ADDRESS');
    err.code = 'INVALID_ADDRESS';
    throw err;
  }
  const res = await fetchImpl(`${fullHost.replace(/\/$/, '')}/wallet/getaccount`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ address: TronWeb.address.toHex(address), visible: false }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(json.Error || json.error || `getaccount HTTP ${res.status}`);
    err.code = 'NILE_GETACCOUNT_FAILED';
    throw err;
  }
  return {
    ownerAddress: address,
    owner_permission: json.owner_permission || null,
    active_permission: json.active_permission || [],
    witness_permission: json.witness_permission || null,
    raw: json,
  };
}

/**
 * Build unsigned AccountPermissionUpdate using TronWeb.
 * Requires network; does not broadcast.
 */
export async function buildUnsignedPermissionUpdate({
  owner,
  plan,
  fullHost = NILE,
}) {
  const TronWeb = loadTronWeb();
  const tw = new TronWeb({ fullHost });
  const ownerPerm = plan.permissions.owner;
  const witness = plan.permissions.witness || null;
  const actives = plan.permissions.actives;
  const tx = await tw.transactionBuilder.updateAccountPermissions(
    owner,
    ownerPerm,
    witness,
    actives,
  );
  if (!tx?.txID) {
    const err = new Error('BUILD_TX_FAILED');
    err.code = 'BUILD_TX_FAILED';
    throw err;
  }
  return tx;
}

export function createNileR548Hooks(opts = {}) {
  const enabled = opts.enabled === true
    || process.env.SYNCNODE_R548_NILE === '1'
    || process.env.SYNCNODE_R548_BUILD_TX === '1';
  if (!enabled) {
    return { fetchAccount: null, buildUnsignedTx: null, enabled: false };
  }
  return {
    enabled: true,
    fetchAccount: (address) => fetchNileAccount(address, opts),
    buildUnsignedTx: async ({ owner, plan }) => buildUnsignedPermissionUpdate({ owner, plan, ...opts }),
  };
}

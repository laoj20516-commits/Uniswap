/**
 * R5.48 Nile on-chain authorize core (no V3 keystore handoff).
 * SyncNode plans AccountPermissionUpdate; TronLink signs; callback ≠ chain SUCCESS.
 */
import { createHash, randomUUID } from 'node:crypto';

export const DEFAULT_OWNER = 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd';
/** @deprecated use DEFAULT_OWNER — kept for kit test compatibility */
export const OWNER = DEFAULT_OWNER;

export const sha256 = (x) => createHash('sha256').update(x).digest('hex');

export function operationsFor(types) {
  const b = Buffer.alloc(32);
  for (const n of types) {
    if (!Number.isInteger(n) || n < 0 || n > 255) throw Error('INVALID_CONTRACT_TYPE');
    b[Math.floor(n / 8)] |= 1 << (n % 8);
  }
  return b.toString('hex');
}

/**
 * Preserve all existing permissions; append Active business (expected id 3).
 * @param {object} account chain account permissions snapshot
 * @param {string} signer Signer S base58
 * @param {{ ownerAddress?: string }} [opts]
 */
export function planPermissions(account, signer, opts = {}) {
  const ownerAddress = opts.ownerAddress || account?.ownerAddress || DEFAULT_OWNER;
  if (!account || !signer || signer === ownerAddress) throw Error('INVALID_INPUT');
  const owner = structuredClone(account.owner_permission);
  const actives = structuredClone(account.active_permission || []);
  if (!owner?.keys?.length || !actives.length) throw Error('MISSING_PERMISSIONS');
  if (actives.length >= 8) throw Error('ACTIVE_LIMIT');
  if (actives.some((p) => p.permission_name === 'business' || (p.id === 3 && actives.length === 1))) {
    throw Error('BUSINESS_CONFLICT');
  }
  const next = 2 + actives.length;
  if (next !== 3) throw Error('EXPECTED_ID_3_UNAVAILABLE');
  const business = {
    type: 2,
    permission_name: 'business',
    threshold: 1,
    parent_id: 0,
    operations: operationsFor([31]),
    keys: [{ address: signer, weight: 1 }],
  };
  return {
    owner,
    actives: [...actives, business],
    witness: account.witness_permission ?? null,
    expectedId: 3,
  };
}

export function planRecord(account, signer, opts = {}) {
  const ownerAddress = opts.ownerAddress || account?.ownerAddress || DEFAULT_OWNER;
  const permissions = planPermissions(account, signer, { ownerAddress });
  const plan = {
    network: 'nile',
    ownerAddress,
    signer,
    permissions,
    createdAt: new Date().toISOString(),
    nonce: randomUUID(),
    intent: 'INITIALIZE_ACTIVE_3',
    v3KeystoreHandoff: false,
  };
  return { ...plan, planHash: sha256(JSON.stringify(plan)) };
}

export function validateUnsigned(tx, ownerHex, plan) {
  if (tx?.raw_data?.contract?.length !== 1) throw Error('CONTRACT_COUNT');
  const c = tx.raw_data.contract[0];
  if (c.type !== 'AccountPermissionUpdateContract') throw Error('WRONG_CONTRACT');
  const v = c.parameter?.value;
  if (!v || v.owner_address?.toLowerCase() !== ownerHex.toLowerCase()) throw Error('OWNER_MISMATCH');
  if (JSON.stringify(v.owner) !== JSON.stringify(plan.permissions.owner)) throw Error('OWNER_CHANGED');
  if (JSON.stringify(v.actives) !== JSON.stringify(plan.permissions.actives)) throw Error('ACTIVES_CHANGED');
  if (v.witness && JSON.stringify(v.witness) !== JSON.stringify(plan.permissions.witness)) {
    throw Error('WITNESS_CHANGED');
  }
  if (!/^[0-9a-f]{64}$/i.test(tx.txID || '')) throw Error('TXID_INVALID');
  return true;
}

export function deepLink({
  origin,
  actionId,
  tx,
  owner = DEFAULT_OWNER,
  callbackPath = '/api/r548/tronlink-callback',
}) {
  if (!origin.startsWith('https://')) throw Error('HTTPS_REQUIRED');
  const p = {
    url: `${origin}/pwa/tronlink-migration-ready.html?autorun=1&rev=r548-v3`,
    callbackUrl: `${origin}${callbackPath}`,
    dappName: 'SyncNode',
    protocol: 'TronLink',
    version: '1.0',
    chainId: '0xcd8690dc',
    action: 'sign',
    actionId,
    loginAddress: owner,
    signType: 'signTransaction',
    data: JSON.stringify(tx),
  };
  return `tronlinkoutside://pull.activity?param=${encodeURIComponent(JSON.stringify(p))}`;
}

export function validateCallback(payload, actionId, txid) {
  if (payload.actionId !== actionId) throw Error('ACTION_MISMATCH');
  if (payload.code !== 0 || payload.successful !== true) throw Error('NOT_SUCCESS');
  if (payload.transactionHash !== txid) throw Error('TXID_MISMATCH');
  return true;
}

export function checkUsdtPolicy({ contract, recipient, amount, permissionId }, policy) {
  if (permissionId !== 3 || contract !== policy.contract || !policy.recipients.includes(recipient)) {
    throw Error('POLICY_DENIED');
  }
  if (!/^\d+$/.test(String(amount)) || BigInt(amount) <= 0n || BigInt(amount) > BigInt(policy.maxBaseUnits)) {
    throw Error('AMOUNT_DENIED');
  }
  if (Date.now() >= Date.parse(policy.expiresAt)) throw Error('POLICY_EXPIRED');
  return true;
}

export function evidenceSkeleton({ actionId, planHash, txid = null } = {}) {
  return {
    phase: 'R5.48',
    network: 'nile',
    v3KeystoreHandoff: false,
    actionId: actionId || null,
    planHash: planHash || null,
    txid: txid || null,
    tronlinkCallbackAccepted: false,
    ownerSignatureVerified: false,
    chainSuccess: false,
    active3Readback: false,
    signerSUsdtExecuted: false,
    PRODUCTION_E2E_SUCCESS: false,
    note: 'Callback is not proof of Owner signature or Nile SUCCESS',
  };
}

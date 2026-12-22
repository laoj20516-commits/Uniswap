import { GateError, assertAddress, canonical, assertTransferPolicy } from './gate.mjs';
import { verifyPlan, R565_ACTIVE_ID } from './plan.mjs';
import { assertFreshPermissions } from './fresh-permissions.mjs';

const fail = (code) => {
  throw new GateError(code);
};
const isHex = (v, n) => typeof v === 'string' && new RegExp(`^[0-9a-fA-F]{${n}}$`).test(v);

/**
 * Strict boundary for a real TronWeb instance. Never infers Nile from an address.
 * `account` is required — no hardcoded TARGET.
 */
export function createR565NileReader({ tronWeb, network, endpoint, account, isAddress }) {
  if (network !== 'nile') fail('NETWORK_NOT_NILE');
  if (typeof endpoint !== 'string' || !/^https:\/\//.test(endpoint)) fail('HTTPS_ENDPOINT_REQUIRED');
  if (typeof tronWeb?.trx?.getAccount !== 'function') fail('TRONWEB_NOT_READY');
  if (typeof account !== 'string') fail('ACCOUNT_REQUIRED');
  const check = typeof isAddress === 'function'
    ? isAddress
    : typeof tronWeb?.isAddress === 'function'
      ? (a) => tronWeb.isAddress(a)
      : undefined;
  assertAddress(account, check);
  return {
    async read() {
      const acc = await tronWeb.trx.getAccount(account);
      if (!acc?.owner_permission || !Array.isArray(acc.active_permission)) fail('ACCOUNT_PERMISSIONS_UNAVAILABLE');
      // `account` remains the getaccount payload (R5.65 contract); ownerAddress is the queried Base58.
      return { network, endpoint, account: acc, ownerAddress: account };
    },
  };
}

/**
 * Validate the actual Owner signer set using an external cryptographic signature verifier.
 * verifySignature must cryptographically recover/check the address over the EXACT unsigned transaction.
 */
export async function verifyOwnerThreshold({ transaction, ownerPermission, signatures, verifySignature }) {
  if (!transaction?.raw_data?.contract?.length || !Array.isArray(signatures) || typeof verifySignature !== 'function') {
    fail('OWNER_VERIFIER_INCOMPLETE');
  }
  const threshold = ownerPermission?.threshold;
  if (!Number.isSafeInteger(threshold) || threshold < 1 || !Array.isArray(ownerPermission.keys)) {
    fail('INVALID_OWNER_PERMISSION');
  }
  const weights = new Map();
  for (const key of ownerPermission.keys) {
    if (typeof key.address !== 'string' || !Number.isSafeInteger(key.weight) || key.weight < 1 || weights.has(key.address)) {
      fail('INVALID_OWNER_KEYS');
    }
    weights.set(key.address, key.weight);
  }
  const seen = new Set();
  let total = 0;
  for (const signature of signatures) {
    if (typeof signature !== 'string' || !isHex(signature, 130)) fail('INVALID_SIGNATURE_FORMAT');
    const address = await verifySignature({ transaction, signature });
    if (!weights.has(address)) fail('SIGNER_NOT_OWNER');
    if (seen.has(address)) fail('DUPLICATE_OWNER_SIGNATURE');
    seen.add(address);
    total += weights.get(address);
  }
  if (total < threshold) fail('OWNER_THRESHOLD_NOT_MET');
  return { verified: true, totalWeight: total, threshold, signerAddresses: [...seen] };
}

/**
 * An unsigned permission update must exactly preserve the approved snapshot and contract payload.
 * decodePermissionUpdate must decode the real serialized raw_data.contract[0], not a caller-provided label.
 */
export async function inspectPermissionUpdate({ plan, transaction, decodePermissionUpdate }) {
  verifyPlan(plan);
  if (typeof decodePermissionUpdate !== 'function') fail('TRANSACTION_DECODER_REQUIRED');
  if (
    transaction?.raw_data?.contract?.length !== 1
    || transaction.raw_data.contract[0]?.type !== 'AccountPermissionUpdateContract'
  ) {
    fail('WRONG_PERMISSION_TRANSACTION');
  }
  const decoded = await decodePermissionUpdate(transaction);
  if (
    decoded?.ownerAddress !== plan.account
    || canonical(decoded.owner) !== canonical(plan.owner)
    || canonical(decoded.actives) !== canonical(plan.actives)
    || canonical(decoded.witness ?? null) !== canonical(plan.witness ?? null)
  ) {
    fail('PERMISSION_PAYLOAD_MISMATCH');
  }
  return { valid: true, planHash: plan.planHash };
}

/**
 * Host must decode TRC20 calldata from the serialized transaction and confirm selector/address/amount.
 * No signing or broadcast methods are exposed by this read-only validation module.
 */
export async function inspectTransfer({
  transaction,
  decodeTransfer,
  policy,
  expected,
  ownerAccount,
  isAddress,
}) {
  if (typeof decodeTransfer !== 'function') fail('TRANSFER_DECODER_REQUIRED');
  if (typeof ownerAccount !== 'string') fail('ACCOUNT_REQUIRED');
  assertAddress(ownerAccount, isAddress);
  if (
    transaction?.raw_data?.contract?.length !== 1
    || transaction.raw_data.contract[0]?.type !== 'TriggerSmartContract'
  ) {
    fail('WRONG_TRANSFER_TRANSACTION');
  }
  const facts = await decodeTransfer(transaction);
  if (
    facts?.functionSelector !== 'a9059cbb'
    || facts?.permissionId !== R565_ACTIVE_ID
    || facts?.owner !== ownerAccount
    || facts?.recipient !== expected.recipient
    || facts?.contractAddress !== expected.contractAddress
    || String(facts?.amountBaseUnits) !== String(expected.amountBaseUnits)
  ) {
    fail('TRANSFER_PAYLOAD_MISMATCH');
  }
  assertTransferPolicy({
    recipient: facts.recipient,
    contractAddress: facts.contractAddress,
    amountBaseUnits: facts.amountBaseUnits,
    permissionId: R565_ACTIVE_ID,
    isAddress,
    ...policy,
  });
  return { valid: true, facts };
}

/** Read-only first stage: verify existing chain permissions match plan immediately before Owner signing. */
export async function preflightOwnerUpdate({ plan, reader }) {
  verifyPlan(plan);
  if (typeof reader?.read !== 'function') fail('NILE_READER_REQUIRED');
  const snapshot = await reader.read();
  if (snapshot.network !== 'nile') fail('NETWORK_NOT_NILE');
  assertFreshPermissions(plan, snapshot.account);
  return { readyForOwnerSigning: true, planHash: plan.planHash, endpoint: snapshot.endpoint, account: plan.account };
}

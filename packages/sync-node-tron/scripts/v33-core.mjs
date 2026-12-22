// SyncNode V3.3 (TRON) collection + settlement core: amounts, addresses, SyncNodeMultiSigVault hashes and calldata,
// authorization checks for route A (allowance + vault policy) and route B (V's active permission), collection
// planning and pre-signing transaction checks. No network access and no keys; callers pass observed chain state in.
// Amounts are bigint inside and decimal integer strings at API edges; malformed input yields null / a reason code.
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { checkEnvelope } from './gov-core.mjs';
import {
  CONTRACT_TYPE_TRIGGER_SMART_CONTRACT,
  FIRST_ACTIVE_PERMISSION_ID,
  accountPermissionSnapshot,
  checkNativeTransferTx,
  contractTypesOfBitmap,
} from './native-permission-core.mjs';

const require = createRequire(import.meta.url);
const { ethers } = require('ethers');
const { normalizeTronAddress } = require('./tron-address.cjs');

export const UINT256_MAX = (1n << 256n) - 1n;
export const CONTRACT_TYPE_ACCOUNT_PERMISSION_UPDATE = 46;
export const COLLECTION_MODES = Object.freeze(['allowance', 'account_permission']);

export const GOVERNANCE_DOMAIN = ethers.id('SyncNodeMultiSigVault.Governance.v1');
export const BATCH_DOMAIN = ethers.id('SyncNodeMultiSigVault.Batch.v1');
export const CANCEL_DOMAIN = ethers.id('SyncNodeMultiSigVault.Cancel.v1');
export const DEPLOYMENT_TAG = ethers.id('SyncNodeMultiSigVault.Deployment.v1');
export const ACTION = Object.freeze({ SET_COLLECTION_POLICY: 1, ROTATE_OWNER: 2, UNPAUSE: 3 });

export const VAULT_ABI = Object.freeze([
  'function collect(bytes32 collectionId, address source, uint256 amount)',
  'function disableCollectionPolicy(address source)',
  'function proposeBatch(bytes32 batchId, address[] recipients, uint256[] amounts, uint256 validUntil) returns (bytes32 payloadHash)',
  'function approveBatch(bytes32 batchId)',
  'function executeBatch(bytes32 batchId)',
  'function cancelBatch(bytes32 batchId)',
  'function approveGovernance(bytes32 actionHash)',
  'function setCollectionPolicy(address source, address operator, uint256 maxPerCall, uint256 cumulativeCap, uint256 validUntil, bool enabled, uint256 actionNonce, uint256 actionDeadline)',
  'function rotateOwner(uint8 index, address replacement, uint256 actionNonce, uint256 actionDeadline)',
  'function pause()',
  'function unpause(uint256 actionNonce, uint256 actionDeadline)',
  'function collectionPolicy(address source) view returns (address operator, uint256 maxPerCall, uint256 cumulativeCap, uint256 used, uint256 validUntil, bool enabled)',
  'function governanceEpoch() view returns (uint256)',
  'function virtualAddress() view returns (address)',
  'function isVirtualMultisigMember() view returns (bool)',
  'function usedBatchIds(bytes32) view returns (bool)',
  'event Collected(bytes32 indexed collectionId, address indexed source, uint256 amount)',
  'event BatchProposed(bytes32 indexed batchId, bytes32 payloadHash)',
  'event BatchApproved(bytes32 indexed batchId, address indexed owner)',
  'event BatchExecuted(bytes32 indexed batchId, bytes32 payloadHash, uint256 total)',
  'event BatchCancelled(bytes32 indexed batchId)',
  'event VirtualAddressRegistered(address indexed virtualAddress, address indexed vaultAddress)',
]);
export const vaultInterface = new ethers.Interface(VAULT_ABI);

export const REASON = Object.freeze({
  OK: 'OK',
  AUTH_REQUIRED: 'AUTH_REQUIRED',
  CONSENT_EXPIRED: 'CONSENT_EXPIRED',
  CONSENT_REVOKED: 'CONSENT_REVOKED',
  CONSENT_SCOPE_MISMATCH: 'CONSENT_SCOPE_MISMATCH',
  POLICY_DISABLED: 'POLICY_DISABLED',
  POLICY_EXPIRED: 'POLICY_EXPIRED',
  POLICY_EXCEEDED: 'POLICY_EXCEEDED',
  OPERATOR_MISMATCH: 'OPERATOR_MISMATCH',
  ALLOWANCE_LOW: 'ALLOWANCE_LOW',
  BALANCE_LOW: 'BALANCE_LOW',
  PERMISSION_MISMATCH: 'PERMISSION_MISMATCH',
  PERMISSION_TOO_BROAD: 'PERMISSION_TOO_BROAD',
  PERMISSION_CHANGED: 'PERMISSION_CHANGED',
  INVALID_INPUT: 'INVALID_INPUT',
});

// ---------------------------------------------------------------- amounts, addresses, ids

const UNITS = /^(0|[1-9][0-9]*)$/;
const ZERO_HEX41 = '41' + '0'.repeat(40);
const BYTES32 = /^0x[0-9a-f]{64}$/;
const HEX32 = /^[0-9a-f]{64}$/;
const strip0x = (hex) => String(hex ?? '').replace(/^0x/i, '').toLowerCase();

/** Decimal integer string within uint256 → bigint; anything else (numbers, signs, decimals, exponents, spaces) → null. */
export function parseUnits(value) {
  if (typeof value !== 'string' || value.length > 78 || !UNITS.test(value)) return null;
  const n = BigInt(value);
  return n <= UINT256_MAX ? n : null;
}

export function unitsString(n) {
  if (!isUnits(n)) throw Error('amount must be a uint256 bigint');
  return n.toString(10);
}

export const isUnits = (n) => typeof n === 'bigint' && n >= 0n && n <= UINT256_MAX;

/** hex41 of a Base58Check / 41-hex / 0x 20-byte TRON address; null for malformed input or the zero address. */
export function normalizeHex41(input) {
  const a = normalizeTronAddress(input);
  return a && a.hex41 !== ZERO_HEX41 ? a.hex41 : null;
}

function requireHex41(input, label) {
  const h = normalizeHex41(input);
  if (!h) throw Error(`${label} is not a TRON address`);
  return h;
}

export const evmOf = (hex41) => '0x' + requireHex41(hex41, 'address').slice(2);
export const isBytes32 = (v) => typeof v === 'string' && BYTES32.test(v);

function requireBytes32(v, label) {
  if (!isBytes32(v) || v === ethers.ZeroHash) throw Error(`${label} must be a non-zero lowercase 0x bytes32`);
  return v;
}

function requireUint(v, label) {
  const n = typeof v === 'bigint' ? v : Number.isSafeInteger(v) ? BigInt(v) : null;
  if (n === null || !isUnits(n)) throw Error(`${label} must be a uint256`);
  return n;
}

/** Random on-chain business id (collectionId / batchId); persisted once, never derived from mutable request JSON. */
export function newBusinessId(randomBytes = crypto.randomBytes) {
  const id = '0x' + Buffer.from(randomBytes(32)).toString('hex');
  if (id === ethers.ZeroHash) throw Error('random source returned zero');
  return id;
}

// ---------------------------------------------------------------- vault hashes (mirror SyncNodeMultiSigVault)

const coder = ethers.AbiCoder.defaultAbiCoder();

/** Network fingerprint digest fixed into the vault at deployment: genesis block id plus a recorded checkpoint. */
export function deploymentDomainOf({ network, genesisBlockId, checkpointHeight, checkpointBlockId }) {
  if (typeof network !== 'string' || !/^[a-z0-9-]{1,32}$/.test(network)) throw Error('network must be a short lowercase name');
  if (!HEX32.test(strip0x(genesisBlockId)) || !HEX32.test(strip0x(checkpointBlockId))) throw Error('block ids must be 32-byte hex');
  if (!Number.isSafeInteger(checkpointHeight) || checkpointHeight < 0) throw Error('checkpointHeight must be a non-negative integer');
  return ethers.keccak256(
    coder.encode(
      ['bytes32', 'string', 'bytes32', 'uint256', 'bytes32'],
      [DEPLOYMENT_TAG, network, '0x' + strip0x(genesisBlockId), checkpointHeight, '0x' + strip0x(checkpointBlockId)],
    ),
  );
}

export function batchPayloadHash({ deploymentDomain, vault, token, epoch, batchId, recipients, amounts, validUntil }) {
  if (!Array.isArray(recipients) || !Array.isArray(amounts) || recipients.length !== amounts.length) throw Error('recipients / amounts mismatch');
  return ethers.keccak256(
    coder.encode(
      ['bytes32', 'bytes32', 'address', 'address', 'uint256', 'bytes32', 'address[]', 'uint256[]', 'uint256'],
      [
        BATCH_DOMAIN,
        requireBytes32(deploymentDomain, 'deploymentDomain'),
        evmOf(vault),
        evmOf(token),
        requireUint(epoch, 'epoch'),
        requireBytes32(batchId, 'batchId'),
        recipients.map((r) => evmOf(r)),
        amounts.map((a, i) => requireUint(a, `amount ${i}`)),
        requireUint(validUntil, 'validUntil'),
      ],
    ),
  );
}

export function governanceActionHash({ deploymentDomain, vault, epoch, actionType, args, actionNonce, actionDeadline }) {
  if (!Object.values(ACTION).includes(actionType)) throw Error('unknown governance action');
  if (typeof args !== 'string' || !/^0x([0-9a-f]{2})*$/i.test(args)) throw Error('args must be 0x hex bytes');
  return ethers.keccak256(
    coder.encode(
      ['bytes32', 'bytes32', 'address', 'uint256', 'uint8', 'bytes', 'uint256', 'uint256'],
      [
        GOVERNANCE_DOMAIN,
        requireBytes32(deploymentDomain, 'deploymentDomain'),
        evmOf(vault),
        requireUint(epoch, 'epoch'),
        actionType,
        args,
        requireUint(actionNonce, 'actionNonce'),
        requireUint(actionDeadline, 'actionDeadline'),
      ],
    ),
  );
}

export function cancelActionHash({ deploymentDomain, vault, epoch, batchId, payloadHash, validUntil }) {
  return ethers.keccak256(
    coder.encode(
      ['bytes32', 'bytes32', 'address', 'uint256', 'bytes32', 'bytes32', 'uint256'],
      [
        CANCEL_DOMAIN,
        requireBytes32(deploymentDomain, 'deploymentDomain'),
        evmOf(vault),
        requireUint(epoch, 'epoch'),
        requireBytes32(batchId, 'batchId'),
        requireBytes32(payloadHash, 'payloadHash'),
        requireUint(validUntil, 'validUntil'),
      ],
    ),
  );
}

export function policyActionArgs({ source, operator, maxPerCall, cumulativeCap, validUntil, enabled }) {
  if (typeof enabled !== 'boolean') throw Error('enabled must be boolean');
  return coder.encode(
    ['address', 'address', 'uint256', 'uint256', 'uint256', 'bool'],
    [evmOf(source), evmOf(operator), requireUint(maxPerCall, 'maxPerCall'), requireUint(cumulativeCap, 'cumulativeCap'), requireUint(validUntil, 'validUntil'), enabled],
  );
}

export function rotateOwnerArgs({ index, replacement }) {
  if (!Number.isInteger(index) || index < 0 || index > 2) throw Error('owner index must be 0..2');
  return coder.encode(['uint8', 'address'], [index, evmOf(replacement)]);
}

export const UNPAUSE_ARGS = '0x';

// ---------------------------------------------------------------- settlement batches

/**
 * Validated batch body from business payables, in the vault's own rules (1..maxItems items, recipients neither zero,
 * the vault nor the token, positive amounts, total ≤ maxTotal). Order is kept: it is part of the payload hash.
 */
export function buildSettlementBatch({ items, vaultHex41, tokenHex41, maxItems, maxTotal }) {
  const vault = requireHex41(vaultHex41, 'vault');
  const token = requireHex41(tokenHex41, 'token');
  if (!Array.isArray(items) || items.length === 0 || items.length > maxItems) throw Error(`batch must have 1..${maxItems} items`);
  const recipients = [];
  const amounts = [];
  const payableIds = new Set();
  let total = 0n;
  items.forEach((item, i) => {
    const r = normalizeHex41(item?.recipient);
    const a = parseUnits(item?.amountUnits);
    if (!r || r === vault || r === token) throw Error(`item ${i}: invalid recipient`);
    if (a === null || a === 0n) throw Error(`item ${i}: amountUnits must be a positive integer string`);
    if (typeof item.payableId !== 'string' || !item.payableId || payableIds.has(item.payableId)) throw Error(`item ${i}: payableId missing or repeated`);
    payableIds.add(item.payableId);
    recipients.push(r);
    amounts.push(a);
    total += a;
  });
  if (total > requireUint(maxTotal, 'maxTotal')) throw Error(`batch total ${total} exceeds ${maxTotal}`);
  return { recipientsHex41: recipients, amounts, total, payableIds: [...payableIds] };
}

// ---------------------------------------------------------------- authorization

const deny = (reasonCode, extra = {}) => ({ allowed: false, reasonCode, ...extra });

/** First consent problem for `plan` at `nowMs`, or null. A consent is the audited owner agreement, never chain authority. */
export function consentProblem(consent, plan, nowMs) {
  if (!consent) return REASON.AUTH_REQUIRED;
  if (consent.revokedAtMs !== null && consent.revokedAtMs !== undefined && consent.revokedAtMs <= nowMs) return REASON.CONSENT_REVOKED;
  if (!Number.isSafeInteger(consent.expiresAtMs) || consent.expiresAtMs <= nowMs) return REASON.CONSENT_EXPIRED;
  const s = consent.scope ?? {};
  if (s.network !== plan.network || s.mode !== plan.mode) return REASON.CONSENT_SCOPE_MISMATCH;
  if (normalizeHex41(s.source) !== plan.sourceHex41 || normalizeHex41(s.token) !== plan.tokenHex41 || normalizeHex41(s.vault) !== plan.vaultHex41) {
    return REASON.CONSENT_SCOPE_MISMATCH;
  }
  const maxPerCall = parseUnits(s.maxPerCallUnits);
  if (maxPerCall === null || parseUnits(s.cumulativeCapUnits) === null) return REASON.CONSENT_SCOPE_MISMATCH;
  if (plan.amount > maxPerCall) return REASON.POLICY_EXCEEDED;
  return null;
}

function normalizePlan(plan) {
  if (!plan || !COLLECTION_MODES.includes(plan.mode) || typeof plan.network !== 'string') return null;
  const amount = typeof plan.amount === 'bigint' ? plan.amount : parseUnits(plan.amountUnits);
  const sourceHex41 = normalizeHex41(plan.source);
  const tokenHex41 = normalizeHex41(plan.token);
  const vaultHex41 = normalizeHex41(plan.vault);
  if (amount === null || !isUnits(amount) || amount === 0n || !sourceHex41 || !tokenHex41 || !vaultHex41) return null;
  return { ...plan, amount, sourceHex41, tokenHex41, vaultHex41 };
}

/**
 * Route A: V approved the vault (spender = C) and C's on-chain policy lets `operator` pull this amount. The policy
 * must also stay inside V's consent: the vault's governance never stands in for V's own approval.
 * observed: { blockId, allowance, balance, policy: { operator, maxPerCall, cumulativeCap, used, validUntil (s), enabled } }
 */
export function verifyAllowanceAuthorization({ plan, consent, observed, nowMs }) {
  const p = normalizePlan(plan);
  if (!p || p.mode !== 'allowance') return deny(REASON.INVALID_INPUT);
  const operatorHex41 = normalizeHex41(plan.operator);
  if (!operatorHex41 || !Number.isSafeInteger(nowMs)) return deny(REASON.INVALID_INPUT);
  const base = { observedBlockId: observed?.blockId ?? null };
  const consentIssue = consentProblem(consent, p, nowMs);
  if (consentIssue) return deny(consentIssue, base);

  const policy = observed?.policy;
  if (!policy?.enabled) return deny(REASON.POLICY_DISABLED, base);
  if (normalizeHex41(policy.operator) !== operatorHex41) return deny(REASON.OPERATOR_MISMATCH, base);
  const fields = ['maxPerCall', 'cumulativeCap', 'used', 'validUntil'].map((k) => policy[k]);
  if (!fields.every(isUnits) || !isUnits(observed.allowance) || !isUnits(observed.balance)) return deny(REASON.INVALID_INPUT, base);
  const [maxPerCall, cumulativeCap, used, validUntil] = fields;
  if (validUntil * 1000n < BigInt(nowMs)) return deny(REASON.POLICY_EXPIRED, base);
  const s = consent.scope;
  if (maxPerCall > parseUnits(s.maxPerCallUnits) || cumulativeCap > parseUnits(s.cumulativeCapUnits) || validUntil * 1000n > BigInt(consent.expiresAtMs)) {
    return deny(REASON.CONSENT_SCOPE_MISMATCH, base);
  }
  if (p.amount > maxPerCall || used + p.amount > cumulativeCap) return deny(REASON.POLICY_EXCEEDED, base);
  if (observed.allowance < p.amount) return deny(REASON.ALLOWANCE_LOW, { ...base, allowanceUnits: unitsString(observed.allowance) });
  if (observed.balance < p.amount) return deny(REASON.BALANCE_LOW, base);
  return { allowed: true, reasonCode: REASON.OK, ...base, allowanceUnits: unitsString(observed.allowance) };
}

/** keccak256 of the canonical permission content (id, type, threshold, operations, sorted keys). */
export function permissionHashOf(permission) {
  const body = {
    id: permission.id,
    type: permission.type,
    threshold: permission.threshold,
    operations: permission.operations ?? null,
    keys: permission.keys.map((k) => [k.hex41, k.weight]),
  };
  return ethers.keccak256(ethers.toUtf8Bytes(JSON.stringify(body)));
}

/**
 * Route B: V's active permission `plan.permissionId` lets SyncNode's signers reach its threshold for
 * TriggerSmartContract (31) and nothing that edits permissions (46); SyncNode's signers are not owner keys.
 * This proves who may sign, not what: token, destination and amount stay enforced off chain (`boundedOnChain: false`).
 * observed: { blockId, account (wallet/getaccount, visible:false), balance }
 */
export function verifyAccountPermissionAuthorization({ plan, consent, observed, signers, nowMs }) {
  const p = normalizePlan(plan);
  const signerList = Array.isArray(signers) ? signers.map(normalizeHex41) : [];
  if (!p || p.mode !== 'account_permission' || !Number.isSafeInteger(plan.permissionId) || plan.permissionId < FIRST_ACTIVE_PERMISSION_ID) {
    return deny(REASON.INVALID_INPUT);
  }
  if (signerList.length === 0 || signerList.some((s) => !s) || new Set(signerList).size !== signerList.length) return deny(REASON.INVALID_INPUT);
  if (!Number.isSafeInteger(nowMs)) return deny(REASON.INVALID_INPUT);
  const base = { observedBlockId: observed?.blockId ?? null, permissionId: plan.permissionId, boundedOnChain: false };
  const consentIssue = consentProblem(consent, p, nowMs);
  if (consentIssue) return deny(consentIssue, base);

  let snapshot;
  try {
    snapshot = accountPermissionSnapshot(observed?.account, p.sourceHex41);
  } catch {
    return deny(REASON.PERMISSION_MISMATCH, base);
  }
  const permission = snapshot.actives.find((a) => a.id === plan.permissionId);
  if (!permission) return deny(REASON.PERMISSION_MISMATCH, base);
  const permissionHash = permissionHashOf(permission);
  const withHash = { ...base, permissionHash };
  let ops;
  try {
    ops = contractTypesOfBitmap(permission.operations);
  } catch {
    return deny(REASON.PERMISSION_MISMATCH, withHash);
  }
  if (!ops.includes(CONTRACT_TYPE_TRIGGER_SMART_CONTRACT)) return deny(REASON.PERMISSION_MISMATCH, withHash);
  if (ops.includes(CONTRACT_TYPE_ACCOUNT_PERMISSION_UPDATE)) return deny(REASON.PERMISSION_TOO_BROAD, withHash);
  if (snapshot.owner.keys.some((k) => signerList.includes(k.hex41))) return deny(REASON.PERMISSION_TOO_BROAD, withHash);
  let weight = 0;
  for (const s of signerList) {
    const key = permission.keys.find((k) => k.hex41 === s);
    if (!key) return deny(REASON.PERMISSION_MISMATCH, withHash);
    weight += key.weight;
  }
  if (weight < permission.threshold) return deny(REASON.PERMISSION_MISMATCH, withHash);
  if (consent.permissionHash && consent.permissionHash !== permissionHash) return deny(REASON.PERMISSION_CHANGED, withHash);
  if (!isUnits(observed.balance)) return deny(REASON.INVALID_INPUT, withHash);
  if (observed.balance < p.amount) return deny(REASON.BALANCE_LOW, withHash);
  return { allowed: true, reasonCode: REASON.OK, ...withHash };
}

// ---------------------------------------------------------------- collection planning

/**
 * Amount one collection may move: min(confirmed unallocated deposits, balance − other reservations, maxPerCall,
 * cumulativeCap − used − inFlight, allowance [route A only]); allocated oldest deposit first. Never sweeps balance
 * that no confirmed deposit backs. Null when nothing can move or any input is malformed.
 */
export function planCollection({ mode, deposits, balance, otherReserved, maxPerCall, cumulativeCap, cumulativeUsed, inFlight, allowance }) {
  if (!COLLECTION_MODES.includes(mode)) return null;
  const nums = [balance, otherReserved, maxPerCall, cumulativeCap, cumulativeUsed, inFlight];
  if (!nums.every(isUnits)) return null;
  if (mode === 'allowance' ? !isUnits(allowance) : allowance !== undefined) return null;
  if (!Array.isArray(deposits)) return null;
  const ids = new Set();
  for (const d of deposits) {
    if (typeof d?.depositId !== 'string' || !d.depositId || ids.has(d.depositId) || !isUnits(d.remaining) || d.remaining === 0n) return null;
    ids.add(d.depositId);
  }
  const confirmed = deposits.reduce((s, d) => s + d.remaining, 0n);
  const spendable = balance > otherReserved ? balance - otherReserved : 0n;
  const committed = cumulativeUsed + inFlight;
  const capLeft = cumulativeCap > committed ? cumulativeCap - committed : 0n;
  let amount = [confirmed, spendable, maxPerCall, capLeft, ...(mode === 'allowance' ? [allowance] : [])].reduce((m, x) => (x < m ? x : m));
  if (amount <= 0n) return null;
  const allocations = [];
  for (const d of deposits) {
    if (amount === 0n) break;
    const take = d.remaining < amount ? d.remaining : amount;
    allocations.push({ depositId: d.depositId, amount: take });
    amount -= take;
  }
  return { amount: allocations.reduce((s, a) => s + a.amount, 0n), allocations };
}

// ---------------------------------------------------------------- pre-signing transaction checks

export function collectCalldata({ collectionId, sourceHex41, amount }) {
  const a = requireUint(amount, 'amount');
  if (a === 0n) throw Error('amount must be positive');
  return vaultInterface.encodeFunctionData('collect', [requireBytes32(collectionId, 'collectionId'), evmOf(sourceHex41), a]);
}

/**
 * Problems with a TriggerSmartContract operator → vault.collect(collectionId, V, amount): single call, exact calldata,
 * no TRX / TRC-10, the planned fee_limit, operator's own (owner) permission. `nowMs` null = a confirmed tx
 * (txID only); otherwise also unsigned and inside the signing window. Any problem means: do not sign.
 */
export function checkCollectTx(tx, { operatorHex41, vaultHex41, collectionId, sourceHex41, amount, feeLimit, nowMs = null, windowMs = 0 }) {
  const c = tx?.raw_data?.contract;
  if (!Array.isArray(c) || c.length !== 1 || c[0]?.type !== 'TriggerSmartContract') return ['not a single TriggerSmartContract transaction'];
  const v = c[0].parameter?.value ?? {};
  const owner = requireHex41(operatorHex41, 'operator');
  const target = requireHex41(vaultHex41, 'vault');
  const calldata = strip0x(collectCalldata({ collectionId, sourceHex41, amount }));
  const problems = [];
  if ((c[0].Permission_id ?? 0) !== 0) problems.push(`Permission_id is ${c[0].Permission_id}, expected the operator's owner permission`);
  if (strip0x(v.owner_address) !== owner) problems.push('owner_address is not the operator');
  if (strip0x(v.contract_address) !== target) problems.push('contract_address is not the vault');
  if (strip0x(v.data) !== calldata) problems.push('calldata is not collect(collectionId, V, amount)');
  if (v.call_value !== undefined && Number(v.call_value) !== 0) problems.push('call sends TRX');
  if (v.call_token_value !== undefined || v.token_id !== undefined) problems.push('call sends TRC-10');
  if (Number(tx.raw_data.fee_limit) !== Number(feeLimit)) problems.push('fee_limit differs');
  let rawHex;
  if (nowMs === null) {
    rawHex = strip0x(tx?.raw_data_hex);
    if (!rawHex || ethers.sha256('0x' + rawHex).slice(2) !== strip0x(tx?.txID)) problems.push('txID is not sha256(raw_data_hex)');
  } else {
    if (Array.isArray(tx?.signature) ? tx.signature.length > 0 : tx?.signature !== undefined) problems.push('transaction is already signed');
    rawHex = checkEnvelope(ethers, tx, { nowMs, windowMs, problems });
  }
  if (!rawHex.includes(calldata) || !rawHex.includes(owner) || !rawHex.includes(target)) problems.push('raw_data_hex does not carry the checked call');
  return problems;
}

/** Route B: V → token.transfer(C, amount) under V's active permission `permissionId` (same checks as native transfers). */
export function checkRouteBTransferTx(tx, { sourceHex41, tokenHex41, vaultHex41, amount, permissionId, feeLimit, nowMs = null, windowMs = 0 }) {
  return checkNativeTransferTx(ethers, tx, {
    ownerHex41: requireHex41(sourceHex41, 'source'),
    tokenHex41: requireHex41(tokenHex41, 'token'),
    toHex41: requireHex41(vaultHex41, 'vault'),
    amount,
    permissionId,
    feeLimit,
    nowMs,
    windowMs,
  });
}

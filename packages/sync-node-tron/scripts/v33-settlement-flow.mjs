// SyncNode V3.2 settlement orchestration (local, no keys, no broadcast):
//   deposit(to=C) → plan → Passkey confirm → 2/3 owner approvals → executeBatch calldata → ReceiptVerifier.
// Passkey confirmation binds a credential to one concrete planHash; it does not produce a TRON signature.
// Owner approvals mirror on-chain approveBatch (two distinct current owners). Broadcast remains a separate step.
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { batchPayloadHash, buildSettlementBatch, isBytes32, normalizeHex41, parseUnits, vaultInterface } from './v33-core.mjs';
import { verifySettlementExecution } from './v33-receipts.mjs';

const require = createRequire(import.meta.url);
const { ethers } = require('ethers');

export const SETTLEMENT_STATUS = Object.freeze({
  AWAITING_PASSKEY: 'AWAITING_PASSKEY',
  AWAITING_SIGNATURES: 'AWAITING_SIGNATURES',
  READY: 'READY',
  EXECUTED: 'EXECUTED',
  RECEIPT_VERIFIED: 'RECEIPT_VERIFIED',
  FAILED: 'FAILED',
});

const strip0x = (h) => String(h ?? '').replace(/^0x/i, '').toLowerCase();

/**
 * Deterministic plan hash bound to network, vault, token, batch body and deadline.
 * Distinct from the on-chain batchPayloadHash (which also embeds governance epoch).
 */
export function settlementPlanHash({
  network,
  vaultHex41,
  tokenHex41,
  batchId,
  recipientsHex41,
  amounts,
  total,
  deadline,
  depositIds,
}) {
  if (typeof network !== 'string' || !/^[a-z0-9-]{1,32}$/.test(network)) throw Error('network must be a short lowercase name');
  const vault = normalizeHex41(vaultHex41);
  const token = normalizeHex41(tokenHex41);
  if (!vault || !token || !isBytes32(batchId) || batchId === ethers.ZeroHash) throw Error('vault/token/batchId invalid');
  if (!Array.isArray(recipientsHex41) || !Array.isArray(amounts) || recipientsHex41.length !== amounts.length) throw Error('recipients/amounts mismatch');
  if (!Number.isSafeInteger(deadline) || deadline < 1) throw Error('deadline must be a positive unix second');
  const ids = Array.isArray(depositIds) ? depositIds : [];
  if (ids.length === 0 || new Set(ids).size !== ids.length) throw Error('depositIds must be a unique non-empty list');
  return ethers.keccak256(
    ethers.AbiCoder.defaultAbiCoder().encode(
      ['string', 'address', 'address', 'bytes32', 'address[]', 'uint256[]', 'uint256', 'uint256', 'string[]'],
      [
        network,
        '0x' + vault.slice(2),
        '0x' + token.slice(2),
        batchId,
        recipientsHex41.map((r) => '0x' + normalizeHex41(r).slice(2)),
        amounts,
        total,
        BigInt(deadline),
        ids,
      ],
    ),
  );
}

/**
 * Build a settlement plan from confirmed route-B deposits into vault C and business payables.
 * `items` follow buildSettlementBatch; deposits must already be CONFIRMED to C.
 */
export function createSettlementPlan({
  network,
  vaultHex41,
  tokenHex41,
  depositIds,
  items,
  maxItems,
  maxTotal,
  deadline,
  batchId,
  virtualBusinessId = null,
}) {
  const batch = buildSettlementBatch({ items, vaultHex41, tokenHex41, maxItems, maxTotal });
  const id = isBytes32(batchId) ? batchId : null;
  if (!id || id === ethers.ZeroHash) throw Error('batchId must be a non-zero bytes32');
  if (!Array.isArray(depositIds) || depositIds.length === 0) throw Error('depositIds required');
  const vault = normalizeHex41(vaultHex41);
  const token = normalizeHex41(tokenHex41);
  const planHash = settlementPlanHash({
    network,
    vaultHex41: vault,
    tokenHex41: token,
    batchId: id,
    recipientsHex41: batch.recipientsHex41,
    amounts: batch.amounts,
    total: batch.total,
    deadline,
    depositIds,
  });
  return {
    network,
    vaultHex41: vault,
    tokenHex41: token,
    virtualBusinessId: virtualBusinessId ? normalizeHex41(virtualBusinessId) : null,
    batchId: id,
    planHash,
    depositIds: [...depositIds],
    recipientsHex41: batch.recipientsHex41,
    amounts: batch.amounts,
    total: batch.total,
    payableIds: batch.payableIds,
    deadline,
    status: SETTLEMENT_STATUS.AWAITING_PASSKEY,
    passkey: null,
    approvals: Object.freeze([]),
    executeTxId: null,
    receiptProblem: null,
  };
}

/** Fresh WebAuthn-style challenge bound to planHash (0x-prefixed bytes32). */
export function createPasskeyChallenge(planHash, randomBytes = crypto.randomBytes) {
  if (!isBytes32(planHash) || planHash === ethers.ZeroHash) throw Error('planHash required');
  const nonce = Buffer.from(randomBytes(16));
  return ethers.keccak256(ethers.concat([planHash, '0x' + nonce.toString('hex')]));
}

/**
 * Record Passkey confirmation of one concrete plan. `assertionVerified` must already be true from the
 * caller's WebAuthn verifier (origin, rpId, UP+UV, signature). This module does not re-verify crypto.
 */
export function confirmSettlementPlan(plan, { credentialId, challenge, assertionVerified, confirmedAtMs }) {
  if (!plan || plan.status !== SETTLEMENT_STATUS.AWAITING_PASSKEY) {
    return { ok: false, reason: 'plan is not awaiting passkey confirmation', plan };
  }
  if (typeof credentialId !== 'string' || !credentialId) return { ok: false, reason: 'credentialId required', plan };
  if (!isBytes32(challenge)) return { ok: false, reason: 'challenge must be bytes32', plan };
  if (assertionVerified !== true) return { ok: false, reason: 'passkey assertion not verified', plan };
  if (!Number.isSafeInteger(confirmedAtMs) || confirmedAtMs < 1) return { ok: false, reason: 'confirmedAtMs required', plan };
  if (confirmedAtMs / 1000 > plan.deadline) return { ok: false, reason: 'plan deadline passed', plan };
  const next = {
    ...plan,
    status: SETTLEMENT_STATUS.AWAITING_SIGNATURES,
    passkey: { credentialId, challenge, confirmedAtMs, planHash: plan.planHash },
  };
  return { ok: true, reason: null, plan: next };
}

/**
 * Record one vault owner approval (K1/K2/K3). Duplicates and non-owners are rejected.
 * `ownersHex41` is the current on-chain owner set (length 3).
 */
export function recordOwnerApproval(plan, { ownerHex41, ownersHex41, approvedAtMs }) {
  if (!plan || (plan.status !== SETTLEMENT_STATUS.AWAITING_SIGNATURES && plan.status !== SETTLEMENT_STATUS.READY)) {
    return { ok: false, reason: 'plan is not collecting signatures', plan };
  }
  if (!plan.passkey) return { ok: false, reason: 'passkey confirmation required first', plan };
  const owner = normalizeHex41(ownerHex41);
  const owners = (ownersHex41 ?? []).map(normalizeHex41);
  if (!owner || owners.length !== 3 || owners.some((o) => !o) || new Set(owners).size !== 3) {
    return { ok: false, reason: 'ownersHex41 must be three distinct addresses', plan };
  }
  if (!owners.includes(owner)) return { ok: false, reason: 'signer is not a current vault owner', plan };
  if (!Number.isSafeInteger(approvedAtMs) || approvedAtMs / 1000 > plan.deadline) {
    return { ok: false, reason: 'approval time invalid or past deadline', plan };
  }
  if (plan.approvals.some((a) => a.ownerHex41 === owner)) return { ok: false, reason: 'owner already approved', plan };
  const approvals = [...plan.approvals, { ownerHex41: owner, approvedAtMs }];
  const status = approvals.length >= 2 ? SETTLEMENT_STATUS.READY : SETTLEMENT_STATUS.AWAITING_SIGNATURES;
  return { ok: true, reason: null, plan: { ...plan, approvals: Object.freeze(approvals), status } };
}

export function proposeBatchCalldata(plan, { epoch, deploymentDomain, validUntil }) {
  if (!plan?.batchId) throw Error('plan required');
  const payloadHash = batchPayloadHash({
    deploymentDomain,
    vault: plan.vaultHex41,
    token: plan.tokenHex41,
    epoch,
    batchId: plan.batchId,
    recipients: plan.recipientsHex41,
    amounts: plan.amounts,
    validUntil,
  });
  return {
    payloadHash,
    data: vaultInterface.encodeFunctionData('proposeBatch', [
      plan.batchId,
      plan.recipientsHex41.map((r) => '0x' + r.slice(2)),
      plan.amounts,
      BigInt(validUntil),
    ]),
  };
}

export function approveBatchCalldata(batchId) {
  if (!isBytes32(batchId)) throw Error('batchId required');
  return vaultInterface.encodeFunctionData('approveBatch', [batchId]);
}

export function executeBatchCalldata(batchId) {
  if (!isBytes32(batchId)) throw Error('batchId required');
  return vaultInterface.encodeFunctionData('executeBatch', [batchId]);
}

/** Mark locally that executeBatch was broadcast (txId only). Receipt verification is a separate step. */
export function markExecuted(plan, { txId }) {
  if (!plan || plan.status !== SETTLEMENT_STATUS.READY) return { ok: false, reason: 'plan is not ready to execute', plan };
  if (!/^[0-9a-f]{64}$/.test(strip0x(txId))) return { ok: false, reason: 'txId must be 32-byte hex', plan };
  return { ok: true, reason: null, plan: { ...plan, status: SETTLEMENT_STATUS.EXECUTED, executeTxId: strip0x(txId) } };
}

/**
 * Run ReceiptVerifier against a solidified executeBatch receipt. On success → RECEIPT_VERIFIED.
 * `payloadHash` must be the on-chain batch payload hash from proposeBatch.
 */
export function verifyExecutedSettlement(plan, { tx, info, solidHeight, payloadHash }) {
  if (!plan || plan.status !== SETTLEMENT_STATUS.EXECUTED) {
    return { ok: false, reason: 'plan is not in EXECUTED state', plan };
  }
  const problem = verifySettlementExecution({
    tx,
    info,
    solidHeight,
    batch: {
      txId: plan.executeTxId,
      batchId: plan.batchId,
      payloadHash,
      total: plan.total,
      recipientsHex41: plan.recipientsHex41,
      amounts: plan.amounts,
      vault: plan.vaultHex41,
      token: plan.tokenHex41,
    },
  });
  if (problem) {
    return { ok: false, reason: problem, plan: { ...plan, status: SETTLEMENT_STATUS.FAILED, receiptProblem: problem } };
  }
  return { ok: true, reason: null, plan: { ...plan, status: SETTLEMENT_STATUS.RECEIPT_VERIFIED, receiptProblem: null } };
}

/** Convenience: parse amount unit strings into the shape createSettlementPlan expects. */
export function payableItemsFrom(rows) {
  return rows.map((r, i) => ({
    payableId: r.payableId ?? `payable-${i + 1}`,
    recipient: r.recipient,
    amountUnits: typeof r.amountUnits === 'string' ? r.amountUnits : String(parseUnits(String(r.amountUnits)) ?? ''),
  }));
}

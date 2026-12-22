// Pure helpers for “external wallet A grants SyncAccount S a direct TRC-20 allowance” (no Permit2).
// Grant:  A → USDT.approve(S, uint256.max)    (skip / set / clear-then-set from the live allowance(A, S)).
// Revoke: A → USDT.approve(S, 0).
// Daily:  S.executeWithSignatures([USDT.transferFrom(A, B, amount)], checks) signed by S's own signers;
//         checks pin balanceOf(A) = before − amount and balanceOf(B) = before + amount, because the account's
//         call runner only reverts on a revert, not on a TRC-20 `false` return.
// Callers pass ethers in; no network access, no Node built-ins.
import { hex41ToEvm } from './gov-core.mjs';
import { MAX_UINT256, approveCalldata } from './approve-core.mjs';
import { compareExternalTransferTransaction, serializeExternalTerms } from './external-allowance-core.mjs';

export const DIRECT_TRANSFER_ACTION = 'DIRECT_ALLOWANCE_TRANSFER';
export const DIRECT_PLAN_DOMAIN = 'SyncNode.TronDirectAllowanceTransfer';
export const DIRECT_PLAN_VERSION = 1;
export const DIRECT_CALL_KINDS = Object.freeze(['TOKEN_TRANSFER_FROM']);
export const DIRECT_TRANSFER_ABI = Object.freeze([
  'function transferFrom(address from,address to,uint256 amount) returns (bool)',
  'function balanceOf(address owner) view returns (uint256)',
  'function allowance(address owner,address spender) view returns (uint256)',
]);
/** keccak256("Transfer(address,address,uint256)") without 0x, as TRON logs carry topics. */
export const TRANSFER_TOPIC = 'ddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';

const HEX41 = /^41[0-9a-f]{40}$/;
const ZERO_HEX41 = '41' + '0'.repeat(40);
const strip0x = (hex) => String(hex ?? '').replace(/^0x/i, '').toLowerCase();
const requireHex41 = (hex41, label) => {
  const h = strip0x(hex41);
  if (!HEX41.test(h) || h === ZERO_HEX41) throw Error(`${label} is not a TRON address`);
  return h;
};
const evm = (hex41, label) => hex41ToEvm(requireHex41(hex41, label));

function finiteUint256Positive(value, label) {
  const v = BigInt(value);
  if (v <= 0n || v >= MAX_UINT256) throw Error(`${label} must be a finite positive uint256`);
  return v;
}

/**
 * How to bring USDT.allowance(A, S) to uint256.max. Each step is confirmed by re-reading the allowance;
 * a non-max non-zero allowance is cleared first (TRON USDT style).
 */
export function directApprovePlan(currentAllowance) {
  const current = BigInt(currentAllowance);
  if (current === MAX_UINT256) return { action: 'skip', steps: [] };
  if (current === 0n) return { action: 'set', steps: ['APPROVE_MAX'] };
  return { action: 'clear-then-set', steps: ['APPROVE_ZERO', 'APPROVE_MAX'] };
}

/** Revoke is a single USDT.approve(S, 0), skipped when the allowance is already 0. */
export function directRevokePlan(currentAllowance) {
  return BigInt(currentAllowance) === 0n ? { action: 'skip', steps: [] } : { action: 'revoke', steps: ['APPROVE_ZERO'] };
}

/** Calldata for one A → USDT.approve(S, amount) step; amount is 0 or uint256.max only. */
export function directApproveCalldata(ethers, { accountHex41, amount }) {
  const units = BigInt(amount);
  if (units !== 0n && units !== MAX_UINT256) throw Error('direct approve amount must be 0 or uint256.max');
  return approveCalldata(ethers, { spenderHex41: requireHex41(accountHex41, 'SyncAccount S'), amount: units });
}

export function isDirectMax(allowance) {
  return BigInt(allowance) === MAX_UINT256;
}

/** One call: USDT.transferFrom(A, B, amount), executed by S as msg.sender. */
export function buildDirectTransferCall(ethers, { fromHex41, toHex41, amount, tokenHex41 }) {
  const units = finiteUint256Positive(amount, 'transfer amount');
  const from = requireHex41(fromHex41, 'Owner A');
  const to = requireHex41(toHex41, 'Recipient B');
  if (from === to) throw Error('recipient B must differ from owner A');
  const token = requireHex41(tokenHex41, 'Token');
  const data = new ethers.Interface(DIRECT_TRANSFER_ABI).encodeFunctionData('transferFrom', [hex41ToEvm(from), hex41ToEvm(to), units]);
  return { kind: 'TOKEN_TRANSFER_FROM', targetHex41: token, value: 0n, data, amount: units, fromHex41: from, toHex41: to, tokenHex41: token };
}

/**
 * Post-checks inside the same execute: A lost exactly `amount`, B gained exactly `amount` (1:1, no fee-on-transfer).
 * Balances are the values read when the plan was prepared; any movement in between, or a token that deducts a fee
 * from the transferred amount, makes the whole execute revert. Relayer TRX/Energy fees are unrelated.
 */
export function buildDirectTransferChecks(ethers, { ownerHex41, recipientHex41, tokenHex41, amount, ownerBalanceBefore, recipientBalanceBefore }) {
  const units = finiteUint256Positive(amount, 'transfer amount');
  const owner = evm(ownerHex41, 'Owner A');
  const recipient = evm(recipientHex41, 'Recipient B');
  if (owner === recipient) throw Error('recipient B must differ from owner A');
  const ownerBefore = BigInt(ownerBalanceBefore);
  const recipientBefore = BigInt(recipientBalanceBefore);
  if (ownerBefore < units) throw Error('owner A balance is below the transfer amount');
  const recipientAfter = recipientBefore + units;
  if (recipientAfter > MAX_UINT256) throw Error('recipient B balance would overflow uint256');
  const token = requireHex41(tokenHex41, 'Token');
  const coder = ethers.AbiCoder.defaultAbiCoder();
  const erc20 = new ethers.Interface(DIRECT_TRANSFER_ABI);
  const balanceCheck = (who, expected) => ({
    targetHex41: token,
    data: erc20.encodeFunctionData('balanceOf', [who]),
    resultHash: ethers.keccak256(coder.encode(['uint256'], [expected])),
  });
  return [balanceCheck(owner, ownerBefore - units), balanceCheck(recipient, recipientAfter)];
}

const DIRECT_PLAN_HASH_TYPES = [
  'string', 'uint8', 'string', 'uint256', 'string',
  'address', 'address', 'address', 'address',
  'uint256', 'uint256', 'uint256', 'uint256', 'uint256',
  'tuple(address target, uint256 value, bytes data, string kind)[]',
  'tuple(address target, bytes data, bytes32 resultHash)[]',
];

/**
 * keccak256 of every DIRECT_ALLOWANCE_TRANSFER term, including the balances the checks were built from.
 * Recomputed from stored terms before relay; distinct domain from the Permit2 external plan hash.
 */
export function computeDirectPlanHash(ethers, t) {
  if (t.action !== DIRECT_TRANSFER_ACTION) throw Error(`expected action ${DIRECT_TRANSFER_ACTION}`);
  for (const c of t.calls) {
    if (!DIRECT_CALL_KINDS.includes(c.kind)) throw Error(`unknown call kind ${c.kind}`);
  }
  return ethers.keccak256(
    ethers.AbiCoder.defaultAbiCoder().encode(DIRECT_PLAN_HASH_TYPES, [
      DIRECT_PLAN_DOMAIN,
      DIRECT_PLAN_VERSION,
      String(t.planId),
      BigInt(t.chainId),
      DIRECT_TRANSFER_ACTION,
      evm(t.ownerHex41, 'Owner A'),
      evm(t.accountHex41, 'SyncAccount S'),
      evm(t.recipientHex41, 'Recipient B'),
      evm(t.tokenHex41, 'Token'),
      BigInt(t.amount),
      BigInt(t.ownerBalanceBefore),
      BigInt(t.recipientBalanceBefore),
      BigInt(t.nonce),
      BigInt(t.deadline),
      t.calls.map((c) => [evm(c.targetHex41, 'call.target'), BigInt(c.value), c.data, c.kind]),
      t.checks.map((k) => [evm(k.targetHex41, 'check.target'), k.data, k.resultHash]),
    ]),
  );
}

/**
 * Independent check of a confirmed DIRECT_ALLOWANCE_TRANSFER tx: relayer → S.executeWithSignatures with exactly
 * the plan's calls / checks / nonce / deadline and the expected signer set. Null when it matches, else a code.
 */
export function compareDirectTransferTransaction(ethers, tx, plan, expected) {
  return compareExternalTransferTransaction(ethers, tx, plan, expected);
}

/**
 * Checks `gettransactioninfobyid` logs for exactly one token Transfer(A → B, amount). Returns null when it
 * matches, else a reason. TRON logs use 20-byte hex addresses without the 41 prefix and topics without 0x.
 */
export function directTransferLogProblem(info, { tokenHex41, fromHex41, toHex41, amount }) {
  const token = requireHex41(tokenHex41, 'Token').slice(2);
  const from = requireHex41(fromHex41, 'Owner A').slice(2);
  const to = requireHex41(toHex41, 'Recipient B').slice(2);
  const transfers = (Array.isArray(info?.log) ? info.log : []).filter((l) => strip0x(l?.topics?.[0]) === TRANSFER_TOPIC);
  if (transfers.length !== 1) return `expected exactly one Transfer log, found ${transfers.length}`;
  const [l] = transfers;
  if (strip0x(l.address).slice(-40) !== token) return 'Transfer log is not from the token contract';
  if (strip0x(l.topics?.[1]).slice(-40) !== from) return 'Transfer.from is not owner A';
  if (strip0x(l.topics?.[2]).slice(-40) !== to) return 'Transfer.to is not recipient B';
  const data = strip0x(l.data);
  if (!/^[0-9a-f]{64}$/.test(data)) return 'Transfer.value is not one uint256 word';
  if (BigInt('0x' + data) !== BigInt(amount)) return `Transfer.value ${BigInt('0x' + data)} is not ${BigInt(amount)}`;
  return null;
}

/** JSON-safe terms: bigints as decimal strings (never float). */
export const serializeDirectTerms = serializeExternalTerms;

/**
 * After the signed approve has been recorded, classify the node's `broadcastOnce` reply.
 * A transport error is UNKNOWN: the node may already have accepted the tx, so the client must keep the txID.
 */
export function classifyOwnerApproveBroadcast(sent) {
  if (sent?.result === true) return { status: 'ACCEPTED' };
  if (sent?.result === false) {
    return { status: 'REFUSED', message: `${sent.code ?? 'REFUSED'}: ${sent.message ?? ''}`.trim() };
  }
  if (sent?.result == null && sent?.error) {
    return { status: 'UNKNOWN', message: `节点可能已接收，但广播响应丢失：${sent.error}` };
  }
  return { status: 'UNKNOWN', message: 'broadcast reply was empty' };
}

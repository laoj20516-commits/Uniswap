// Pure helpers for self-administration of a deployed SyncAccount. addSigner / removeSigner / setThreshold are
// onlySelf, so each plan is one call from the account to itself, executed through executeWithSignatures (the
// signatures must reach the current threshold) and followed by checks the account evaluates in the same
// transaction: the signer weight and the threshold after the call. Every term is fixed under a plan hash.
// Callers pass ethers in; no network access, no Node built-ins.
import { hex41ToEvm } from './gov-core.mjs';
import { EXECUTE_WITH_SIGNATURES_ABI, SIGNER_KIND_K1, k1SignerIdOf } from './wallet-execute-core.mjs';

export const SIGNER_PLAN_DOMAIN = 'SyncNode.TronAccountSignerPlan';
export const SIGNER_PLAN_VERSION = 1;
export const SIGNER_ACTIONS = Object.freeze(['ADD_K1_SIGNER', 'REMOVE_K1_SIGNER', 'SET_THRESHOLD']);
export const UINT64_MAX = (1n << 64n) - 1n;
export const SIGNER_ADMIN_ABI = Object.freeze([
  'function addSigner((uint8 kind, address k1, bytes32 qx, bytes32 qy, uint64 weight) signer)',
  'function removeSigner(bytes32 signerId)',
  'function setThreshold(uint64 threshold)',
  'function signerWeight(bytes32 signerId) view returns (uint64)',
  'function threshold() view returns (uint64)',
]);

const HEX41 = /^41[0-9a-f]{40}$/;
const ZERO_HEX41 = '41' + '0'.repeat(40);
const ZERO_BYTES32 = '0x' + '0'.repeat(64);
const strip0x = (hex) => String(hex ?? '').replace(/^0x/i, '').toLowerCase();
const requireHex41 = (hex41, label) => {
  const h = strip0x(hex41);
  if (!HEX41.test(h) || h === ZERO_HEX41) throw Error(`${label} is not a TRON address`);
  return h;
};
const evm = (hex41, label) => hex41ToEvm(requireHex41(hex41, label));
const fromEvm = (address) => '41' + strip0x(address);

function uint64Positive(value, label) {
  const v = BigInt(value);
  if (v <= 0n || v > UINT64_MAX) throw Error(`${label} must be between 1 and uint64 max`);
  return v;
}

/**
 * Validated plan terms for one self-administration action:
 *   ADD_K1_SIGNER     account.addSigner(K1 signer, weight); checks signerWeight(signer) = weight, threshold unchanged
 *   REMOVE_K1_SIGNER  account.removeSigner(k1SignerId);    checks signerWeight(signer) = 0, threshold unchanged
 *   SET_THRESHOLD     account.setThreshold(newThreshold);  checks threshold() = newThreshold
 * `threshold` is the account's threshold after the call (unchanged for signer actions). Weight is 0 for removal.
 */
export function signerAdminTerms({ action, accountHex41, signerHex41, weight, threshold }) {
  if (!SIGNER_ACTIONS.includes(action)) throw Error(`unknown signer action ${action}`);
  const account = requireHex41(accountHex41, 'Account');
  const t = { action, accountHex41: account, threshold: uint64Positive(threshold, 'threshold') };
  if (action === 'SET_THRESHOLD') return { ...t, signerHex41: account, weight: 0n };
  const signer = requireHex41(signerHex41, 'Signer');
  if (signer === account) throw Error('the account cannot be its own signer');
  return { ...t, signerHex41: signer, weight: action === 'ADD_K1_SIGNER' ? uint64Positive(weight, 'signer weight') : 0n };
}

/** The single self-call and its post-checks (calls carry `kind` = action for display and the plan hash). */
export function buildSignerAdminPlan(ethers, input) {
  const t = signerAdminTerms(input);
  const acc = new ethers.Interface(SIGNER_ADMIN_ABI);
  const coder = ethers.AbiCoder.defaultAbiCoder();
  const signerId = t.action === 'SET_THRESHOLD' ? null : k1SignerIdOf(t.signerHex41);
  let data;
  if (t.action === 'ADD_K1_SIGNER') data = acc.encodeFunctionData('addSigner', [[SIGNER_KIND_K1, evm(t.signerHex41, 'Signer'), ZERO_BYTES32, ZERO_BYTES32, t.weight]]);
  else if (t.action === 'REMOVE_K1_SIGNER') data = acc.encodeFunctionData('removeSigner', [signerId]);
  else data = acc.encodeFunctionData('setThreshold', [t.threshold]);
  const calls = [{ kind: t.action, targetHex41: t.accountHex41, value: 0n, data }];
  const checks = [];
  if (signerId) {
    checks.push({ targetHex41: t.accountHex41, data: acc.encodeFunctionData('signerWeight', [signerId]), resultHash: ethers.keccak256(coder.encode(['uint64'], [t.weight])) });
  }
  checks.push({ targetHex41: t.accountHex41, data: acc.encodeFunctionData('threshold'), resultHash: ethers.keccak256(coder.encode(['uint64'], [t.threshold])) });
  return { ...t, signerId, calls, checks };
}

const SIGNER_PLAN_HASH_TYPES = [
  'string', 'uint8', 'string', 'uint256', 'address', 'string', 'address', 'uint64', 'uint64', 'uint256', 'uint256',
  'tuple(address target, uint256 value, bytes data, string kind)[]', 'tuple(address target, bytes data, bytes32 resultHash)[]',
];

/** keccak256 of every plan term; recomputed from the stored terms before every action, never taken from a client. */
export function computeSignerPlanHash(ethers, p) {
  const t = signerAdminTerms(p);
  for (const c of p.calls) if (c.kind !== t.action) throw Error(`call kind ${c.kind} does not match action ${t.action}`);
  return ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode(SIGNER_PLAN_HASH_TYPES, [
    SIGNER_PLAN_DOMAIN, SIGNER_PLAN_VERSION, String(p.planId), BigInt(p.chainId),
    evm(t.accountHex41, 'Account'), t.action, evm(t.signerHex41, 'Signer'), t.weight, t.threshold, BigInt(p.nonce), BigInt(p.deadline),
    p.calls.map((c) => [evm(c.targetHex41, 'call.target'), BigInt(c.value), c.data, c.kind]),
    p.checks.map((k) => [evm(k.targetHex41, 'check.target'), k.data, k.resultHash]),
  ]));
}

/**
 * Independent check of a confirmed transaction: a single trigger from the relayer to the plan's account calling
 * executeWithSignatures with exactly the plan's calls, checks, nonce and deadline, carrying exactly the expected
 * signatures ({scheme, signerId}, in order). Returns null when it matches, else a mismatch code.
 */
export function compareSignerAdminTransaction(ethers, tx, plan, { relayerHex41, signatures }) {
  const c = tx?.raw_data?.contract;
  if (!Array.isArray(c) || c.length !== 1 || c[0]?.type !== 'TriggerSmartContract') return 'NOT_A_SINGLE_TRIGGER';
  const v = c[0].parameter?.value ?? {};
  if (strip0x(v.owner_address) !== requireHex41(relayerHex41, 'Relayer')) return 'SENDER_MISMATCH';
  if (strip0x(v.contract_address) !== requireHex41(plan.accountHex41, 'Account')) return 'TARGET_MISMATCH';
  if (v.call_value !== undefined && Number(v.call_value) !== 0) return 'TRX_VALUE_NOT_ALLOWED';
  let d;
  try {
    d = new ethers.Interface(EXECUTE_WITH_SIGNATURES_ABI).parseTransaction({ data: '0x' + strip0x(v.data) });
  } catch {
    d = null;
  }
  if (!d || d.name !== 'executeWithSignatures') return 'NOT_EXECUTE_WITH_SIGNATURES';
  const [calls, checks, nonce, deadline, sigs] = d.args;
  if (calls.length !== plan.calls.length) return 'CALL_COUNT_MISMATCH';
  for (let i = 0; i < calls.length; i += 1) {
    const want = plan.calls[i];
    if (fromEvm(calls[i].target) !== requireHex41(want.targetHex41, 'call.target')) return `CALL_TARGET_MISMATCH:${i}`;
    if (BigInt(calls[i].value) !== 0n) return `CALL_VALUE_NOT_ALLOWED:${i}`;
    if (strip0x(calls[i].data) !== strip0x(want.data)) return `CALLDATA_MISMATCH:${i}`;
  }
  if (checks.length !== plan.checks.length) return 'CHECK_COUNT_MISMATCH';
  for (let i = 0; i < checks.length; i += 1) {
    const want = plan.checks[i];
    if (fromEvm(checks[i].target) !== requireHex41(want.targetHex41, 'check.target') || strip0x(checks[i].data) !== strip0x(want.data) || strip0x(checks[i].resultHash) !== strip0x(want.resultHash)) return `CHECK_MISMATCH:${i}`;
  }
  if (BigInt(nonce) !== BigInt(plan.nonce)) return 'NONCE_MISMATCH';
  if (BigInt(deadline) !== BigInt(plan.deadline)) return 'DEADLINE_MISMATCH';
  if (sigs.length !== signatures.length || !signatures.every((s, i) => Number(sigs[i].scheme) === Number(s.scheme) && strip0x(sigs[i].signerId) === strip0x(s.signerId))) return 'SIGNER_MISMATCH';
  return null;
}

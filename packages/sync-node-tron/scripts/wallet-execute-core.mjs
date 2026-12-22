// Pure helpers for the Nile wallet-signer page: a K1 signer of a SyncAccount signs one TIP-712 Execute in
// TronLink / imToken and a relayer submits executeWithSignatures. Mirrors SyncNode R2 Level 2 ACCOUNT_BATCH
// (src/sponsored/plan.ts, callsEquality.ts, executionEvidence.ts): the server builds the exact-allowance
// calls, fixes every term under a plan hash, and after execution checks the transaction itself executed
// exactly those calls. A plan for an account that does not exist yet carries `create` (factory, signer
// configuration, threshold, salt): the relayer submits factory.createAndExecuteWithSignatures, which deploys the
// counterfactual account and executes the signed calls in one transaction.
// Callers pass ethers in; no network access, no Node built-ins.
import { hex41ToEvm } from './gov-core.mjs';

export const PLAN_DOMAIN = 'SyncNode.TronAccountWalletPlan';
export const PLAN_VERSION = 1;
export const PLAN_VERSION_CREATE = 2;
export const SCHEME_K1_TYPED = 1;
export const SIGNER_KIND_K1 = 1;
export const UINT160_MAX = (1n << 160n) - 1n;
export const UINT48_MAX = (1n << 48n) - 1n;
export const CALL_KINDS = Object.freeze(['ERC20_APPROVE_ZERO', 'ERC20_APPROVE_PERMIT2', 'PERMIT2_APPROVE']);

export const WALLET_EXECUTE_ABI = Object.freeze([
  'function approve(address spender, uint256 amount) returns (bool)',
  'function allowance(address owner, address spender) view returns (uint256)',
]);
export const PERMIT2_ALLOWANCE_ABI = Object.freeze([
  'function approve(address token, address spender, uint160 amount, uint48 expiration)',
  'function allowance(address user, address token, address spender) view returns (uint160 amount, uint48 expiration, uint48 nonce)',
]);
export const EXECUTE_WITH_SIGNATURES_ABI = Object.freeze([
  'function executeWithSignatures((address target, uint256 value, bytes data)[] calls, (address target, bytes data, bytes32 resultHash)[] checks, uint256 nonce, uint256 deadline, (uint8 scheme, bytes32 signerId, bytes data)[] signatures) returns (bytes[])',
]);
export const CREATE_AND_EXECUTE_WITH_SIGNATURES_ABI = Object.freeze([
  'function createAndExecuteWithSignatures((uint8 kind, address k1, bytes32 qx, bytes32 qy, uint64 weight)[] signers, uint64 threshold, bytes32 salt, (address target, uint256 value, bytes data)[] calls, (address target, bytes data, bytes32 resultHash)[] checks, uint256 nonce, uint256 deadline, (uint8 scheme, bytes32 signerId, bytes data)[] signatures) returns (address account, bytes[] results)',
]);

const HEX41 = /^41[0-9a-f]{40}$/;
const ZERO_HEX41 = '41' + '0'.repeat(40);
const strip0x = (hex) => String(hex ?? '').replace(/^0x/i, '').toLowerCase();
const requireHex41 = (hex41, label) => {
  const h = strip0x(hex41);
  if (!HEX41.test(h) || h === ZERO_HEX41) throw Error(`${label} is not a TRON address`);
  return h;
};
const evm = (hex41, label) => hex41ToEvm(requireHex41(hex41, label));
const fromEvm = (address) => '41' + strip0x(address);

export const k1SignerIdOf = (hex41) => '0x' + '0'.repeat(24) + requireHex41(hex41, 'Signer').slice(2);

const ZERO_BYTES32 = '0x' + '0'.repeat(64);
const BYTES32 = /^0x[0-9a-f]{64}$/;

/** SignerInit tuples [kind, k1, qx, qy, weight] for a new account whose only signer is one K1 address. */
export function k1OnlySigners(hex41, weight = 1n) {
  return [[SIGNER_KIND_K1, evm(hex41, 'Signer'), ZERO_BYTES32, ZERO_BYTES32, BigInt(weight)]];
}

/** Weight of a K1 address in a SignerInit configuration (0 when absent). */
export function k1WeightIn(signers, hex41) {
  const want = evm(hex41, 'Signer').toLowerCase();
  const s = signers.find((x) => Number(x[0]) === SIGNER_KIND_K1 && String(x[1]).toLowerCase() === want);
  return s ? BigInt(s[4]) : 0n;
}

/** Validated `create` terms: factory, non-empty SignerInit[], 1 ≤ threshold ≤ total weight, bytes32 salt. */
function createTerms(create) {
  const factory = evm(create?.factoryHex41, 'Factory');
  const salt = String(create?.salt ?? '').toLowerCase();
  if (!BYTES32.test(salt)) throw Error('create.salt must be bytes32 hex');
  const signers = (create?.signers ?? []).map((s) => {
    const qx = String(s[2]).toLowerCase();
    const qy = String(s[3]).toLowerCase();
    if (!BYTES32.test(qx) || !BYTES32.test(qy)) throw Error('create.signers key words must be bytes32');
    return [Number(s[0]), String(s[1]).toLowerCase(), qx, qy, BigInt(s[4])];
  });
  if (!signers.length) throw Error('create.signers must not be empty');
  const threshold = BigInt(create.threshold);
  const total = signers.reduce((sum, s) => sum + s[4], 0n);
  if (threshold <= 0n || threshold > total) throw Error('create.threshold must be between 1 and the total signer weight');
  return { factory, salt, threshold, signers };
}

/** Finite, non-zero Permit2 amount: uint160 max is Permit2's "unlimited" and is refused. */
export function finitePositiveUint160(value, label) {
  const v = BigInt(value);
  if (v <= 0n || v >= UINT160_MAX) throw Error(`${label} must be greater than 0 and below uint160 max`);
  return v;
}

export function uint48(value, label) {
  const v = BigInt(value);
  if (v <= 0n || v > UINT48_MAX) throw Error(`${label} must fit uint48`);
  return v;
}

/**
 * The ordered calls (exact allowance policy, as R2 `buildSponsoredCalls`). The account's TRC-20 allowance to
 * Permit2 must end at exactly `amount`: equal → no TRC-20 call; zero → `approve(Permit2, amount)`; any other
 * value → `approve(Permit2, 0)` then `approve(Permit2, amount)`. Then `Permit2.approve(token, spender, amount,
 * expiration)`. No TRX value on any call.
 */
export function buildExactAllowanceCalls(ethers, { tokenHex41, permit2Hex41, spenderHex41, amount, expiration, currentErc20Allowance }) {
  const units = finitePositiveUint160(amount, 'Permit2 approval amount');
  const exp = uint48(expiration, 'Permit2 approval expiration');
  const current = BigInt(currentErc20Allowance);
  const erc20 = new ethers.Interface(WALLET_EXECUTE_ABI);
  const p2 = new ethers.Interface(PERMIT2_ALLOWANCE_ABI);
  const token = requireHex41(tokenHex41, 'Token');
  const permit2 = requireHex41(permit2Hex41, 'Permit2');
  const calls = [];
  if (current !== units) {
    if (current !== 0n) calls.push({ kind: 'ERC20_APPROVE_ZERO', targetHex41: token, value: 0n, data: erc20.encodeFunctionData('approve', [hex41ToEvm(permit2), 0n]) });
    calls.push({ kind: 'ERC20_APPROVE_PERMIT2', targetHex41: token, value: 0n, data: erc20.encodeFunctionData('approve', [hex41ToEvm(permit2), units]) });
  }
  calls.push({
    kind: 'PERMIT2_APPROVE',
    targetHex41: permit2,
    value: 0n,
    data: p2.encodeFunctionData('approve', [hex41ToEvm(token), evm(spenderHex41, 'Spender'), units, exp]),
  });
  return calls;
}

/** Post-checks: TRC-20 allowance(account → Permit2) = amount; Permit2 allowance = (amount, expiration, nonce unchanged). */
export function buildAllowanceChecks(ethers, { accountHex41, tokenHex41, permit2Hex41, spenderHex41, amount, expiration, permit2Nonce }) {
  const coder = ethers.AbiCoder.defaultAbiCoder();
  const erc20 = new ethers.Interface(WALLET_EXECUTE_ABI);
  const p2 = new ethers.Interface(PERMIT2_ALLOWANCE_ABI);
  const account = evm(accountHex41, 'Account');
  const token = requireHex41(tokenHex41, 'Token');
  const permit2 = requireHex41(permit2Hex41, 'Permit2');
  return [
    {
      targetHex41: token,
      data: erc20.encodeFunctionData('allowance', [account, hex41ToEvm(permit2)]),
      resultHash: ethers.keccak256(coder.encode(['uint256'], [finitePositiveUint160(amount, 'amount')])),
    },
    {
      targetHex41: permit2,
      data: p2.encodeFunctionData('allowance', [account, hex41ToEvm(token), evm(spenderHex41, 'Spender')]),
      resultHash: ethers.keccak256(coder.encode(['uint160', 'uint48', 'uint48'], [amount, uint48(expiration, 'expiration'), BigInt(permit2Nonce)])),
    },
  ];
}

const PLAN_HASH_TYPES = [
  'string', 'uint8', 'string', 'uint256', 'address', 'address', 'address', 'address', 'address', 'uint256', 'uint256', 'uint256', 'uint256',
  'tuple(address target, uint256 value, bytes data, string kind)[]', 'tuple(address target, bytes data, bytes32 resultHash)[]',
];

const CREATE_HASH_TYPES = ['address', 'bytes32', 'uint64', 'tuple(uint8 kind, address k1, bytes32 qx, bytes32 qy, uint64 weight)[]'];

/**
 * keccak256 of every plan term; the server recomputes it from the stored terms before acting, never trusts a
 * client copy. Plans with `create` hash under PLAN_VERSION_CREATE with the deployment configuration appended.
 */
export function computePlanHash(ethers, t) {
  for (const c of t.calls) if (!CALL_KINDS.includes(c.kind)) throw Error(`unknown call kind ${c.kind}`);
  const values = [
    PLAN_DOMAIN, t.create ? PLAN_VERSION_CREATE : PLAN_VERSION, String(t.planId), BigInt(t.chainId),
    evm(t.controllerHex41, 'Controller'), evm(t.accountHex41, 'Account'), evm(t.tokenHex41, 'Token'), evm(t.permit2Hex41, 'Permit2'), evm(t.spenderHex41, 'Spender'),
    BigInt(t.amount), BigInt(t.expiration), BigInt(t.nonce), BigInt(t.deadline),
    t.calls.map((c) => [evm(c.targetHex41, 'call.target'), BigInt(c.value), c.data, c.kind]),
    t.checks.map((k) => [evm(k.targetHex41, 'check.target'), k.data, k.resultHash]),
  ];
  if (!t.create) return ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode(PLAN_HASH_TYPES, values));
  const c = createTerms(t.create);
  return ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode([...PLAN_HASH_TYPES, ...CREATE_HASH_TYPES], [...values, c.factory, c.salt, c.threshold, c.signers]));
}

const callArgs = ({ calls, checks, nonce, deadline, signatures }) => [
  calls.map((c) => [evm(c.targetHex41, 'call.target'), BigInt(c.value), c.data]),
  checks.map((k) => [evm(k.targetHex41, 'check.target'), k.data, k.resultHash]),
  BigInt(nonce),
  BigInt(deadline),
  signatures ?? [],
];

/** `executeWithSignatures` calldata for the plan with one K1_TYPED signature from the controller. */
export function executeWithSignaturesCalldata(ethers, plan) {
  return new ethers.Interface(EXECUTE_WITH_SIGNATURES_ABI).encodeFunctionData('executeWithSignatures', callArgs(plan));
}

/** `factory.createAndExecuteWithSignatures` arguments for a plan with `create` (deploy + execute in one transaction). */
export function createAndExecuteArgs(plan) {
  const c = createTerms(plan.create);
  return [c.signers, c.threshold, c.salt, ...callArgs(plan)];
}

export function createAndExecuteWithSignaturesCalldata(ethers, plan) {
  return new ethers.Interface(CREATE_AND_EXECUTE_WITH_SIGNATURES_ABI).encodeFunctionData('createAndExecuteWithSignatures', createAndExecuteArgs(plan));
}

/**
 * Independent check of what a confirmed transaction executed (R2 `verifyExecutedUserOperation` +
 * `compareCanonicalCalls`): sent by the relayer to the plan's account (or, for a `create` plan, to the factory's
 * createAndExecuteWithSignatures with exactly the planned signers, threshold and salt), with exactly the plan's
 * calls, checks, nonce and deadline, signed by the plan's controller only. Returns null when it matches, else a
 * mismatch code.
 */
export function compareExecutedTransaction(ethers, tx, plan) {
  const c = tx?.raw_data?.contract;
  if (!Array.isArray(c) || c.length !== 1 || c[0]?.type !== 'TriggerSmartContract') return 'NOT_A_SINGLE_TRIGGER';
  const v = c[0].parameter?.value ?? {};
  const create = plan.create ? createTerms(plan.create) : null;
  if (strip0x(v.owner_address) !== requireHex41(plan.relayerHex41, 'Relayer')) return 'SENDER_MISMATCH';
  if (strip0x(v.contract_address) !== (create ? fromEvm(create.factory) : requireHex41(plan.accountHex41, 'Account'))) return 'TARGET_MISMATCH';
  if (v.call_value !== undefined && Number(v.call_value) !== 0) return 'TRX_VALUE_NOT_ALLOWED';
  const method = create ? 'createAndExecuteWithSignatures' : 'executeWithSignatures';
  let d;
  try {
    d = new ethers.Interface(create ? CREATE_AND_EXECUTE_WITH_SIGNATURES_ABI : EXECUTE_WITH_SIGNATURES_ABI).parseTransaction({ data: '0x' + strip0x(v.data) });
  } catch {
    d = null;
  }
  if (!d || d.name !== method) return create ? 'NOT_CREATE_AND_EXECUTE_WITH_SIGNATURES' : 'NOT_EXECUTE_WITH_SIGNATURES';
  const args = [...d.args];
  if (create) {
    const [signers, threshold, salt] = args.splice(0, 3);
    const same =
      signers.length === create.signers.length &&
      signers.every((s, i) => {
        const w = create.signers[i];
        return Number(s.kind) === w[0] && String(s.k1).toLowerCase() === w[1] && strip0x(s.qx) === strip0x(w[2]) && strip0x(s.qy) === strip0x(w[3]) && BigInt(s.weight) === w[4];
      });
    if (!same || BigInt(threshold) !== create.threshold || strip0x(salt) !== strip0x(create.salt)) return 'CREATE_CONFIG_MISMATCH';
  }
  const [calls, checks, nonce, deadline, signatures] = args;
  if (calls.length !== plan.calls.length) return 'CALL_COUNT_MISMATCH';
  for (let i = 0; i < calls.length; i += 1) {
    const want = plan.calls[i];
    if (fromEvm(calls[i].target) !== requireHex41(want.targetHex41, 'call.target')) return `CALL_TARGET_MISMATCH:${i}`;
    if (BigInt(calls[i].value) !== 0n || BigInt(want.value) !== 0n) return `CALL_VALUE_NOT_ALLOWED:${i}`;
    if (strip0x(calls[i].data) !== strip0x(want.data)) return `CALLDATA_MISMATCH:${i}`;
  }
  if (checks.length !== plan.checks.length) return 'CHECK_COUNT_MISMATCH';
  for (let i = 0; i < checks.length; i += 1) {
    const want = plan.checks[i];
    if (fromEvm(checks[i].target) !== requireHex41(want.targetHex41, 'check.target') || strip0x(checks[i].data) !== strip0x(want.data) || strip0x(checks[i].resultHash) !== strip0x(want.resultHash)) return `CHECK_MISMATCH:${i}`;
  }
  if (BigInt(nonce) !== BigInt(plan.nonce)) return 'NONCE_MISMATCH';
  if (BigInt(deadline) !== BigInt(plan.deadline)) return 'DEADLINE_MISMATCH';
  if (signatures.length !== 1 || Number(signatures[0].scheme) !== SCHEME_K1_TYPED || strip0x(signatures[0].signerId) !== strip0x(k1SignerIdOf(plan.controllerHex41))) return 'SIGNER_MISMATCH';
  return null;
}

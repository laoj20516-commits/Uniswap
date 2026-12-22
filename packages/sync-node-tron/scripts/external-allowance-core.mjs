// Pure helpers for “external wallet A grants SyncAccount S a long-lived Permit2 allowance”.
// Layer 1: A → USDT.approve(Permit2, uint256.max)  (reuse approve-core.approveCalldata + MAX_UINT256).
// Layer 2: A signs PermitSingle(amount=uint160.max, expiration=uint48.max, spender=S); relayer submits Permit2.permit.
// Daily:   S.executeWithSignatures([Permit2.transferFrom(A, B, amount, USDT)], …) with no new A signature.
// Keeps finitePositiveUint160 / existing ALLOWANCE plans untouched: unlimited values live only here.
// Callers pass ethers in; no network access, no Node built-ins.
import { hex41ToEvm } from './gov-core.mjs';
import { MAX_UINT256, approveCalldata, permit2DomainSeparator, permitSignedBy } from './approve-core.mjs';
import { EXECUTE_WITH_SIGNATURES_ABI } from './wallet-execute-core.mjs';

export const UNLIMITED_PERMIT2_AMOUNT = (1n << 160n) - 1n;
export const MAX_PERMIT2_EXPIRATION = (1n << 48n) - 1n;
export const EXTERNAL_TRANSFER_ACTION = 'EXTERNAL_ALLOWANCE_TRANSFER';
export const EXTERNAL_PLAN_DOMAIN = 'SyncNode.TronExternalAllowanceTransfer';
export const EXTERNAL_PLAN_VERSION = 1;
export const EXTERNAL_CALL_KINDS = Object.freeze(['PERMIT2_TRANSFER_FROM']);
/** Default lifetime of a PermitSingle signature before the relayer must submit it. */
export const PERMIT_SINGLE_DEADLINE_SECONDS = 10 * 60;

export const PERMIT2_EXTERNAL_ABI = Object.freeze([
  'function permit(address owner,((address token,uint160 amount,uint48 expiration,uint48 nonce) details,address spender,uint256 sigDeadline) permitSingle,bytes signature)',
  'function transferFrom(address from,address to,uint160 amount,address token)',
  'function allowance(address user,address token,address spender) view returns (uint160 amount,uint48 expiration,uint48 nonce)',
  'function DOMAIN_SEPARATOR() view returns (bytes32)',
  'function approve(address token,address spender,uint160 amount,uint48 expiration)',
]);

export const PERMIT_SINGLE_TYPES = Object.freeze({
  PermitSingle: [
    { name: 'details', type: 'PermitDetails' },
    { name: 'spender', type: 'address' },
    { name: 'sigDeadline', type: 'uint256' },
  ],
  PermitDetails: [
    { name: 'token', type: 'address' },
    { name: 'amount', type: 'uint160' },
    { name: 'expiration', type: 'uint48' },
    { name: 'nonce', type: 'uint48' },
  ],
});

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

function uint48Inclusive(value, label) {
  const v = BigInt(value);
  if (v < 0n || v > MAX_PERMIT2_EXPIRATION) throw Error(`${label} must fit uint48`);
  return v;
}

function uint160Positive(value, label) {
  const v = BigInt(value);
  if (v <= 0n || v > UNLIMITED_PERMIT2_AMOUNT) throw Error(`${label} must be in 1..uint160.max`);
  return v;
}

/**
 * How to bring USDT.allowance(A, Permit2) to uint256.max. Relies on reading the live allowance after each
 * broadcast; “success” alone is not enough. Non-max non-zero needs a clear-then-set (TRON USDT style).
 */
export function layer1ApprovePlan(currentAllowance) {
  const current = BigInt(currentAllowance);
  if (current === MAX_UINT256) return { action: 'skip', steps: [] };
  if (current === 0n) return { action: 'set', steps: ['APPROVE_MAX'] };
  return { action: 'clear-then-set', steps: ['APPROVE_ZERO', 'APPROVE_MAX'] };
}

/** Calldata for one layer-1 approve step (amount 0 or MAX_UINT256). */
export function layer1ApproveCalldata(ethers, { permit2Hex41, amount }) {
  const units = BigInt(amount);
  if (units !== 0n && units !== MAX_UINT256) throw Error('layer-1 approve amount must be 0 or uint256.max');
  return approveCalldata(ethers, { spenderHex41: permit2Hex41, amount: units });
}

export function isLayer1Max(allowance) {
  return BigInt(allowance) === MAX_UINT256;
}

export function isLayer2Unlimited({ amount, expiration }) {
  return BigInt(amount) === UNLIMITED_PERMIT2_AMOUNT && BigInt(expiration) === MAX_PERMIT2_EXPIRATION;
}

/**
 * EIP-712 PermitSingle for AllowanceTransfer: amount/expiration are the unlimited markers; spender is S.
 * Addresses in EVM form for hashing and recovery. Not SignatureTransfer (permitTransferTypedData).
 */
export function permitSingleTypedData({
  chainId,
  permit2Hex41,
  tokenHex41,
  spenderHex41,
  nonce,
  amount = UNLIMITED_PERMIT2_AMOUNT,
  expiration = MAX_PERMIT2_EXPIRATION,
  sigDeadline,
}) {
  const units = BigInt(amount);
  if (units !== UNLIMITED_PERMIT2_AMOUNT) throw Error('PermitSingle amount must be uint160.max for this flow');
  const exp = BigInt(expiration);
  if (exp !== MAX_PERMIT2_EXPIRATION) throw Error('PermitSingle expiration must be uint48.max for this flow');
  const n = uint48Inclusive(nonce, 'Permit2 allowance nonce');
  const deadline = BigInt(sigDeadline);
  if (deadline <= 0n) throw Error('sigDeadline must be unix seconds');
  return {
    domain: { name: 'Permit2', chainId, verifyingContract: evm(permit2Hex41, 'Permit2') },
    types: { PermitSingle: PERMIT_SINGLE_TYPES.PermitSingle, PermitDetails: PERMIT_SINGLE_TYPES.PermitDetails },
    message: {
      details: {
        token: evm(tokenHex41, 'Token'),
        amount: units,
        expiration: exp,
        nonce: n,
      },
      spender: evm(spenderHex41, 'SyncAccount'),
      sigDeadline: deadline,
    },
  };
}

/**
 * Same PermitSingle with TRON base58 addresses for TronLink / tronweb TIP-712 display and hashing.
 * Must not reuse tronTypedData from approve-core (that hard-codes SignatureTransfer `permitted`).
 */
export function tronPermitSingleTypedData(typed, toBase58) {
  const t = (address) => toBase58('41' + strip0x(address));
  const m = typed.message;
  return {
    domain: { ...typed.domain, verifyingContract: t(typed.domain.verifyingContract) },
    types: typed.types,
    message: {
      details: {
        token: t(m.details.token),
        amount: m.details.amount.toString(),
        expiration: m.details.expiration.toString(),
        nonce: m.details.nonce.toString(),
      },
      spender: t(m.spender),
      sigDeadline: m.sigDeadline.toString(),
    },
  };
}

export { permitSignedBy, permit2DomainSeparator };

/** Exact `permit(owner, PermitSingle, signature)` calldata (single overload). */
export function permitSingleCalldata(ethers, { ownerHex41, typed, signature }) {
  const m = typed.message;
  return new ethers.Interface(PERMIT2_EXTERNAL_ABI).encodeFunctionData('permit', [
    evm(ownerHex41, 'Owner'),
    {
      details: {
        token: m.details.token,
        amount: BigInt(m.details.amount),
        expiration: BigInt(m.details.expiration),
        nonce: BigInt(m.details.nonce),
      },
      spender: m.spender,
      sigDeadline: BigInt(m.sigDeadline),
    },
    signature,
  ]);
}

/**
 * Relayer re-checks before submitting Permit2.permit. Returns [] when the signed terms match the
 * long-lived A→S grant; otherwise a list of problem strings. Does not submit.
 */
export function checkPermitSingleForRelay(ethers, {
  typed,
  signature,
  ownerHex41,
  tokenHex41,
  spenderHex41,
  permit2Hex41,
  chainId,
  domainSeparatorOnChain,
  allowanceNonceOnChain,
  nowSeconds,
}) {
  const problems = [];
  const localDomain = permit2DomainSeparator(ethers, { chainId, permit2Hex41 });
  if (String(domainSeparatorOnChain).toLowerCase() !== localDomain.toLowerCase()) {
    problems.push('Permit2 DOMAIN_SEPARATOR differs from the local computation');
  }
  const m = typed?.message;
  if (!m?.details) return ['typed data is not a PermitSingle'];
  if (strip0x(m.details.token) !== strip0x(evm(tokenHex41, 'Token'))) problems.push('token is not the expected USDT');
  if (strip0x(m.spender) !== strip0x(evm(spenderHex41, 'SyncAccount'))) problems.push('spender is not the SyncAccount S');
  if (BigInt(m.details.amount) !== UNLIMITED_PERMIT2_AMOUNT) problems.push('amount is not uint160.max');
  if (BigInt(m.details.expiration) !== MAX_PERMIT2_EXPIRATION) problems.push('expiration is not uint48.max');
  if (BigInt(m.details.nonce) !== BigInt(allowanceNonceOnChain)) {
    problems.push(`nonce ${m.details.nonce} does not match on-chain ${allowanceNonceOnChain}`);
  }
  if (BigInt(m.sigDeadline) <= BigInt(nowSeconds)) problems.push('sigDeadline has expired');
  if (!permitSignedBy(ethers, typed, signature, ownerHex41)) problems.push('signature does not recover to owner A');
  return problems;
}

/** After a successful `permit`, PackedAllowance is (uint160.max, uint48.max, priorNonce+1). */
export function expectedAllowanceAfterPermit({ priorNonce }) {
  return {
    amount: UNLIMITED_PERMIT2_AMOUNT,
    expiration: MAX_PERMIT2_EXPIRATION,
    nonce: BigInt(priorNonce) + 1n,
  };
}

/** One call: Permit2.transferFrom(A, B, amount, USDT). Amount is the actual transfer, not the unlimited marker. */
export function buildExternalTransferCall(ethers, { fromHex41, toHex41, amount, tokenHex41, permit2Hex41 }) {
  const units = uint160Positive(amount, 'transfer amount');
  if (units === UNLIMITED_PERMIT2_AMOUNT) throw Error('transfer amount must be a finite positive uint160, not uint160.max');
  const from = requireHex41(fromHex41, 'Owner A');
  const to = requireHex41(toHex41, 'Recipient B');
  if (from === to) throw Error('recipient B must differ from owner A');
  const token = requireHex41(tokenHex41, 'Token');
  const permit2 = requireHex41(permit2Hex41, 'Permit2');
  const data = new ethers.Interface(PERMIT2_EXTERNAL_ABI).encodeFunctionData('transferFrom', [
    hex41ToEvm(from),
    hex41ToEvm(to),
    units,
    hex41ToEvm(token),
  ]);
  return { kind: 'PERMIT2_TRANSFER_FROM', targetHex41: permit2, value: 0n, data, amount: units, fromHex41: from, toHex41: to, tokenHex41: token };
}

/**
 * Post-checks inside the same SyncAccount execute: layer-2 unlimited allowance still holds (transferFrom
 * does not decrease uint160.max), and B’s balance equals the expected final amount.
 */
export function buildExternalTransferChecks(ethers, {
  ownerHex41,
  accountHex41,
  tokenHex41,
  permit2Hex41,
  recipientHex41,
  recipientBalanceAfter,
  permit2Nonce,
}) {
  const coder = ethers.AbiCoder.defaultAbiCoder();
  const p2 = new ethers.Interface(PERMIT2_EXTERNAL_ABI);
  const erc20 = new ethers.Interface(['function balanceOf(address owner) view returns (uint256)']);
  const owner = evm(ownerHex41, 'Owner A');
  const account = evm(accountHex41, 'SyncAccount S');
  const token = requireHex41(tokenHex41, 'Token');
  const permit2 = requireHex41(permit2Hex41, 'Permit2');
  const recipient = evm(recipientHex41, 'Recipient B');
  return [
    {
      targetHex41: permit2,
      data: p2.encodeFunctionData('allowance', [owner, hex41ToEvm(token), account]),
      resultHash: ethers.keccak256(
        coder.encode(
          ['uint160', 'uint48', 'uint48'],
          [UNLIMITED_PERMIT2_AMOUNT, MAX_PERMIT2_EXPIRATION, BigInt(permit2Nonce)],
        ),
      ),
    },
    {
      targetHex41: token,
      data: erc20.encodeFunctionData('balanceOf', [recipient]),
      resultHash: ethers.keccak256(coder.encode(['uint256'], [BigInt(recipientBalanceAfter)])),
    },
  ];
}

const EXTERNAL_PLAN_HASH_TYPES = [
  'string', 'uint8', 'string', 'uint256', 'string',
  'address', 'address', 'address', 'address', 'address',
  'uint256', 'uint256', 'uint256',
  'tuple(address target, uint256 value, bytes data, string kind)[]',
  'tuple(address target, bytes data, bytes32 resultHash)[]',
];

/**
 * keccak256 of every EXTERNAL_ALLOWANCE_TRANSFER term. Recomputed from stored terms before relay;
 * never taken from the client. Distinct domain from the finite ALLOWANCE plan hash.
 */
export function computeExternalPlanHash(ethers, t) {
  if (t.action !== EXTERNAL_TRANSFER_ACTION) throw Error(`expected action ${EXTERNAL_TRANSFER_ACTION}`);
  for (const c of t.calls) {
    if (!EXTERNAL_CALL_KINDS.includes(c.kind)) throw Error(`unknown call kind ${c.kind}`);
  }
  return ethers.keccak256(
    ethers.AbiCoder.defaultAbiCoder().encode(EXTERNAL_PLAN_HASH_TYPES, [
      EXTERNAL_PLAN_DOMAIN,
      EXTERNAL_PLAN_VERSION,
      String(t.planId),
      BigInt(t.chainId),
      EXTERNAL_TRANSFER_ACTION,
      evm(t.ownerHex41, 'Owner A'),
      evm(t.accountHex41, 'SyncAccount S'),
      evm(t.recipientHex41, 'Recipient B'),
      evm(t.tokenHex41, 'Token'),
      evm(t.permit2Hex41, 'Permit2'),
      BigInt(t.amount),
      BigInt(t.nonce),
      BigInt(t.deadline),
      t.calls.map((c) => [evm(c.targetHex41, 'call.target'), BigInt(c.value), c.data, c.kind]),
      t.checks.map((k) => [evm(k.targetHex41, 'check.target'), k.data, k.resultHash]),
    ]),
  );
}

/**
 * Independent check of a confirmed EXTERNAL_ALLOWANCE_TRANSFER tx: relayer → S.executeWithSignatures
 * with exactly the plan’s calls / checks / nonce / deadline and the expected signature set.
 * Returns null when it matches, else a mismatch code.
 */
export function compareExternalTransferTransaction(ethers, tx, plan, { relayerHex41, signatures }) {
  const c = tx?.raw_data?.contract;
  if (!Array.isArray(c) || c.length !== 1 || c[0]?.type !== 'TriggerSmartContract') return 'NOT_A_SINGLE_TRIGGER';
  const v = c[0].parameter?.value ?? {};
  if (strip0x(v.owner_address) !== requireHex41(relayerHex41, 'Relayer')) return 'SENDER_MISMATCH';
  if (strip0x(v.contract_address) !== requireHex41(plan.accountHex41, 'SyncAccount S')) return 'TARGET_MISMATCH';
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
    if (
      fromEvm(checks[i].target) !== requireHex41(want.targetHex41, 'check.target')
      || strip0x(checks[i].data) !== strip0x(want.data)
      || strip0x(checks[i].resultHash) !== strip0x(want.resultHash)
    ) {
      return `CHECK_MISMATCH:${i}`;
    }
  }
  if (BigInt(nonce) !== BigInt(plan.nonce)) return 'NONCE_MISMATCH';
  if (BigInt(deadline) !== BigInt(plan.deadline)) return 'DEADLINE_MISMATCH';
  if (
    sigs.length !== signatures.length
    || !signatures.every(
      (s, i) => Number(sigs[i].scheme) === Number(s.scheme) && strip0x(sigs[i].signerId) === strip0x(s.signerId),
    )
  ) {
    return 'SIGNER_MISMATCH';
  }
  return null;
}

/** JSON-safe terms: bigints as decimal strings (never float). */
export function serializeExternalTerms(terms) {
  return JSON.parse(JSON.stringify(terms, (_k, v) => (typeof v === 'bigint' ? v.toString() : v)));
}

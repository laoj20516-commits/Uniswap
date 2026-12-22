// Pure helpers for keeping the original TRON address: the address itself stays the asset holder, its owner and
// active permissions become a weighted threshold of K1 keys (java-tron AccountPermissionUpdate), and its USDT
// authorization goes through Permit2 with on-chain calls only, each co-signed under active permission 2:
//   USDT.approve(Permit2, 0) when the current allowance is neither 0 nor the target, USDT.approve(Permit2, amount),
//   Permit2.approve(USDT, spender, amount, expiration)    (grant, exact allowance)
//   USDT.approve(Permit2, 0), Permit2.lockdown([(USDT, spender)])    (revoke)
// Permit2 signatures (permit / PermitSingle) are not used: Permit2 checks them with ecrecover against the address,
// which the native permissions do not govern. A TRON transaction carries one contract, so the steps are separate
// transactions in a fixed order; every term is fixed under a plan hash and each step is checked before signing and
// again from the confirmed transaction. Callers pass ethers in; no network access, no Node built-ins.
import { TRIGGER_ONLY_OPERATIONS, checkEnvelope, hex41ToEvm } from './gov-core.mjs';
import { PERMIT2_ALLOWANCE_ABI, WALLET_EXECUTE_ABI, buildExactAllowanceCalls, finitePositiveUint160, uint48 } from './wallet-execute-core.mjs';

export const NATIVE_PLAN_DOMAIN = 'SyncNode.TronNativeAccountPlan';
export const NATIVE_PLAN_VERSION = 1;
export const OWNER_PERMISSION_ID = 0;
/** java-tron assigns id 2 to the first active permission. */
export const ACTIVE_PERMISSION_ID = 2;
/** java-tron default TOTAL_SIGN_NUM: keys per permission. */
export const MAX_PERMISSION_KEYS = 5;
export const ACTION_GRANT = 'GRANT';
export const ACTION_REVOKE = 'REVOKE';
export const STEP_KINDS = Object.freeze(['ERC20_APPROVE_ZERO', 'ERC20_APPROVE_PERMIT2', 'PERMIT2_APPROVE', 'PERMIT2_LOCKDOWN']);
export const PERMIT2_LOCKDOWN_ABI = Object.freeze(['function lockdown((address token, address spender)[] approvals)']);
/** java-tron default active operations bitmap (all common contract types except AccountPermissionUpdate is still under owner). */
export const DEFAULT_ACTIVE_OPERATIONS = '7fff1fc0033efb0f' + '0'.repeat(48);

const HEX41 = /^41[0-9a-f]{40}$/;
const ZERO_HEX41 = '41' + '0'.repeat(40);
const strip0x = (hex) => String(hex ?? '').replace(/^0x/i, '').toLowerCase();
const requireHex41 = (hex41, label) => {
  const h = strip0x(hex41);
  if (!HEX41.test(h) || h === ZERO_HEX41) throw Error(`${label} is not a TRON address`);
  return h;
};
const evm = (hex41, label) => hex41ToEvm(requireHex41(hex41, label));

/**
 * Validated permission layout: 2..5 distinct keys with positive integer weights, 1 ≤ threshold ≤ total weight and
 * every single key below the threshold, so no key (the address's original key included) acts alone.
 * Keys are sorted by address, so equal layouts compare equal.
 */
export function nativeLayout({ accountHex41, keys, threshold }) {
  const account = requireHex41(accountHex41, 'Account');
  const list = (keys ?? []).map((k, i) => {
    const weight = Number(k?.weight);
    if (!Number.isSafeInteger(weight) || weight < 1) throw Error(`key ${i} weight must be a positive integer`);
    return { hex41: requireHex41(k?.hex41, `key ${i}`), weight };
  });
  if (list.length < 2 || list.length > MAX_PERMISSION_KEYS) throw Error(`a multisig permission needs 2..${MAX_PERMISSION_KEYS} keys`);
  if (new Set(list.map((k) => k.hex41)).size !== list.length) throw Error('duplicate key');
  const t = Number(threshold);
  const total = list.reduce((sum, k) => sum + k.weight, 0);
  if (!Number.isSafeInteger(t) || t < 1 || t > total) throw Error('threshold must be between 1 and the total key weight');
  const solo = list.find((k) => k.weight >= t);
  if (solo) throw Error(`key ${solo.hex41} alone reaches the threshold; every key must stay below it`);
  return { accountHex41: account, keys: list.sort((a, b) => (a.hex41 < b.hex41 ? -1 : 1)), threshold: t };
}

const keyStrings = (keys) => (keys ?? []).map((k) => `${strip0x(k.address ?? k.hex41)}:${Number(k.weight)}`).sort();
const sameKeys = (keys, layout) => JSON.stringify(keyStrings(keys)) === JSON.stringify(keyStrings(layout.keys));

/** Body for wallet/accountpermissionupdate (visible:false): owner and the one active permission share the layout; active may only TriggerSmartContract. */
export function nativePermissionBody(layout) {
  const l = nativeLayout(layout);
  const keys = l.keys.map((k) => ({ address: k.hex41, weight: k.weight }));
  return {
    owner_address: l.accountHex41,
    owner: { type: 0, permission_name: 'owner', threshold: l.threshold, keys },
    actives: [{ type: 2, permission_name: 'active', threshold: l.threshold, operations: TRIGGER_ONLY_OPERATIONS, keys }],
    visible: false,
  };
}

/** Problems with an unsigned, node-built AccountPermissionUpdate for `layout`, signed under the current owner permission. */
export function checkPermissionUpdateTx(ethers, tx, { layout, nowMs, windowMs }) {
  const l = nativeLayout(layout);
  const c = tx?.raw_data?.contract;
  if (!Array.isArray(c) || c.length !== 1 || c[0]?.type !== 'AccountPermissionUpdateContract') return ['not a single AccountPermissionUpdateContract transaction'];
  const problems = [];
  if ((c[0].Permission_id ?? 0) !== OWNER_PERMISSION_ID) problems.push('permission update must be signed under the owner permission');
  const v = c[0].parameter?.value ?? {};
  if (strip0x(v.owner_address) !== l.accountHex41) problems.push('owner_address is not the account');
  if (!v.owner || Number(v.owner.threshold) !== l.threshold || !sameKeys(v.owner.keys, l)) problems.push('owner permission differs from the layout');
  if (v.owner && v.owner.type !== undefined && v.owner.type !== 0 && v.owner.type !== 'Owner') problems.push('owner permission type');
  if (v.witness !== undefined) problems.push('unexpected witness permission');
  const actives = v.actives ?? [];
  if (actives.length !== 1) problems.push('expected exactly one active permission');
  const a = actives[0];
  if (!a || Number(a.threshold) !== l.threshold || !sameKeys(a.keys, l)) problems.push('active permission differs from the layout');
  if (a && strip0x(a.operations) !== TRIGGER_ONLY_OPERATIONS) problems.push('active permission must allow only TriggerSmartContract');
  if (a && a.type !== undefined && a.type !== 2 && a.type !== 'Active') problems.push('active permission type');
  if (Array.isArray(tx.signature) ? tx.signature.length > 0 : tx.signature !== undefined) problems.push('transaction is already signed');
  checkEnvelope(ethers, tx, { nowMs, windowMs, problems });
  return problems;
}

/** True while the account still has java-tron's default layout: one owner key = the address itself, threshold 1. */
export function isDefaultPermission(account, accountHex41) {
  const owner = account?.owner_permission;
  if (!owner) return true;
  const keys = owner.keys ?? [];
  return Number(owner.threshold ?? 1) === 1 && keys.length === 1 && strip0x(keys[0].address) === requireHex41(accountHex41, 'Account');
}

/** Body that restores java-tron's default single-key owner + active (full default operations). */
export function defaultPermissionBody(accountHex41) {
  const account = requireHex41(accountHex41, 'Account');
  const keys = [{ address: account, weight: 1 }];
  return {
    owner_address: account,
    owner: { type: 0, permission_name: 'owner', threshold: 1, keys },
    actives: [{ type: 2, permission_name: 'active', threshold: 1, operations: DEFAULT_ACTIVE_OPERATIONS, keys }],
    visible: false,
  };
}

/** Problems with an unsigned AccountPermissionUpdate that restores the default single-key layout. */
export function checkDefaultPermissionUpdateTx(ethers, tx, { accountHex41, nowMs, windowMs }) {
  const account = requireHex41(accountHex41, 'Account');
  const c = tx?.raw_data?.contract;
  if (!Array.isArray(c) || c.length !== 1 || c[0]?.type !== 'AccountPermissionUpdateContract') return ['not a single AccountPermissionUpdateContract transaction'];
  const problems = [];
  if ((c[0].Permission_id ?? 0) !== OWNER_PERMISSION_ID) problems.push('permission update must be signed under the owner permission');
  const v = c[0].parameter?.value ?? {};
  if (strip0x(v.owner_address) !== account) problems.push('owner_address is not the account');
  const ownerKeys = v.owner?.keys ?? [];
  if (!v.owner || Number(v.owner.threshold) !== 1 || ownerKeys.length !== 1 || strip0x(ownerKeys[0].address) !== account || Number(ownerKeys[0].weight) !== 1) {
    problems.push('owner permission is not the default single key');
  }
  if (v.owner && v.owner.type !== undefined && v.owner.type !== 0 && v.owner.type !== 'Owner') problems.push('owner permission type');
  if (v.witness !== undefined) problems.push('unexpected witness permission');
  const actives = v.actives ?? [];
  if (actives.length !== 1) problems.push('expected exactly one active permission');
  const a = actives[0];
  const activeKeys = a?.keys ?? [];
  if (!a || Number(a.threshold) !== 1 || activeKeys.length !== 1 || strip0x(activeKeys[0].address) !== account || Number(activeKeys[0].weight) !== 1) {
    problems.push('active permission is not the default single key');
  }
  if (a && strip0x(a.operations) !== DEFAULT_ACTIVE_OPERATIONS) problems.push('active permission must use the default operations bitmap');
  if (a && a.type !== undefined && a.type !== 2 && a.type !== 'Active') problems.push('active permission type');
  if (Array.isArray(tx.signature) ? tx.signature.length > 0 : tx.signature !== undefined) problems.push('transaction is already signed');
  checkEnvelope(ethers, tx, { nowMs, windowMs, problems });
  return problems;
}

/** Problems with a wallet/getaccount response against `layout` (empty when the account carries exactly the layout). */
export function accountPermissionProblems(account, layout) {
  const l = nativeLayout(layout);
  const problems = [];
  const owner = account?.owner_permission;
  if (!owner || Number(owner.threshold) !== l.threshold || !sameKeys(owner.keys, l)) problems.push('owner permission differs from the layout');
  const actives = account?.active_permission ?? [];
  if (actives.length !== 1) problems.push('expected exactly one active permission');
  const a = actives[0];
  if (!a || Number(a.id) !== ACTIVE_PERMISSION_ID || Number(a.threshold) !== l.threshold || !sameKeys(a.keys, l)) problems.push('active permission differs from the layout');
  if (a && strip0x(a.operations) !== TRIGGER_ONLY_OPERATIONS) problems.push('active permission must allow only TriggerSmartContract');
  if (account?.witness_permission) problems.push('unexpected witness permission');
  return problems;
}

/** Grant steps: the exact-allowance calls (R2 `buildSponsoredCalls` rule), one transaction each. */
export function buildGrantSteps(ethers, { tokenHex41, permit2Hex41, spenderHex41, amount, expiration, currentErc20Allowance }) {
  return buildExactAllowanceCalls(ethers, { tokenHex41, permit2Hex41, spenderHex41, amount, expiration, currentErc20Allowance })
    .map(({ kind, targetHex41, data }) => ({ kind, targetHex41, data }));
}

/** Revoke steps: TRC-20 allowance to Permit2 → 0 first, then Permit2.lockdown for the spender. Empty when nothing is left. */
export function buildRevokeSteps(ethers, { tokenHex41, permit2Hex41, spenderHex41, currentErc20Allowance, permit2Amount }) {
  const token = requireHex41(tokenHex41, 'Token');
  const permit2 = requireHex41(permit2Hex41, 'Permit2');
  const steps = [];
  if (BigInt(currentErc20Allowance) !== 0n) {
    steps.push({ kind: 'ERC20_APPROVE_ZERO', targetHex41: token, data: new ethers.Interface(WALLET_EXECUTE_ABI).encodeFunctionData('approve', [hex41ToEvm(permit2), 0n]) });
  }
  if (BigInt(permit2Amount) !== 0n) {
    const data = new ethers.Interface(PERMIT2_LOCKDOWN_ABI).encodeFunctionData('lockdown', [[[hex41ToEvm(token), evm(spenderHex41, 'Spender')]]]);
    steps.push({ kind: 'PERMIT2_LOCKDOWN', targetHex41: permit2, data });
  }
  return steps;
}

/** Allowance state after `step`, from `before` = { erc20Allowance, permit2Amount, permit2Expiration, permit2Nonce } (bigint). */
export function applyStep(before, step, terms) {
  const s = { ...before };
  if (step.kind === 'ERC20_APPROVE_ZERO') s.erc20Allowance = 0n;
  else if (step.kind === 'ERC20_APPROVE_PERMIT2') s.erc20Allowance = BigInt(terms.amount);
  else if (step.kind === 'PERMIT2_APPROVE') Object.assign(s, { permit2Amount: BigInt(terms.amount), permit2Expiration: BigInt(terms.expiration) });
  else if (step.kind === 'PERMIT2_LOCKDOWN') s.permit2Amount = 0n;
  else throw Error(`unknown step kind ${step.kind}`);
  return s;
}

/** Expected state before step `index` (index = steps.length: final state). */
export function expectedState(terms, index) {
  let s = Object.fromEntries(Object.entries(terms.initial).map(([k, v]) => [k, BigInt(v)]));
  for (const step of terms.steps.slice(0, index)) s = applyStep(s, step, terms);
  return s;
}

/** Mismatched fields between an observed allowance state and the expected one (nonce never changes). */
export function stateMismatches(observed, expected) {
  return ['erc20Allowance', 'permit2Amount', 'permit2Expiration', 'permit2Nonce'].filter((k) => BigInt(observed[k]) !== BigInt(expected[k]));
}

const PLAN_HASH_TYPES = [
  'string', 'uint8', 'string', 'uint256', 'string', 'address', 'address', 'address', 'address', 'uint256', 'uint256',
  'uint256', 'uint256', 'tuple(address key, uint256 weight)[]', 'uint256[4]', 'tuple(string kind, address target, bytes data)[]',
];

/** keccak256 of every plan term; recomputed from the stored terms before every step and in the page before signing. */
export function computeNativePlanHash(ethers, t) {
  if (t.action !== ACTION_GRANT && t.action !== ACTION_REVOKE) throw Error(`unknown action ${t.action}`);
  if (!Array.isArray(t.steps) || !t.steps.length) throw Error('a plan needs at least one step');
  for (const s of t.steps) if (!STEP_KINDS.includes(s.kind)) throw Error(`unknown step kind ${s.kind}`);
  const grant = t.action === ACTION_GRANT;
  const amount = grant ? finitePositiveUint160(t.amount, 'amount') : BigInt(t.amount);
  const expiration = grant ? uint48(t.expiration, 'expiration') : BigInt(t.expiration);
  if (!grant && (amount !== 0n || expiration !== 0n)) throw Error('a revoke plan carries amount 0 and expiration 0');
  const l = nativeLayout({ accountHex41: t.accountHex41, keys: t.keys, threshold: t.threshold });
  const i = t.initial ?? {};
  return ethers.keccak256(
    ethers.AbiCoder.defaultAbiCoder().encode(PLAN_HASH_TYPES, [
      NATIVE_PLAN_DOMAIN, NATIVE_PLAN_VERSION, String(t.planId), BigInt(t.chainId), t.action,
      evm(l.accountHex41, 'Account'), evm(t.tokenHex41, 'Token'), evm(t.permit2Hex41, 'Permit2'), evm(t.spenderHex41, 'Spender'),
      amount, expiration, ACTIVE_PERMISSION_ID, l.threshold, l.keys.map((k) => [hex41ToEvm(k.hex41), k.weight]),
      [BigInt(i.erc20Allowance), BigInt(i.permit2Amount), BigInt(i.permit2Expiration), BigInt(i.permit2Nonce)],
      t.steps.map((s) => [s.kind, evm(s.targetHex41, 'step.target'), s.data]),
    ]),
  );
}

/**
 * Problems with one step's TriggerSmartContract: from the account under active permission 2 to the step target,
 * exact calldata, no TRX / TRC-10, the planned fee_limit. `nowMs` = null skips the signing-window check (confirmed transactions).
 */
export function checkStepTx(ethers, tx, { accountHex41, step, feeLimit, nowMs = null, windowMs = 0 }) {
  const c = tx?.raw_data?.contract;
  if (!Array.isArray(c) || c.length !== 1 || c[0]?.type !== 'TriggerSmartContract') return ['not a single TriggerSmartContract transaction'];
  const problems = [];
  const v = c[0].parameter?.value ?? {};
  const owner = requireHex41(accountHex41, 'Account');
  const target = requireHex41(step.targetHex41, 'step.target');
  const calldata = strip0x(step.data);
  if (c[0].Permission_id !== ACTIVE_PERMISSION_ID) problems.push(`Permission_id is ${c[0].Permission_id ?? 0}, expected ${ACTIVE_PERMISSION_ID}`);
  if (strip0x(v.owner_address) !== owner) problems.push('owner_address is not the account');
  if (strip0x(v.contract_address) !== target) problems.push('contract_address is not the step target');
  if (strip0x(v.data) !== calldata) problems.push('calldata differs from the planned step');
  if (v.call_value !== undefined && Number(v.call_value) !== 0) problems.push('call sends TRX');
  if (v.call_token_value !== undefined || v.token_id !== undefined) problems.push('call sends TRC-10');
  if (Number(tx.raw_data.fee_limit) !== Number(feeLimit)) problems.push('fee_limit differs');
  let rawHex;
  if (nowMs === null) {
    rawHex = strip0x(tx?.raw_data_hex);
    if (!rawHex || ethers.sha256('0x' + rawHex).slice(2) !== strip0x(tx?.txID)) problems.push('txID is not sha256(raw_data_hex)');
  } else {
    rawHex = checkEnvelope(ethers, tx, { nowMs, windowMs, problems });
  }
  if (!rawHex.includes(calldata) || !rawHex.includes(owner) || !rawHex.includes(target)) problems.push('raw_data_hex does not carry the checked call');
  return problems;
}

/** TRON address that produced a 65-byte signature over txID, or null when it does not recover. */
export function recoverTxSigner(ethers, txID, signature) {
  const sig = '0x' + strip0x(signature);
  if (!/^0x[0-9a-f]{130}$/.test(sig) || !/^[0-9a-f]{64}$/.test(strip0x(txID))) return null;
  try {
    return '41' + strip0x(ethers.recoverAddress('0x' + strip0x(txID), sig));
  } catch {
    return null;
  }
}

/**
 * Local tally of a transaction's signatures against `layout` (the same rule java-tron applies): every signature
 * must recover to a distinct key of the layout. Returns { signers, weight, enough, problems }.
 */
export function tallySignatures(ethers, tx, layout) {
  const l = nativeLayout(layout);
  const sigs = Array.isArray(tx?.signature) ? tx.signature : [];
  const problems = [];
  const signers = [];
  let weight = 0;
  sigs.forEach((s, i) => {
    const who = recoverTxSigner(ethers, tx.txID, s);
    const key = l.keys.find((k) => k.hex41 === who);
    if (!who) problems.push(`signature ${i} does not recover`);
    else if (!key) problems.push(`signature ${i} is from ${who}, not a key of the layout`);
    else if (signers.includes(who)) problems.push(`signature ${i} repeats key ${who}`);
    else {
      signers.push(who);
      weight += key.weight;
    }
  });
  return { signers, weight, enough: problems.length === 0 && weight >= l.threshold, problems };
}

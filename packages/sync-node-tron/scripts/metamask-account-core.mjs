// Pure helpers for the Nile MetaMask (Tron Snap) account page. TRON has no EIP-7702 / ERC-4337, so the original
// EOA cannot run code at its own address; instead the EOA is the only K1 signer of a SyncAccount and sends the
// transaction itself: factory.createAndExecute(signers, threshold, salt, calls, checks) while the account does
// not exist (deploy + execute, the factory passes msg.sender as the authorizer), account.execute(calls, checks)
// afterwards. The calls are [approve(Permit2, 0)] [approve(Permit2, max)] Permit2.approve(token, spender, amount,
// expiration): the TRC-20 allowance to Permit2 is unlimited, the spender's limit is Permit2's bounded amount and
// expiration. Post-checks pin both allowances, so any difference reverts the whole transaction.
// Callers pass ethers in; no network access, no Node built-ins.
import { hex41ToEvm } from './gov-core.mjs';
import { PERMIT2_ALLOWANCE_ABI, WALLET_EXECUTE_ABI, finitePositiveUint160, uint48 } from './wallet-execute-core.mjs';

export const METAMASK_PLAN_DOMAIN = 'SyncNode.TronMetaMaskAccountPlan';
export const METAMASK_PLAN_VERSION = 1;
export const ROUTE_CREATE = 'CREATE_AND_EXECUTE';
export const ROUTE_EXECUTE = 'EXECUTE';
export const MAX_CALL_KINDS = Object.freeze(['ERC20_APPROVE_ZERO', 'ERC20_APPROVE_PERMIT2_MAX', 'PERMIT2_APPROVE']);
export const UINT256_MAX = (1n << 256n) - 1n;

const SIGNER_INIT = '(uint8 kind, address k1, bytes32 qx, bytes32 qy, uint64 weight)[] signers';
const CALLS = '(address target, uint256 value, bytes data)[] calls';
const CHECKS = '(address target, bytes data, bytes32 resultHash)[] checks';
export const CREATE_AND_EXECUTE_ABI = Object.freeze([`function createAndExecute(${SIGNER_INIT}, uint64 threshold, bytes32 salt, ${CALLS}, ${CHECKS}) payable returns (address account, bytes[] results)`]);
export const EXECUTE_ABI = Object.freeze([`function execute(${CALLS}, ${CHECKS}) payable returns (bytes[])`]);

const HEX41 = /^41[0-9a-f]{40}$/;
const ZERO_HEX41 = '41' + '0'.repeat(40);
const BYTES32 = /^0x[0-9a-f]{64}$/;
const strip0x = (hex) => String(hex ?? '').replace(/^0x/i, '').toLowerCase();
const requireHex41 = (hex41, label) => {
  const h = strip0x(hex41);
  if (!HEX41.test(h) || h === ZERO_HEX41) throw Error(`${label} is not a TRON address`);
  return h;
};
const evm = (hex41, label) => hex41ToEvm(requireHex41(hex41, label));
const fromEvm = (address) => '41' + strip0x(address);

/**
 * Ordered calls for the max-allowance policy: the account's TRC-20 allowance to Permit2 ends at uint256 max
 * (already max → no TRC-20 call; zero → `approve(Permit2, max)`; any other value → `approve(Permit2, 0)` first,
 * for tokens that refuse a non-zero to non-zero change). Then `Permit2.approve(token, spender, amount,
 * expiration)` with a finite amount. No TRX value on any call.
 */
export function buildMaxAllowanceCalls(ethers, { tokenHex41, permit2Hex41, spenderHex41, amount, expiration, currentErc20Allowance }) {
  const units = finitePositiveUint160(amount, 'Permit2 approval amount');
  const exp = uint48(expiration, 'Permit2 approval expiration');
  const current = BigInt(currentErc20Allowance);
  const erc20 = new ethers.Interface(WALLET_EXECUTE_ABI);
  const p2 = new ethers.Interface(PERMIT2_ALLOWANCE_ABI);
  const token = requireHex41(tokenHex41, 'Token');
  const permit2 = requireHex41(permit2Hex41, 'Permit2');
  const calls = [];
  if (current !== UINT256_MAX) {
    if (current !== 0n) calls.push({ kind: 'ERC20_APPROVE_ZERO', targetHex41: token, value: 0n, data: erc20.encodeFunctionData('approve', [hex41ToEvm(permit2), 0n]) });
    calls.push({ kind: 'ERC20_APPROVE_PERMIT2_MAX', targetHex41: token, value: 0n, data: erc20.encodeFunctionData('approve', [hex41ToEvm(permit2), UINT256_MAX]) });
  }
  calls.push({ kind: 'PERMIT2_APPROVE', targetHex41: permit2, value: 0n, data: p2.encodeFunctionData('approve', [hex41ToEvm(token), evm(spenderHex41, 'Spender'), units, exp]) });
  return calls;
}

/** Post-checks: TRC-20 allowance(account → Permit2) = uint256 max; Permit2 allowance = (amount, expiration, nonce unchanged). */
export function buildMaxAllowanceChecks(ethers, { accountHex41, tokenHex41, permit2Hex41, spenderHex41, amount, expiration, permit2Nonce }) {
  const coder = ethers.AbiCoder.defaultAbiCoder();
  const erc20 = new ethers.Interface(WALLET_EXECUTE_ABI);
  const p2 = new ethers.Interface(PERMIT2_ALLOWANCE_ABI);
  const account = evm(accountHex41, 'Account');
  const token = requireHex41(tokenHex41, 'Token');
  const permit2 = requireHex41(permit2Hex41, 'Permit2');
  return [
    { targetHex41: token, data: erc20.encodeFunctionData('allowance', [account, hex41ToEvm(permit2)]), resultHash: ethers.keccak256(coder.encode(['uint256'], [UINT256_MAX])) },
    {
      targetHex41: permit2,
      data: p2.encodeFunctionData('allowance', [account, hex41ToEvm(token), evm(spenderHex41, 'Spender')]),
      resultHash: ethers.keccak256(coder.encode(['uint160', 'uint48', 'uint48'], [finitePositiveUint160(amount, 'amount'), uint48(expiration, 'expiration'), BigInt(permit2Nonce)])),
    },
  ];
}

/** Validated account configuration: factory, non-empty SignerInit[], 1 ≤ threshold ≤ total weight, bytes32 salt. */
function configOf(t) {
  const factory = evm(t?.factoryHex41, 'Factory');
  const salt = String(t?.salt ?? '').toLowerCase();
  if (!BYTES32.test(salt)) throw Error('salt must be bytes32 hex');
  const signers = (t?.signers ?? []).map((s) => {
    const qx = String(s[2]).toLowerCase();
    const qy = String(s[3]).toLowerCase();
    if (!BYTES32.test(qx) || !BYTES32.test(qy)) throw Error('signer key words must be bytes32');
    return [Number(s[0]), String(s[1]).toLowerCase(), qx, qy, BigInt(s[4])];
  });
  if (!signers.length) throw Error('signers must not be empty');
  const threshold = BigInt(t.threshold);
  const total = signers.reduce((sum, s) => sum + s[4], 0n);
  if (threshold <= 0n || threshold > total) throw Error('threshold must be between 1 and the total signer weight');
  return { factory, salt, threshold, signers };
}

const routeOf = (t) => {
  if (t.route !== ROUTE_CREATE && t.route !== ROUTE_EXECUTE) throw Error(`unknown route ${t.route}`);
  return t.route;
};

const PLAN_HASH_TYPES = [
  'string', 'uint8', 'string', 'uint256', 'string', 'address', 'address', 'address', 'address', 'address', 'uint256', 'uint256',
  'address', 'bytes32', 'uint64', 'tuple(uint8 kind, address k1, bytes32 qx, bytes32 qy, uint64 weight)[]',
  'tuple(address target, uint256 value, bytes data, string kind)[]', 'tuple(address target, bytes data, bytes32 resultHash)[]',
];

/** keccak256 of every plan term, recomputed by the server from its stored terms before every step. */
export function computeMetaMaskPlanHash(ethers, t) {
  for (const c of t.calls) if (!MAX_CALL_KINDS.includes(c.kind)) throw Error(`unknown call kind ${c.kind}`);
  const cfg = configOf(t);
  return ethers.keccak256(
    ethers.AbiCoder.defaultAbiCoder().encode(PLAN_HASH_TYPES, [
      METAMASK_PLAN_DOMAIN, METAMASK_PLAN_VERSION, String(t.planId), BigInt(t.chainId), routeOf(t),
      evm(t.ownerHex41, 'Owner'), evm(t.accountHex41, 'Account'), evm(t.tokenHex41, 'Token'), evm(t.permit2Hex41, 'Permit2'), evm(t.spenderHex41, 'Spender'),
      BigInt(t.amount), BigInt(t.expiration),
      cfg.factory, cfg.salt, cfg.threshold, cfg.signers,
      t.calls.map((c) => [evm(c.targetHex41, 'call.target'), BigInt(c.value), c.data, c.kind]),
      t.checks.map((k) => [evm(k.targetHex41, 'check.target'), k.data, k.resultHash]),
    ]),
  );
}

const callTuples = (t) => t.calls.map((c) => [evm(c.targetHex41, 'call.target'), BigInt(c.value), c.data]);
const checkTuples = (t) => t.checks.map((k) => [evm(k.targetHex41, 'check.target'), k.data, k.resultHash]);

/** Target, method and arguments of the one transaction the owner sends for this plan. */
export function directCall(ethers, t) {
  const cfg = configOf(t);
  if (routeOf(t) === ROUTE_CREATE) {
    const iface = new ethers.Interface(CREATE_AND_EXECUTE_ABI);
    const args = [cfg.signers, cfg.threshold, cfg.salt, callTuples(t), checkTuples(t)];
    return { targetHex41: fromEvm(cfg.factory), method: 'createAndExecute', args, data: iface.encodeFunctionData('createAndExecute', args) };
  }
  const iface = new ethers.Interface(EXECUTE_ABI);
  const args = [callTuples(t), checkTuples(t)];
  return { targetHex41: requireHex41(t.accountHex41, 'Account'), method: 'execute', args, data: iface.encodeFunctionData('execute', args) };
}

/**
 * Independent check of what a confirmed transaction executed: sent by the plan's owner, with no TRX, to the
 * factory's createAndExecute with exactly the planned signers / threshold / salt (or to the account's execute),
 * with exactly the plan's calls and checks. Returns null when it matches, else a mismatch code.
 */
export function compareDirectTransaction(ethers, tx, t) {
  const c = tx?.raw_data?.contract;
  if (!Array.isArray(c) || c.length !== 1 || c[0]?.type !== 'TriggerSmartContract') return 'NOT_A_SINGLE_TRIGGER';
  const v = c[0].parameter?.value ?? {};
  const cfg = configOf(t);
  const create = routeOf(t) === ROUTE_CREATE;
  if (strip0x(v.owner_address) !== requireHex41(t.ownerHex41, 'Owner')) return 'SENDER_MISMATCH';
  if (strip0x(v.contract_address) !== (create ? fromEvm(cfg.factory) : requireHex41(t.accountHex41, 'Account'))) return 'TARGET_MISMATCH';
  if (v.call_value !== undefined && Number(v.call_value) !== 0) return 'TRX_VALUE_NOT_ALLOWED';
  let d;
  try {
    d = new ethers.Interface(create ? CREATE_AND_EXECUTE_ABI : EXECUTE_ABI).parseTransaction({ data: '0x' + strip0x(v.data) });
  } catch {
    d = null;
  }
  if (!d || d.name !== (create ? 'createAndExecute' : 'execute')) return create ? 'NOT_CREATE_AND_EXECUTE' : 'NOT_EXECUTE';
  const args = [...d.args];
  if (create) {
    const [signers, threshold, salt] = args.splice(0, 3);
    const same =
      signers.length === cfg.signers.length &&
      signers.every((s, i) => {
        const w = cfg.signers[i];
        return Number(s.kind) === w[0] && String(s.k1).toLowerCase() === w[1] && strip0x(s.qx) === strip0x(w[2]) && strip0x(s.qy) === strip0x(w[3]) && BigInt(s.weight) === w[4];
      });
    if (!same || BigInt(threshold) !== cfg.threshold || strip0x(salt) !== strip0x(cfg.salt)) return 'CREATE_CONFIG_MISMATCH';
  }
  const [calls, checks] = args;
  if (calls.length !== t.calls.length) return 'CALL_COUNT_MISMATCH';
  for (let i = 0; i < calls.length; i += 1) {
    const want = t.calls[i];
    if (fromEvm(calls[i].target) !== requireHex41(want.targetHex41, 'call.target')) return `CALL_TARGET_MISMATCH:${i}`;
    if (BigInt(calls[i].value) !== 0n || BigInt(want.value) !== 0n) return `CALL_VALUE_NOT_ALLOWED:${i}`;
    if (strip0x(calls[i].data) !== strip0x(want.data)) return `CALLDATA_MISMATCH:${i}`;
  }
  if (checks.length !== t.checks.length) return 'CHECK_COUNT_MISMATCH';
  for (let i = 0; i < checks.length; i += 1) {
    const want = t.checks[i];
    if (fromEvm(checks[i].target) !== requireHex41(want.targetHex41, 'check.target') || strip0x(checks[i].data) !== strip0x(want.data) || strip0x(checks[i].resultHash) !== strip0x(want.resultHash)) return `CHECK_MISMATCH:${i}`;
  }
  return null;
}

/** TRON address that produced a 65-byte transaction signature over txID, or null when it does not recover. */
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
 * The wallet must return exactly the transaction the server built, plus one signature by the owner: same txID,
 * raw_data and raw_data_hex, txID = sha256(raw_data_hex). Returns a list of problems (empty when it matches).
 */
export function signedTransactionProblems(ethers, built, signed, ownerHex41) {
  const problems = [];
  const owner = requireHex41(ownerHex41, 'Owner');
  if (strip0x(signed?.txID) !== strip0x(built.txID)) problems.push('txID differs from the built transaction');
  if (strip0x(signed?.raw_data_hex) !== strip0x(built.raw_data_hex)) problems.push('raw_data_hex differs from the built transaction');
  if (JSON.stringify(signed?.raw_data) !== JSON.stringify(built.raw_data)) problems.push('raw_data differs from the built transaction');
  if (strip0x(ethers.sha256('0x' + strip0x(built.raw_data_hex))) !== strip0x(built.txID)) problems.push('txID is not sha256(raw_data_hex)');
  if (!Array.isArray(signed?.signature) || signed.signature.length !== 1) problems.push('expected exactly one signature');
  else {
    const who = recoverTxSigner(ethers, built.txID, signed.signature[0]);
    if (who !== owner) problems.push(who ? `signature recovers to ${who}, not the connected owner` : 'signature does not recover');
  }
  return problems;
}

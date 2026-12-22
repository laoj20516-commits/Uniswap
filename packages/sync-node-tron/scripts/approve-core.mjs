// Pure checks for the user authorization page (browser) and its TRE rehearsal (Node). A user grants a
// SyncNode node access to a TRC-20 token either with a plain `approve(node, amount)` or with a one-time
// Permit2 SignatureTransfer that the user submits through `node.syncWithPermit`. Either way the tokens
// move to the node's `ops` address. Callers pass ethers in; no network access here.
import { checkEnvelope, hex41ToEvm } from './gov-core.mjs';

export const MAX_UINT256 = (1n << 256n) - 1n;
/** A user call is signed and sent right away by one wallet; the node builds it with ~60 s to live. */
export const USER_CALL_MIN_REMAINING_MS = 5_000;
export const USER_CALL_MAX_WINDOW_MS = 10 * 60 * 1000;
/** Default lifetime of a Permit2 signature made on the page. */
export const PERMIT_DEADLINE_SECONDS = 30 * 60;

export const TRC20_ABI = Object.freeze([
  'function approve(address spender, uint256 amount) returns (bool)',
  'function allowance(address owner, address spender) view returns (uint256)',
  'function balanceOf(address owner) view returns (uint256)',
]);
export const PERMIT2_ABI = Object.freeze([
  'function DOMAIN_SEPARATOR() view returns (bytes32)',
  'function nonceBitmap(address owner, uint256 wordPos) view returns (uint256)',
  'function allowance(address user, address token, address spender) view returns (uint160 amount, uint48 expiration, uint48 nonce)',
]);
/** Node logic with pull functions (sync / batch / maintain / syncWithPermit); DataNode v1 has none. */
export const canPull = (version) => /^SyncEngine/.test(String(version ?? ''));
export const PERMIT_TRANSFER_TYPES = Object.freeze({
  PermitTransferFrom: [
    { name: 'permitted', type: 'TokenPermissions' },
    { name: 'spender', type: 'address' },
    { name: 'nonce', type: 'uint256' },
    { name: 'deadline', type: 'uint256' },
  ],
  TokenPermissions: [
    { name: 'token', type: 'address' },
    { name: 'amount', type: 'uint256' },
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

/** `approve(spender, amount)` calldata; amount 0 revokes. */
export function approveCalldata(ethers, { spenderHex41, amount }) {
  const units = BigInt(amount);
  if (units < 0n || units > MAX_UINT256) throw Error('Amount is out of range');
  return new ethers.Interface(TRC20_ABI).encodeFunctionData('approve', [hex41ToEvm(requireHex41(spenderHex41, 'Spender')), units]);
}

/** What an approve amount means for the user. */
export function describeAllowance(amount) {
  const units = BigInt(amount);
  if (units === 0n) return 'none';
  return units === MAX_UINT256 ? 'unlimited' : 'exact';
}

/** EIP-712 domain separator Permit2 computes on chain; compared before the user signs. */
export function permit2DomainSeparator(ethers, { chainId, permit2Hex41 }) {
  return ethers.TypedDataEncoder.hashDomain({ name: 'Permit2', chainId, verifyingContract: hex41ToEvm(requireHex41(permit2Hex41, 'Permit2')) });
}

/**
 * The Permit2 PermitTransferFrom the user signs: `amount` of `token`, usable once (nonce) by `spender`
 * (the node) until `deadline` (unix seconds). Addresses in EVM form for hashing and verification.
 */
export function permitTransferTypedData({ chainId, permit2Hex41, tokenHex41, amount, spenderHex41, nonce, deadline }) {
  const units = BigInt(amount);
  if (units <= 0n || units > MAX_UINT256) throw Error('Amount must be greater than zero');
  const n = BigInt(nonce);
  if (n < 0n || n > MAX_UINT256) throw Error('Nonce is out of range');
  if (!Number.isSafeInteger(deadline) || deadline <= 0) throw Error('Deadline must be unix seconds');
  return {
    domain: { name: 'Permit2', chainId, verifyingContract: hex41ToEvm(requireHex41(permit2Hex41, 'Permit2')) },
    types: { PermitTransferFrom: PERMIT_TRANSFER_TYPES.PermitTransferFrom, TokenPermissions: PERMIT_TRANSFER_TYPES.TokenPermissions },
    message: {
      permitted: { token: hex41ToEvm(requireHex41(tokenHex41, 'Token')), amount: units },
      spender: hex41ToEvm(requireHex41(spenderHex41, 'Node')),
      nonce: n,
      deadline: BigInt(deadline),
    },
  };
}

/**
 * The same typed data with TRON (base58) addresses, as TronLink / tronweb TIP-712 show and hash it.
 * `toBase58(hex41)` comes from the caller (tronweb in the browser, tron-address in Node).
 */
export function tronTypedData(typed, toBase58) {
  const t = (evm) => toBase58('41' + strip0x(evm));
  const m = typed.message;
  return {
    domain: { ...typed.domain, verifyingContract: t(typed.domain.verifyingContract) },
    types: typed.types,
    message: {
      permitted: { token: t(m.permitted.token), amount: m.permitted.amount.toString() },
      spender: t(m.spender),
      nonce: m.nonce.toString(),
      deadline: m.deadline.toString(),
    },
  };
}

/** True when the signature over `typed` recovers to `signerHex41`. */
export function permitSignedBy(ethers, typed, signature, signerHex41) {
  try {
    const recovered = ethers.verifyTypedData(typed.domain, typed.types, typed.message, signature);
    return strip0x(recovered) === strip0x(hex41ToEvm(requireHex41(signerHex41, 'Signer')));
  } catch {
    return false;
  }
}

/** Permit2 unordered nonces: bit `nonce & 255` of word `nonce >> 8` in `nonceBitmap(owner, word)`. */
export const nonceWord = (nonce) => BigInt(nonce) >> 8n;
export const nonceUnused = (bitmap, nonce) => ((BigInt(bitmap) >> (BigInt(nonce) & 255n)) & 1n) === 0n;

/** Nonce from 32 random bytes (Uint8Array). */
export function nonceFromBytes(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length !== 32) throw Error('Expected 32 random bytes');
  return BigInt('0x' + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join(''));
}

/** `node.syncWithPermit(from, permit, details{to: ops, requestedAmount = amount}, signature)` calldata. */
export function syncWithPermitCalldata(ethers, { abis, typed, fromHex41, opsHex41, signature }) {
  const node = new ethers.Interface(abis.SyncEngineV2);
  const { permitted, nonce, deadline } = typed.message;
  return node.encodeFunctionData('syncWithPermit', [
    hex41ToEvm(requireHex41(fromHex41, 'From')),
    { permitted: { token: permitted.token, amount: permitted.amount }, nonce, deadline },
    { to: hex41ToEvm(requireHex41(opsHex41, 'ops')), requestedAmount: permitted.amount },
    signature,
  ]);
}

/**
 * Problems with the user's unsigned TriggerSmartContract (owner permission, from the user, to `target`,
 * exact calldata, no TRX / TRC-10, about to be signed and sent). Any problem means: do not sign.
 */
export function checkUserCallTx(ethers, tx, { ownerHex41, targetHex41, data, feeLimit, nowMs, windowMs = USER_CALL_MAX_WINDOW_MS }) {
  const problems = [];
  const c = tx?.raw_data?.contract;
  if (!Array.isArray(c) || c.length !== 1 || c[0]?.type !== 'TriggerSmartContract') return ['not a single TriggerSmartContract transaction'];
  const v = c[0].parameter?.value ?? {};
  const owner = strip0x(ownerHex41);
  const target = strip0x(targetHex41);
  const calldata = strip0x(data);
  if ((c[0].Permission_id ?? 0) !== 0) problems.push(`Permission_id is ${c[0].Permission_id}, expected the owner permission`);
  if (strip0x(v.owner_address) !== owner) problems.push('owner_address is not the connected wallet');
  if (strip0x(v.contract_address) !== target) problems.push('contract_address is not the expected contract');
  if (strip0x(v.data) !== calldata) problems.push('calldata differs from the locally encoded call');
  if (v.call_value !== undefined && Number(v.call_value) !== 0) problems.push('call sends TRX');
  if (v.call_token_value !== undefined || v.token_id !== undefined) problems.push('call sends TRC-10');
  if (Number(tx.raw_data.fee_limit) !== feeLimit) problems.push('fee_limit differs');
  if (Array.isArray(tx.signature) ? tx.signature.length > 0 : tx.signature !== undefined) problems.push('transaction is already signed');
  const envelope = [];
  const rawHex = checkEnvelope(ethers, tx, { nowMs, windowMs, problems: envelope });
  // checkEnvelope wants a co-signing window; one wallet signs and sends at once, so only a short life is required.
  const remaining = Number(tx.raw_data.expiration) - nowMs;
  problems.push(...envelope.filter((p) => !p.startsWith('transaction expired or about to expire')));
  if (!(remaining > USER_CALL_MIN_REMAINING_MS)) problems.push('transaction expired or about to expire; build it again');
  if (!rawHex.includes(calldata) || !rawHex.includes(owner) || !rawHex.includes(target)) problems.push('raw_data_hex does not carry the checked call');
  return problems;
}

/**
 * TronLink lets the user edit an approve amount while signing, which re-encodes the transaction. When the
 * signed transaction is the checked `approve` with only the amount changed, returns both amounts; else null.
 */
export function walletEditedApprove(ethers, checkedTx, signedTx) {
  const one = (tx) => {
    const c = tx?.raw_data?.contract;
    if (!Array.isArray(c) || c.length !== 1 || c[0]?.type !== 'TriggerSmartContract') return null;
    const v = c[0].parameter?.value ?? {};
    try {
      const d = new ethers.Interface(TRC20_ABI).parseTransaction({ data: '0x' + strip0x(v.data) });
      if (d?.name !== 'approve') return null;
      return { owner: strip0x(v.owner_address), contract: strip0x(v.contract_address), spender: strip0x(d.args[0]), amount: BigInt(d.args[1]) };
    } catch {
      return null;
    }
  };
  const a = one(checkedTx);
  const b = one(signedTx);
  if (!a || !b || a.owner !== b.owner || a.contract !== b.contract || a.spender !== b.spender || a.amount === b.amount) return null;
  return { checkedAmount: a.amount, signedAmount: b.amount };
}

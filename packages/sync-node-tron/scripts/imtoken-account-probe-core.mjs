// Pure helpers for the imToken SyncAccount probe page and its node tests. Callers pass ethers in so the
// browser can use the vendored UMD build. Every typed-data probe below is unusable on chain: the Execute
// probe carries nonce = max uint256 (InvalidNonce) and deadline = 1 (SignatureExpired); the message probe
// signs a fixed hash of a probe string that no protocol digest can equal.
import { NILE, chainIdFromGenesisBlockId, hex41ToEvm } from './gov-core.mjs';

export { NILE, chainIdFromGenesisBlockId };

export const PROBE_TEXT = 'SyncAccount imToken probe: this signature authorizes nothing';
export const PROBE_TARGET_HEX41 = '41000000000000000000000000000000000000dead';
export const PROBE_TARGET_BASE58 = 'T9yD14Nj9j7xAB4dbGeiX9h8upfCg3PBbY';
export const PROBE_NONCE = (2n ** 256n - 1n).toString();
export const PROBE_DEADLINE = '1';
export const TRON_MESSAGE_PREFIX = '\x19TRON Signed Message:\n32';

const EXECUTE_TYPES = {
  Execute: [
    { name: 'calls', type: 'Call[]' },
    { name: 'checks', type: 'Check[]' },
    { name: 'nonce', type: 'uint256' },
    { name: 'deadline', type: 'uint256' },
  ],
  Call: [
    { name: 'target', type: 'address' },
    { name: 'value', type: 'uint256' },
    { name: 'data', type: 'bytes' },
  ],
  Check: [
    { name: 'target', type: 'address' },
    { name: 'data', type: 'bytes' },
    { name: 'resultHash', type: 'bytes32' },
  ],
};
const MESSAGE_TYPES = { SyncAccountMessage: [{ name: 'hash', type: 'bytes32' }] };

const HEX41 = /^41[0-9a-f]{40}$/;
const FORMATS = ['base58', 'hex'];

function requireHex41(hex41) {
  const h = String(hex41 ?? '').replace(/^0x/i, '').toLowerCase();
  if (!HEX41.test(h)) throw Error('not a TRON hex41 address');
  return h;
}

function requireFormat(format) {
  if (!FORMATS.includes(format)) throw Error('Unknown address format');
  return format;
}

export function hex41ToBase58(ethers, hex41) {
  const bytes = ethers.getBytes('0x' + requireHex41(hex41));
  const checksum = ethers.getBytes(ethers.sha256(ethers.sha256(bytes))).slice(0, 4);
  return ethers.encodeBase58(ethers.concat([bytes, checksum]));
}

/** Base58Check TRON address to hex41; null when the checksum, length or prefix is wrong. */
export function base58ToHex41(ethers, base58) {
  if (typeof base58 !== 'string' || !/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(base58)) return null;
  let hex;
  try {
    hex = ethers.toBeHex(ethers.decodeBase58(base58), 25).slice(2);
  } catch {
    return null;
  }
  const payload = hex.slice(0, 42);
  const checksum = ethers.sha256(ethers.sha256('0x' + payload)).slice(2, 10);
  if (!HEX41.test(payload) || checksum !== hex.slice(42)) return null;
  return payload;
}

export function probeHash(ethers) {
  return ethers.keccak256(ethers.toUtf8Bytes(PROBE_TEXT));
}

/** Same domain SyncAccount uses on chain: chainId masked to the low 32 bits, name/version fixed. */
function domain(ethers, { chainId, accountHex41 }, format) {
  const hex41 = requireHex41(accountHex41);
  return {
    name: 'SyncAccount',
    version: '1',
    chainId: Number(BigInt(chainId) & 0xffffffffn),
    verifyingContract: format === 'base58' ? hex41ToBase58(ethers, hex41) : hex41ToEvm(hex41),
  };
}

export function probeMessageTypedData(ethers, ctx, format = 'base58') {
  requireFormat(format);
  return { domain: domain(ethers, ctx, format), types: { ...MESSAGE_TYPES }, message: { hash: probeHash(ethers) } };
}

export function probeExecuteTypedData(ethers, ctx, format = 'base58') {
  requireFormat(format);
  const b58 = format === 'base58';
  return {
    domain: domain(ethers, ctx, format),
    types: { Execute: [...EXECUTE_TYPES.Execute], Call: [...EXECUTE_TYPES.Call], Check: [...EXECUTE_TYPES.Check] },
    message: {
      calls: [{ target: b58 ? PROBE_TARGET_BASE58 : hex41ToEvm(PROBE_TARGET_HEX41), value: '0', data: '0x' }],
      checks: [],
      nonce: PROBE_NONCE,
      deadline: PROBE_DEADLINE,
    },
  };
}

/** Refuses an Execute probe that could pass `executeWithSignatures` (nonce and deadline both block it). */
export function assertExecuteProbeUnusable(typed, nowSeconds) {
  const m = typed?.message;
  if (!m || !Array.isArray(m.calls)) throw Error('Malformed probe');
  if (m.nonce !== PROBE_NONCE) throw Error('Probe nonce must be max uint256');
  if (BigInt(m.deadline) >= BigInt(nowSeconds)) throw Error('Probe deadline must be in the past');
  if (m.calls.some((c) => c.value !== '0')) throw Error('Probe calls must not move TRX');
  return true;
}

/** Digests the contract checks, always hashed with EVM-form addresses whatever the wallet displayed. */
export function probeDigests(ethers, ctx) {
  const msg = probeMessageTypedData(ethers, ctx, 'hex');
  const exe = probeExecuteTypedData(ethers, ctx, 'hex');
  const messageDigest = ethers.TypedDataEncoder.hash(msg.domain, msg.types, msg.message);
  return {
    domainSeparator: ethers.TypedDataEncoder.hashDomain(msg.domain),
    messageDigest,
    executeDigest: ethers.TypedDataEncoder.hash(exe.domain, exe.types, exe.message),
    tronMessageDigest: ethers.keccak256(ethers.concat([ethers.toUtf8Bytes(TRON_MESSAGE_PREFIX), messageDigest])),
  };
}

const PROBES = Object.freeze({
  'typed-message': { digest: 'messageDigest', scheme: 'K1_TYPED' },
  'typed-execute': { digest: 'executeDigest', scheme: 'K1_TYPED' },
  'tron-message': { digest: 'tronMessageDigest', scheme: 'K1_TRON_MESSAGE' },
});

/** Recovers the signer for one probe kind; `matchesOwner` means SyncAccount would accept it for that scheme. */
export function verifyProbeSignature(ethers, { kind, signature, ownerHex41, ctx }) {
  const probe = PROBES[kind];
  if (!probe) throw Error('Unknown probe kind');
  const digest = probeDigests(ethers, ctx)[probe.digest];
  let recovered = null;
  try {
    recovered = ethers.recoverAddress(digest, signature).toLowerCase();
  } catch {
    recovered = null;
  }
  let owner = null;
  try {
    owner = hex41ToEvm(requireHex41(ownerHex41));
  } catch {
    owner = null;
  }
  return { scheme: probe.scheme, digest, recovered, matchesOwner: recovered !== null && owner !== null && recovered === owner };
}

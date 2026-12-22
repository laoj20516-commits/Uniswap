// Pure helpers shared by the imToken probe page and its node tests. `ethers` is passed in so the
// browser can use the vendored UMD build while tests import the npm package.
export const MAINNET = Object.freeze({
  chainId: 728126428,
  permit2Base58: 'TTJxU3P8rHycAyFY4kVtGNfmnMH4ezcuM9',
  permit2: '0xbe365314f2e77fd1257d60c346bb32dbda369403',
  usdtBase58: 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t',
  usdt: '0xa614f803b6fd780986a42c78ec9c7f77e6ded13c',
  domainSeparator: '0x14564e8c2e3290aa3b797863206f2ec2fc430355f335dfa38a1b500c9e14d789',
});
export const NILE_CHAIN_ID = 3448148188;

// Every field below independently makes Permit2.permit revert, so the signature has no on-chain effect:
// sigDeadline is in 1970 (SignatureExpired), nonce is max uint48 (InvalidNonce), amount is zero,
// and the spender is the dead address.
export const PROBE_SPENDER = '0x000000000000000000000000000000000000dead';
export const PROBE_SPENDER_BASE58 = 'T9yD14Nj9j7xAB4dbGeiX9h8upfCg3PBbY';
export const PROBE_NONCE = '281474976710655';
export const PROBE_SIG_DEADLINE = '1';

export const PERMIT_SINGLE_TYPES = Object.freeze({
  PermitDetails: [
    { name: 'token', type: 'address' },
    { name: 'amount', type: 'uint160' },
    { name: 'expiration', type: 'uint48' },
    { name: 'nonce', type: 'uint48' },
  ],
  PermitSingle: [
    { name: 'details', type: 'PermitDetails' },
    { name: 'spender', type: 'address' },
    { name: 'sigDeadline', type: 'uint256' },
  ],
});

const HEX32 = /^[0-9a-fA-F]{64}$/;
const TRON_HEX = /^41[0-9a-fA-F]{40}$/;

/** TRON chain id is the low 4 bytes of the genesis block id. Returns null for malformed input. */
export function chainIdFromGenesisBlockId(blockId) {
  if (typeof blockId !== 'string' || !HEX32.test(blockId)) return null;
  return parseInt(blockId.slice(-8), 16);
}

/** `41`-prefixed TRON hex address to 20-byte EVM form. Returns null for malformed input. */
export function tronHexToEvm(hex) {
  if (typeof hex !== 'string' || !TRON_HEX.test(hex)) return null;
  return '0x' + hex.slice(2).toLowerCase();
}

/** Typed data the client sends (`hex`), or the same struct with base58 addresses for diagnosis. */
export function buildProbeTypedData(addressFormat = 'hex') {
  if (addressFormat !== 'hex' && addressFormat !== 'base58') throw Error('Unknown address format');
  const b58 = addressFormat === 'base58';
  return {
    domain: { name: 'Permit2', chainId: MAINNET.chainId, verifyingContract: b58 ? MAINNET.permit2Base58 : MAINNET.permit2 },
    types: { PermitDetails: [...PERMIT_SINGLE_TYPES.PermitDetails], PermitSingle: [...PERMIT_SINGLE_TYPES.PermitSingle] },
    message: {
      details: { token: b58 ? MAINNET.usdtBase58 : MAINNET.usdt, amount: '0', expiration: '0', nonce: PROBE_NONCE },
      spender: b58 ? PROBE_SPENDER_BASE58 : PROBE_SPENDER,
      sigDeadline: PROBE_SIG_DEADLINE,
    },
  };
}

/** Refuses anything that could be a usable Permit2 authorization. */
export function assertProbeIsUnusable(typedData, nowSeconds) {
  const m = typedData?.message;
  if (!m?.details) throw Error('Malformed probe');
  if (m.details.amount !== '0') throw Error('Probe amount must be zero');
  if (m.details.nonce !== PROBE_NONCE) throw Error('Probe nonce must be max uint48');
  if (BigInt(m.sigDeadline) >= BigInt(nowSeconds)) throw Error('Probe sigDeadline must be in the past');
  if (m.spender !== PROBE_SPENDER && m.spender !== PROBE_SPENDER_BASE58) throw Error('Probe spender must be the dead address');
  return true;
}

/** The digest Permit2 on TRON verifies, independent of how the wallet formatted addresses. */
export function probeDigest(ethers) {
  const { domain, types, message } = buildProbeTypedData('hex');
  return {
    domainSeparator: ethers.TypedDataEncoder.hashDomain(domain),
    digest: ethers.TypedDataEncoder.hash(domain, types, message),
  };
}

export function verifyProbeSignature(ethers, signature, ownerEvm) {
  const { domainSeparator, digest } = probeDigest(ethers);
  let recovered = null;
  try {
    recovered = ethers.recoverAddress(digest, signature).toLowerCase();
  } catch {
    recovered = null;
  }
  return {
    domainSeparator,
    domainSeparatorMatchesMainnet: domainSeparator === MAINNET.domainSeparator,
    digest,
    recovered,
    matchesOwner: recovered !== null && typeof ownerEvm === 'string' && recovered === ownerEvm.toLowerCase(),
  };
}

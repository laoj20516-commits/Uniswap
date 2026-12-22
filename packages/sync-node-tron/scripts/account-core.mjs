// Pure SyncAccount helpers shared by Node tests and (later) the signer page. Callers pass ethers in;
// no network access. TIP-712 mirrors OpenZeppelin TRON TIP712Upgradeable: chainId is masked to
// `block.chainid & 0xffffffff`, name "SyncAccount", version "1".
import { hex41ToEvm } from './gov-core.mjs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { TVM_CREATE2_PREFIX, normalizeTronAddress, create2Address } = require('./tron-address.cjs');

export const ACCOUNT_NAME = 'SyncAccount';
export const ACCOUNT_VERSION = '1';

export const EXECUTE_TYPES = Object.freeze({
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
});

export const MESSAGE_TYPES = Object.freeze({
  SyncAccountMessage: [{ name: 'hash', type: 'bytes32' }],
});

const HEX41 = /^41[0-9a-f]{40}$/;
const strip0x = (hex) => String(hex ?? '').replace(/^0x/i, '').toLowerCase();
const requireHex41 = (hex41, label) => {
  const h = strip0x(hex41);
  if (!HEX41.test(h)) throw Error(`${label} is not a TRON hex41 address`);
  return h;
};

/** TIP-712 chain id: same mask TIP712Upgradeable applies on chain (`block.chainid & 0xffffffff`). */
export function tip712ChainId(chainId) {
  const id = typeof chainId === 'bigint' ? chainId : BigInt(chainId);
  if (id < 0n) throw Error('chainId must be a non-negative integer');
  // JS `&` is signed int32; keep the low 32 bits as an unsigned Number for ethers domains.
  return Number(id & 0xffffffffn);
}

export function accountDomain({ chainId, accountHex41 }) {
  return {
    name: ACCOUNT_NAME,
    version: ACCOUNT_VERSION,
    chainId: tip712ChainId(chainId),
    verifyingContract: hex41ToEvm(requireHex41(accountHex41, 'Account')),
  };
}

export function accountDomainSeparator(ethers, { chainId, accountHex41 }) {
  return ethers.TypedDataEncoder.hashDomain(accountDomain({ chainId, accountHex41 }));
}

/**
 * Typed data for SyncAccount.executeWithSignatures. Addresses in the message are EVM form for hashing;
 * use {tronExecuteTypedData} when showing / signing in TronLink.
 */
export function executeTypedData({ chainId, accountHex41, calls, checks, nonce, deadline }) {
  if (!Array.isArray(calls) || calls.length === 0) throw Error('calls must be a non-empty array');
  if (!Array.isArray(checks)) throw Error('checks must be an array');
  if (!Number.isSafeInteger(deadline) || deadline <= 0) throw Error('deadline must be unix seconds');
  const n = BigInt(nonce);
  if (n < 0n) throw Error('nonce out of range');
  return {
    domain: accountDomain({ chainId, accountHex41 }),
    types: { Execute: EXECUTE_TYPES.Execute, Call: EXECUTE_TYPES.Call, Check: EXECUTE_TYPES.Check },
    message: {
      calls: calls.map((c) => ({
        target: hex41ToEvm(requireHex41(c.targetHex41 ?? c.target, 'call.target')),
        value: BigInt(c.value ?? 0),
        data: c.data,
      })),
      checks: checks.map((k) => ({
        target: hex41ToEvm(requireHex41(k.targetHex41 ?? k.target, 'check.target')),
        data: k.data,
        resultHash: k.resultHash,
      })),
      nonce: n,
      deadline: BigInt(deadline),
    },
  };
}

export function hashExecute(ethers, params) {
  const t = executeTypedData(params);
  return ethers.TypedDataEncoder.hash(t.domain, t.types, t.message);
}

export function messageTypedData({ chainId, accountHex41, hash }) {
  return {
    domain: accountDomain({ chainId, accountHex41 }),
    types: { SyncAccountMessage: MESSAGE_TYPES.SyncAccountMessage },
    message: { hash },
  };
}

export function hashMessage(ethers, params) {
  const t = messageTypedData(params);
  return ethers.TypedDataEncoder.hash(t.domain, t.types, t.message);
}

/** TRON personal-message digest of a 32-byte TIP-712 digest (`SCHEME_K1_TRON_MESSAGE`). */
export function tronSignedMessageDigest(ethers, digest) {
  return ethers.keccak256(ethers.concat([ethers.toUtf8Bytes('\x19TRON Signed Message:\n32'), digest]));
}

/**
 * Same Execute typed data with Base58 addresses for TronLink `_signTypedData`.
 * `toBase58(hex41)` is supplied by the caller.
 */
export function tronExecuteTypedData(typed, toBase58) {
  const t = (evm) => toBase58('41' + strip0x(evm));
  return {
    domain: { ...typed.domain, verifyingContract: t(typed.domain.verifyingContract) },
    types: typed.types,
    message: {
      calls: typed.message.calls.map((c) => ({ target: t(c.target), value: c.value.toString(), data: c.data })),
      checks: typed.message.checks.map((k) => ({ target: t(k.target), data: k.data, resultHash: k.resultHash })),
      nonce: typed.message.nonce.toString(),
      deadline: typed.message.deadline.toString(),
    },
  };
}

export const MAX_SIGNERS = 16;
export const MAX_WEBAUTHN_ORIGINS = 4;
export const MAX_WEBAUTHN_ORIGIN_LENGTH = 256;

const SIGNER_TUPLE = '(uint8,address,bytes32,bytes32,uint64)[]';
const POLICY_TUPLE = '(bytes32,bytes32,bytes32[])[]';
const DNS_NAME = /^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)*[a-z0-9]([a-z0-9-]*[a-z0-9])?$/;
const WEB_ORIGIN = /^(https|http):\/\/([^/:?#]+)(?::([0-9]+))?$/;
const ANDROID_ORIGIN = /^android:apk-key-hash:[A-Za-z0-9_-]{43}$/;

/**
 * Why `origin` cannot go into a SyncAccount WebAuthn policy, or null. Accepted forms are what browsers put in
 * clientDataJSON byte for byte: a serialized web origin (lower-case host, no default port, no path), http only
 * for localhost / 127.0.0.1, or an Android `android:apk-key-hash:<base64url sha256>` origin. When `rpId` is given,
 * a web origin's host must be the rpId or a subdomain of it, as browsers require.
 */
export function webAuthnOriginProblem(origin, { rpId } = {}) {
  if (typeof origin !== 'string' || origin.length === 0) return 'origin must be a non-empty string';
  if (Buffer.byteLength(origin, 'utf8') > MAX_WEBAUTHN_ORIGIN_LENGTH) return `origin longer than ${MAX_WEBAUTHN_ORIGIN_LENGTH} bytes`;
  if (!/^[\x20-\x7e]+$/.test(origin) || /["\\]/.test(origin)) return 'origin must be printable ASCII without " or \\';
  if (ANDROID_ORIGIN.test(origin)) return null;
  const m = WEB_ORIGIN.exec(origin);
  if (!m) return 'origin is not scheme://host[:port] or android:apk-key-hash:<43 chars>';
  const [, scheme, host, port] = m;
  if (!DNS_NAME.test(host) && host !== '127.0.0.1') return 'origin host must be a lower-case DNS name (punycode for IDN)';
  if (scheme === 'http' && host !== 'localhost' && host !== '127.0.0.1') return 'http origins are only allowed for localhost';
  if (port !== undefined) {
    const n = Number(port);
    if (!/^[1-9][0-9]{0,4}$/.test(port) || n > 65535) return 'origin port out of range';
    if ((scheme === 'https' && n === 443) || (scheme === 'http' && n === 80)) return 'origin carries its default port; browsers omit it';
  }
  if (rpId !== undefined && host !== rpId && !host.endsWith('.' + rpId)) return `origin host ${host} is not ${rpId} or a subdomain of it`;
  return null;
}

export function webAuthnOriginHash(ethers, origin) {
  const problem = webAuthnOriginProblem(origin);
  if (problem) throw Error(problem);
  return ethers.keccak256(ethers.toUtf8Bytes(origin));
}

export function webAuthnRpIdHash(ethers, rpId) {
  if (typeof rpId !== 'string' || !DNS_NAME.test(rpId)) throw Error('rpId must be a lower-case DNS name');
  return ethers.sha256(ethers.toUtf8Bytes(rpId));
}

/** `SyncAccount.WebAuthnPolicyInit` for one P256 signer from readable rpId / origins (validated). */
export function webAuthnPolicyInit(ethers, { signerId, rpId, origins }) {
  if (!Array.isArray(origins) || origins.length === 0 || origins.length > MAX_WEBAUTHN_ORIGINS) {
    throw Error(`a policy needs 1..${MAX_WEBAUTHN_ORIGINS} origins`);
  }
  for (const origin of origins) {
    const problem = webAuthnOriginProblem(origin, { rpId });
    if (problem) throw Error(`${origin}: ${problem}`);
  }
  if (new Set(origins).size !== origins.length) throw Error('duplicate origin');
  return { signerId, rpIdHash: webAuthnRpIdHash(ethers, rpId), originHashes: origins.map((o) => webAuthnOriginHash(ethers, o)) };
}

/** Same checks as SyncAccount._setWebAuthnPolicies, so a bad policy fails before anything is signed or sent. */
export function validateWebAuthnPolicies(ethers, { signers, webAuthnPolicies }) {
  if (!Array.isArray(webAuthnPolicies)) throw Error('webAuthnPolicies must be an array');
  if (webAuthnPolicies.length > MAX_SIGNERS) throw Error(`at most ${MAX_SIGNERS} policies`);
  const p256Ids = new Set(
    signers.filter((s) => Number(s[0]) === SIGNER_KIND_P256).map((s) => p256SignerIdOf(ethers, { qx: s[2], qy: s[3] })),
  );
  const emptyHash = ethers.keccak256('0x');
  const seen = new Set();
  webAuthnPolicies.forEach((p, i) => {
    const fail = (why) => {
      throw Error(`policy ${i}: ${why}`);
    };
    if (!p256Ids.has(p.signerId)) fail('signerId is not a P256 signer of this account');
    if (seen.has(p.signerId)) fail('signer appears twice');
    seen.add(p.signerId);
    if (!/^0x[0-9a-f]{64}$/.test(p.rpIdHash) || BigInt(p.rpIdHash) === 0n) fail('rpIdHash must be non-zero bytes32');
    const hashes = p.originHashes;
    if (!Array.isArray(hashes) || hashes.length === 0 || hashes.length > MAX_WEBAUTHN_ORIGINS) fail(`needs 1..${MAX_WEBAUTHN_ORIGINS} origin hashes`);
    if (hashes.some((h) => !/^0x[0-9a-f]{64}$/.test(h) || BigInt(h) === 0n || h === emptyHash)) fail('origin hash is zero or keccak256("")');
    if (new Set(hashes).size !== hashes.length) fail('duplicate origin hash');
  });
}

/**
 * Proxy init calldata the factory embeds: `initialize(signers, threshold)` without policies, or
 * `initializeWithWebAuthn(signers, threshold, policies)` when `webAuthnPolicies` is an array (even empty).
 */
export function accountInitData(ethers, { signers, threshold, webAuthnPolicies }) {
  if (webAuthnPolicies === undefined) {
    return new ethers.Interface([`function initialize(${SIGNER_TUPLE},uint64)`]).encodeFunctionData('initialize', [signers, threshold]);
  }
  validateWebAuthnPolicies(ethers, { signers, webAuthnPolicies });
  return new ethers.Interface([`function initializeWithWebAuthn(${SIGNER_TUPLE},uint64,${POLICY_TUPLE})`]).encodeFunctionData(
    'initializeWithWebAuthn',
    [signers, threshold, encodePolicyTuples(webAuthnPolicies)],
  );
}

export const encodePolicyTuples = (policies) => policies.map((p) => [p.signerId, p.rpIdHash, p.originHashes]);

/**
 * Predicts the SyncAccount proxy address for a factory that embeds
 * `TRC1967Proxy.creationCode ++ abi.encode(impl, initData)` (see {accountInitData}). TIP-26 0x41 CREATE2 by
 * default; `create2Prefix: '0xff'` matches the EVM test factories.
 */
export function predictAccountAddress({
  factoryHex41,
  implementationHex41,
  signers,
  threshold,
  webAuthnPolicies,
  salt,
  proxyBytecode,
  create2Prefix = TVM_CREATE2_PREFIX,
  ethers,
}) {
  if (typeof salt !== 'string' || !/^0x[0-9a-fA-F]{64}$/.test(salt)) throw Error('salt must be bytes32 hex');
  if (!proxyBytecode || typeof proxyBytecode !== 'string') throw Error('proxyBytecode required');
  const coder = ethers.AbiCoder.defaultAbiCoder();
  const initData = accountInitData(ethers, { signers, threshold, webAuthnPolicies });
  const initCode = ethers.concat([
    proxyBytecode.startsWith('0x') ? proxyBytecode : '0x' + proxyBytecode,
    coder.encode(['address', 'bytes'], [hex41ToEvm(requireHex41(implementationHex41, 'implementation')), initData]),
  ]);
  return normalizeTronAddress(
    create2Address({
      prefix: create2Prefix,
      deployer: requireHex41(factoryHex41, 'factory'),
      salt,
      initCode,
    }),
  );
}

/**
 * WebAuthn L3 clientDataJSON (`{"type":"webauthn.get","challenge":…,"origin":…,"crossOrigin":false}`) for a
 * SyncAccount digest challenge. The assertion still needs authenticatorData / signature from the authenticator.
 */
export function webAuthnClientDataJSON(ethers, { digest, origin = 'https://localhost' }) {
  const problem = webAuthnOriginProblem(origin);
  if (problem) throw Error(problem);
  const challenge = Buffer.from(strip0x(digest), 'hex').toString('base64url');
  return `{"type":"webauthn.get","challenge":"${challenge}","origin":"${origin}","crossOrigin":false}`;
}

export const SCHEME_K1_TYPED = 1;
export const SCHEME_K1_TRON_MESSAGE = 2;
export const SCHEME_P256 = 3;
export const SCHEME_WEBAUTHN = 4;
export const SIGNER_KIND_K1 = 1;
export const SIGNER_KIND_P256 = 2;

export const P256_N = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;
const P256_HALF_N = P256_N >> 1n;

/** SyncAccount and P256Native accept only low-s signatures (s ≤ n/2); authenticators return either half. */
export function p256LowS(s) {
  const v = BigInt(s);
  if (v <= 0n || v >= P256_N) throw Error('s out of range');
  return v > P256_HALF_N ? P256_N - v : v;
}

const bytes32 = (v) => '0x' + BigInt(v).toString(16).padStart(64, '0');

export function k1SignerIdOf(hex41) {
  return '0x' + '0'.repeat(24) + requireHex41(hex41, 'K1 signer').slice(2);
}

export function p256SignerIdOf(ethers, { qx, qy }) {
  return ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode(['bytes32', 'bytes32'], [qx, qy]));
}

/** SyncAccount requires strictly ascending signerIds. */
export function sortSignatures(signatures) {
  return [...signatures].sort((a, b) => (BigInt(a.signerId) < BigInt(b.signerId) ? -1 : BigInt(a.signerId) > BigInt(b.signerId) ? 1 : 0));
}

/** rpIdHash ‖ flags ‖ signCount (37 bytes, no attested credential / extensions), as in a WebAuthn assertion. */
export function webAuthnAuthenticatorData(ethers, { rpId, flags, signCount = 0 }) {
  if (!Number.isInteger(flags) || flags < 0 || flags > 0xff) throw Error('flags must be one byte');
  if (!Number.isInteger(signCount) || signCount < 0 || signCount > 0xffffffff) throw Error('signCount must be uint32');
  return ethers.concat([ethers.sha256(ethers.toUtf8Bytes(rpId)), ethers.toBeHex(flags, 1), ethers.toBeHex(signCount, 4)]);
}

/** What the authenticator signs (ECDSA-SHA256): authenticatorData ‖ sha256(clientDataJSON). */
export function webAuthnSignedBytes(ethers, { authenticatorData, clientDataJSON }) {
  return ethers.concat([authenticatorData, ethers.sha256(ethers.toUtf8Bytes(clientDataJSON))]);
}

/**
 * ABI-encodes OpenZeppelin `WebAuthn.WebAuthnAuth` (r, s, challengeIndex, typeIndex, authenticatorData, clientDataJSON).
 * The indices are UTF-8 byte offsets; v1.1 ignores them, the v1 implementation on Nile still reads them.
 */
export function encodeWebAuthnAuth(ethers, { r, s, authenticatorData, clientDataJSON }) {
  const bytes = Buffer.from(clientDataJSON, 'utf8');
  const typeIndex = bytes.indexOf('"type":"webauthn.get"');
  const challengeIndex = bytes.indexOf('"challenge":"');
  if (typeIndex < 0 || challengeIndex < 0) throw Error('clientDataJSON lacks type or challenge');
  return ethers.AbiCoder.defaultAbiCoder().encode(
    ['tuple(bytes32,bytes32,uint256,uint256,bytes,string)'],
    [[bytes32(r), bytes32(s), challengeIndex, typeIndex, authenticatorData, clientDataJSON]],
  );
}

/** ABI-encodes SyncAccount.Signature[] for executeWithSignatures / isValidSignature. */
export function encodeSignatures(ethers, signatures) {
  return ethers.AbiCoder.defaultAbiCoder().encode(
    ['tuple(uint8,bytes32,bytes)[]'],
    [signatures.map((s) => [s.scheme, s.signerId, s.data])],
  );
}

export const EXECUTED_EVENT_ABI = Object.freeze([
  'event Executed(bytes32 indexed callsHash, bytes32 indexed checksHash, uint256 nonce, address indexed submitter, uint256 weight)',
]);

/**
 * Checks a confirmed SyncAccount `Executed` log for the plan nonce (and optionally the submitter).
 * Prefer this over reading the live account.nonce when re-checking an older execution: later plans
 * advance the live nonce without invalidating prior successful txs. Returns null when it matches.
 */
export function executedEventProblem(ethers, info, { accountHex41, nonce, submitterHex41 }) {
  const account = requireHex41(accountHex41, 'SyncAccount').slice(2);
  const iface = new ethers.Interface(EXECUTED_EVENT_ABI);
  const topic0 = strip0x(iface.getEvent('Executed').topicHash);
  const logs = (Array.isArray(info?.log) ? info.log : []).filter(
    (l) => strip0x(l?.topics?.[0]) === topic0 && strip0x(l?.address).slice(-40) === account,
  );
  if (logs.length !== 1) return `expected exactly one Executed log from the account, found ${logs.length}`;
  let parsed;
  try {
    parsed = iface.parseLog({
      topics: logs[0].topics.map((t) => '0x' + strip0x(t)),
      data: '0x' + strip0x(logs[0].data),
    });
  } catch {
    return 'Executed log could not be decoded';
  }
  if (BigInt(parsed.args.nonce) !== BigInt(nonce)) {
    return `Executed.nonce ${parsed.args.nonce} is not the plan nonce ${nonce}`;
  }
  if (submitterHex41 !== undefined) {
    const want = requireHex41(submitterHex41, 'submitter').slice(2);
    if (strip0x(parsed.args.submitter).slice(-40) !== want) {
      return `Executed.submitter is not ${submitterHex41}`;
    }
  }
  return null;
}

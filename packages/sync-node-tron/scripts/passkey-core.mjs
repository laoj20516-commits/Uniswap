// Pure checks on what a browser passkey returns (navigator.credentials.create / get) before it is turned into a
// SyncAccount `WebAuthnAuth`. Inputs are 0x hex; callers pass ethers in; no network access.
import { P256_N } from './account-core.mjs';

/** DER prefix of a SubjectPublicKeyInfo for id-ecPublicKey / prime256v1 with an uncompressed point. */
const SPKI_P256_PREFIX = '3059301306072a8648ce3d020106082a8648ce3d03010703420004';
export const COSE_ES256 = -7;
export const FLAG_UP = 0x01;
export const FLAG_UV = 0x04;
export const FLAG_BE = 0x08;
export const FLAG_BS = 0x10;

const strip0x = (hex) => String(hex ?? '').replace(/^0x/i, '').toLowerCase();
const isHex = (hex) => /^([0-9a-f]{2})*$/.test(hex);

/** (qx, qy) of a P-256 public key from `AuthenticatorAttestationResponse.getPublicKey()` (SPKI DER). */
export function p256KeyFromSpki(spkiHex) {
  const h = strip0x(spkiHex);
  if (!isHex(h) || h.length !== 182 || !h.startsWith(SPKI_P256_PREFIX)) throw Error('not an uncompressed P-256 SubjectPublicKeyInfo');
  return { qx: '0x' + h.slice(54, 118), qy: '0x' + h.slice(118) };
}

/** (r, s) of an ECDSA-Sig-Value as an authenticator returns it: strict DER, minimal integers, 0 < r, s < n. */
export function p256SignatureFromDer(derHex) {
  const h = strip0x(derHex);
  if (!isHex(h)) throw Error('signature is not hex');
  const b = Buffer.from(h, 'hex');
  if (b.length < 8 || b[0] !== 0x30 || b[1] !== b.length - 2) throw Error('signature is not one DER SEQUENCE');
  let p = 2;
  const integer = () => {
    if (b[p] !== 0x02) throw Error('DER INTEGER expected');
    const len = b[p + 1];
    const start = p + 2;
    if (len < 1 || len > 33 || start + len > b.length) throw Error('DER INTEGER length out of range');
    if (b[start] & 0x80) throw Error('DER INTEGER is negative');
    if (len > 1 && b[start] === 0 && !(b[start + 1] & 0x80)) throw Error('DER INTEGER is not minimal');
    p = start + len;
    return BigInt('0x' + b.subarray(start, p).toString('hex'));
  };
  const r = integer();
  const s = integer();
  if (p !== b.length) throw Error('trailing bytes after the DER signature');
  if (r <= 0n || r >= P256_N || s <= 0n || s >= P256_N) throw Error('r or s out of range');
  return { r, s };
}

export const base64urlOfHex = (hex) => Buffer.from(strip0x(hex), 'hex').toString('base64url');

export const MAX_CLIENT_DATA_JSON_LENGTH = 2048;
const MAX_ORIGIN_LENGTH = 256;
const CROSS_ORIGIN_FALSE = Buffer.from(',"crossOrigin":false');
const QUOTE = 0x22;
const BACKSLASH = 0x5c;
const CLOSE = 0x7d;
const COMMA = 0x2c;

/**
 * Byte-for-byte copy of `P256Native.checkClientData` over the UTF-8 bytes of `clientDataJSON` (no JSON.parse):
 * authorization comes only from the prefix `{"type":"webauthn.get","challenge":"<b64url>","origin":"<origin>"`,
 * then `,"crossOrigin":false` followed by `,` or a final `}`, or a final `}` right after the origin. Later fields
 * take no part. Returns the problem (one string) or an empty list.
 */
export function clientDataJSONProblems(ethers, { clientDataJSON, challenge, originHashes }) {
  const data = Buffer.from(String(clientDataJSON ?? ''), 'utf8');
  if (data.length > MAX_CLIENT_DATA_JSON_LENGTH) return [`clientDataJSON longer than ${MAX_CLIENT_DATA_JSON_LENGTH} bytes`];
  const head = Buffer.from(`{"type":"webauthn.get","challenge":"${base64urlOfHex(challenge)}","origin":"`);
  if (data.length < head.length || !data.subarray(0, head.length).equals(head)) {
    return ['clientDataJSON does not start with {"type":"webauthn.get","challenge":"<digest>","origin":"'];
  }
  const start = head.length;
  const limit = Math.min(data.length, start + MAX_ORIGIN_LENGTH + 1);
  let end = start;
  while (end < limit && data[end] !== QUOTE) {
    const b = data[end];
    if (b < 0x20 || b > 0x7e || b === BACKSLASH) return ['origin contains an escape, control or non-ASCII byte'];
    end += 1;
  }
  if (end === start) return ['origin is empty'];
  if (end === limit) return [`origin is unterminated or longer than ${MAX_ORIGIN_LENGTH} bytes`];
  const origin = data.subarray(start, end);
  const allowed = new Set((originHashes ?? []).map((h) => String(h).toLowerCase()));
  if (!allowed.has(ethers.keccak256(origin))) return [`origin ${origin.toString('latin1')} is not allowed`];

  let next = end + 1;
  if (next === data.length - 1 && data[next] === CLOSE) return [];
  if (data.length < next + CROSS_ORIGIN_FALSE.length || !data.subarray(next, next + CROSS_ORIGIN_FALSE.length).equals(CROSS_ORIGIN_FALSE)) {
    return ['origin is not followed by ,"crossOrigin":false or a final }'];
  }
  next += CROSS_ORIGIN_FALSE.length;
  if (next < data.length && (data[next] === COMMA || (data[next] === CLOSE && next === data.length - 1))) return [];
  return ['crossOrigin:false is not followed by , or a final }'];
}

/**
 * Problems with an assertion for `challenge` (the 32-byte digest SyncAccount checks): clientDataJSON under the
 * on-chain prefix rule, rpIdHash, user presence + verification, backup flags. Allowed origins come as
 * `originHashes` (e.g. read from the account's policy) or readable `origins`. An empty list means the contract
 * would accept the clientDataJSON / authenticatorData pair for this digest.
 */
export function assertionProblems(ethers, { authenticatorData, clientDataJSON, challenge, origins, originHashes, rpId }) {
  const allowed = originHashes ?? (origins ?? []).map((o) => ethers.keccak256(ethers.toUtf8Bytes(o)));
  const problems = clientDataJSONProblems(ethers, { clientDataJSON, challenge, originHashes: allowed });
  const auth = strip0x(authenticatorData);
  if (!isHex(auth) || auth.length < 74) return [...problems, 'authenticatorData shorter than 37 bytes'];
  if ('0x' + auth.slice(0, 64) !== ethers.sha256(ethers.toUtf8Bytes(rpId))) problems.push(`rpIdHash is not sha256("${rpId}")`);
  const flags = parseInt(auth.slice(64, 66), 16);
  if (!(flags & FLAG_UP)) problems.push('user presence (UP) flag not set');
  if (!(flags & FLAG_UV)) problems.push('user verification (UV) flag not set');
  if (flags & FLAG_BS && !(flags & FLAG_BE)) problems.push('backup state (BS) set without backup eligibility (BE)');
  return problems;
}

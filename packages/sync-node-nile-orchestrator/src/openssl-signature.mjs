import { createHash, createPublicKey, verify } from 'node:crypto';
import { utils } from 'tronweb';
import { address, check } from './policy.mjs';

// Independent of tronweb/ethers signature code: BigInt recovery proposes the key, OpenSSL ECDSA_SHA_256 decides validity.
// Unlike tronweb's ecRecover (ethers v6), high-s signatures are accepted, matching java-tron's checkWeight.
const P = 0xfffffffffffffffffffffffffffffffffffffffffffffffffffffffefffffc2fn;
export const SECP256K1_N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
const N = SECP256K1_N, HALF_N = N >> 1n;
const G = [0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798n, 0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8n];
const mod = (a, m) => ((a % m) + m) % m;
const pow = (b, e, m) => {let r = 1n; for (b = mod(b, m); e > 0n; e >>= 1n, b = b * b % m) if (e & 1n) r = r * b % m; return r;};
const inv = (a, m) => {
  let x = mod(a, m), y = m, u = 1n, v = 0n;
  while (x) {const q = y / x; [x, y, u, v] = [y - q * x, x, v - q * u, u];}
  check(y === 1n, 'Not invertible'); return mod(v, m);
};
const add = (a, b) => {
  if (!a) return b; if (!b) return a;
  let l;
  if (a[0] === b[0]) {
    if (mod(a[1] + b[1], P) === 0n) return null;
    l = 3n * a[0] * a[0] * inv(2n * a[1], P) % P;
  } else l = mod(b[1] - a[1], P) * inv(b[0] - a[0], P) % P;
  const x = mod(l * l - a[0] - b[0], P);
  return [x, mod(l * (a[0] - x) - a[1], P)];
};
const mul = (k, point) => {let r = null; for (let q = point; k > 0n; k >>= 1n, q = add(q, q)) if (k & 1n) r = add(r, q); return r;};
const hex32 = n => n.toString(16).padStart(64, '0');

export function parseTronSignature(signature) {
  check(typeof signature === 'string' && /^[0-9a-fA-F]{130}$/.test(signature), 'Signature must be 65 bytes of hex');
  const h = signature.toLowerCase(), r = BigInt('0x' + h.slice(0, 64)), s = BigInt('0x' + h.slice(64, 128)), v = parseInt(h.slice(128), 16);
  check(v === 27 || v === 28, 'Recovery id must be 27 or 28');
  check(r > 0n && r < N && s > 0n && s < N, 'Signature r/s out of range');
  return {r, s, v, highS:s > HALF_N};
}

export function derFromRs(r, s) {
  const integer = n => {let b = Buffer.from(hex32(n), 'hex'); while (b.length > 1 && b[0] === 0 && !(b[1] & 0x80)) b = b.subarray(1); if (b[0] & 0x80) b = Buffer.concat([Buffer.from([0]), b]); return Buffer.concat([Buffer.from([2, b.length]), b]);};
  const body = Buffer.concat([integer(r), integer(s)]);
  return Buffer.concat([Buffer.from([0x30, body.length]), body]);
}

// Q = r⁻¹(sR − eG), with R.y parity from v (27 = even, 28 = odd); TRON never uses the r + n branch.
export function recoverSecp256k1PublicKey(digestHex, signature) {
  check(typeof digestHex === 'string' && /^[0-9a-fA-F]{64}$/.test(digestHex), 'Digest must be 32 bytes of hex');
  const {r, s, v} = typeof signature === 'string' ? parseTronSignature(signature) : signature;
  const alpha = (r * r * r + 7n) % P, beta = pow(alpha, (P + 1n) / 4n, P);
  check(beta * beta % P === alpha, 'r is not an x-coordinate on secp256k1');
  const R = [r, (beta & 1n) === BigInt(v - 27) ? beta : P - beta];
  const ri = inv(r, N), e = BigInt('0x' + digestHex) % N;
  const Q = add(mul(s * ri % N, R), mul(mod(-e * ri, N), G));
  check(Q, 'Recovered point at infinity');
  return Buffer.from('04' + hex32(Q[0]) + hex32(Q[1]), 'hex');
}

export function opensslVerifyTronSignature({rawDataHex, txID, signature}) {
  check(typeof rawDataHex === 'string' && /^([0-9a-fA-F]{2})+$/.test(rawDataHex), 'raw_data_hex required');
  const raw = Buffer.from(rawDataHex, 'hex'), digest = createHash('sha256').update(raw).digest('hex');
  check(txID === undefined || (typeof txID === 'string' && txID.toLowerCase() === digest), 'txID must be the SHA-256 of raw_data_hex');
  const sig = parseTronSignature(signature), point = recoverSecp256k1PublicKey(digest, sig);
  const key = createPublicKey({key:{kty:'EC', crv:'secp256k1', x:point.subarray(1, 33).toString('base64url'), y:point.subarray(33).toString('base64url')}, format:'jwk'});
  check(verify('sha256', raw, key, derFromRs(sig.r, sig.s)), 'OpenSSL rejected the signature');
  const canonicalV = sig.highS ? 55 - sig.v : sig.v;
  return {
    txID:digest, signer:address(Buffer.from(utils.crypto.computeAddress(point)).toString('hex')), publicKey:point.toString('hex'),
    highS:sig.highS, canonicalSignature:hex32(sig.r) + hex32(sig.highS ? N - sig.s : sig.s) + canonicalV.toString(16), opensslVerified:true,
  };
}

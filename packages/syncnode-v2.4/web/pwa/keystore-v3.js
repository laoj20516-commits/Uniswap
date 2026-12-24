/** TronLink V3 outer-shape checks aligned with iOS BackupStaging (no decrypt). No built-in Owner address. */

const BASE58_ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

function sha256Bytes(bytes) {
  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];
  const bitLen = bytes.length * 8;
  const padded = new Uint8Array(((bytes.length + 9 + 63) >> 6) << 6);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 4, bitLen >>> 0);
  let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
  let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
  const w = new Uint32Array(64);
  for (let offset = 0; offset < padded.length; offset += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^ ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^ (w[i - 15] >>> 3);
      const s1 = ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^ ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0;
      d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
  }
  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, h0); outView.setUint32(4, h1); outView.setUint32(8, h2); outView.setUint32(12, h3);
  outView.setUint32(16, h4); outView.setUint32(20, h5); outView.setUint32(24, h6); outView.setUint32(28, h7);
  return out;
}

/** Decode a TRON Base58Check address to lowercase `41` + 20-byte hex. Invalid input returns ''. */
export function tronBase58ToHex41(base58) {
  if (typeof base58 !== 'string' || !/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(base58)) return '';
  const bytes = [];
  for (const ch of base58) {
    let carry = BASE58_ALPHABET.indexOf(ch);
    if (carry < 0) return '';
    for (let i = 0; i < bytes.length; i++) {
      carry += bytes[i] * 58;
      bytes[i] = carry & 0xff;
      carry >>= 8;
    }
    while (carry > 0) {
      bytes.push(carry & 0xff);
      carry >>= 8;
    }
  }
  for (const ch of base58) {
    if (ch !== '1') break;
    bytes.push(0);
  }
  const raw = Uint8Array.from(bytes.reverse());
  if (raw.length !== 25 || raw[0] !== 0x41) return '';
  const payload = raw.subarray(0, 21);
  const checksum = sha256Bytes(sha256Bytes(payload)).subarray(0, 4);
  if (checksum.some((b, i) => b !== raw[21 + i])) return '';
  return [...payload].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function hexMatches(declaredLower, hex41) {
  if (!hex41) return false;
  if (declaredLower === hex41) return true;
  return hex41.startsWith('41') && declaredLower === hex41.slice(2);
}

export function matchesExpectedOwner(address, expected) {
  if (typeof address !== 'string' || !expected) return false;
  const raw = address.trim();
  if (!raw) return false;
  const lower = raw.toLowerCase();
  const base58 = typeof expected.base58 === 'string' ? expected.base58 : '';
  const hex41 = (typeof expected.hex41 === 'string' && expected.hex41
    ? expected.hex41
    : tronBase58ToHex41(base58)).toLowerCase();
  if (hexMatches(lower, hex41)) return true;
  return Boolean(base58) && raw === base58;
}

function isHex(value, length) {
  return value.length === length && /^[0-9a-fA-F]+$/.test(value);
}

function isHexBytes(value, minBytes, maxBytes) {
  return value.length % 2 === 0
    && value.length >= minBytes * 2
    && value.length <= maxBytes * 2
    && /^[0-9a-fA-F]+$/.test(value);
}

export function validateV3(text) {
  let json;
  try { json = JSON.parse(text); } catch { throw Error('不是 TronLink V3 Keystore'); }
  if (!json || typeof json !== 'object' || json.version !== 3) throw Error('不是 TronLink V3 Keystore');
  for (const field of ['privateKey', 'privateKeyHex', 'mnemonic', 'mnemonicPhrase', 'password', 'seed']) {
    if (json[field] != null) throw Error('Keystore 含明文秘密字段');
  }
  const cryptoObj = json.crypto || json.Crypto;
  if (!cryptoObj || cryptoObj.cipher !== 'aes-128-ctr') throw Error('不支持的 Keystore 加密算法');
  const ciphertext = cryptoObj.ciphertext;
  const iv = cryptoObj.cipherparams?.iv;
  const macRaw = cryptoObj.mac;
  const kdf = cryptoObj.kdf;
  const kdfparams = cryptoObj.kdfparams;
  if (typeof ciphertext !== 'string' || !isHexBytes(ciphertext, 32, 4096)) throw Error('不支持的 ciphertext');
  if (typeof iv !== 'string' || !isHex(iv, 32)) throw Error('不支持的 iv');
  if (typeof macRaw !== 'string') throw Error('缺少 MAC');
  const macHex = macRaw.toLowerCase().replace(/^0x/, '');
  if (!isHex(macHex, 64)) throw Error('不支持的 MAC');
  if (typeof kdf !== 'string' || !kdfparams || kdfparams.dklen !== 32) throw Error('不支持的 KDF');
  if (typeof kdfparams.salt !== 'string' || !isHexBytes(kdfparams.salt, 16, 64)) throw Error('不支持的 salt');
  let kdfWork;
  if (kdf === 'scrypt') {
    const { n, r, p } = kdfparams;
    if (!Number.isInteger(n) || n < 1024 || n > 262144 || (n & (n - 1)) !== 0) throw Error('scrypt 参数越界');
    if (!Number.isInteger(r) || r < 1 || r > 8 || !Number.isInteger(p) || p < 1 || p > 4) throw Error('scrypt 参数越界');
    if (128 * n * r > 268435456 || n * r * p > 8388608) throw Error('scrypt 参数越界');
    kdfWork = n;
  } else if (kdf === 'pbkdf2') {
    const c = kdfparams.c;
    if (!Number.isInteger(c) || c < 1000 || c > 10000000) throw Error('pbkdf2 参数越界');
    kdfWork = c;
  } else throw Error('不支持的 KDF');
  const address = typeof json.address === 'string' ? json.address : undefined;
  return { address, kdf, kdfWork };
}

export async function sha256HexOfText(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

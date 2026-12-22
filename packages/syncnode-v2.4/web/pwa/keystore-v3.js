/** TronLink V3 outer-shape checks aligned with iOS BackupStaging (no decrypt). No built-in Owner address. */

export function matchesExpectedOwner(address, expected) {
  if (typeof address !== 'string' || !expected) return false;
  const raw = address.trim();
  if (!raw) return false;
  const lower = raw.toLowerCase();
  const hex41 = typeof expected.hex41 === 'string' ? expected.hex41.toLowerCase() : '';
  const base58 = typeof expected.base58 === 'string' ? expected.base58 : '';
  if (hex41) {
    if (lower === hex41) return true;
    if (hex41.startsWith('41') && lower === hex41.slice(2)) return true;
  }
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

'use strict';
// Does a backup you already hold (a private key, or a Keystore file plus its password) belong to the CURRENT TronLink
// keyring of one Chrome profile?
//
//   node scripts/tl-keyring-match-verify.cjs "<...\Local Extension Settings\ibnejdfjmmkpcnlpebklmnkoeoihofec>"
//
// Interactive only: the TronLink password, the private key and the Keystore password are typed without echo. Nothing
// is read from .env, command-line arguments or pipes; the only file read besides the wallet database is the Keystore
// file, which is already encrypted. The keyring is read with a LevelDB reader on a copy of the database, and any read
// failure stops the check (no raw-byte scan, which can surface superseded values). Output: public addresses, booleans
// and the digest of the current keyring ciphertext (same formula as the /local-wallet sourceVersion). Never prints or
// stores a password, private key, mnemonic or any fingerprint of them. Exit code 0 only when the material matches.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const subtle = crypto.webcrypto.subtle;
const { keccak256 } = require('ethers');
const { ClassicLevel } = require('classic-level');
const { askHidden, askVisible } = require('./tl-hidden-input.cjs');

const KEYSTORE_MAX_BYTES = 64 * 1024;
const VERDICTS = Object.freeze(['MATCH', 'NO_MATCH', 'DECRYPT_FAILED', 'KEYSTORE_NOT_DECRYPTED', 'INVALID_INPUT']);

function checkError(code, message) {
  return Object.assign(new Error(message), { code });
}

const normKey = (k) => String(k || '').trim().replace(/^0x/i, '').toLowerCase();
const isPrivateKeyHex = (k) => /^[0-9a-f]{64}$/.test(k);

async function bpDecrypt(blob, bpPassword) {
  const salt = Buffer.from(blob.salt, 'base64');
  const iv = Buffer.from(blob.iv, 'base64');
  const payload = Buffer.from(blob.data, 'base64');
  const baseKey = await subtle.importKey('raw', Buffer.from(bpPassword, 'utf8'), 'PBKDF2', false, ['deriveKey']);
  const key = await subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 10000, hash: 'SHA-256' }, baseKey, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  return Buffer.from(await subtle.decrypt({ name: 'AES-GCM', iv }, key, payload)).toString('utf8');
}
const deriveK = (pw) => crypto.createHash('sha256').update(pw + '<trlk>').digest('hex');

/** The stored keyring value: a browser-passworder object, possibly JSON-encoded twice. Anything else is refused. */
function parseCurrentKeyringValue(val) {
  let v;
  try {
    v = JSON.parse(String(val));
    if (typeof v === 'string') v = JSON.parse(v);
  } catch {
    throw checkError('UNSUPPORTED_FORMAT', 'keyring 值不是 JSON');
  }
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw checkError('UNSUPPORTED_FORMAT', 'keyring 值不是对象');
  if (Object.keys(v).sort().join(',') !== 'data,iv,salt' || ![v.data, v.iv, v.salt].every((s) => typeof s === 'string' && s)) {
    throw checkError('UNSUPPORTED_FORMAT', 'keyring 值不是 browser-passworder 格式（需要且只有 data / iv / salt）');
  }
  return { data: v.data, iv: v.iv, salt: v.salt };
}

/** Same digest as the TronLink snapshot's ciphertextSha256 (the /local-wallet sourceVersion). */
const keyringCiphertextSha256 = (blob) => crypto.createHash('sha256')
  .update(JSON.stringify({ data: blob.data, iv: blob.iv, salt: blob.salt })).digest('hex');

function dims(blob) {
  return `data=${Buffer.from(blob.data, 'base64').length}B iv=${Buffer.from(blob.iv, 'base64').length}B salt=${Buffer.from(blob.salt, 'base64').length}B`;
}

/**
 * Current `keyring` value via a LevelDB reader on a temporary copy (the live database is never opened). Every file
 * except LOCK must copy, the database must open, and exactly one `keyring` key must exist; otherwise this throws.
 */
async function readCurrentKeyring(leveldbDir) {
  if (!leveldbDir || !fs.existsSync(leveldbDir) || !fs.statSync(leveldbDir).isDirectory()) {
    throw checkError('NO_DATABASE', '钱包数据库目录不存在');
  }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tl-mv-db-'));
  try {
    for (const f of fs.readdirSync(leveldbDir)) {
      if (f === 'LOCK') continue;
      try {
        fs.copyFileSync(path.join(leveldbDir, f), path.join(tmp, f));
      } catch {
        throw checkError('COPY_FAILED', `复制数据库文件 ${f} 失败；请完全退出 Chrome（包括后台进程）后重试`);
      }
    }
    const db = new ClassicLevel(tmp, { createIfMissing: false });
    try {
      await db.open();
    } catch {
      throw checkError('READ_FAILED', 'LevelDB 读取器无法打开数据库副本；未改用原始字节扫描');
    }
    const values = [];
    try {
      for await (const [k, v] of db.iterator()) {
        if (String(k) === 'keyring') values.push(String(v));
      }
    } finally {
      await db.close();
    }
    if (values.length !== 1) throw checkError('NO_KEYRING', values.length ? '找到多个 keyring 值' : '当前数据库中没有 keyring');
    const blob = parseCurrentKeyringValue(values[0]);
    return { blob, ciphertextSha256: keyringCiphertextSha256(blob), dims: dims(blob) };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

/** Public address -> normalized private key, for every account in the decrypted keyring. */
function keyringAccounts(keyring) {
  const accounts = {};
  for (const entry of Object.values(keyring ?? {})) {
    const ad = entry && entry.addressDetails;
    if (ad) for (const [addr, det] of Object.entries(ad)) if (det && det.privateKey) accounts[addr] = normKey(det.privateKey);
  }
  return accounts;
}

// Keystore v3 (scrypt/pbkdf2 + aes-128-ctr), TRON/ETH compatible. Returns normalized privkey hex or throws.
function decryptKeystore(jsonStr, password) {
  const ks = JSON.parse(jsonStr);
  const c = ks.crypto || ks.Crypto;
  const kp = c.kdfparams;
  const salt = Buffer.from(kp.salt, 'hex');
  let dk;
  if (c.kdf === 'scrypt') {
    dk = crypto.scryptSync(Buffer.from(password, 'utf8'), salt, kp.dklen, { N: kp.n, r: kp.r, p: kp.p, maxmem: 512 * 1024 * 1024 });
  } else {
    dk = crypto.pbkdf2Sync(Buffer.from(password, 'utf8'), salt, kp.c, kp.dklen, (kp.prf || 'sha256').replace('hmac-', ''));
  }
  const ct = Buffer.from(c.ciphertext, 'hex');
  const mac = keccak256(Buffer.concat([dk.subarray(16, 32), ct])).slice(2);
  if (mac.toLowerCase() !== String(c.mac).replace(/^0x/, '').toLowerCase()) throw new Error('keystore MAC mismatch (wrong password)');
  const d = crypto.createDecipheriv('aes-128-ctr', dk.subarray(0, 16), Buffer.from(c.cipherparams.iv, 'hex'));
  const pk = normKey(Buffer.concat([d.update(ct), d.final()]).toString('hex'));
  dk.fill(0);
  return pk;
}

/**
 * Compare one piece of material with the decrypted keyring's accounts.
 * @param {Record<string, string>} accounts  keyringAccounts(...)
 * @param {{ type: 'PRIVATE_KEY', privateKey: string } | { type: 'KEYSTORE', keystoreJson: string, keystorePassword: string }} material
 */
function compareMaterial(accounts, material) {
  const find = (pk) => Object.entries(accounts).find(([, k]) => k === pk) ?? null;
  if (material.type === 'PRIVATE_KEY') {
    const want = normKey(material.privateKey);
    if (!isPrivateKeyHex(want)) return { privateKey: { provided: true, valid: false }, verdict: 'INVALID_INPUT' };
    const hit = find(want);
    return { privateKey: { provided: true, valid: true, match: !!hit, matchedAddress: hit ? hit[0] : null }, verdict: hit ? 'MATCH' : 'NO_MATCH' };
  }
  if (material.type === 'KEYSTORE') {
    let declaredAddress = null;
    try {
      declaredAddress = JSON.parse(material.keystoreJson).address ?? null;
    } catch {
      return { keystore: { provided: true, valid: false }, verdict: 'INVALID_INPUT' };
    }
    let pk;
    try {
      pk = decryptKeystore(material.keystoreJson, material.keystorePassword);
    } catch (e) {
      return { keystore: { provided: true, valid: true, declaredAddress, decrypted: false, error: String(e?.message ?? e).slice(0, 80) }, verdict: 'KEYSTORE_NOT_DECRYPTED' };
    }
    const hit = find(pk);
    return {
      keystore: { provided: true, valid: true, declaredAddress, decrypted: true, matchesKeyring: !!hit, matchedKeyringAddress: hit ? hit[0] : null },
      verdict: hit ? 'MATCH' : 'NO_MATCH',
    };
  }
  return { verdict: 'INVALID_INPUT' };
}

/** Interactive prompts; replaced in tests. */
const defaultPrompts = {
  password: () => askHidden('TronLink 钱包密码（不显示）：'),
  choice: () => askVisible('比对材料：1 = 已有私钥，2 = 已有 Keystore 文件。请输入 1 或 2：'),
  privateKey: () => askHidden('已有私钥（不显示）：'),
  keystorePath: () => askVisible('Keystore 文件路径：'),
  keystorePassword: () => askHidden('Keystore 密码（不显示）：'),
};

/** @returns {Promise<number>} exit code: 0 only for MATCH */
async function run(argv, { prompts = defaultPrompts, log = (s) => console.log(s) } = {}) {
  const leveldbDir = argv[0];
  if (!leveldbDir || argv.length > 1) {
    log('用法：node scripts/tl-keyring-match-verify.cjs "<Local Extension Settings\\ibnejdfjmmkpcnlpebklmnkoeoihofec 目录>"（密码与材料在终端中输入，不接受其他参数）');
    return 2;
  }
  const current = await readCurrentKeyring(leveldbDir);
  const out = {
    currentKeyring: { dims: current.dims, ciphertextSha256: current.ciphertextSha256 },
    keyringDecrypted: false,
  };
  const report = (verdict) => {
    out.verdict = verdict;
    out.secretsPersisted = false;
    log(JSON.stringify(out, null, 2));
    return verdict === 'MATCH' ? 0 : 1;
  };

  let password = await prompts.password();
  let keyring;
  try {
    keyring = JSON.parse(await bpDecrypt(current.blob, deriveK(password)));
  } catch {
    return report('DECRYPT_FAILED');
  } finally {
    password = null;
  }
  out.keyringDecrypted = true;
  const accounts = keyringAccounts(keyring);
  keyring = null;
  out.keyringAccounts = Object.keys(accounts);

  const choice = String(await prompts.choice()).trim();
  let material;
  if (choice === '1') {
    material = { type: 'PRIVATE_KEY', privateKey: await prompts.privateKey() };
  } else if (choice === '2') {
    const file = String(await prompts.keystorePath()).trim().replace(/^"(.*)"$/, '$1');
    if (!file || !fs.existsSync(file) || !fs.statSync(file).isFile() || fs.statSync(file).size > KEYSTORE_MAX_BYTES) {
      out.keystore = { provided: true, valid: false };
      return report('INVALID_INPUT');
    }
    material = { type: 'KEYSTORE', keystoreJson: fs.readFileSync(file, 'utf8'), keystorePassword: await prompts.keystorePassword() };
  } else {
    return report('INVALID_INPUT');
  }
  out.material = material.type;
  const result = compareMaterial(accounts, material);
  material = null;
  if (result.privateKey) out.privateKey = result.privateKey;
  if (result.keystore) out.keystore = result.keystore;
  return report(result.verdict);
}

if (require.main === module) {
  run(process.argv.slice(2))
    .then((code) => { process.exitCode = code; })
    .catch((e) => {
      console.error(`match-verify 停止［${e?.code ?? 'ERROR'}］：${String(e?.message ?? e).slice(0, 160)}`);
      process.exitCode = 1;
    });
}

module.exports = {
  VERDICTS, normKey, bpDecrypt, deriveK, parseCurrentKeyringValue, keyringCiphertextSha256, readCurrentKeyring,
  keyringAccounts, decryptKeystore, compareMaterial, run,
};

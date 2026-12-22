'use strict';
// Does a backup you already hold (a private key, a Keystore file plus its password, or a mnemonic) belong to the
// TronLink keyring of one Chrome profile?
//
//   node scripts/tl-keyring-match-verify.cjs "<...\Local Extension Settings\ibnejdfjmmkpcnlpebklmnkoeoihofec>"
//
// Interactive only: the TronLink password, the private key, the mnemonic and the Keystore password are typed without
// echo. Nothing is read from .env, command-line arguments or pipes; the only file read besides the wallet database is
// the Keystore file, which is already encrypted. The keyring is read with a LevelDB reader on a copy of the database;
// when that yields nothing, a raw byte scan is used instead (it can return a superseded value, so the output names the
// source). Output: public addresses, booleans, short fingerprints (first 12 hex of sha256) and the digest of the keyring
// ciphertext. Never prints or stores a password, private key or mnemonic. Exit code 0 only when the material matches.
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

const normKey = (k) => String(k || '').trim().replace(/^(["'])(.*)\1$/s, '$2').trim().replace(/^0x/i, '').toLowerCase();
const normPhrase = (s) => String(s || '').trim().replace(/\s+/g, ' ').toLowerCase();
const fp = (s) => crypto.createHash('sha256').update(s, 'utf8').digest('hex').slice(0, 12);
const isPrivateKeyHex = (k) => /^[0-9a-f]{64}$/.test(k);
/** Why a normalized key is not 64 hex characters: category and length only, never content. */
function privateKeyProblem(k) {
  if (!k) return 'EMPTY：没有收到任何字符';
  if (!/^[0-9a-f]*$/.test(k)) return `NON_HEX：含非十六进制字符（共 ${k.length} 个字符）`;
  return `WRONG_LENGTH：${k.length} 位十六进制，需要 64 位`;
}

async function bpDecrypt(blob, bpPassword) {
  const salt = Buffer.from(blob.salt, 'base64');
  const iv = Buffer.from(blob.iv, 'base64');
  const payload = Buffer.from(blob.data, 'base64');
  const baseKey = await subtle.importKey('raw', Buffer.from(bpPassword, 'utf8'), 'PBKDF2', false, ['deriveKey']);
  const key = await subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 10000, hash: 'SHA-256' }, baseKey, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  return Buffer.from(await subtle.decrypt({ name: 'AES-GCM', iv }, key, payload)).toString('utf8');
}
const deriveK = (pw) => crypto.createHash('sha256').update(pw + '<trlk>').digest('hex');

function parseBlob(val) {
  const tries = [val];
  try { const once = JSON.parse(val); if (typeof once === 'string') tries.push(once); else if (once && once.data && once.iv && once.salt) return once; } catch {}
  for (const t of tries) { try { const o = JSON.parse(t); if (o && o.data && o.iv && o.salt) return o; } catch {} }
  const m = String(val).match(/\{[^{}]*"data"[^{}]*"iv"[^{}]*"salt"[^{}]*\}/);
  if (m) { try { return JSON.parse(m[0]); } catch {} }
  return null;
}

/** Same digest as the TronLink snapshot's ciphertextSha256 (the /local-wallet sourceVersion). */
const keyringCiphertextSha256 = (blob) => crypto.createHash('sha256')
  .update(JSON.stringify({ data: blob.data, iv: blob.iv, salt: blob.salt })).digest('hex');

function dims(blob) {
  const len = (s) => Buffer.from(String(s), 'base64').length;
  return `data=${len(blob.data)}B iv=${len(blob.iv)}B salt=${len(blob.salt)}B`;
}

// Raw byte scan (fallback): only sees uncompressed regions; misses Snappy-compressed blocks (e.g. Profile 29).
function extractKeyringRawScan(leveldbDir) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tl-mv-'));
  try {
    for (const f of fs.readdirSync(leveldbDir)) {
      if (!/\.(ldb|log)$/.test(f)) continue;
      try { fs.writeFileSync(path.join(tmp, f), fs.readFileSync(path.join(leveldbDir, f))); } catch {}
    }
    let best = null;
    for (const f of fs.readdirSync(tmp)) {
      const s = fs.readFileSync(path.join(tmp, f)).toString('latin1');
      let idx = s.indexOf('keyring');
      while (idx !== -1) {
        const tail = s.slice(idx, idx + 4000);
        for (const cand of [tail, tail.replace(/\\"/g, '"').replace(/\\\\/g, '\\')]) {
          const start = cand.indexOf('{');
          if (start === -1) continue;
          let depth = 0, end = -1;
          for (let i = start; i < cand.length; i++) {
            if (cand[i] === '{') depth++;
            else if (cand[i] === '}') { depth--; if (depth === 0) { end = i; break; } }
          }
          if (end === -1) continue;
          try { const o = JSON.parse(cand.slice(start, end + 1)); if (o.data && o.iv && o.salt) best = o; } catch {}
        }
        idx = s.indexOf('keyring', idx + 7);
      }
    }
    return best;
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

// Proper LevelDB reader (Snappy-aware) on a COPY. Reads the CURRENT keyring value even if it lives in a
// compressed SST block (required for Profile 29). Null when classic-level cannot open or finds no usable value.
async function extractKeyringLevelDb(leveldbDir) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tl-mv-db-'));
  try {
    for (const f of fs.readdirSync(leveldbDir)) {
      try { fs.copyFileSync(path.join(leveldbDir, f), path.join(tmp, f)); } catch {}
    }
    const db = new ClassicLevel(tmp, { createIfMissing: false });
    await db.open();
    let keyringVal = null;
    try {
      for await (const [k, v] of db.iterator()) {
        const kk = String(k);
        if (kk === 'keyring' || kk.endsWith('keyring')) keyringVal = String(v);
      }
    } finally { await db.close(); }
    return keyringVal ? parseBlob(keyringVal) : null;
  } catch {
    return null;
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

/** LevelDB reader first, raw byte scan when that yields nothing. */
async function extractKeyring(leveldbDir) {
  return (await extractKeyringLevelDb(leveldbDir)) ?? extractKeyringRawScan(leveldbDir);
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

/** First mnemonic stored in the decrypted keyring, or null. */
function keyringMnemonic(keyring) {
  for (const entry of Object.values(keyring ?? {})) if (entry && entry.mnemonicPhase) return entry.mnemonicPhase;
  return null;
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
 * Compare one piece of material with the decrypted keyring.
 * @param {Record<string, string>} accounts  keyringAccounts(...)
 * @param {{ type: 'PRIVATE_KEY', privateKey: string } | { type: 'KEYSTORE', keystoreJson: string, keystorePassword: string } | { type: 'MNEMONIC', mnemonic: string }} material
 * @param {string | null} [mnemonic]  keyringMnemonic(...)
 */
function compareMaterial(accounts, material, mnemonic = null) {
  const find = (pk) => Object.entries(accounts).find(([, k]) => k === pk) ?? null;
  if (material.type === 'PRIVATE_KEY') {
    const want = normKey(material.privateKey);
    if (!isPrivateKeyHex(want)) return { privateKey: { provided: true, valid: false, problem: privateKeyProblem(want) }, verdict: 'INVALID_INPUT' };
    const hit = find(want);
    return {
      privateKey: { provided: true, valid: true, match: !!hit, matchedAddress: hit ? hit[0] : null, fp: fp(want) },
      verdict: hit ? 'MATCH' : 'NO_MATCH',
    };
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
      keystore: { provided: true, valid: true, declaredAddress, decrypted: true, matchesKeyring: !!hit, matchedKeyringAddress: hit ? hit[0] : null, fp: fp(pk) },
      verdict: hit ? 'MATCH' : 'NO_MATCH',
    };
  }
  if (material.type === 'MNEMONIC') {
    const input = normPhrase(material.mnemonic);
    if (!input) return { mnemonic: { provided: true, valid: false }, verdict: 'INVALID_INPUT' };
    const stored = mnemonic ? normPhrase(mnemonic) : null;
    const match = stored !== null && stored === input;
    return {
      mnemonic: { provided: true, valid: true, keyringHasMnemonic: stored !== null, match, keyringFp: stored !== null ? fp(stored) : null, inputFp: fp(input) },
      verdict: match ? 'MATCH' : 'NO_MATCH',
    };
  }
  return { verdict: 'INVALID_INPUT' };
}

/** Interactive prompts; replaced in tests. */
const defaultPrompts = {
  password: () => askHidden('TronLink 钱包密码（不显示）：'),
  choice: () => askVisible('比对材料：1 = 已有私钥，2 = 已有 Keystore 文件，3 = 已有助记词。请输入 1、2 或 3：'),
  privateKey: () => askHidden('已有私钥（不显示）：'),
  keystorePath: () => askVisible('Keystore 文件路径：'),
  keystorePassword: () => askHidden('Keystore 密码（不显示）：'),
  mnemonic: () => askHidden('已有助记词（不显示）：'),
};

/** @returns {Promise<number>} exit code: 0 only for MATCH */
async function run(argv, { prompts = defaultPrompts, log = (s) => console.log(s) } = {}) {
  const leveldbDir = argv[0];
  if (!leveldbDir || argv.length > 1) {
    log('用法：node scripts/tl-keyring-match-verify.cjs "<Local Extension Settings\\ibnejdfjmmkpcnlpebklmnkoeoihofec 目录>"（密码与材料在终端中输入，不接受其他参数）');
    return 2;
  }
  if (!fs.existsSync(leveldbDir) || !fs.statSync(leveldbDir).isDirectory()) throw checkError('NO_DATABASE', '钱包数据库目录不存在');
  let blob = await extractKeyringLevelDb(leveldbDir);
  let source = 'leveldb';
  if (!blob) {
    blob = extractKeyringRawScan(leveldbDir);
    source = 'raw-scan';
  }
  if (!blob) throw checkError('NO_KEYRING', '没有找到 keyring（LevelDB 读取与原始字节扫描均无结果）');

  const out = {
    keyringBlob: {
      source,
      ...(source === 'raw-scan' ? { note: '来自原始字节扫描：可能是已被替换的旧值，结论只对这份密文成立' } : {}),
      dims: dims(blob),
      ciphertextSha256: keyringCiphertextSha256(blob),
    },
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
    keyring = JSON.parse(await bpDecrypt(blob, deriveK(password)));
  } catch {
    return report('DECRYPT_FAILED');
  } finally {
    password = null;
  }
  out.keyringDecrypted = true;
  const accounts = keyringAccounts(keyring);
  const mnemonic = keyringMnemonic(keyring);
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
  } else if (choice === '3') {
    material = { type: 'MNEMONIC', mnemonic: await prompts.mnemonic() };
  } else {
    return report('INVALID_INPUT');
  }
  out.material = material.type;
  const result = compareMaterial(accounts, material, mnemonic);
  material = null;
  for (const field of ['privateKey', 'keystore', 'mnemonic']) if (result[field]) out[field] = result[field];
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
  VERDICTS, normKey, normPhrase, fp, bpDecrypt, deriveK, parseBlob, keyringCiphertextSha256, extractKeyringRawScan,
  extractKeyringLevelDb, extractKeyring, keyringAccounts, keyringMnemonic, decryptKeystore, compareMaterial, run,
};

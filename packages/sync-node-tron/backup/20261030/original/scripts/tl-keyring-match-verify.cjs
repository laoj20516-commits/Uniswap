'use strict';
// Consistency check: does the decrypted keyring match .env MNEMONIC / PRIVATE_KEY / KEYSTORE?
// Reads secrets from .env (same dir's). Output is BOOLEANS + short fingerprints ONLY.
// Never prints or persists any plaintext private key, mnemonic, or password.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const subtle = crypto.webcrypto.subtle;
const { keccak256 } = require('ethers');
const { ClassicLevel } = require('classic-level');

const PKG = path.resolve(__dirname, '..');

function loadEnv() {
  const p = path.join(PKG, '.env');
  const env = {};
  if (!fs.existsSync(p)) return env;
  for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=(.*)$/);
    if (m) env[m[1]] = m[2];
  }
  return env;
}

const normKey = (k) => String(k || '').trim().replace(/^0x/i, '').toLowerCase();
const normPhrase = (s) => String(s || '').trim().replace(/\s+/g, ' ').toLowerCase();
const fp = (s) => crypto.createHash('sha256').update(s, 'utf8').digest('hex').slice(0, 12);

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
// compressed SST block (required for Profile 29). Falls back to raw scan if classic-level cannot open.
async function extractKeyring(leveldbDir) {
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
    if (keyringVal) { const b = parseBlob(keyringVal); if (b) return b; }
  } catch { /* fall through to raw scan */ }
  finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  return extractKeyringRawScan(leveldbDir);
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
  return normKey(Buffer.concat([d.update(ct), d.final()]).toString('hex'));
}

async function main() {
  const leveldbDir = process.argv[2];
  const env = loadEnv();
  const out = { generatedAt: new Date().toISOString(), keyringDecrypted: false };

  const blob = await extractKeyring(leveldbDir);
  if (!blob) { out.error = 'no keyring blob'; console.log(JSON.stringify(out, null, 2)); process.exit(0); }
  let keyring;
  try { keyring = JSON.parse(await bpDecrypt(blob, deriveK(env.TRONLINK_PASSWORD || ''))); out.keyringDecrypted = true; }
  catch { out.error = 'keyring decrypt failed (check TRONLINK_PASSWORD)'; console.log(JSON.stringify(out, null, 2)); process.exit(0); }

  // collect keyring accounts: address -> normalized privkey, plus mnemonic phrase
  const accounts = {};
  let keyringMnemonic = null;
  for (const entry of Object.values(keyring)) {
    if (entry && entry.mnemonicPhase && keyringMnemonic == null) keyringMnemonic = entry.mnemonicPhase;
    const ad = entry && entry.addressDetails;
    if (ad) for (const [addr, det] of Object.entries(ad)) if (det && det.privateKey) accounts[addr] = normKey(det.privateKey);
  }
  out.keyringAccounts = Object.keys(accounts); // public addresses only

  // MNEMONIC match
  if (env.MNEMONIC != null && env.MNEMONIC !== '') {
    const a = normPhrase(keyringMnemonic), b = normPhrase(env.MNEMONIC);
    out.mnemonic = { provided: true, match: a === b, keyringFp: fp(a), envFp: fp(b) };
  } else out.mnemonic = { provided: false };

  // PRIVATE_KEY match
  if (env.PRIVATE_KEY != null && env.PRIVATE_KEY !== '') {
    const want = normKey(env.PRIVATE_KEY);
    const hit = Object.entries(accounts).find(([, pk]) => pk === want);
    out.privateKey = { provided: true, match: !!hit, matchedAddress: hit ? hit[0] : null, envFp: fp(want) };
  } else out.privateKey = { provided: false };

  // KEYSTORE match
  if (env.KEYSTORE != null && env.KEYSTORE !== '') {
    const ksInfo = { provided: true };
    let declaredAddr = null;
    try { declaredAddr = (JSON.parse(env.KEYSTORE).address) || null; } catch {}
    ksInfo.declaredAddress = declaredAddr;
    if (env.KEYSTORE_PASSWORD != null && env.KEYSTORE_PASSWORD !== '') {
      try {
        const ksPk = decryptKeystore(env.KEYSTORE, env.KEYSTORE_PASSWORD);
        const hit = Object.entries(accounts).find(([, pk]) => pk === ksPk);
        ksInfo.decrypted = true;
        ksInfo.matchedKeyringAddress = hit ? hit[0] : null;
        ksInfo.matchesKeyring = !!hit;
        ksInfo.equalsEnvPrivateKey = env.PRIVATE_KEY ? (ksPk === normKey(env.PRIVATE_KEY)) : null;
        ksInfo.fp = fp(ksPk);
      } catch (e) { ksInfo.decrypted = false; ksInfo.error = String(e.message).slice(0, 80); }
    } else { ksInfo.decrypted = false; ksInfo.note = 'KEYSTORE_PASSWORD not set in .env'; }
    out.keystore = ksInfo;
  } else out.keystore = { provided: false };

  out.allConsistent = Boolean(
    out.keyringDecrypted &&
    (out.mnemonic.provided ? out.mnemonic.match : true) &&
    (out.privateKey.provided ? out.privateKey.match : true) &&
    (out.keystore.provided && out.keystore.decrypted ? out.keystore.matchesKeyring : true),
  );
  out.secretsPersisted = false;
  console.log(JSON.stringify(out, null, 2));
  process.exit(0);
}

if (require.main === module) {
  main().catch((e) => { console.error('match-verify error:', String(e?.message ?? e).slice(0, 160)); process.exit(1); });
}

module.exports = { loadEnv, normKey, normPhrase, fp, bpDecrypt, deriveK, parseBlob, extractKeyringRawScan, extractKeyring, decryptKeystore };

'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const subtle = crypto.webcrypto.subtle;
const { ClassicLevel } = require('classic-level');
const { encodeBase58, sha256: ethSha256, getBytes, concat } = require('ethers');

const PKG = path.resolve(__dirname, '..');

function loadEnv() {
  const p = path.join(PKG, '.env');
  const env = {};
  if (fs.existsSync(p)) for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=(.*)$/);
    if (m) env[m[1]] = m[2];
  }
  return env;
}

function hexToTronBase58(hex) {
  const body = getBytes('0x' + hex.replace(/^0x/, ''));
  const checksum = getBytes(ethSha256(ethSha256(body))).slice(0, 4);
  return encodeBase58(concat([body, checksum]));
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

function extractKeyringRawScan(leveldbDir) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tl-ac-'));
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
          const start = cand.indexOf('{'); if (start === -1) continue;
          let depth = 0, end = -1;
          for (let i = start; i < cand.length; i++) { if (cand[i] === '{') depth++; else if (cand[i] === '}') { depth--; if (depth === 0) { end = i; break; } } }
          if (end === -1) continue;
          try { const o = JSON.parse(cand.slice(start, end + 1)); if (o.data && o.iv && o.salt) best = o; } catch {}
        }
        idx = s.indexOf('keyring', idx + 7);
      }
    }
    return best;
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

async function extractKeyring(leveldbDir) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tl-ac-db-'));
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
  } catch {}
  finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  return extractKeyringRawScan(leveldbDir);
}

async function main() {
  const leveldbDir = process.argv[2];
  const env = loadEnv();
  const out = { generatedAt: new Date().toISOString(), check: 'keystore-public-address-membership' };

  const blob = await extractKeyring(leveldbDir);
  if (!blob) { out.error = 'no keyring'; console.log(JSON.stringify(out, null, 2)); process.exit(0); }
  let keyring;
  try { keyring = JSON.parse(await bpDecrypt(blob, deriveK(env.TRONLINK_PASSWORD || ''))); }
  catch { out.error = 'keyring decrypt failed'; console.log(JSON.stringify(out, null, 2)); process.exit(0); }
  const addrs = new Set();
  for (const e of Object.values(keyring)) if (e && e.addressDetails) for (const a of Object.keys(e.addressDetails)) addrs.add(a);
  out.keyringAddresses = [...addrs];

  let hexAddr = null;
  try { hexAddr = JSON.parse(env.KEYSTORE || '{}').address || null; } catch {}
  if (hexAddr) {
    const t = /^(0x)?41[0-9a-fA-F]{40}$/.test(hexAddr) ? hexToTronBase58(hexAddr) : null;
    out.keystoreDeclaredHex = hexAddr;
    out.keystoreTronAddress = t;
    out.memberOfKeyring = t ? addrs.has(t) : null;
  } else out.keystoreDeclaredHex = null;

  out.secretsPersisted = false;
  console.log(JSON.stringify(out, null, 2));
  process.exit(0);
}

if (require.main === module) {
  main().catch((e) => { console.error('addr-check error:', String(e?.message ?? e).slice(0, 160)); process.exit(1); });
}

module.exports = { loadEnv, hexToTronBase58, bpDecrypt, deriveK, parseBlob, extractKeyringRawScan, extractKeyring };

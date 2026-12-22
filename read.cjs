'use strict';
// Read current TronLink keyring via a proper LevelDB reader (Snappy-aware) on a COPY.
// Password via stdin only; output is structure-only (no secrets, no ciphertext).
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const subtle = crypto.webcrypto.subtle;
const { ClassicLevel } = require('classic-level');

const deriveK = (pw) => crypto.createHash('sha256').update(pw + '<trlk>').digest('hex');

async function bpDecrypt(blob, bpPassword) {
  const salt = Buffer.from(blob.salt, 'base64');
  const iv = Buffer.from(blob.iv, 'base64');
  const payload = Buffer.from(blob.data, 'base64');
  const baseKey = await subtle.importKey('raw', Buffer.from(bpPassword, 'utf8'), 'PBKDF2', false, ['deriveKey']);
  const key = await subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 10000, hash: 'SHA-256' }, baseKey, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  return Buffer.from(await subtle.decrypt({ name: 'AES-GCM', iv }, key, payload)).toString('utf8');
}

function redact(v) {
  if (typeof v === 'string') return `<redacted str len=${v.length}>`;
  if (Array.isArray(v)) return v.map(redact);
  if (v && typeof v === 'object') { const o = {}; for (const k of Object.keys(v)) o[k] = redact(v[k]); return o; }
  return typeof v;
}

function readPipedStdin() {
  return new Promise((resolve) => { let d = ''; process.stdin.setEncoding('utf8'); process.stdin.on('data', (c) => d += c); process.stdin.on('end', () => resolve(d.replace(/[\r\n]+$/, ''))); });
}

function parseBlob(val) {
  // val may be a JSON string, or a JSON string wrapped (chrome stores value serialized). Try direct, then unwrap.
  const tries = [val];
  try { const once = JSON.parse(val); if (typeof once === 'string') tries.push(once); else if (once && once.data) return once; } catch {}
  for (const t of tries) { try { const o = JSON.parse(t); if (o && o.data && o.iv && o.salt) return o; } catch {} }
  // last resort: regex the browser-passworder object out of the string
  const m = String(val).match(/\{[^{}]*"data"[^{}]*"iv"[^{}]*"salt"[^{}]*\}/);
  if (m) { try { return JSON.parse(m[0]); } catch {} }
  return null;
}

(async () => {
  const dbDir = process.argv[2];
  const db = new ClassicLevel(dbDir, { createIfMissing: false });
  await db.open();
  const keyInfo = [];
  let keyringVal = null, passkeyVaultVal = null;
  for await (const [k, v] of db.iterator()) {
    const kk = String(k);
    keyInfo.push(`${kk}(${String(v).length}B)`);
    if (kk === 'keyring' || kk.endsWith('keyring')) keyringVal = String(v);
    if (kk === 'passkey_vault' || kk.endsWith('passkey_vault')) passkeyVaultVal = String(v);
  }
  await db.close();
  console.log('keys present:', JSON.stringify(keyInfo.sort()));
  console.log('keyring key found:', keyringVal != null, '| passkey_vault found:', passkeyVaultVal != null);

  if (!keyringVal) { console.log('no keyring value via LevelDB reader'); process.exit(0); }
  const blob = parseBlob(keyringVal);
  if (!blob) { console.log('keyring value not browser-passworder JSON'); process.exit(0); }
  console.log(`current keyring: data=${Buffer.from(blob.data, 'base64').length}B iv=${Buffer.from(blob.iv, 'base64').length}B salt=${Buffer.from(blob.salt, 'base64').length}B`);

  const password = await readPipedStdin();
  try {
    const pt = await bpDecrypt(blob, deriveK(password));
    let shape; try { shape = redact(JSON.parse(pt)); } catch { shape = `non-JSON (len ${pt.length})`; }
    console.log('ROUNDTRIP RESULT: decrypt SUCCEEDED on CURRENT keyring. Structure (values redacted):');
    console.log(JSON.stringify(shape, null, 2));
  } catch {
    console.log('ROUNDTRIP RESULT: decrypt FAILED on CURRENT keyring with K=sha256(pw+"<trlk>").');
  }
  process.exit(0);
})().catch((e) => { console.error('reader error:', String(e?.message ?? e).slice(0, 200)); process.exit(1); });

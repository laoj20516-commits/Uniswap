'use strict';
// Read current TronLink keyring via a proper LevelDB reader (Snappy-aware) on a COPY.
// Password via stdin (pipe) or hidden interactive prompt. Output is structure-only (no secrets, no ciphertext).
//
// Usage:
//   node scripts/tl-keyring-read-leveldb.cjs "<dir>" --env       # read TRONLINK_PASSWORD from package .env
//   <pw> | node scripts/tl-keyring-read-leveldb.cjs "<dir>"      # piped password
//   node scripts/tl-keyring-read-leveldb.cjs "<dir>"             # interactive hidden prompt
//   node scripts/tl-keyring-read-leveldb.cjs "<dir>" --in-place  # open dir directly (no copy)
// Password precedence: --env (.env TRONLINK_PASSWORD) > piped stdin > interactive prompt.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const subtle = crypto.webcrypto.subtle;
const { ClassicLevel } = require('classic-level');

const PKG = path.resolve(__dirname, '..');
const deriveK = (pw) => crypto.createHash('sha256').update(pw + '<trlk>').digest('hex');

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

function dims(blob) {
  try {
    return `data=${Buffer.from(blob.data, 'base64').length}B iv=${Buffer.from(blob.iv, 'base64').length}B salt=${Buffer.from(blob.salt, 'base64').length}B`;
  } catch { return 'unparseable'; }
}

function readPipedStdin() {
  return new Promise((resolve) => { let d = ''; process.stdin.setEncoding('utf8'); process.stdin.on('data', (c) => d += c); process.stdin.on('end', () => resolve(d.replace(/[\r\n]+$/, ''))); });
}

// Hidden interactive prompt (no echo). Falls back to piped stdin when not a TTY.
function askHidden(promptText) {
  if (!process.stdin.isTTY) return readPipedStdin();
  return new Promise((resolve) => {
    const rl = require('node:readline').createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    const onData = (ch) => { const s = String(ch); if (s === '\r' || s === '\n' || s === '\u0004') return; process.stdout.write('*'); };
    process.stdout.write(promptText);
    process.stdin.on('data', onData);
    rl.question('', (answer) => { process.stdin.removeListener('data', onData); process.stdout.write('\n'); rl.close(); resolve(answer.replace(/[\r\n]+$/, '')); });
  });
}

function parseBlob(val) {
  // val may be a JSON string, or a JSON string wrapped (chrome stores value serialized). Try direct, then unwrap.
  const tries = [val];
  try { const once = JSON.parse(val); if (typeof once === 'string') tries.push(once); else if (once && once.data && once.iv && once.salt) return once; } catch {}
  for (const t of tries) { try { const o = JSON.parse(t); if (o && o.data && o.iv && o.salt) return o; } catch {} }
  // last resort: regex the browser-passworder object out of the string
  const m = String(val).match(/\{[^{}]*"data"[^{}]*"iv"[^{}]*"salt"[^{}]*\}/);
  if (m) { try { return JSON.parse(m[0]); } catch {} }
  return null;
}

// Copy LevelDB files to a temp dir so we never lock the live Chrome DB. SST/log files are immutable while open.
function copyDbToTemp(src) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tl-rl-'));
  for (const f of fs.readdirSync(src)) {
    try { fs.copyFileSync(path.join(src, f), path.join(tmp, f)); } catch {}
  }
  return tmp;
}

async function main() {
  const dbDirArg = process.argv[2];
  const inPlace = process.argv.includes('--in-place');
  const useEnv = process.argv.includes('--env');
  if (!dbDirArg) { console.error('usage: node tl-keyring-read-leveldb.cjs "<Local Extension Settings dir>" [--env] [--in-place]'); process.exit(1); }

  const openDir = inPlace ? dbDirArg : copyDbToTemp(dbDirArg);
  let keyInfo = [], keyringVal = null, passkeyVaultVal = null;
  try {
    const db = new ClassicLevel(openDir, { createIfMissing: false });
    await db.open();
    try {
      for await (const [k, v] of db.iterator()) {
        const kk = String(k);
        keyInfo.push(`${kk}(${String(v).length}B)`);
        if (kk === 'keyring' || kk.endsWith('keyring')) keyringVal = String(v);
        if (kk === 'passkey_vault' || kk.endsWith('passkey_vault')) passkeyVaultVal = String(v);
      }
    } finally { await db.close(); }
  } finally {
    if (!inPlace) fs.rmSync(openDir, { recursive: true, force: true });
  }

  console.log('keys present:', JSON.stringify(keyInfo.sort()));
  console.log('keyring key found:', keyringVal != null, '| passkey_vault found:', passkeyVaultVal != null);

  // passkey_vault structure (encrypted with W = sha256(userHandle+salt), NOT K — cannot be decrypted here without WebAuthn).
  if (passkeyVaultVal) {
    const pv = parseBlob(passkeyVaultVal);
    console.log(pv ? `passkey_vault: ${dims(pv)} (browser-passworder; sealed by passkey-derived W, not decryptable without WebAuthn assertion)`
                   : 'passkey_vault: present but not browser-passworder JSON');
  }

  if (!keyringVal) { console.log('no keyring value via LevelDB reader'); process.exit(0); }
  const blob = parseBlob(keyringVal);
  if (!blob) { console.log('keyring value not browser-passworder JSON'); process.exit(0); }
  console.log(`current keyring: ${dims(blob)}`);

  let password;
  if (useEnv) {
    password = loadEnv().TRONLINK_PASSWORD || '';
    console.log(password ? 'password source: .env TRONLINK_PASSWORD' : 'password source: --env but TRONLINK_PASSWORD empty/missing in .env');
  } else {
    password = await askHidden('TronLink password (hidden): ');
  }
  if (!password) { console.log('no password supplied -> skipping decrypt (structure listed above).'); process.exit(0); }
  try {
    const pt = await bpDecrypt(blob, deriveK(password));
    let shape; try { shape = redact(JSON.parse(pt)); } catch { shape = `non-JSON (len ${pt.length})`; }
    console.log('ROUNDTRIP RESULT: decrypt SUCCEEDED on CURRENT keyring. Structure (values redacted):');
    console.log(JSON.stringify(shape, null, 2));
  } catch {
    console.log('ROUNDTRIP RESULT: decrypt FAILED on CURRENT keyring with K=sha256(pw+"<trlk>").');
  }
  process.exit(0);
}

if (require.main === module) {
  main().catch((e) => { console.error('reader error:', String(e?.message ?? e).slice(0, 200)); process.exit(1); });
}

module.exports = { loadEnv, bpDecrypt, deriveK, redact, dims, parseBlob, copyDbToTemp };

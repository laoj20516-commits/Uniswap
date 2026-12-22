'use strict';
// Read-only TronLink keyring decrypt roundtrip.
// Password is read via hidden stdin only: never a CLI arg, never logged.
// Output is structure-only: no private key, mnemonic, address, or ciphertext is ever printed.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const readline = require('node:readline');
const subtle = crypto.webcrypto.subtle;

// --- browser-passworder v2 (no keyMetadata): PBKDF2-SHA256 x10000 -> AES-256-GCM, iv 16B, salt 32B ---
async function bpDecrypt(blob, bpPassword) {
  const salt = Buffer.from(blob.salt, 'base64');
  const iv = Buffer.from(blob.iv, 'base64');
  const payload = Buffer.from(blob.data, 'base64'); // ciphertext || 16B GCM tag
  const baseKey = await subtle.importKey('raw', Buffer.from(bpPassword, 'utf8'), 'PBKDF2', false, ['deriveKey']);
  const key = await subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 10000, hash: 'SHA-256' },
    baseKey, { name: 'AES-GCM', length: 256 }, false, ['decrypt'],
  );
  const pt = await subtle.decrypt({ name: 'AES-GCM', iv }, key, payload);
  return Buffer.from(pt).toString('utf8');
}
async function bpEncrypt(obj, bpPassword) {
  const salt = crypto.randomBytes(32);
  const iv = crypto.randomBytes(16);
  const baseKey = await subtle.importKey('raw', Buffer.from(bpPassword, 'utf8'), 'PBKDF2', false, ['deriveKey']);
  const key = await subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 10000, hash: 'SHA-256' },
    baseKey, { name: 'AES-GCM', length: 256 }, false, ['encrypt'],
  );
  const ct = await subtle.encrypt({ name: 'AES-GCM', iv }, key, Buffer.from(JSON.stringify(obj), 'utf8'));
  return { data: Buffer.from(ct).toString('base64'), iv: iv.toString('base64'), salt: salt.toString('base64') };
}

// TronLink: the browser-passworder password for the keyring is sha256hex(password + "<trlk>")
const deriveK = (password) => crypto.createHash('sha256').update(password + '<trlk>').digest('hex');

function redact(v) {
  if (typeof v === 'string') return `<redacted str len=${v.length}>`;
  if (Array.isArray(v)) return v.map(redact);
  if (v && typeof v === 'object') { const o = {}; for (const k of Object.keys(v)) o[k] = redact(v[k]); return o; }
  if (typeof v === 'number' || typeof v === 'boolean') return typeof v; // hide the value, keep the type
  return typeof v;
}

function extractAllKeyringBlobs(leveldbDir) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tl-rt-'));
  const blobs = [];
  const seen = new Set();
  try {
    for (const f of fs.readdirSync(leveldbDir)) {
      if (!/\.(ldb|log)$/.test(f)) continue;
      try { fs.writeFileSync(path.join(tmp, f), fs.readFileSync(path.join(leveldbDir, f))); } catch {}
    }
    for (const f of fs.readdirSync(tmp)) {
      const s = fs.readFileSync(path.join(tmp, f)).toString('latin1');
      for (const tok of ['keyring', 'passkey_vault']) {
        let idx = s.indexOf(tok);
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
            try {
              const o = JSON.parse(cand.slice(start, end + 1));
              if (o.data && o.iv && o.salt) {
                const sig = `${tok}:${o.data}`;
                if (!seen.has(sig)) { seen.add(sig); blobs.push({ tok, file: f, blob: o }); }
              }
            } catch {}
          }
          idx = s.indexOf(tok, idx + tok.length);
        }
      }
    }
    return blobs;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

function extractKeyring(leveldbDir) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tl-rt-'));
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
          try {
            const o = JSON.parse(cand.slice(start, end + 1));
            if (o.data && o.iv && o.salt) best = o; // last match wins (newest)
          } catch {}
        }
        idx = s.indexOf('keyring', idx + 7);
      }
    }
    return best;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

function readPipedStdin() {
  return new Promise((resolve) => {
    let data = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (c) => { data += c; });
    process.stdin.on('end', () => resolve(data.replace(/[\r\n]+$/, '')));
  });
}
function askHidden(prompt) {
  if (!process.stdin.isTTY) return readPipedStdin(); // piped password: never echoed
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    process.stdout.write(prompt);
    rl._writeToOutput = () => {};
    rl.question('', (ans) => { rl.close(); process.stdout.write('\n'); resolve(ans); });
  });
}

async function main() {
  if (process.argv.includes('--selftest')) {
    const sample = { version: 1, accounts: [{ address: 'Txxxxxx', privateKey: 'ab'.repeat(32), mnemonic: 'a b c' }] };
    const K = deriveK('correct horse');
    const blob = await bpEncrypt(sample, K);
    const ok = (await bpDecrypt(blob, K)) === JSON.stringify(sample);
    let wrongRejected = false;
    try { await bpDecrypt(blob, deriveK('wrong')); } catch { wrongRejected = true; }
    console.log('selftest decrypt-matches:', ok, '| wrong-password-rejected:', wrongRejected);
    process.exit(ok && wrongRejected ? 0 : 1);
  }

  if (process.argv.includes('--diag')) {
    const leveldbDir = process.argv[2];
    const password = await askHidden('password (hidden/piped): ');
    const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
    const candidates = [
      ['sha256hex(pw+"<trlk>")', sha(password + '<trlk>')],
      ['pw', password],
      ['sha256hex(pw)', sha(password)],
      ['sha256hex("<trlk>"+pw)', sha('<trlk>' + password)],
      ['sha256hex(pw+"<trlk>") as latin1(rawbytes)', Buffer.from(sha(password + '<trlk>'), 'hex').toString('latin1')],
    ];
    const blobs = extractAllKeyringBlobs(leveldbDir);
    console.log(`distinct blobs: ${blobs.length}`);
    for (let bi = 0; bi < blobs.length; bi++) {
      const { tok, file, blob } = blobs[bi];
      const sz = Buffer.from(blob.data, 'base64').length;
      for (const [label, pw] of candidates) {
        let ok = false;
        try { await bpDecrypt(blob, pw); ok = true; } catch {}
        if (ok) { console.log(`MATCH blob#${bi}(${tok}@${file},data=${sz}B) <- ${label}`); }
      }
      console.log(`blob#${bi} ${tok}@${file} data=${sz}B : ${'(tried all candidates)'}`);
    }
    process.exit(0);
  }

  const leveldbDir = process.argv[2];
  if (!leveldbDir) { console.error('usage: node tl-keyring-roundtrip.cjs <LevelExtensionSettingsDir>'); process.exit(2); }
  const blob = extractKeyring(leveldbDir);
  if (!blob) { console.error('no keyring blob found'); process.exit(3); }
  console.log(`keyring found: data=${Buffer.from(blob.data, 'base64').length}B iv=${Buffer.from(blob.iv, 'base64').length}B salt=${Buffer.from(blob.salt, 'base64').length}B`);

  const password = await askHidden('TronLink password (hidden): ');
  let plaintext = null;
  try {
    plaintext = await bpDecrypt(blob, deriveK(password));
  } catch (e) {
    console.log('ROUNDTRIP RESULT: decrypt FAILED (AES-GCM auth) -> K=sha256(pw+"<trlk>") did not match. Likely wrong password.');
    process.exit(0);
  }
  let shape;
  try { shape = redact(JSON.parse(plaintext)); } catch { shape = `non-JSON plaintext (len ${plaintext.length})`; }
  console.log('ROUNDTRIP RESULT: decrypt SUCCEEDED. Recovered keyring structure (values redacted):');
  console.log(JSON.stringify(shape, null, 2));
  // best-effort wipe
  if (plaintext) plaintext = null;
  process.exit(0);
}

if (require.main === module) { main(); }

module.exports = { bpDecrypt, bpEncrypt, deriveK, redact, extractAllKeyringBlobs, extractKeyring };

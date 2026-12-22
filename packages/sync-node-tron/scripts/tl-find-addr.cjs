'use strict';
// Read-only: which Chrome profiles' TronLink storage mention address A' (public), and which have a keyring blob.
// Pure plaintext string search over LevelDB files. No decryption, no password, no secrets.
const fs = require('node:fs');
const path = require('node:path');

const EXT = 'ibnejdfjmmkpcnlpebklmnkoeoihofec';

function scanProfile(dir, needleB58, needleHex) {
  const settings = path.join(dir, 'Local Extension Settings', EXT);
  if (!fs.existsSync(settings)) return null;
  let b58 = 0, hex = 0, keyring = 0, bytes = 0;
  for (const f of fs.readdirSync(settings)) {
    if (!/\.(ldb|log)$/.test(f)) continue;
    let s;
    try { const buf = fs.readFileSync(path.join(settings, f)); bytes += buf.length; s = buf.toString('latin1'); } catch { continue; }
    b58 += s.split(needleB58).length - 1;
    hex += s.split(needleHex).length - 1;
    keyring += s.split('keyring').length - 1;
  }
  return { b58, hex, keyring, bytes };
}

function scanAllProfiles(root, needleB58, needleHex) {
  const profiles = ['Default', ...Array.from({ length: 60 }, (_, i) => `Profile ${i}`)];
  const results = [];
  for (const p of profiles) {
    const r = scanProfile(path.join(root, p), needleB58, needleHex);
    if (r) results.push({ profile: p, ...r });
  }
  return results;
}

if (require.main === module) {
  const root = process.argv[2];
  const needleB58 = process.argv[3] || 'TXV32sBLxTsVAyAcsJrpdFdrFxGvonZiW9';
  const needleHex = process.argv[4] || 'ebfecc7a3722195f5ddb90dee755c90bc6041711';
  const results = scanAllProfiles(root, needleB58, needleHex);
  console.log(`searching A' b58=${needleB58} hex=${needleHex}`);
  console.log(`profiles with TronLink storage: ${results.length}`);
  for (const r of results) {
    console.log(`${r.profile.padEnd(12)} | A'(b58)=${r.b58} A'(hex)=${r.hex} | keyringToken=${r.keyring} | ${r.bytes}B`);
  }
}

module.exports = { EXT, scanProfile, scanAllProfiles };

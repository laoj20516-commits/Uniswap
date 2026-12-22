import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  INDICATORS, parseZipEntries, readEntryData, scanBytesForIndicators, analyzeApkBuffer, buildReport, summarize,
} = require('../scripts/tl-apk-static-analyze.cjs');

// Build a ZIP (APK is a ZIP) by hand so the test controls exact bytes; mixes stored + deflate like a real APK.
function zip(files) {
  const locals = [], central = [];
  let offset = 0;
  for (const { name, data, store = false } of files) {
    const nameBuf = Buffer.from(name, 'utf8');
    const body = store ? data : zlib.deflateRawSync(data);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(store ? 0 : 8, 8);
    lh.writeUInt32LE(body.length, 18); lh.writeUInt32LE(data.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26);
    locals.push(lh, nameBuf, body);
    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(store ? 0 : 8, 10);
    cd.writeUInt32LE(body.length, 20); cd.writeUInt32LE(data.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28); cd.writeUInt32LE(offset, 42);
    central.push(cd, nameBuf);
    offset += lh.length + nameBuf.length + body.length;
  }
  const localPart = Buffer.concat(locals);
  const centralPart = Buffer.concat(central);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(files.length, 8); eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralPart.length, 12); eocd.writeUInt32LE(localPart.length, 16);
  return Buffer.concat([localPart, centralPart, eocd]);
}

const sampleApk = () => zip([
  { name: 'classes.dex', data: Buffer.from('AndroidKeyStore KeyGenParameterSpec setUserAuthenticationRequired PBKDF2WithHmacSHA256 AES/GCM/NoPadding') },
  { name: 'classes2.dex', data: Buffer.from("secp256k1 m/44'/195'/0'/0/0 MnemonicCode web3j AndroidKeyStore") },
  { name: 'assets/config.json', data: Buffer.from('{"scrypt":true,"note":"EncryptedSharedPreferences MasterKey"}'), store: true },
  { name: 'res/layout.xml', data: Buffer.from('<LinearLayout>benign ui, no secrets here</LinearLayout>') },
]);

test('parseZipEntries and readEntryData round-trip stored and deflate entries', () => {
  const buf = sampleApk();
  const entries = parseZipEntries(buf);
  assert.deepEqual(entries.map(e => e.name), ['classes.dex', 'classes2.dex', 'assets/config.json', 'res/layout.xml']);
  const stored = entries.find(e => e.name === 'assets/config.json');
  assert.equal(stored.method, 0);
  assert.match(readEntryData(buf, stored).data.toString(), /EncryptedSharedPreferences/);
  const deflated = entries.find(e => e.name === 'classes.dex');
  assert.equal(deflated.method, 8);
  assert.match(readEntryData(buf, deflated).data.toString(), /AndroidKeyStore/);
});

test('scanBytesForIndicators counts only indicators that are present', () => {
  const hits = scanBytesForIndicators(Buffer.from('AndroidKeyStore AndroidKeyStore scrypt'));
  assert.equal(hits.get('AndroidKeyStore'), 2);
  assert.equal(hits.get('scrypt'), 1);
  assert.equal(hits.has('BiometricPrompt'), false);
});

test('analyzeApkBuffer reports present indicators, their entries, and categories, and nothing absent', () => {
  const report = analyzeApkBuffer(sampleApk());
  const ids = report.findings.map(f => f.id);
  for (const expected of ['AndroidKeyStore', 'KeyGenParameterSpec', 'PBKDF2WithHmacSHA256', 'AES/GCM/NoPadding',
    'secp256k1', "m/44'/195'", 'MnemonicCode', 'web3j', 'scrypt', 'EncryptedSharedPreferences', 'MasterKey']) {
    assert.ok(ids.includes(expected), `expected finding ${expected}`);
  }
  // Absent indicators must never be invented.
  for (const absent of ['BiometricPrompt', 'StrongBox', 'Argon2', 'bcrypt', 'SQLCipher']) {
    assert.equal(ids.includes(absent), false, `must not report absent ${absent}`);
  }
  const androidKeystore = report.findings.find(f => f.id === 'AndroidKeyStore');
  assert.equal(androidKeystore.occurrences, 2);
  assert.deepEqual(androidKeystore.entrySamples.map(s => s.entry).sort(), ['classes.dex', 'classes2.dex']);
  assert.deepEqual(report.categoriesPresent,
    ['android-keystore', 'cipher', 'encrypted-storage', 'hd-wallet', 'kdf']);
  assert.equal(report.zip.scannedEntries, 4);
});

test('oversized entries are skipped rather than scanned', () => {
  const report = analyzeApkBuffer(sampleApk(), { maxEntryBytes: 1 });
  assert.equal(report.findings.length, 0);
  assert.equal(report.zip.scannedEntries, 0);
  assert.equal(report.zip.skippedEntries, 4);
  assert.ok(report.zip.skipped.every(s => s.reason === 'too-large'));
});

test('zip64 entries are reported as skipped, not misread', () => {
  const buf = sampleApk();
  const entries = parseZipEntries(buf);
  assert.deepEqual(readEntryData(buf, { ...entries[0], zip64: true }), { skipped: 'zip64-unsupported' });
});

test('buildReport includes apk sha256, disclaimers, and a human summary', () => {
  const buf = sampleApk();
  const report = buildReport(buf, 'C:/tmp/TronLink.apk');
  assert.match(report.apk.sha256, /^[0-9a-f]{64}$/);
  assert.equal(report.apk.sizeBytes, buf.length);
  assert.ok(report.disclaimers.length >= 3);
  const text = summarize(report);
  assert.match(text, /categories present: android-keystore/);
  assert.match(text, /secp256k1/);
});

test('a non-ZIP input is rejected with a clear error', () => {
  assert.throws(() => parseZipEntries(Buffer.from('not a zip file at all')), /end-of-central-directory/);
});

test('an independently created ZIP (OS zip) is parsed and scanned the same way', t => {
  const { execFileSync } = require('node:child_process');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tl-apk-zip-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const srcDir = path.join(dir, 'src');
  fs.mkdirSync(srcDir);
  fs.writeFileSync(path.join(srcDir, 'classes.dex'), 'AndroidKeyStore KeyGenParameterSpec PBKDF2 scrypt secp256k1');
  fs.writeFileSync(path.join(srcDir, 'note.txt'), 'no indicators in this benign file');
  const zipPath = path.join(dir, 'app.zip');
  try {
    execFileSync('powershell.exe', ['-NoProfile', '-Command',
      `Compress-Archive -Path '${srcDir}\\*' -DestinationPath '${zipPath}' -Force`], { stdio: 'ignore' });
  } catch { t.skip('Compress-Archive unavailable'); return; }
  const report = analyzeApkBuffer(fs.readFileSync(zipPath));
  assert.equal(report.zip.skippedEntries, 0);
  assert.equal(report.zip.scannedEntries, 2);
  const ids = report.findings.map(f => f.id);
  for (const expected of ['AndroidKeyStore', 'KeyGenParameterSpec', 'PBKDF2', 'scrypt', 'secp256k1']) {
    assert.ok(ids.includes(expected), `expected ${expected} from OS zip`);
  }
});

test('the indicator catalog is well-formed (unique ids, known categories)', () => {
  const ids = INDICATORS.map(i => i.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(INDICATORS.every(i => i.id && i.category && i.note));
});

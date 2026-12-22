'use strict';
// Read-only static scan of a user-provided TronLink Android APK (a ZIP): which key-storage / KDF / HD-wallet
// API and algorithm names appear in its bytes, and in which entries. No unpacking of logic, no decryption, no
// deobfuscation, no network. String presence is an indicator, not proof of behavior (code may be obfuscated,
// and bundled third-party libraries contribute strings too). This tool does not download the APK.
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { createHash } = require('node:crypto');

const TOOL = 'tl-apk-static-analyze';
const VERSION = 1;

// Single source of truth. Each indicator is a literal ASCII substring searched in every entry's raw bytes.
const INDICATORS = [
  { id: 'AndroidKeyStore', category: 'android-keystore', note: '硬件支持的系统密钥库提供方' },
  { id: 'KeyGenParameterSpec', category: 'android-keystore', note: '生成受保护密钥的参数（用途、曲线、认证要求）' },
  { id: 'KeyProperties', category: 'android-keystore', note: '密钥用途/算法常量' },
  { id: 'setUserAuthenticationRequired', category: 'android-keystore', note: '取用密钥前要求用户认证' },
  { id: 'setIsStrongBoxBacked', category: 'android-keystore', note: '要求 StrongBox 安全芯片' },
  { id: 'StrongBox', category: 'android-keystore', note: 'StrongBox 安全芯片' },
  { id: 'BiometricPrompt', category: 'biometric', note: '生物识别确认' },
  { id: 'FingerprintManager', category: 'biometric', note: '旧版指纹接口' },
  { id: 'androidx/biometric', category: 'biometric', note: 'AndroidX 生物识别库' },
  { id: 'EncryptedSharedPreferences', category: 'encrypted-storage', note: '加密的 SharedPreferences' },
  { id: 'androidx/security/crypto', category: 'encrypted-storage', note: 'Jetpack Security（MasterKey/加密存储）' },
  { id: 'MasterKey', category: 'encrypted-storage', note: 'Jetpack Security 主密钥' },
  { id: 'net/sqlcipher', category: 'encrypted-storage', note: 'SQLCipher 加密数据库' },
  { id: 'SQLCipher', category: 'encrypted-storage', note: 'SQLCipher 加密数据库' },
  { id: 'PBKDF2', category: 'kdf', note: '口令派生函数' },
  { id: 'PBKDF2WithHmacSHA256', category: 'kdf', note: 'PBKDF2-HMAC-SHA256（JCA 名称）' },
  { id: 'PBKDF2WithHmacSHA512', category: 'kdf', note: 'PBKDF2-HMAC-SHA512（JCA 名称）' },
  { id: 'PBEWithHmac', category: 'kdf', note: 'PBE 口令派生（JCA 名称前缀）' },
  { id: 'scrypt', category: 'kdf', note: 'scrypt（抗并行的内存困难派生）' },
  { id: 'Argon2', category: 'kdf', note: 'Argon2（抗并行的内存困难派生）' },
  { id: 'bcrypt', category: 'kdf', note: 'bcrypt' },
  { id: 'AES/GCM/NoPadding', category: 'cipher', note: 'AES-GCM 认证加密' },
  { id: 'AES/CBC/PKCS5Padding', category: 'cipher', note: 'AES-CBC' },
  { id: 'AES/CBC/PKCS7Padding', category: 'cipher', note: 'AES-CBC' },
  { id: 'AES/CTR', category: 'cipher', note: 'AES-CTR' },
  { id: 'ChaCha20', category: 'cipher', note: 'ChaCha20' },
  { id: 'secp256k1', category: 'hd-wallet', note: 'TRON/以太坊使用的曲线' },
  { id: "m/44'/195'", category: 'hd-wallet', note: 'TRON 的 BIP44 派生路径' },
  { id: 'MnemonicCode', category: 'hd-wallet', note: 'bitcoinj 风格的 BIP39 助记词' },
  { id: 'bip39', category: 'hd-wallet', note: 'BIP39 助记词' },
  { id: 'bip44', category: 'hd-wallet', note: 'BIP44 派生' },
  { id: 'bitcoinj', category: 'hd-wallet', note: 'bitcoinj 库' },
  { id: 'web3j', category: 'hd-wallet', note: 'web3j 库' },
  { id: 'wallet.json', category: 'keystore-file', note: 'Web3 Secret Storage keystore' },
];

// --- Minimal ZIP reader: central directory is authoritative for sizes/method/offset (local headers may be
// zeroed when a data descriptor is used). Supports stored (0) and deflate (8). ZIP64 entries are reported, not read.
function findEndOfCentralDirectory(buf) {
  const min = 22, max = Math.min(buf.length, 22 + 0xffff);
  for (let i = buf.length - min; i >= buf.length - max && i >= 0; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) return i;
  }
  throw new Error('Not a ZIP/APK: end-of-central-directory not found');
}

function parseZipEntries(buf) {
  const eocd = findEndOfCentralDirectory(buf);
  const total = buf.readUInt16LE(eocd + 10);
  let offset = buf.readUInt32LE(eocd + 16);
  const entries = [];
  for (let i = 0; i < total; i++) {
    if (offset + 46 > buf.length || buf.readUInt32LE(offset) !== 0x02014b50) throw new Error('Corrupt central directory record');
    const method = buf.readUInt16LE(offset + 10);
    const compressedSize = buf.readUInt32LE(offset + 20);
    const uncompressedSize = buf.readUInt32LE(offset + 24);
    const nameLen = buf.readUInt16LE(offset + 28);
    const extraLen = buf.readUInt16LE(offset + 30);
    const commentLen = buf.readUInt16LE(offset + 32);
    const localHeaderOffset = buf.readUInt32LE(offset + 42);
    const name = buf.toString('utf8', offset + 46, offset + 46 + nameLen);
    const zip64 = compressedSize === 0xffffffff || uncompressedSize === 0xffffffff || localHeaderOffset === 0xffffffff;
    entries.push({ name, method, compressedSize, uncompressedSize, localHeaderOffset, zip64 });
    offset += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

function readEntryData(buf, entry, { maxEntryBytes = 64 * 1024 * 1024 } = {}) {
  if (entry.zip64) return { skipped: 'zip64-unsupported' };
  if (entry.compressedSize > maxEntryBytes) return { skipped: 'too-large' };
  const lh = entry.localHeaderOffset;
  if (lh + 30 > buf.length || buf.readUInt32LE(lh) !== 0x04034b50) return { skipped: 'bad-local-header' };
  const start = lh + 30 + buf.readUInt16LE(lh + 26) + buf.readUInt16LE(lh + 28);
  const slice = buf.subarray(start, start + entry.compressedSize);
  if (slice.length !== entry.compressedSize) return { skipped: 'truncated' };
  try {
    if (entry.method === 0) return { data: slice };
    if (entry.method === 8) return { data: zlib.inflateRawSync(slice) };
    return { skipped: `method-${entry.method}` };
  } catch { return { skipped: 'inflate-failed' }; }
}

function scanBytesForIndicators(data, indicators = INDICATORS) {
  const text = data.toString('latin1');
  const hits = new Map();
  for (const ind of indicators) {
    const count = text.split(ind.id).length - 1;
    if (count > 0) hits.set(ind.id, count);
  }
  return hits;
}

function analyzeApkBuffer(buf, { maxEntryBytes = 64 * 1024 * 1024, samplesPerIndicator = 5 } = {}) {
  const entries = parseZipEntries(buf);
  const byIndicator = new Map(INDICATORS.map(ind => [ind.id, { ...ind, occurrences: 0, entrySamples: [] }]));
  let scannedEntries = 0;
  const skipped = [];
  for (const entry of entries) {
    const { data, skipped: why } = readEntryData(buf, entry, { maxEntryBytes });
    if (!data) { skipped.push({ name: entry.name, reason: why }); continue; }
    scannedEntries++;
    for (const [id, count] of scanBytesForIndicators(data)) {
      const f = byIndicator.get(id);
      f.occurrences += count;
      if (f.entrySamples.length < samplesPerIndicator) f.entrySamples.push({ entry: entry.name, count });
    }
  }
  const findings = [...byIndicator.values()].filter(f => f.occurrences > 0)
    .sort((a, b) => a.category.localeCompare(b.category) || b.occurrences - a.occurrences);
  const categoriesPresent = [...new Set(findings.map(f => f.category))].sort();
  return {
    zip: { entries: entries.length, scannedEntries, skippedEntries: skipped.length, skipped: skipped.slice(0, 50) },
    findings, categoriesPresent,
  };
}

function buildReport(buf, apkPath, options = {}) {
  return {
    tool: TOOL, version: VERSION, generatedAt: new Date().toISOString(),
    apk: { path: apkPath, sizeBytes: buf.length, sha256: createHash('sha256').update(buf).digest('hex') },
    ...analyzeApkBuffer(buf, options),
    disclaimers: [
      '静态字符串扫描是线索，不是行为证明：代码可能被混淆/加壳，匹配也可能来自打包进来的第三方库。',
      '数值型派生参数（如 PBKDF2 迭代次数）通常是字节码常量，不是明文字符串，本扫描一般看不到。',
      '仅分析本机已有、你有权分析的安装包；本工具不下载 APK，不解密、不脱壳、不执行其中代码。',
    ],
  };
}

function summarize(report) {
  const lines = [
    `${report.tool} v${report.version}  ${report.apk.path}`,
    `sha256 ${report.apk.sha256}  ${(report.apk.sizeBytes / 1048576).toFixed(1)} MiB`,
    `entries ${report.zip.entries}  scanned ${report.zip.scannedEntries}  skipped ${report.zip.skippedEntries}`,
    `categories present: ${report.categoriesPresent.join(', ') || '(none)'}`,
  ];
  let category = null;
  for (const f of report.findings) {
    if (f.category !== category) { category = f.category; lines.push(`[${category}]`); }
    lines.push(`  ${f.id.padEnd(30)} x${f.occurrences}  ${f.entrySamples.map(s => s.entry).slice(0, 3).join(', ')}`);
  }
  return lines.join('\n');
}

if (require.main === module) {
  const apkPath = process.argv[2];
  const outIndex = process.argv.indexOf('--out');
  if (!apkPath || apkPath.startsWith('--')) {
    console.error('Usage: node scripts/tl-apk-static-analyze.cjs <path to TronLink.apk> [--out <report.json>]');
    process.exit(2);
  }
  if (!fs.existsSync(apkPath)) { console.error(`APK not found: ${apkPath}`); process.exit(2); }
  const buf = fs.readFileSync(apkPath);
  let report;
  try { report = buildReport(buf, path.resolve(apkPath)); }
  catch (e) { console.error(String(e.message || e)); process.exit(1); }
  const outFile = outIndex >= 0 && process.argv[outIndex + 1]
    ? process.argv[outIndex + 1]
    : path.join('cache', 'apk-analysis', `${path.basename(apkPath)}-${report.apk.sha256.slice(0, 12)}.json`);
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, JSON.stringify(report, null, 2));
  console.log(summarize(report));
  console.log(`\nreport written: ${outFile}`);
}

module.exports = {
  INDICATORS, TOOL, VERSION,
  parseZipEntries, readEntryData, scanBytesForIndicators, analyzeApkBuffer, buildReport, summarize,
};

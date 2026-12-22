const fs = require('fs');
const { parseZipEntries, readEntryData } = require('./tl-apk-static-analyze.cjs');

const DEFAULT_DEX = 'classes6.dex';
const DEFAULT_SO = 'lib/arm64-v8a/libtcx.so';

const DEX_FOCUS = /consenlabs\/imtoken\/nativemodule\/tcx\/|setUserAuthenticationRequired|setBlockModes|setEncryptionPaddings|^AndroidKeyStore$|^AES\/CBC\/PKCS7Padding$|^biometrics_password$|^check_biometric_mode$|^encryptData$|^decryptData$/;

const STRUCT_ANCHORS = [
  'struct LegacyKeystore',
  'struct Pbkdf2Params',
  'struct SCryptParams',
  'struct EncPair',
  'struct CipherParams',
  'struct OldMetadata',
  'only support version',
  'aes-128-ctr',
  'pk keystore must',
];

const DIGIT_TOKENS = ['1024', '2048', '4096', '8192', '10240', '16384', '32768', '65536', '262144', '1048576'];

function dexStrings(b) {
  if (b.toString('latin1', 0, 4) !== 'dex\n') {
    throw new Error(`not a dex (magic ${JSON.stringify(b.toString('latin1', 0, 8))})`);
  }
  const count = b.readUInt32LE(0x38);
  const table = b.readUInt32LE(0x3c);
  const out = [];
  for (let i = 0; i < count; i++) {
    let o = b.readUInt32LE(table + i * 4);
    while (b[o] & 0x80) o += 1;
    o += 1;
    const end = b.indexOf(0, o);
    out.push(b.toString('utf8', o, end < 0 ? o : end));
  }
  return out;
}

function printableRuns(b) {
  return b.toString('latin1').match(/[\x20-\x7e]{5,}/g) || [];
}

function boundedDigitCount(text, token) {
  const re = new RegExp(`(?<!\\d)${token}(?!\\d)`, 'g');
  return (text.match(re) || []).length;
}

function windowAround(runs, anchor) {
  const run = runs.find((r) => r.includes(anchor));
  if (!run) return null;
  const at = run.indexOf(anchor);
  return run.slice(Math.max(0, at - 80), at + anchor.length + 140);
}

function focusDexStrings(strings) {
  return [...new Set(strings.filter((s) => s.length > 2 && s.length < 220 && DEX_FOCUS.test(s)))].sort();
}

function probeBuffers({ dex, so }) {
  const dexFocused = dex ? focusDexStrings(dexStrings(dex)) : [];
  const runs = so ? printableRuns(so) : [];
  const windows = {};
  for (const anchor of STRUCT_ANCHORS) windows[anchor] = windowAround(runs, anchor);
  const soText = so ? so.toString('latin1') : '';
  const digitCounts = {};
  for (const token of DIGIT_TOKENS) digitCounts[token] = boundedDigitCount(soText, token);
  return { dexFocused, windows, digitCounts, printableRuns: runs.length };
}

function loadEntry(buf, entries, name) {
  const entry = entries.find((e) => e.name === name);
  if (!entry) return { name, missing: true };
  const out = readEntryData(buf, entry);
  if (!out.data) return { name, skipped: out.skipped };
  return { name, data: out.data };
}

function probeApkBuffer(buf, { dexEntry = DEFAULT_DEX, soEntry = DEFAULT_SO } = {}) {
  const entries = parseZipEntries(buf);
  const dex = loadEntry(buf, entries, dexEntry);
  const so = loadEntry(buf, entries, soEntry);
  const probed = probeBuffers({ dex: dex.data, so: so.data });
  return {
    dexEntry,
    soEntry,
    dexStatus: dex.missing ? 'missing' : dex.skipped ? `skipped:${dex.skipped}` : 'ok',
    soStatus: so.missing ? 'missing' : so.skipped ? `skipped:${so.skipped}` : 'ok',
    soBytes: so.data ? so.data.length : 0,
    ...probed,
  };
}

function summarizeProbe(report) {
  const lines = [
    `dex ${report.dexEntry} ${report.dexStatus}`,
    `so  ${report.soEntry} ${report.soStatus}  ${report.soBytes} bytes  printable ${report.printableRuns}`,
    '',
    `-- dex strings (${report.dexFocused.length}) --`,
    ...report.dexFocused,
    '',
    '-- struct windows --',
  ];
  for (const [anchor, window] of Object.entries(report.windows)) {
    lines.push(`[${anchor}] ${window == null ? 'absent' : ''}`);
    if (window) lines.push(`  ${window}`);
  }
  lines.push('', '-- digit tokens bounded by non-digits --');
  for (const [token, count] of Object.entries(report.digitCounts)) lines.push(`${token} x${count}`);
  return lines.join('\n');
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const apkPath = args.find((a) => !a.startsWith('--'));
  const flag = (name) => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : undefined;
  };
  if (!apkPath) {
    console.error(`Usage: node scripts/apk-probe.cjs <apk> [--dex ${DEFAULT_DEX}] [--so ${DEFAULT_SO}]`);
    process.exit(2);
  }
  if (!fs.existsSync(apkPath)) {
    console.error(`APK not found: ${apkPath}`);
    process.exit(2);
  }
  let report;
  try {
    report = probeApkBuffer(fs.readFileSync(apkPath), { dexEntry: flag('--dex'), soEntry: flag('--so') });
  } catch (e) {
    console.error(String(e.message || e));
    process.exit(1);
  }
  console.log(summarizeProbe(report));
  if (report.dexStatus !== 'ok' && report.soStatus !== 'ok') process.exit(1);
}

module.exports = {
  DEFAULT_DEX,
  DEFAULT_SO,
  STRUCT_ANCHORS,
  DIGIT_TOKENS,
  dexStrings,
  printableRuns,
  boundedDigitCount,
  windowAround,
  focusDexStrings,
  probeBuffers,
  probeApkBuffer,
  summarizeProbe,
};

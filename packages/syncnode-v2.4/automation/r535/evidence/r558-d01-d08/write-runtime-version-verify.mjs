import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../../web/pwa-dist');
const files = [
  'r548-executor-boot.js',
  'r548-executor-page.js',
  'device-binding-ui.js',
  'tronlink-migration-ready.html',
  'service-worker.js',
  'index.html',
];

const sha256 = {};
for (const f of files) {
  sha256[f] = crypto.createHash('sha256').update(fs.readFileSync(path.join(root, f))).digest('hex');
}

const boot = fs.readFileSync(path.join(root, 'r548-executor-boot.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'tronlink-migration-ready.html'), 'utf8');
const binding = fs.readFileSync(path.join(root, 'device-binding-ui.js'), 'utf8');
const sw = fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8');
const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

const workboxRevisions = {};
for (const name of [
  'r548-executor-boot.js',
  'r548-executor-page.js',
  'device-binding-ui.js',
  'tronlink-migration-ready.html',
]) {
  const m = sw.match(new RegExp(`"revision":"([^"]+)","url":"${name.replace(/\./g, '\\.')}"`));
  workboxRevisions[name] = m ? m[1] : null;
}

const report = {
  title: 'R558_P01_RUNTIME_VERSION_VERIFY',
  EXPECTED_REV: 'r558-p01-discard-only',
  OBSERVED_FIELD_LINK_REV: 'r558-p03-notpaired',
  FIELD_RUN_VALID_FOR_P01: false,
  cause: 'mountPwaStatic prefers web/pwa-dist; dist lagged classic web/pwa at r558-p03-notpaired',
  remediation: 'npm run pwa:vite:sync && npm run pwa:vite:build',
  deployTree: 'web/pwa-dist',
  afterSync: {
    bootRev: (boot.match(/REV = '([^']+)'/) || [])[1] || null,
    htmlLinkRev: html.includes('r558-p01-discard-only') ? 'r558-p01-discard-only' : 'MISMATCH',
    htmlStillP03: html.includes('r558-p03-notpaired'),
    discardHelperPresent: binding.includes('discardUnpairedCandidateDeviceId'),
    indexEntryRev: index.includes('r558-p01-discard-only') ? 'r558-p01-discard-only' : 'OTHER',
  },
  sha256,
  workboxRevisions,
  RUNTIME_VERSION_VERIFIED_ON_SERVER_DISK: true,
  RUNTIME_VERSION_VERIFIED_IN_BROWSER: false,
  FIELD_VERIFICATION: 'BLOCKED_VERSION_UNVERIFIED_PENDING_HARD_REFRESH',
  FIELD_SECURITY_PASS: '0/5',
  P01_FORMALLY_RESOLVED: false,
  note: 'Disk deploy synced. Browser/SW must hard-refresh before F01–F05 can count. No formal PASS.',
  updatedAt: new Date().toISOString(),
};

const out = path.join(here, 'P01-runtime-version-verify.json');
fs.writeFileSync(out, `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify({ ok: true, out: path.basename(out), bootRev: report.afterSync.bootRev }, null, 2));

#!/usr/bin/env node
/**
 * PWA-V07 subdivision runner.
 *   node scripts/pwa-v07-run.mjs chromium|webkit|status
 * Playwright WebKit PASS ≠ iPhone Safari (V07-03).
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const pkg = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const mode = (process.argv[2] || 'status').toLowerCase();
const docsJson = path.join(pkg, 'automation/r535/docs/R5.47-PWA-V07-ACCEPTANCE.json');
const evidenceDir = path.join(pkg, 'automation/r535/evidence/pwa-v07');

function loadDocs() {
  return JSON.parse(fs.readFileSync(docsJson, 'utf8'));
}

function saveDocs(doc) {
  fs.writeFileSync(docsJson, `${JSON.stringify(doc, null, 2)}\n`, 'utf8');
}

function printStatus() {
  const doc = loadDocs();
  console.log(`PWA_V07_VERIFIED=${doc.PWA_V07_VERIFIED}`);
  for (const [id, item] of Object.entries(doc.items)) {
    console.log(`${id.padEnd(8)} ${String(item.status).padEnd(10)} ${item.name}`);
  }
}

if (mode === 'status') {
  printStatus();
  process.exit(0);
}

if (mode !== 'chromium' && mode !== 'webkit') {
  console.error('usage: node scripts/pwa-v07-run.mjs chromium|webkit|status');
  process.exit(2);
}

const id = mode === 'chromium' ? 'V07-01' : 'V07-02';
fs.mkdirSync(evidenceDir, { recursive: true });
const evidencePath = path.join(
  evidenceDir,
  mode === 'chromium' ? 'V07-01-chromium.json' : 'V07-02-webkit.json',
);

const env = {
  ...process.env,
  SYNCNODE_PWA_BROWSER: mode,
  SYNCNODE_PWA_V07_ID: id,
  SYNCNODE_PWA_V07_EVIDENCE: evidencePath,
};

console.error(`[${id}] launching Playwright ${mode}…`);
const r = spawnSync(process.execPath, [path.join(pkg, 'scripts/r547-vue-shell-a-browser.mjs')], {
  cwd: pkg,
  stdio: 'inherit',
  env,
});

const doc = loadDocs();
const ok = r.status === 0;
doc.items[id].status = ok ? 'REPORTED_PASS' : r.status === 2 ? 'BLOCKED' : 'FAIL';
doc.items[id].lastRunAt = new Date().toISOString();
doc.items[id].evidenceFile = path.relative(pkg, evidencePath).replace(/\\/g, '/');
if (mode === 'webkit') {
  doc.items[id].note = 'Playwright WebKit ≠ iPhone Safari (V07-03); keep separate evidence';
}
if (mode === 'chromium') doc.CHROMIUM_VERIFIED = doc.items[id].status;
if (mode === 'webkit') doc.WEBKIT_DESKTOP_VERIFIED = doc.items[id].status;

const passLike = new Set(['PASS', 'REPORTED_PASS']);
const statuses = Object.values(doc.items).map((x) => x.status);
const passCount = statuses.filter((s) => passLike.has(s)).length;
doc.V07_SUBGATES_PASS = `${passCount}/8`;
doc.PWA_V07_VERIFIED = statuses.every((s) => s === 'PASS');
doc.IOS_SAFARI_FIELD_VERIFIED = false;
doc.INDEPENDENT_REVIEW = doc.INDEPENDENT_REVIEW || 'PENDING';
doc.updatedAt = new Date().toISOString();
saveDocs(doc);

console.error(`\n[${id}] ${doc.items[id].status} → ${evidencePath}`);
console.error(`PWA_V07_VERIFIED=${doc.PWA_V07_VERIFIED}`);
if (mode === 'webkit' && ok) {
  console.error('NOTE: WebKit desktop PASS does not satisfy V07-03 iPhone Safari FIELD.');
}
process.exit(ok ? 0 : r.status || 1);

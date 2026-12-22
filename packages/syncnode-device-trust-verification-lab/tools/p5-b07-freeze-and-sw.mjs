#!/usr/bin/env node
/**
 * B07-01 Batch06 freeze + B07-02 SW01/SW02 capture for web/pwa-dist/service-worker.js.
 * Does NOT restore or overwrite the drifted file; only copies and hashes.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const lab = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const v2 = path.resolve(lab, '..', 'syncnode-v2.4');
const ev = path.join(lab, 'evidence', 'p5-device-trust-regression');
const b6 = path.join(ev, 'batch06');
const b7 = path.join(ev, 'batch07');
const freeze = path.join(b7, '00-BASELINE');
const swDir = path.join(b7, '01-IR04-SERVICE-WORKER');
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');

for (const d of [
  freeze,
  swDir,
  path.join(b7, '02-A-FAMILY-FAILURES'),
  path.join(b7, '03-C-FAMILY-FAILURES'),
  path.join(b7, '04-BROWSER-OBSERVATION'),
  path.join(b7, '05-INDEPENDENT-REVIEW'),
  path.join(b7, '06-LAB-REGRESSION'),
  path.join(b7, '07-RELEASE-GATES'),
]) {
  fs.mkdirSync(d, {recursive: true});
}

// ---- B07-01 freeze Batch06 ----
const all = [];
(function walk(d) {
  for (const e of fs.readdirSync(d, {withFileTypes: true})) {
    const f = path.join(d, e.name);
    if (e.isDirectory()) walk(f);
    else all.push(f);
  }
})(b6);
all.sort();
fs.writeFileSync(
  path.join(freeze, 'B07-01-BATCH06-FROZEN-SHA256.txt'),
  all.map((f) => `${sha(f)}  batch06/${path.relative(b6, f).replace(/\\/g, '/')}`).join('\n') + '\n',
);
for (const f of ['STATUS.json', 'ACCEPTANCE.json', 'P5-BATCH06-REPORT.zh.md', 'BATCH06-CHANGED-FILES-SHA256.txt', 'IR04-server-web-unchanged-since-batch03.txt']) {
  fs.copyFileSync(path.join(b6, f), path.join(freeze, `BATCH06-${f}`));
}

// ---- SW01 current ----
const swRel = path.join('web', 'pwa-dist', 'service-worker.js');
const swCur = path.join(v2, swRel);
const curCopy = path.join(swDir, 'CURRENT-service-worker.js');
fs.copyFileSync(swCur, curCopy);
const curSha = sha(curCopy);
const curStat = fs.statSync(swCur);
fs.writeFileSync(
  path.join(swDir, 'SW01-CURRENT-SHA256.txt'),
  `${curSha}  CURRENT-service-worker.js\nsize=${curStat.size}\nmtime=${curStat.mtime.toISOString()}\nsource=${swRel.replace(/\\/g, '/')}\n`,
);

// ---- SW02 baseline from Batch03 tree hash + recover content if possible ----
const after = path.join(ev, 'batch03', 'ST01-tree-hashes-AFTER-batch03.sha256');
const baselineLine = fs
  .readFileSync(after, 'utf8')
  .split(/\r?\n/)
  .find((l) => /pwa-dist[\\/]service-worker\.js$/i.test(l.trim()));
if (!baselineLine) throw new Error('baseline hash line not found in Batch03 tree hashes');
const bm = /^([0-9a-fA-F]{64}) [ *](.+)$/.exec(baselineLine.trim());
const baselineSha = bm[1].toLowerCase();
fs.writeFileSync(path.join(swDir, 'SW02-BASELINE-HASH-FROM-BATCH03.txt'), `${baselineSha}  ${bm[2].trim().replace(/\\/g, '/')}\n`);

// Try to find a frozen copy of the baseline content (git, evidence archives). Do NOT invent one.
const candidates = [
  path.join(ev, 'batch03'), // may contain tree copies
];
let baselineFound = null;
for (const root of candidates) {
  if (!fs.existsSync(root)) continue;
  (function walk(d) {
    for (const e of fs.readdirSync(d, {withFileTypes: true})) {
      const f = path.join(d, e.name);
      if (e.isDirectory()) walk(f);
      else if (/service-worker\.js$/i.test(e.name) && sha(f) === baselineSha) baselineFound = f;
    }
  })(root);
}
// Also check if CURRENT accidentally matches (it should not)
if (!baselineFound && curSha === baselineSha) baselineFound = curCopy;

const swSrc = path.join(v2, 'web', 'pwa', 'service-worker.js');
const swSrcSha = fs.existsSync(swSrc) ? sha(swSrc) : null;
fs.writeFileSync(
  path.join(swDir, 'SW02-BASELINE-CONTENT-STATUS.txt'),
  [
    `baselineSha=${baselineSha}`,
    `currentSha=${curSha}`,
    `currentMatchesBaseline=${curSha === baselineSha}`,
    `baselineContentLocated=${Boolean(baselineFound)}`,
    baselineFound ? `baselineContentPath=${baselineFound}` : 'baselineContentPath=',
    `web/pwa/service-worker.js (source, not dist) sha=${swSrcSha ?? 'MISSING'}`,
    'NOTE: If baseline content is not located, SW03 will still compare hashes and SW04-SW07 will rebuild; do NOT restore CURRENT from a fabricated baseline.',
    '',
  ].join('\n'),
);
if (baselineFound) {
  fs.copyFileSync(baselineFound, path.join(swDir, 'BASELINE-service-worker.js'));
}

console.log(
  JSON.stringify({
    batch06Files: all.length,
    currentSha: curSha,
    baselineSha,
    drift: curSha !== baselineSha,
    baselineContentLocated: Boolean(baselineFound),
    sourceSha: swSrcSha,
  }),
);

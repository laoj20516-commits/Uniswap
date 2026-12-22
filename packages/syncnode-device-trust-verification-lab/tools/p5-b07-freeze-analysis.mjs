#!/usr/bin/env node
/**
 * STEP01 — freeze Batch07 analysis artifacts (hashes only; no product changes).
 * Usage: node tools/p5-b07-freeze-analysis.mjs
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const lab = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const b7 = path.join(lab, 'evidence', 'p5-device-trust-regression', 'batch07');
const freeze = path.join(b7, '00-ANALYSIS-FREEZE');
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');

fs.mkdirSync(freeze, {recursive: true});
const all = [];
(function walk(d) {
  for (const e of fs.readdirSync(d, {withFileTypes: true})) {
    const f = path.join(d, e.name);
    if (e.isDirectory()) {
      if (path.basename(f) === '00-ANALYSIS-FREEZE') continue; // do not hash self
      if (path.basename(f) === 'SW06-REBUILD-STAGING') continue; // large rebuild tree; hashed separately via SW06-REBUILT copy
      if (path.basename(f) === '06-EVIDENCE-ERRATA') continue; // separate errata package (SHA256SUMS-ERRATA-01); do not absorb into STEP01 freeze
      walk(f);
    } else all.push(f);
  }
})(b7);
all.sort();
const lines = all.map((f) => `${sha(f)}  batch07/${path.relative(b7, f).replace(/\\/g, '/')}`);
fs.writeFileSync(path.join(freeze, 'B07-STEP01-ANALYSIS-FROZEN-SHA256.txt'), lines.join('\n') + '\n');
console.log(JSON.stringify({frozenFiles: all.length, out: path.join(freeze, 'B07-STEP01-ANALYSIS-FROZEN-SHA256.txt')}));

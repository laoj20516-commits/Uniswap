#!/usr/bin/env node
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const lab = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const v2 = path.resolve(lab, '..', 'syncnode-v2.4');
const after = path.join(lab, 'evidence/p5-device-trust-regression/batch03/ST01-tree-hashes-AFTER-batch03.sha256');
const outPath = path.join(lab, 'evidence/p5-device-trust-regression/batch06/IR04-server-web-unchanged-since-batch03.txt');
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
let checked = 0;
let mismatch = 0;
let missing = 0;
const changed = [];
for (const line of fs.readFileSync(after, 'utf8').split(/\r?\n/)) {
  const m = /^([0-9a-fA-F]{64}) [ *](.+)$/.exec(line.trim());
  if (!m) continue;
  const rel = m[2].trim().replace(/\\/g, '/');
  if (!/^(server|web)\//i.test(rel)) continue;
  const file = path.join(v2, ...rel.split('/'));
  checked++;
  if (!fs.existsSync(file)) {
    missing++;
    continue;
  }
  if (sha(file) !== m[1].toLowerCase()) {
    mismatch++;
    changed.push(rel);
  }
}
const checkedAt = new Date().toISOString();
fs.writeFileSync(outPath, `server/web entries=${checked} changed=${mismatch} missing=${missing} (re-run after Batch06, vs ST01-tree-hashes-AFTER-batch03.sha256; checked ${checkedAt})\n`);
console.log(JSON.stringify({checked, mismatch, missing, changed: changed.slice(0, 20), checkedAt}));

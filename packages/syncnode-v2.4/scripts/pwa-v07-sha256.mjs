#!/usr/bin/env node
/**
 * Write automation/r535/evidence/pwa-v07/SHA256SUMS for evidence JSON files.
 * Does not mark FIELD items PASS.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../automation/r535/evidence/pwa-v07',
);

const files = fs
  .readdirSync(dir)
  .filter((f) => f.endsWith('.json') || f === 'README.zh.md')
  .sort();

const lines = [];
for (const f of files) {
  if (f === 'SHA256SUMS') continue;
  const buf = fs.readFileSync(path.join(dir, f));
  const hash = crypto.createHash('sha256').update(buf).digest('hex');
  lines.push(`${hash}  ${f}`);
}

const out = path.join(dir, 'SHA256SUMS');
fs.writeFileSync(out, `${lines.join('\n')}\n`, 'utf8');
console.error(`wrote ${out} (${lines.length} entries)`);

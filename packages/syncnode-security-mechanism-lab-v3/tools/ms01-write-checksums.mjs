#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const targets = [
  'STATUS.json',
  'UPSTREAM-MANIFEST.json',
  'gates/MS01-GATES.json',
  'upstream/UPSTREAM-CANDIDATES.json',
  'evidence/ms01',
  'licenses',
];

const lines = [];
function walk(p) {
  const st = statSync(p);
  if (st.isDirectory()) {
    for (const n of readdirSync(p).sort()) walk(join(p, n));
    return;
  }
  if (!st.isFile()) return;
  if (p.endsWith('SHA256SUMS.txt')) return;
  const hash = createHash('sha256').update(readFileSync(p)).digest('hex');
  const rel = relative(root, p).replace(/\\/g, '/');
  lines.push(`${hash}  ${rel}`);
}

for (const t of targets) walk(join(root, t));
lines.sort((a, b) => a.split('  ')[1].localeCompare(b.split('  ')[1]));
const out = join(root, 'evidence', 'ms01', 'SHA256SUMS.txt');
writeFileSync(out, lines.join('\n') + '\n');
console.log(`wrote ${out} (${lines.length} files)`);

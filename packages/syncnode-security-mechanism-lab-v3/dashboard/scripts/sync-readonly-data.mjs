#!/usr/bin/env node
/** Copy lab JSON snapshots into dashboard/public/data for read-only Vue PWA. */
import { copyFileSync, mkdirSync, existsSync, writeFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const dash = join(here, '..');
const lab = join(dash, '..');
const out = join(dash, 'public', 'data');
mkdirSync(out, { recursive: true });

const files = [
  ['STATUS.json', 'STATUS.json'],
  ['gates/MS01-GATES.json', 'MS01-GATES.json'],
  ['acceptance/G01-G24/G01-G24-ACCEPTANCE.json', 'G01-G24-ACCEPTANCE.json'],
  ['UPSTREAM-MANIFEST.json', 'UPSTREAM-MANIFEST.json'],
];

const copied = [];
for (const [rel, name] of files) {
  const src = join(lab, rel);
  if (!existsSync(src)) {
    console.warn('skip missing', rel);
    continue;
  }
  copyFileSync(src, join(out, name));
  copied.push(name);
}

const evidenceDir = join(lab, 'evidence', 'ms01');
const evidenceIndex = [];
if (existsSync(evidenceDir)) {
  for (const name of readdirSync(evidenceDir).sort()) {
    if (!name.endsWith('.json') && name !== 'SHA256SUMS.txt') continue;
    const destName = `evidence-ms01-${name}`;
    copyFileSync(join(evidenceDir, name), join(out, destName));
    evidenceIndex.push({ id: name, file: destName });
    copied.push(destName);
  }
}

writeFileSync(
  join(out, 'index.json'),
  JSON.stringify(
    {
      syncedAt: new Date().toISOString(),
      readOnly: true,
      productionWalletAccess: false,
      files: copied,
      evidence: evidenceIndex,
      note: 'Snapshots only — not live product PWA; does not modify R5.46–R5.48',
    },
    null,
    2,
  ),
);
console.log(`synced ${copied.length + 1} files → public/data`);

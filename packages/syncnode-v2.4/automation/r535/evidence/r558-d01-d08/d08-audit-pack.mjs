#!/usr/bin/env node
/**
 * R5.58 D08 — evidence pack: list JSON artifacts + SHA-256. Does not claim formal PASS.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const files = fs
  .readdirSync(here)
  .filter((f) => f.endsWith('.json') || f.endsWith('.mjs') || f.endsWith('.md'))
  .filter((f) => f !== 'SHA256SUMS' && f !== 'D08-audit-pack.json')
  .sort();

const entries = [];
for (const f of files) {
  const buf = fs.readFileSync(path.join(here, f));
  entries.push({
    file: f,
    sha256: crypto.createHash('sha256').update(buf).digest('hex'),
    bytes: buf.length,
  });
}

const sums = entries.map((e) => `${e.sha256}  ${e.file}`).join('\n') + '\n';
fs.writeFileSync(path.join(here, 'SHA256SUMS'), sums, 'utf8');

const pack = {
  id: 'D08',
  status: 'NOT_RUN',
  labPackGenerated: true,
  PASS_CLAIMED: false,
  independentReview: 'PENDING',
  generatedAt: new Date().toISOString(),
  artifacts: entries,
  requiredForFormalPass: [
    'independent_read_of_lab_result_json',
    'independent_read_of_lab_source_mjs',
    'sha256_verify_match',
    'reviewer_signoff',
  ],
  relatedLabs: [
    'D01-D02-independent-lab-results.json',
    'D03-D06-independent-lab-results.json',
    'D07-independent-lab-results.json',
  ],
  note: 'Pack + checksums only. Formal D08 PASS requires independent review completion.',
};

fs.writeFileSync(path.join(here, 'D08-audit-pack.json'), `${JSON.stringify(pack, null, 2)}\n`, 'utf8');
// refresh SHA256SUMS including pack itself
const all = fs
  .readdirSync(here)
  .filter((f) => f.endsWith('.json') || f.endsWith('.mjs') || f.endsWith('.md'))
  .filter((f) => f !== 'SHA256SUMS')
  .sort();
const lines = [];
for (const f of all) {
  const buf = fs.readFileSync(path.join(here, f));
  lines.push(`${crypto.createHash('sha256').update(buf).digest('hex')}  ${f}`);
}
fs.writeFileSync(path.join(here, 'SHA256SUMS'), `${lines.join('\n')}\n`, 'utf8');

console.log(
  JSON.stringify(
    {
      ok: true,
      pack: path.join(here, 'D08-audit-pack.json'),
      sha256sums: path.join(here, 'SHA256SUMS'),
      count: lines.length,
      PASS_CLAIMED: false,
      independentReview: 'PENDING',
    },
    null,
    2,
  ),
);

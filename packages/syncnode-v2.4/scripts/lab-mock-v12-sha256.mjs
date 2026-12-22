/**
 * G10 helper: SHA-256 of Unified Mock Wallet v1.2 acceptance artifacts (not a release claim).
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'automation/r535/evidence/unified-mock-wallet-v1.2');
const files = [
  'test-v25/lab-mock-api.test.mjs',
  'test-v25/lab-mock-api.at01-at40.test.mjs',
  'server/lab/mock-lab-service.mjs',
  'server/lab/http.mjs',
  'automation/r535/docs/R5.48-UNIFIED-MOCK-WALLET-INTEGRATION-v1.2.zh.md',
  'automation/r535/evidence/unified-mock-wallet-v1.2/STATUS.json',
  'automation/r535/evidence/unified-mock-wallet-v1.2/FIELD-ACCEPTANCE.json',
  'automation/r535/evidence/unified-mock-wallet-v1.2/FINAL-ACCEPTANCE.json',
  'automation/r535/evidence/unified-mock-wallet-v1.2/FINAL-REPORT.zh-CN.md',
  'automation/r535/evidence/unified-mock-wallet-v1.2/regression/GATE-RUN.json',
  'automation/r535/evidence/unified-mock-wallet-v1.2/release-gates/GATES.json',
  'automation/r535/evidence/unified-mock-wallet-v1.2/independent-review/REVIEW-RESULT.json',
];

const lines = [];
for (const rel of files) {
  const abs = path.join(root, rel);
  if (!fs.existsSync(abs)) {
    console.error('missing', rel);
    process.exit(1);
  }
  const hash = createHash('sha256').update(fs.readFileSync(abs)).digest('hex');
  lines.push(`${hash}  ${rel.replace(/\\/g, '/')}`);
}

const out = path.join(outDir, 'SHA256SUMS.txt');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(out, `${lines.join('\n')}\n`);
console.log(`wrote ${out}`);
console.log(lines.join('\n'));

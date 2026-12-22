/**
 * V04 — SHA-256 of R5.59 validator / enforcement / evidence (no secrets).
 */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../..');
const files = [
  'web/pwa/device-trust-validator.js',
  'server/device-trust-enforcement.mjs',
  'server/device-trust-snapshot.mjs',
  'server/device-binding-routes.mjs',
  'server/v25-workflow.mjs',
  'web/pwa/device-binding-ui.js',
  'automation/r548/tests/device-trust-validator.test.mjs',
  'automation/r548/tests/device-trust-enforcement.test.mjs',
  'automation/r548/tests/device-trust-snapshot.test.mjs',
  'automation/r535/docs/R5.59-DEVICE-TRUST-CONSISTENCY.zh.md',
  'automation/r535/docs/R5.59-DEVICE-TRUST-CONSISTENCY.json',
  'automation/r535/docs/R5.59-STATUS-BASELINE.zh.md',
  'automation/r535/docs/R5.59.1-TRUST-SNAPSHOT.zh.md',
  'automation/r535/evidence/r559-device-trust/FIELD-TZGYY-orphan-candidate.json',
  'automation/r535/evidence/r559-device-trust/FIELD-F01-F06-RUNBOOK.zh.md',
  'automation/r535/evidence/r559-device-trust/FIELD-F01-F06-observation.json',
  'automation/r535/evidence/r559-device-trust/SOURCE-REVIEW-R559.1.zh.md',
  'automation/r535/evidence/r559-device-trust/A04-COVERAGE-INVENTORY.zh.md',
  'automation/r548/tests/device-trust-a04-coverage.test.mjs',
  'automation/r548/tests/device-trust-f07-f09-lab.test.mjs',
  'server/account-key-vault-routes.mjs',
  'automation/r535/evidence/r559-device-trust/V01-V04-acceptance.json',
  'automation/r535/evidence/r559-device-trust/F01-F10-acceptance.json',
  'automation/r535/evidence/r559-device-trust/F07-F09-acceptance.json',
  'automation/r535/evidence/r559-device-trust/S01-S03-readonly-reconcile.json',
  'automation/r535/evidence/r559-device-trust/S08-audit.json',
];

const lines = [];
for (const rel of files) {
  const abs = path.join(root, rel);
  if (!fs.existsSync(abs)) {
    console.error('missing', rel);
    process.exitCode = 1;
    continue;
  }
  const hash = createHash('sha256').update(fs.readFileSync(abs)).digest('hex');
  lines.push(`${hash}  ${rel.replace(/\\/g, '/')}`);
}
const out = path.join(here, 'SHA256SUMS');
fs.writeFileSync(out, `${lines.join('\n')}\n`, 'utf8');
console.log(`wrote ${out} (${lines.length} files)`);

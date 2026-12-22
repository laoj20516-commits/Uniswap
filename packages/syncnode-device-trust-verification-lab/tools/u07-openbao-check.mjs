/**
 * U07 — run OpenBao lab cases; write evidence JSON (secrets redacted).
 */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {runOpenBaoLabCases} from '../src/p09/openbao-lab.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const evidenceDir = path.join(root, 'evidence', 'u07-openbao');
fs.mkdirSync(evidenceDir, {recursive: true});

const result = await runOpenBaoLabCases();
const report = {
  id: 'U07',
  name: 'OpenBao',
  version: '2.7.3',
  ...result,
  OPENBAO: result.ok ? `REPORTED_PASS_${result.passed}/${result.total}` : 'FAILED',
  UPSTREAM_VERIFIED: false,
  REPLACE_R5591: false,
  formalPassAdded: false,
  AUTO_TRUST_PROMOTION: false,
  updatedAt: new Date().toISOString(),
};

fs.writeFileSync(path.join(evidenceDir, 'U07-OPENBAO-CHECK.json'), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));
if (!result.ok) process.exitCode = 1;

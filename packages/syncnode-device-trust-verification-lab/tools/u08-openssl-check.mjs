/**
 * U08 — run OpenSSL lab cases; write evidence JSON.
 */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {runOpenSslLabCases} from '../src/p10/openssl-lab.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const evidenceDir = path.join(root, 'evidence', 'u08-openssl');
fs.mkdirSync(evidenceDir, {recursive: true});

const result = runOpenSslLabCases();
const report = {
  id: 'U08',
  name: 'OpenSSL',
  nodeOpenSsl: process.versions.openssl,
  ...result,
  OPENSSL: result.ok ? `REPORTED_PASS_${result.passed}/${result.total}` : 'FAILED',
  SOURCE_RUNTIME_MATCH: false,
  UPSTREAM_VERIFIED: false,
  REPLACE_R5591: false,
  formalPassAdded: false,
  AUTO_TRUST_PROMOTION: false,
  updatedAt: new Date().toISOString(),
};

fs.writeFileSync(path.join(evidenceDir, 'U08-OPENSSL-CHECK.json'), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));
if (!result.ok) process.exitCode = 1;

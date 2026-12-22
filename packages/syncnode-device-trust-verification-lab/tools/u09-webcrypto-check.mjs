/**
 * U09 — run Web Crypto lab cases; write evidence JSON.
 */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {runWebCryptoLabCases} from '../src/p11/webcrypto-lab.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const evidenceDir = path.join(root, 'evidence', 'u09-webcrypto');
fs.mkdirSync(evidenceDir, {recursive: true});

const result = await runWebCryptoLabCases();
const report = {
  id: 'U09',
  name: 'Web Crypto API',
  node: process.version,
  ...result,
  WEBCRYPTO: result.ok ? `REPORTED_PASS_${result.passed}/${result.total}` : 'FAILED',
  UPSTREAM_VERIFIED: false,
  REPLACE_R5591: false,
  formalPassAdded: false,
  AUTO_TRUST_PROMOTION: false,
  updatedAt: new Date().toISOString(),
};

fs.writeFileSync(path.join(evidenceDir, 'U09-WEBCRYPTO-CHECK.json'), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));
if (!result.ok) process.exitCode = 1;

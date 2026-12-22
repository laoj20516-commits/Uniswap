/**
 * U03 — run JOSE lab cases; write evidence/u03-jose/U03-JOSE-CHECK.json
 */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {runJoseLabCases} from '../src/p05/jose-lab.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const evidenceDir = path.join(root, 'evidence', 'u03-jose');
fs.mkdirSync(evidenceDir, {recursive: true});

const result = await runJoseLabCases();
const pass = result.cases.filter((c) => c.pass).length;
const fail = result.cases.filter((c) => !c.pass).length;

const report = {
  id: 'U03',
  name: 'JOSE',
  version: '6.3.1',
  ...result,
  pass,
  fail,
  JOSE: result.ok ? `REPORTED_PASS_${pass}/${pass + fail}` : 'FAILED',
  UPSTREAM_VERIFIED: false,
  AUTO_TRUST_PROMOTION: false,
  updatedAt: new Date().toISOString(),
};

fs.writeFileSync(path.join(evidenceDir, 'U03-JOSE-CHECK.json'), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));
if (!result.ok) process.exitCode = 1;

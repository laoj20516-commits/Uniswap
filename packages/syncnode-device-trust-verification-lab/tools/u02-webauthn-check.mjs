/**
 * U02 — run WebAuthn lab cases; write evidence/u02-simplewebauthn/U02-WEBAUTHN-CHECK.json
 */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {runWebAuthnLabCases} from '../src/p04/webauthn-lab.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const evidenceDir = path.join(root, 'evidence', 'u02-simplewebauthn');
fs.mkdirSync(evidenceDir, {recursive: true});

const result = await runWebAuthnLabCases();
const pass = result.cases.filter((c) => c.pass).length;
const fail = result.cases.filter((c) => !c.pass).length;

const report = {
  id: 'U02',
  name: 'SimpleWebAuthn',
  version: '14.2.0',
  ...result,
  pass,
  fail,
  WEBAUTHN: result.ok ? `REPORTED_PASS_${pass}/${pass + fail}` : 'FAILED',
  UPSTREAM_VERIFIED: false,
  AUTO_TRUST_PROMOTION: false,
  updatedAt: new Date().toISOString(),
};

fs.writeFileSync(path.join(evidenceDir, 'U02-WEBAUTHN-CHECK.json'), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));
if (!result.ok) process.exitCode = 1;

/**
 * U06 — run SQLite lab cases; write evidence/u06-sqlite/U06-SQLITE-CHECK.json
 */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {runSqliteLabCases} from '../src/p06/sqlite-lab.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const evidenceDir = path.join(root, 'evidence', 'u06-sqlite');
fs.mkdirSync(evidenceDir, {recursive: true});

const result = runSqliteLabCases(evidenceDir);
const pass = result.cases.filter((c) => c.pass).length;
const fail = result.cases.filter((c) => !c.pass).length;

const report = {
  id: 'U06',
  name: 'SQLite',
  sourcePin: '3.56.0 / befc4fb (Bypass upstream/sqlite)',
  ...result,
  pass,
  fail,
  SQLITE: result.ok ? `REPORTED_PASS_${pass}/${pass + fail}` : 'FAILED',
  UPSTREAM_VERIFIED: false,
  AUTO_TRUST_PROMOTION: false,
  updatedAt: new Date().toISOString(),
};

fs.writeFileSync(path.join(evidenceDir, 'U06-SQLITE-CHECK.json'), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));
if (!result.ok) process.exitCode = 1;

/**
 * U13 — run OpenTelemetry lab cases; write evidence JSON.
 */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {runOtelLabCases} from '../src/p08/otel-lab.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const evidenceDir = path.join(root, 'evidence', 'u13-otel');
fs.mkdirSync(evidenceDir, {recursive: true});

const result = await runOtelLabCases();
const report = {
  id: 'U13',
  name: 'OpenTelemetry',
  sdkVersion: '2.12.1',
  apiVersion: '1.9.0',
  ...result,
  OTEL: result.ok ? `REPORTED_PASS_${result.passed}/${result.total}` : 'FAILED',
  UPSTREAM_VERIFIED: false,
  REPLACE_R5591: false,
  formalPassAdded: false,
  AUTO_TRUST_PROMOTION: false,
  updatedAt: new Date().toISOString(),
};

fs.writeFileSync(path.join(evidenceDir, 'U13-OTEL-CHECK.json'), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));
if (!result.ok) process.exitCode = 1;

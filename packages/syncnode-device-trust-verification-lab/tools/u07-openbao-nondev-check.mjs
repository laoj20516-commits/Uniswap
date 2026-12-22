/**
 * U07 P0 — run OpenBao non-dev file-storage lab cases; write evidence only.
 * Never flips formal PASS / DEVICE_TRUST_VERIFIED / productionAcceptance.
 */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {runOpenBaoNonDevLabCases} from '../src/p09/openbao-nondev-lab.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const evidenceDir = path.join(root, 'evidence', 'u07-openbao');
fs.mkdirSync(evidenceDir, {recursive: true});

const result = await runOpenBaoNonDevLabCases();
const report = {
  id: 'U07-NONDEV',
  name: 'OpenBao non-dev file storage lab',
  generatedAt: new Date().toISOString(),
  ...result,
  DEV_MODE_ONLY_LEGACY: 'see U07-OPENBAO-CHECK.json for -dev suite',
  OPENBAO_NONDEV_LAB: result.ok ? 'REPORTED_PASS' : 'FAILED',
  productionAcceptance: false,
  formalPass: false,
};

fs.writeFileSync(path.join(evidenceDir, 'U07-OPENBAO-NONDEV-CHECK.json'), `${JSON.stringify(report, null, 2)}\n`);
fs.writeFileSync(
  path.join(root, 'review', 'IR04-OPENBAO-NONDEV.json'),
  `${JSON.stringify(
    {
      id: 'IR04-OPENBAO-NONDEV',
      generatedAt: report.generatedAt,
      mode: 'non-dev-file',
      labStatus: report.OPENBAO_NONDEV_LAB,
      passed: `${result.passed}/${result.total}`,
      failed: result.failed,
      productionAcceptance: false,
      UPSTREAM_VERIFIED: false,
      formalPass: false,
      evidence: 'evidence/u07-openbao/U07-OPENBAO-NONDEV-CHECK.json',
      note: 'Non-dev lab experiment recorded — independent production vault sign-off still required',
    },
    null,
    2,
  )}\n`,
);

console.log(
  JSON.stringify(
    {
      OPENBAO_NONDEV_LAB: report.OPENBAO_NONDEV_LAB,
      passed: `${result.passed}/${result.total}`,
      failed: result.failed,
      productionAcceptance: false,
      formalPass: false,
    },
    null,
    2,
  ),
);

if (!result.ok) process.exitCode = 1;

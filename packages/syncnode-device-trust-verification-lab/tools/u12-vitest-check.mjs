/**
 * U12 — run Vitest suite; evidence JSON from vitest.config outputFile.
 */
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const evidenceDir = path.join(root, 'evidence', 'u12-vitest');
fs.mkdirSync(evidenceDir, {recursive: true});

const r = spawnSync(
  process.execPath,
  [path.join(root, 'node_modules', 'vitest', 'vitest.mjs'), 'run', '--config', 'vitest.config.mjs'],
  {cwd: root, encoding: 'utf8', maxBuffer: 20 * 1024 * 1024},
);

const logPath = path.join(evidenceDir, 'U12-VITEST-CHECK.log');
fs.writeFileSync(logPath, `${r.stdout || ''}\n${r.stderr || ''}`);

const reportPath = path.join(evidenceDir, 'U12-VITEST-REPORT.json');
let summary = {numTotalTests: null, numPassedTests: null, numFailedTests: null, success: false};
if (fs.existsSync(reportPath)) {
  try {
    const j = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
    summary = {
      numTotalTests: j.numTotalTests ?? j.testResults?.length ?? null,
      numPassedTests: j.numPassedTests ?? null,
      numFailedTests: j.numFailedTests ?? null,
      success: j.success === true || (j.numFailedTests === 0 && (j.numPassedTests ?? 0) > 0),
    };
  } catch {
    /* ignore */
  }
}

const out = `${r.stdout || ''}${r.stderr || ''}`;
const passMatch = out.match(/Tests\s+(\d+)\s+passed/);
const failMatch = out.match(/(\d+)\s+failed/);
if (summary.numPassedTests == null && passMatch) {
  summary.numPassedTests = Number(passMatch[1]);
  summary.numFailedTests = failMatch ? Number(failMatch[1]) : 0;
  summary.numTotalTests = summary.numPassedTests + summary.numFailedTests;
  summary.success = summary.numFailedTests === 0 && summary.numPassedTests > 0;
}

const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const report = {
  id: 'U12',
  name: 'Vitest',
  version: pkg.dependencies?.vitest || pkg.devDependencies?.vitest || null,
  exitCode: r.status,
  ...summary,
  VITEST: summary.success
    ? `REPORTED_PASS_${summary.numPassedTests}/${summary.numTotalTests}`
    : 'FAILED',
  log: 'evidence/u12-vitest/U12-VITEST-CHECK.log',
  reportJson: 'evidence/u12-vitest/U12-VITEST-REPORT.json',
  reportJunit: 'evidence/u12-vitest/U12-VITEST-JUNIT.xml',
  nodeTestSuitePreserved: true,
  UPSTREAM_VERIFIED: false,
  REPLACE_R5591: false,
  formalPassAdded: false,
  AUTO_TRUST_PROMOTION: false,
  updatedAt: new Date().toISOString(),
};

fs.writeFileSync(path.join(evidenceDir, 'U12-VITEST-CHECK.json'), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));
if (!summary.success || r.status !== 0) process.exitCode = 1;

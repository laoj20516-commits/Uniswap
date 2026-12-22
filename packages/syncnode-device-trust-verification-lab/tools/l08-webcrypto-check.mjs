/**
 * L08 evidence check runner — writes lab evidence; never flips formal flags.
 */
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {inspectLabSnapshot} from '../src/webcrypto/r548-evidence-adapter.mjs';
import {conflictFixture} from '../src/webcrypto/fixtures/r548-conflict.mjs';
import {detectWebCryptoCapability} from '../src/webcrypto/capability.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const evidenceDir = path.join(root, 'evidence', 'l08-webcrypto');
fs.mkdirSync(evidenceDir, {recursive: true});

const r = spawnSync(process.execPath, ['--test', 'test/l08-webcrypto-evidence.test.mjs'], {
  cwd: root,
  encoding: 'utf8',
  maxBuffer: 10 * 1024 * 1024,
});
fs.writeFileSync(path.join(evidenceDir, 'L08-WC-TEST.log'), `${r.stdout || ''}\n${r.stderr || ''}`);

const passMatch = (r.stdout || '').match(/# pass (\d+)/);
const failMatch = (r.stdout || '').match(/# fail (\d+)/);
const passed = passMatch ? Number(passMatch[1]) : 0;
const failed = failMatch ? Number(failMatch[1]) : -1;

const conflict = await inspectLabSnapshot(conflictFixture);
const cap = detectWebCryptoCapability();

const report = {
  id: 'L08',
  name: 'Web Crypto evidence integrity (U09 reuse + R5.48 adapter)',
  generatedAt: new Date().toISOString(),
  U09_REUSED: true,
  NEW_CORE_COMPONENTS: 0,
  capability: cap,
  conflictInspect: conflict,
  WC: failed === 0 && passed >= 12 ? `REPORTED_PASS_${passed}/${passed}` : 'FAILED',
  passed,
  failed,
  exitCode: r.status,
  DEVICE_TRUST_VERIFIED: false,
  DEVICE_TRUST_FIELD_VERIFIED: false,
  L08_BROWSER_VERIFIED: false,
  PRODUCTION_AUTHORIZATION_WRITEBACK: false,
  formalPassAdded: false,
  note: 'L08 does not configure account KeyVault; SHA-256 ≠ identity/authorization',
};

fs.writeFileSync(path.join(evidenceDir, 'L08-WEBCRYPTO-CHECK.json'), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));
if (r.status !== 0 || failed !== 0) process.exitCode = 1;

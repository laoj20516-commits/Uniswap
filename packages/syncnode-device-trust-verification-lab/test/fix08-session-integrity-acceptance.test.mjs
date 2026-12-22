import assert from 'node:assert/strict';
import test from 'node:test';
import {runFix08SessionIntegrityAcceptance} from '../src/p09/lab-session-integrity.mjs';

test('FIX08 F08-01..10 session integrity lab acceptance', async () => {
  const r = await runFix08SessionIntegrityAcceptance();
  assert.equal(r.ok, true, `failed: ${(r.failed || []).join(',')}`);
  assert.equal(r.passed, 10);
  assert.equal(r.total, 10);
  assert.equal(r.DEVICE_TRUST_VERIFIED, false);
  assert.equal(r.FIX08_ACCEPTANCE, 'PENDING');
});

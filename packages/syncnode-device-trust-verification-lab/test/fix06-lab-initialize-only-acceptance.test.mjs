import assert from 'node:assert/strict';
import test from 'node:test';
import {runFix06LabInitializeOnlyAcceptance} from '../src/p09/lab-initialize-only.mjs';

test('FIX06 F06-01..10 lab InitializeOnly acceptance (synthetic only)', async () => {
  const r = await runFix06LabInitializeOnlyAcceptance();
  assert.equal(r.ok, true, `failed: ${(r.failed || []).join(',')}`);
  assert.equal(r.passed, 10);
  assert.equal(r.total, 10);
  assert.equal(r.DEVICE_TRUST_VERIFIED, false);
  assert.equal(r.DEVICE_APPROVAL_ISSUED, false);
  assert.equal(r.REAL_WALLET_V3_IMPORT_ALLOWED, false);
  assert.equal(r.PRODUCTION_E2E_SUCCESS, false);
  assert.equal(r.FIX06_ACCEPTANCE, 'PENDING');
});

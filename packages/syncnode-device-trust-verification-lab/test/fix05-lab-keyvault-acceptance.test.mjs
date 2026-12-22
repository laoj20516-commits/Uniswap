import assert from 'node:assert/strict';
import test from 'node:test';
import {runFix05LabKeyVaultAcceptance} from '../src/p09/lab-experimental-keyvault.mjs';

test('FIX05 F05-01..10 lab experimental KeyVault acceptance (synthetic only)', async () => {
  const r = await runFix05LabKeyVaultAcceptance();
  assert.equal(r.ok, true, `failed: ${(r.failed || []).join(',')}`);
  assert.equal(r.passed, 10);
  assert.equal(r.total, 10);
  assert.equal(r.DEVICE_TRUST_VERIFIED, false);
  assert.equal(r.REAL_WALLET_V3_IMPORT_ALLOWED, false);
  assert.equal(r.PRODUCTION_E2E_SUCCESS, false);
  assert.equal(r.FIX05_ACCEPTANCE, 'PENDING');
});

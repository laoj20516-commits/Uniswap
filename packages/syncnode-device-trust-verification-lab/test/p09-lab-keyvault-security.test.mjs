import assert from 'node:assert/strict';
import test from 'node:test';
import {runLabKeyVaultSecurityCases} from '../src/p09/lab-keyvault-security.mjs';

test('P0-06: lab KeyVault security (OpenBao + JOSE) without real wallet', async () => {
  const r = await runLabKeyVaultSecurityCases();
  assert.equal(r.ok, true, `failed: ${r.failed?.join(',')}`);
  assert.equal(r.ACCOUNT_KEYVAULT_CONFIGURED, false);
  assert.equal(r.DEVICE_TRUST_VERIFIED, false);
  assert.equal(r.REAL_WALLET_ACCESS, false);
  assert.equal(r.formalPassAdded, false);
});

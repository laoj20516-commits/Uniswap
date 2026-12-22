import assert from 'node:assert/strict';
import test from 'node:test';
import {runDepositSecurityLabCases} from '../src/webcrypto/deposit-security-lab.mjs';

test('Deposit security lab: conflict / cross-account / unapproved still refused', () => {
  const r = runDepositSecurityLabCases();
  assert.equal(r.ok, true, `failed: ${r.failed?.join(',')}`);
  assert.equal(r.passed, 8);
  assert.equal(r.DEPOSIT_SECURITY_VERIFIED, false);
  assert.equal(r.DEVICE_TRUST_VERIFIED, false);
});

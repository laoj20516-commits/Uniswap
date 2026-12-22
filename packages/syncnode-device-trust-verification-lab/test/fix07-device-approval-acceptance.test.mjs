import assert from 'node:assert/strict';
import test from 'node:test';
import {runFix07DeviceApprovalAcceptance} from '../src/p09/lab-device-approval.mjs';

test('FIX07 F07-01..10 DeviceApproval lab acceptance', async () => {
  const r = await runFix07DeviceApprovalAcceptance();
  assert.equal(r.ok, true, `failed: ${(r.failed || []).join(',')}`);
  assert.equal(r.passed, 10);
  assert.equal(r.total, 10);
  assert.equal(r.DEVICE_TRUST_VERIFIED, false);
  assert.equal(r.DEVICE_APPROVAL_ISSUED, false);
  assert.equal(r.FIX07_ACCEPTANCE, 'PENDING');
});

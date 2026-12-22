import assert from 'node:assert/strict';
import test from 'node:test';
import {runFix09PermissionMachineAcceptance} from '../src/p09/lab-permission-machine.mjs';

test('FIX09 F09-01..10 permission state machine lab acceptance', async () => {
  const r = runFix09PermissionMachineAcceptance();
  assert.equal(r.ok, true, `failed: ${(r.failed || []).join(',')}`);
  assert.equal(r.passed, 10);
  assert.equal(r.total, 10);
  assert.equal(r.DEVICE_TRUST_VERIFIED, false);
  assert.equal(r.FIX09_ACCEPTANCE, 'PENDING');
});

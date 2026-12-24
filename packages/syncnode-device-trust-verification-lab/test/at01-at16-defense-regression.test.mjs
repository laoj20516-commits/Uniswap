import assert from 'node:assert/strict';
import test from 'node:test';
import {runAt01At16DefenseRegression} from '../src/at/at01-at16-defense-regression.mjs';

test('AT01—AT16: defensive regression locks soft/orphan/lanes/gates without formal PASS', async () => {
  const r = await runAt01At16DefenseRegression();
  assert.equal(r.AT_FAILED, 0, `failed: ${r.cases.filter((c) => c.status === 'FAILED').map((c) => c.id).join(',')}`);
  assert.equal(r.DEVICE_TRUST_VERIFIED, false);
  assert.equal(r.ACCOUNT_KEYVAULT_CONFIGURED, false);
  assert.equal(r.DEVICE_APPROVAL_REQUIRED, true);
  assert.equal(r.BROADCAST_ENABLED, false);
  assert.equal(r.FINAL_RELEASE, 'BLOCKED');
  assert.equal(r.formalPassAdded, false);
  assert.equal(r.AT_INDEPENDENT_VERIFIED, '0/16');
  assert.equal(r.DEVICE_TRUST_FIELD_VALIDATION, 'PENDING');
  assert.equal(r.NEW_CORE_COMPONENTS, 0);

  const byId = Object.fromEntries(r.cases.map((c) => [c.id, c]));
  assert.equal(byId.AT02.status, 'REPORTED_PASS');
  assert.equal(byId.AT03.status, 'REPORTED_PASS');
  assert.equal(byId.AT06.status, 'REPORTED_PASS');
  assert.equal(byId.AT06.AT_INDEPENDENT_VERIFIED, false);
  assert.equal(byId.AT11.status, 'REPORTED_PASS');
  assert.equal(byId.AT14.status, 'REPORTED_PASS');
  assert.equal(byId.AT14.substitutionForbidden, false);
  assert.deepEqual(byId.AT14.tradeGateLanes, ['deviceBindingReady', 'keyVaultInitializeReady']);
  assert.equal(byId.AT14.tradeAuthorizationRequired, false);
  assert.equal(byId.AT16.status, 'REPORTED_PASS');
});

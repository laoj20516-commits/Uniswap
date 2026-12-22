import assert from 'node:assert/strict';
import test from 'node:test';
import {evaluateDeviceTrustPolicy, fullOkInput} from '../src/p03/opa-policy-mirror.mjs';

test('P03/U04: ALLOW when all independent lab conditions met', () => {
  const r = evaluateDeviceTrustPolicy(fullOkInput());
  assert.equal(r.allow, true);
  assert.equal(r.deny.length, 0);
});

const denies = [
  ['contradictions', {contradictions: ['x']}, 'STATUS_CONTRADICTION'],
  ['device identity unverified', {device_identity_verified: false}, 'DEVICE_IDENTITY_UNVERIFIED'],
  ['credential invalid', {credential_valid: false}, 'CREDENTIAL_INVALID'],
  ['credential revoked', {credential_revoked: true}, 'CREDENTIAL_REVOKED_OR_EXPIRED'],
  ['credential expired', {credential_expired: true}, 'CREDENTIAL_REVOKED_OR_EXPIRED'],
  ['cross-account', {acting_account: 'B'}, 'CROSS_ACCOUNT_ACCESS'],
  ['key integrity', {key_integrity_ok: false}, 'KEY_INTEGRITY_FAILED'],
  ['missing DeviceApproval', {device_approval: false}, 'MISSING_DEVICE_APPROVAL'],
  ['missing Owner auth', {owner_authorization: false}, 'MISSING_OWNER_AUTHORIZATION'],
  ['missing evidence', {evidence_present: false}, 'MISSING_EVIDENCE'],
];

for (const [name, overrides, code] of denies) {
  test(`P03/U04: DENY — ${name}`, () => {
    const r = evaluateDeviceTrustPolicy(fullOkInput(overrides));
    assert.equal(r.allow, false);
    assert.ok(r.deny.includes(code), `${code} in ${r.deny.join(',')}`);
  });
}

test('P03/U04: DENY — summary claims formal VERIFIED while flag false', () => {
  const r = evaluateDeviceTrustPolicy(
    fullOkInput({
      DEVICE_TRUST_VERIFIED: false,
      summaryZh: 'DEVICE_TRUST_STATUS=TRUST_VERIFIED · DEVICE_TRUST_VERIFIED=true',
    }),
  );
  assert.equal(r.allow, false);
  assert.ok(r.deny.includes('SUMMARY_CLAIMS_FORMAL_VERIFIED'));
});

test('P03/U04: DENY — INCONSISTENT status keeps safe refuse', () => {
  const r = evaluateDeviceTrustPolicy(fullOkInput({DEVICE_TRUST_STATUS: 'INCONSISTENT'}));
  assert.equal(r.allow, false);
  assert.ok(r.deny.includes('STATUS_INCONSISTENT'));
});

test('P03/U04: DENY — depositReady without DEPOSIT_DEVICE_READY', () => {
  const r = evaluateDeviceTrustPolicy(
    fullOkInput({depositReady: true, DEPOSIT_DEVICE_READY: false}),
  );
  assert.equal(r.allow, false);
  assert.ok(r.deny.includes('DEPOSIT_WITHOUT_DEVICE_READY'));
});

import assert from 'node:assert/strict';
import test from 'node:test';
import {
  deviceTrustFromWebAuthn,
  runWebAuthnLabCases,
} from '../src/p04/webauthn-lab.mjs';

test('U02: SimpleWebAuthn lab cases all pass (valid + negatives + formal gate)', async () => {
  const r = await runWebAuthnLabCases();
  assert.equal(r.ok, true, JSON.stringify(r.cases.filter((c) => !c.pass)));
  assert.ok(r.cases.length >= 10);
  assert.equal(r.formalPassAdded, false);
});

test('U02: WebAuthn verified without DeviceApproval keeps DEVICE_TRUST_VERIFIED false', () => {
  const g = deviceTrustFromWebAuthn({
    webauthnVerified: true,
    deviceApproval: false,
    ownerAuthorization: false,
  });
  assert.equal(g.webauthnVerified, true);
  assert.equal(g.DEVICE_TRUST_VERIFIED, false);
  assert.equal(g.DEVICE_APPROVAL_REQUIRED, true);
});

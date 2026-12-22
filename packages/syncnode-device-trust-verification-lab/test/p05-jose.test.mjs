import assert from 'node:assert/strict';
import test from 'node:test';
import {joseDoesNotFlipFormal, runJoseLabCases} from '../src/p05/jose-lab.mjs';

test('U03: JOSE lab cases all pass (JWS/JWT/JWK/JWKS/JWE + formal gate)', async () => {
  const r = await runJoseLabCases();
  assert.equal(r.ok, true, JSON.stringify(r.cases.filter((c) => !c.pass)));
  assert.ok(r.cases.length >= 10);
  assert.equal(r.formalPassAdded, false);
});

test('U03: JOSE verified alone keeps DEVICE_TRUST_VERIFIED false', () => {
  const g = joseDoesNotFlipFormal({joseVerified: true});
  assert.equal(g.joseVerified, true);
  assert.equal(g.DEVICE_TRUST_VERIFIED, false);
  assert.equal(g.DEVICE_APPROVAL_REQUIRED, true);
  assert.equal(g.OWNER_SIGNATURE_REQUIRED, true);
});

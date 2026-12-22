import assert from 'node:assert/strict';
import test from 'node:test';
import {opensslDoesNotFlipFormal, runOpenSslLabCases} from '../src/p10/openssl-lab.mjs';

test('U08: OpenSSL lab cases all pass (digest/HMAC/ECDSA/AES/RSA + formal gate)', () => {
  const r = runOpenSslLabCases();
  assert.equal(r.ok, true, `failed: ${r.failed?.join(',')}`);
  assert.equal(r.formalPassAdded, false);
  assert.equal(r.DEVICE_TRUST_VERIFIED, false);
  assert.equal(r.passed, 10);
});

test('U08: crypto alone keeps DEVICE_TRUST_VERIFIED false', () => {
  assert.equal(opensslDoesNotFlipFormal({cryptoOk: true}).DEVICE_TRUST_VERIFIED, false);
});

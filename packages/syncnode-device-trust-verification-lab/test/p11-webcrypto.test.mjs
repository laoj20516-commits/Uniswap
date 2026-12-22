import assert from 'node:assert/strict';
import test from 'node:test';
import {runWebCryptoLabCases, webcryptoDoesNotFlipFormal} from '../src/p11/webcrypto-lab.mjs';

test('U09: Web Crypto lab cases all pass (SubtleCrypto + formal gate)', async () => {
  const r = await runWebCryptoLabCases();
  assert.equal(r.ok, true, `failed: ${r.failed?.join(',')}`);
  assert.equal(r.formalPassAdded, false);
  assert.equal(r.DEVICE_TRUST_VERIFIED, false);
  assert.equal(r.WEBKIT_BROWSER_CRYPTO, 'PENDING');
  assert.equal(r.passed, 10);
});

test('U09: webcrypto alone keeps DEVICE_TRUST_VERIFIED false', () => {
  assert.equal(webcryptoDoesNotFlipFormal({webCryptoOk: true}).DEVICE_TRUST_VERIFIED, false);
});

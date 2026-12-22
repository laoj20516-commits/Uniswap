import assert from 'node:assert/strict';
import test from 'node:test';
import {openbaoDoesNotFlipFormal, runOpenBaoLabCases} from '../src/p09/openbao-lab.mjs';

test('U07: OpenBao lab cases all pass (KV isolation/revoke + formal gate)', async () => {
  const r = await runOpenBaoLabCases();
  assert.equal(r.ok, true, `failed: ${r.failed?.join(',')}`);
  assert.equal(r.formalPassAdded, false);
  assert.equal(r.DEVICE_TRUST_VERIFIED, false);
  assert.equal(r.passed, 10);
}, {timeout: 120_000});

test('U07: vault alone keeps DEVICE_TRUST_VERIFIED false', () => {
  assert.equal(openbaoDoesNotFlipFormal({vaultOk: true}).DEVICE_TRUST_VERIFIED, false);
});

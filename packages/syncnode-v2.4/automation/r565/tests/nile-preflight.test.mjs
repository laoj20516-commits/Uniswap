import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { GateError, canonical } from '../gate.mjs';
import { preflightNileFingerprint } from '../nile-preflight.mjs';

const A = 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd';
const owner = { threshold: 1, keys: [{ address: A, weight: 1 }] };
const actives = [{ id: 2, threshold: 1, keys: [{ address: A, weight: 1 }] }];
const fingerprint = createHash('sha256')
  .update(canonical({ owner, actives, witness: null }))
  .digest('hex');

function mockFetch(accountBody) {
  return async () => ({
    ok: true,
    json: async () => accountBody,
  });
}

test('preflightNileFingerprint accepts matching snapshot without Active #3', async () => {
  const out = await preflightNileFingerprint({
    account: A,
    expectedFingerprint: fingerprint,
    fullHost: 'https://nile.example',
    fetchImpl: mockFetch({
      owner_permission: owner,
      active_permission: actives,
      witness_permission: null,
    }),
  });
  assert.equal(out.readyForOwnerSigning, true);
  assert.equal(out.PRODUCTION_E2E_SUCCESS, false);
});

test('preflightNileFingerprint rejects stale fingerprint', async () => {
  await assert.rejects(
    preflightNileFingerprint({
      account: A,
      expectedFingerprint: 'ab'.repeat(32),
      fullHost: 'https://nile.example',
      fetchImpl: mockFetch({
        owner_permission: owner,
        active_permission: actives,
        witness_permission: null,
      }),
    }),
    (e) => e instanceof GateError && e.code === 'OWNER_PERMISSION_STALE',
  );
});

test('preflightNileFingerprint rejects when Active #3 already exists', async () => {
  await assert.rejects(
    preflightNileFingerprint({
      account: A,
      expectedFingerprint: createHash('sha256')
        .update(canonical({
          owner,
          actives: [...actives, { id: 3, threshold: 1, keys: [{ address: A, weight: 1 }] }],
          witness: null,
        }))
        .digest('hex'),
      fullHost: 'https://nile.example',
      fetchImpl: mockFetch({
        owner_permission: owner,
        active_permission: [...actives, { id: 3, threshold: 1, keys: [{ address: A, weight: 1 }] }],
        witness_permission: null,
      }),
    }),
    (e) => e instanceof GateError && e.code === 'ACTIVE_3_ALREADY_EXISTS',
  );
});

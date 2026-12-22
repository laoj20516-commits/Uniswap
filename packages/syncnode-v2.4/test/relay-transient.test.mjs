import test from 'node:test';
import assert from 'node:assert/strict';
import { isTransientRelayError, transientBackoffMs } from '../scripts/relay-transient.mjs';

const httpError = (status) => Object.assign(new Error(`HTTP ${status}`), { status });
const netError = (code) => Object.assign(new Error(code), { code });

test('should treat relay restarts and storage 503 as transient', () => {
  for (const status of [502, 503, 504]) assert.equal(isTransientRelayError(httpError(status)), true);
  for (const code of ['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'EPIPE', 'EAI_AGAIN']) {
    assert.equal(isTransientRelayError(netError(code)), true);
  }
});

test('should not retry auth, validation or unknown errors', () => {
  for (const status of [400, 401, 403, 404, 409, 500]) assert.equal(isTransientRelayError(httpError(status)), false);
  assert.equal(isTransientRelayError(netError('CERT_HAS_EXPIRED')), false);
  assert.equal(isTransientRelayError(new Error('deviceId mismatch')), false);
  assert.equal(isTransientRelayError(undefined), false);
});

test('should back off exponentially and cap at 15s', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 9].map(transientBackoffMs), [2000, 4000, 8000, 15000, 15000, 15000]);
});

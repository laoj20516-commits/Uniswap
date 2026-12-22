import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { createRc2Telemetry, validPairingEnvelope } from '../server/rc2-security-telemetry.mjs';

test('defensive QR validation rejects mismatched topic, duplicates and expired input', () => {
  const key = '00'.repeat(32);
  const topic = createHash('sha256').update(Buffer.from(key, 'hex')).digest('hex');
  const fixture = 'wc:' + topic + '@2?relay-protocol=irn&symKey=' + key;
  assert.equal(validPairingEnvelope(fixture, 1000), true);
  assert.equal(validPairingEnvelope(fixture + '&expiryTimestamp=1', 1000), false);
  assert.equal(validPairingEnvelope(fixture + '&symKey=' + key, 1000), false);
  assert.equal(validPairingEnvelope(fixture.replace(key, 'ff'.repeat(32)), 1000), false);
  assert.equal(validPairingEnvelope(fixture + '&expired=%GG', 1000), false);
});

test('telemetry is loopback only, opt-in, and projects exact fields', async () => {
  const observed = [];
  const fetcher = async (url, options) => { observed.push({url, options}); return {}; };
  for (const url of [
    'https://example.invalid/api/wallet',
    'http://127.0.0.1:8873/api/wallet?secret=fixture',
    'http://127.0.0.1:8873/api/wallet',
  ]) {
    const emit = createRc2Telemetry({SYNCNODE_GATEWAY_URL:url, SYNCNODE_GATEWAY_TOKEN:'s'.repeat(32)}, fetcher);
    emit('tron:0xcd8690dc','pairing', {uri:'ignored'});
    emit('eth:1','pairing');
  }
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(observed.length, 1);
  assert.deepEqual(JSON.parse(observed[0].options.body), {network:'tron:0xcd8690dc', stage:'pairing'});
  assert.equal(observed[0].options.redirect, 'error');
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chooseReusablePairing, pairingQrText, pairingSlotActive} from '../scripts/pairing-qr.mjs';

const origin = 'https://syncnode.tail99c1b6.ts.net:8443';
const code = 'A'.repeat(43);

test('should emit only the relay origin and one-time credential', () => {
  const text = pairingQrText(origin, code);
  assert.deepEqual(JSON.parse(text), { origin, code });
  assert.deepEqual(Object.keys(JSON.parse(text)).sort(), ['code', 'origin']);
});

test('should include workflowOrigin when provided for R5.33-A deposit', () => {
  const workflow = 'https://syncnode.tail99c1b6.ts.net:8785';
  const text = pairingQrText(origin, code, workflow);
  assert.deepEqual(JSON.parse(text), { origin, code, workflowOrigin: workflow });
  assert.throws(() => pairingQrText(origin, code, 'http://example.com'));
});

test('should reuse only an unused unexpired pairing record', () => {
  const now = 1_000;
  const fresh = { codeHash: 'fresh', mtime: 20, jsonPath: 'fresh.json' };
  const older = { codeHash: 'older', mtime: 10, jsonPath: 'older.json' };
  assert.equal(pairingSlotActive({ expires: null }, now), true);
  assert.equal(pairingSlotActive({ expires: now }, now), true);
  assert.equal(pairingSlotActive({ expires: now - 1 }, now), false);
  assert.equal(chooseReusablePairing([older, fresh, { codeHash: 'gone', mtime: 30, jsonPath: 'gone.json' }], { fresh: { expires: null }, older: { expires: now - 1 } }, now)?.jsonPath, 'fresh.json');
  assert.equal(chooseReusablePairing([{ codeHash: 'gone', mtime: 30, jsonPath: 'gone.json' }], {}, now), null);
});

test('should reject a relay address or credential the iPhone scanner would refuse', () => {
  assert.throws(() => pairingQrText('http://syncnode.tail99c1b6.ts.net:8443', code));
  assert.throws(() => pairingQrText(`${origin}/enroll`, code));
  assert.throws(() => pairingQrText(`${origin}?x=1`, code));
  assert.throws(() => pairingQrText(origin, 'short'));
});

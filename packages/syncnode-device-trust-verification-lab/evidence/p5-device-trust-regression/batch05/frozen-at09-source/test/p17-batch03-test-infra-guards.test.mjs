import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import test from 'node:test';
import {findTronHexAddresses} from '../../syncnode-v2.4/test-v25/helpers/tron-hex-leak.mjs';
import {runOpenBaoNonDevLabCases} from '../src/p09/openbao-nondev-lab.mjs';

// P5 Batch03: guards for test-infrastructure fixes (B03-01 G5 leak pattern, B03-04 AT09 shared work dir).
// Synthetic data only. The previous G5 pattern is kept here verbatim to prove it was defective.
const OLD_G5_PATTERN = /41[0-9a-f]{40}/i;
const ADDRESS = `41${'a1'.repeat(20)}`;
// 64-hex device id from the real failing run: "41" + 40 hex digits occur inside it by chance.
const DEVICE_ID_WITH_41_WINDOW = '4ffe046bc6e4514116bc30c8bd549d88706ed4b4233ab5bf3cd729f394d9a48e';

test('BS01: should not flag a 64-hex deviceId that contains a 41+40hex window (the real false positive)', () => {
  assert.match(DEVICE_ID_WITH_41_WINDOW, OLD_G5_PATTERN, 'control: the old pattern did misfire on this id');
  const json = JSON.stringify([{deviceId: DEVICE_ID_WITH_41_WINDOW, deviceIdPreview: '4ffe046b…d9a48e'}]);
  assert.deepEqual(findTronHexAddresses(json), []);
});

test('BS01: should still detect a disclosed Tron hex address in every realistic position', () => {
  const samples = [
    JSON.stringify({owner: ADDRESS}),
    JSON.stringify([{ownerAddress: ADDRESS.toUpperCase()}]),
    `owners=${ADDRESS},other`,
    JSON.stringify({deviceId: DEVICE_ID_WITH_41_WINDOW, leaked: ADDRESS}),
  ];
  for (const sample of samples) assert.deepEqual(findTronHexAddresses(sample).map((s) => s.toLowerCase()), [ADDRESS], sample);
  assert.equal(findTronHexAddresses(`${ADDRESS}${ADDRESS}`).length, 0, 'a longer hex run is not a standalone address token (documented limitation)');
});

test('BS01: should return [] deterministically for non-string and empty input', () => {
  for (const input of [undefined, null, 42, {}, [], '']) assert.deepEqual(findTronHexAddresses(input), []);
});

test('BS02: should never flag 1000 random deviceIds and always detect an injected address', () => {
  let oldPatternMisfires = 0;
  for (let i = 0; i < 1000; i++) {
    const deviceId = randomBytes(32).toString('hex');
    if (OLD_G5_PATTERN.test(deviceId)) oldPatternMisfires += 1;
    const clean = JSON.stringify([{deviceId, deviceIdPreview: `${deviceId.slice(0, 8)}…${deviceId.slice(-6)}`}]);
    assert.deepEqual(findTronHexAddresses(clean), [], `false positive for ${deviceId}`);
    const leaked = JSON.stringify([{deviceId, owner: ADDRESS}]);
    assert.equal(findTronHexAddresses(leaked).length, 1, `missed leak next to ${deviceId}`);
  }
  // informational: the defective pattern fires on roughly 9% of random ids (24 windows / 256)
  assert.ok(oldPatternMisfires > 0, 'sanity: the old pattern is expected to misfire on random ids');
});

test('AT09 (P5-STABILITY-02-LAB-AT09): should let two concurrent OpenBao non-dev lab runs both pass (no shared work dir)', {timeout: 120000}, async () => {
  const [a, b] = await Promise.all([runOpenBaoNonDevLabCases(), runOpenBaoNonDevLabCases()]);
  // Failure-only evidence (expectations unchanged): which case failed and why (error text only; the lab uses synthetic data,
  // and unseal keys / tokens are never put into case details).
  const evidence = (r) => JSON.stringify(r.cases.filter((c) => !c.pass).map((c) => ({name: c.name, error: c.error, cause: c.cause, afterCase: c.afterCase, status: c.status, a: c.a, b: c.b, kvReady: c.kvReady, active: c.active})));
  assert.deepEqual(a.failed, [], `run A failed cases: ${evidence(a)}`);
  assert.deepEqual(b.failed, [], `run B failed cases: ${evidence(b)}`);
  assert.equal(a.ok && b.ok, true);
});

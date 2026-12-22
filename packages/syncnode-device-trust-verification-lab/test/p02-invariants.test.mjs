import assert from 'node:assert/strict';
import test from 'node:test';
import {
  INV_IDS,
  acceptedWorlds,
  checkInvariants,
  rejectedWorlds,
} from '../src/p02/device-trust-invariants.mjs';

test('P02/U10: INV01—INV10 catalog has exactly 10 ids', () => {
  assert.equal(INV_IDS.length, 10);
});

for (const case_ of rejectedWorlds()) {
  test(`P02/U10: REJECT — ${case_.name}`, () => {
    const r = checkInvariants(case_.world);
    assert.equal(r.ok, false);
    for (const id of case_.expectFail) {
      assert.ok(r.fails.includes(id), `expected ${id} in ${r.fails.join(',')}`);
    }
  });
}

for (const case_ of acceptedWorlds()) {
  test(`P02/U10: PASS — ${case_.name}`, () => {
    const r = checkInvariants(case_.world);
    assert.equal(r.ok, true, r.fails.join(','));
  });
}

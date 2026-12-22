import { test } from 'node:test';
import assert from 'node:assert/strict';
import { operationsFor, operationsAllow } from '../scripts/nile-op-permission-readonly.mjs';

const TRANSFER_CONTRACT = 1;
const TRANSFER_ASSET = 2;
const ACCOUNT_PERMISSION_UPDATE = 46;
const TRIGGER_SMART_CONTRACT = 31;

test('should allow only TriggerSmartContract when the bitmap is built for type 31', () => {
  const ops = operationsFor([TRIGGER_SMART_CONTRACT]);
  assert.equal(ops, '0000008000000000000000000000000000000000000000000000000000000000');
  assert.equal(operationsAllow(ops, TRIGGER_SMART_CONTRACT), true);
  for (const t of [TRANSFER_CONTRACT, TRANSFER_ASSET, ACCOUNT_PERMISSION_UPDATE, 30, 32]) {
    assert.equal(operationsAllow(ops, t), false, `type ${t} must not be allowed`);
  }
});

test("should read V's default Nile active bitmap as allowing TRX transfer and TriggerSmartContract", () => {
  const nileDefault = '7fff1fc0033efb0f000000000000000000000000000000000000000000000000';
  assert.equal(operationsAllow(nileDefault, TRANSFER_CONTRACT), true);
  assert.equal(operationsAllow(nileDefault, TRIGGER_SMART_CONTRACT), true);
});

test('should reject malformed bitmaps and invalid contract types deterministically', () => {
  assert.equal(operationsAllow('00', TRIGGER_SMART_CONTRACT), false);
  assert.throws(() => operationsFor([256]), /invalid contract type/);
  assert.throws(() => operationsFor([-1]), /invalid contract type/);
});

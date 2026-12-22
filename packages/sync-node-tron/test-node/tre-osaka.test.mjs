import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PROPOSAL_ALLOW_TVM_OSAKA, PROPOSAL_ALLOW_TVM_PRAGUE, WYCHEPROOF_P256, p256ProbeInitCode } from '../scripts/tre-enable-osaka.mjs';

test('should use the java-tron proposal ids for Prague and Osaka', () => {
  assert.equal(PROPOSAL_ALLOW_TVM_PRAGUE, 95);
  assert.equal(PROPOSAL_ALLOW_TVM_OSAKA, 96);
});

test('should append the 160-byte P256VERIFY input right after the 0x1f-byte probe prefix', () => {
  const code = p256ProbeInitCode(WYCHEPROOF_P256);
  assert.equal(code.length / 2, 0x1f + 160);
  // CODECOPY(0, 0x1f, 0xa0) then STATICCALL(gas, 0x100, 0, 0xa0, 0, 0x20)
  assert.ok(code.startsWith('60a0601f600039'));
  assert.ok(code.includes('6101005afa'));
  assert.equal(code.slice(0x1f * 2), WYCHEPROOF_P256.h + WYCHEPROOF_P256.r + WYCHEPROOF_P256.s + WYCHEPROOF_P256.qx + WYCHEPROOF_P256.qy);
});

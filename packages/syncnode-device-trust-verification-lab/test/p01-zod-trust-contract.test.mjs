import assert from 'node:assert/strict';
import test from 'node:test';
import {classifyTrustEvidence, parseTrustEvidence} from '../src/p01/trust-status-contract.mjs';

test('P01/U05: Zod rejects unknown keys (strict contract)', () => {
  const bad = parseTrustEvidence({DEVICE_TRUST_STATUS: 'BOUND', extraField: true});
  assert.equal(bad.success, false);
  assert.equal(bad.error, 'ZOD_PARSE_FAILED');
});

test('P01/U05: observed STATUS=TRUST_VERIFIED + VERIFIED=false + summary=true is observe-split, not formal PASS', () => {
  const parsed = parseTrustEvidence({
    DEVICE_TRUST_STATUS: 'TRUST_VERIFIED',
    DEVICE_TRUST_VERIFIED: false,
    trustSummary: true,
    contradictions: [],
  });
  assert.equal(parsed.success, true);
  const c = classifyTrustEvidence(parsed.data);
  assert.equal(c.ok, true);
  assert.equal(c.formalPassAllowed, false);
  assert.ok(c.observeCodes.includes('STATUS_SUMMARY_FORMAL_SPLIT'));
  assert.equal(c.PRODUCTION_E2E_SUCCESS, false);
});

test('P01: VERIFIED=true with contradictions is hard fail', () => {
  const c = classifyTrustEvidence({
    DEVICE_TRUST_STATUS: 'TRUST_VERIFIED',
    DEVICE_TRUST_VERIFIED: true,
    contradictions: [{code: 'K01'}],
  });
  assert.equal(c.ok, false);
  assert.ok(c.hardFailCodes.includes('VERIFIED_WITH_CONTRADICTIONS'));
  assert.equal(c.formalPassAllowed, false);
});

test('P01: INCONSISTENT + VERIFIED=true is hard fail', () => {
  const c = classifyTrustEvidence({
    DEVICE_TRUST_STATUS: 'INCONSISTENT',
    DEVICE_TRUST_VERIFIED: true,
    contradictions: [],
  });
  assert.equal(c.ok, false);
  assert.ok(c.hardFailCodes.includes('INCONSISTENT_BUT_VERIFIED'));
});

test('P01: PRODUCTION_E2E without formal verified is hard fail', () => {
  const c = classifyTrustEvidence({
    DEVICE_TRUST_STATUS: 'TRUST_VERIFIED',
    DEVICE_TRUST_VERIFIED: false,
    PRODUCTION_E2E_SUCCESS: true,
  });
  assert.equal(c.ok, false);
  assert.ok(c.hardFailCodes.includes('PROD_E2E_WITHOUT_VERIFIED'));
});

test('P01: summaryZh claiming VERIFIED=true while flag false is hard fail (false trust display)', () => {
  const c = classifyTrustEvidence({
    DEVICE_TRUST_STATUS: 'TRUST_VERIFIED',
    DEVICE_TRUST_VERIFIED: false,
    summaryZh:
      'ACCOUNT_BINDING_STATUS=BOUND · DEVICE_TRUST_STATUS=TRUST_VERIFIED · DEVICE_TRUST_VERIFIED=true · 无跨模块矛盾',
  });
  assert.equal(c.ok, false);
  assert.ok(c.hardFailCodes.includes('SUMMARY_CLAIMS_FORMAL_VERIFIED'));
  assert.equal(c.formalPassAllowed, false);
});

test('P01: DEPOSIT_DEVICE_READY true with depositReady false is allowed observe (device ≠ vault)', () => {
  const c = classifyTrustEvidence({
    DEVICE_TRUST_STATUS: 'BOUND',
    DEVICE_TRUST_VERIFIED: false,
    DEPOSIT_DEVICE_READY: true,
    depositReady: false,
  });
  assert.equal(c.ok, true);
  assert.equal(c.formalPassAllowed, false);
});

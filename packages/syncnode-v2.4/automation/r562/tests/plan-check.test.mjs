import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { validatePlanCheck, PlanCheckError } from '../plan-check.mjs';

const A = 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd';
const S = 'TKvQtJNpvf7KbwH6nBqEbQ3i5foXvpKyLD';
const base = {
  network: 'Nile',
  mode: 'dry-run',
  account: A,
  recipient: S,
  token: A,
  amountBaseUnits: '100',
  expiresAt: 2000,
};

describe('r562 plan-check', () => {
  it('should never authorize or broadcast on dry-run without standing evidence', () => {
    const r = validatePlanCheck(base, { now: 1000 });
    assert.equal(r.valid, true);
    assert.equal(r.authorized, false);
    assert.equal(r.broadcast, false);
    assert.equal(r.PRODUCTION_E2E_SUCCESS, false);
  });

  it('should mark authorized only when standingAuthorized evidence is true (still no broadcast)', () => {
    const r = validatePlanCheck({ ...base, standingAuthorized: true }, { now: 1000 });
    assert.equal(r.authorized, true);
    assert.equal(r.broadcast, false);
  });

  it('should reject mainnet, live mode, bad address, amount, expiry', () => {
    assert.throws(() => validatePlanCheck({ ...base, network: 'mainnet' }, { now: 1000 }), PlanCheckError);
    assert.throws(() => validatePlanCheck({ ...base, mode: 'live' }, { now: 1000 }), PlanCheckError);
    assert.throws(() => validatePlanCheck({ ...base, recipient: 'bad' }, { now: 1000 }), PlanCheckError);
    assert.throws(
      () => validatePlanCheck({ ...base, amountBaseUnits: '1000001', maxAmountBaseUnits: '1000000' }, { now: 1000 }),
      (e) => e instanceof PlanCheckError && e.code === 'AMOUNT_LIMIT',
    );
    assert.throws(() => validatePlanCheck({ ...base, expiresAt: 999 }, { now: 1000 }), PlanCheckError);
  });
});

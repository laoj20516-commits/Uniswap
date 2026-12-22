import assert from 'node:assert/strict';
import test from 'node:test';
import {STATES, canTransition, transition} from '../src/p01/trust-status-machine.mjs';

test('P01: illegal UNPAIRED → TRUST_VERIFIED refused', () => {
  assert.equal(canTransition(STATES.UNPAIRED, STATES.TRUST_VERIFIED), false);
  const r = transition(STATES.UNPAIRED, STATES.TRUST_VERIFIED);
  assert.equal(r.ok, false);
  assert.equal(r.code, 'ILLEGAL_TRANSITION');
});

test('P01: BOUND → TRUST_VERIFIED without formalVerified keeps DEVICE_TRUST_VERIFIED false', () => {
  const r = transition(STATES.BOUND, STATES.TRUST_VERIFIED, {formalVerified: false});
  assert.equal(r.ok, true);
  assert.equal(r.state, STATES.TRUST_VERIFIED);
  assert.equal(r.DEVICE_TRUST_VERIFIED, false);
  assert.equal(r.code, 'ENUM_TRUST_WITHOUT_FORMAL');
});

test('P01: BOUND → TRUST_VERIFIED with formalVerified sets formal flag', () => {
  const r = transition(STATES.BOUND, STATES.TRUST_VERIFIED, {formalVerified: true});
  assert.equal(r.ok, true);
  assert.equal(r.DEVICE_TRUST_VERIFIED, true);
});

test('P01: TRUST_VERIFIED → INCONSISTENT allowed (degrade)', () => {
  assert.equal(canTransition(STATES.TRUST_VERIFIED, STATES.INCONSISTENT), true);
});

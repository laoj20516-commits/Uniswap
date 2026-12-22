/**
 * U14 / P02 — property tests jointly over Zod + XState + INV01—INV10.
 * Keeps existing P01/P02 unit tests; does not flip production flags.
 */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import test from 'node:test';
import * as fc from 'fast-check';
import {classifyTrustEvidence, parseTrustEvidence} from '../src/p01/trust-status-contract.mjs';
import {STATES, canTransition, transition} from '../src/p01/trust-status-machine.mjs';
import {checkInvariants} from '../src/p02/device-trust-invariants.mjs';
import {
  MACHINE_STATES,
  arbFormalClaimAttempt,
  arbMachineState,
  arbTrustEvidence,
  arbTrustWorld,
} from '../src/p02/fast-check-arbitraries.mjs';

const require = createRequire(import.meta.url);

const FC = {numRuns: 80, verbose: false};

test('U14: Trust Snapshot Zod parse never throws; unknown keys rejected', () => {
  fc.assert(
    fc.property(arbTrustEvidence, fc.dictionary(fc.stringMatching(/^extra[A-Z]/), fc.boolean(), {maxKeys: 2}), (ev, extras) => {
      const clean = parseTrustEvidence(ev);
      assert.equal(clean.success, true);
      if (Object.keys(extras).length > 0) {
        const dirty = parseTrustEvidence({...ev, ...extras});
        assert.equal(dirty.success, false);
        assert.equal(dirty.error, 'ZOD_PARSE_FAILED');
      }
    }),
    FC,
  );
});

test('U14: Trust Verified / STATUS semantic split never allows formalPassAllowed without VERIFIED', () => {
  fc.assert(
    fc.property(arbTrustEvidence, (ev) => {
      const c = classifyTrustEvidence(ev);
      if (c.formalPassAllowed) {
        assert.equal(ev.DEVICE_TRUST_VERIFIED, true);
        assert.equal(ev.DEVICE_TRUST_STATUS, 'TRUST_VERIFIED');
        assert.equal((ev.contradictions || []).length, 0);
      }
      // observe-split: STATUS TRUST_VERIFIED + VERIFIED false must not be formal PASS
      if (ev.DEVICE_TRUST_STATUS === 'TRUST_VERIFIED' && ev.DEVICE_TRUST_VERIFIED === false) {
        assert.equal(c.formalPassAllowed, false);
      }
    }),
    FC,
  );
});

test('U14: contradictions + VERIFIED=true always hard-fail', () => {
  fc.assert(
    fc.property(
      fc.constantFrom(...Object.values(STATES)),
      fc.array(fc.string({minLength: 1, maxLength: 8}), {minLength: 1, maxLength: 3}),
      (status, contradictions) => {
        const c = classifyTrustEvidence({
          DEVICE_TRUST_STATUS: status,
          DEVICE_TRUST_VERIFIED: true,
          contradictions,
        });
        assert.equal(c.ok, false);
        assert.ok(c.hardFailCodes.includes('VERIFIED_WITH_CONTRADICTIONS'));
        assert.equal(c.formalPassAllowed, false);
      },
    ),
    FC,
  );
});

test('U14: Account isolation — crossAccountShare forbids formalVerified (INV02)', () => {
  fc.assert(
    fc.property(arbTrustWorld, (w) => {
      if (w.crossAccountShare && w.formalVerified) {
        const r = checkInvariants(w);
        assert.equal(r.ok, false);
        assert.ok(r.fails.includes('INV02_NoCrossAccountShare'));
      }
    }),
    FC,
  );
});

test('U14: Credential lifecycle — revoked ⇒ credential/formal unusable (INV07)', () => {
  fc.assert(
    fc.property(arbTrustWorld, (w) => {
      if (w.revoked && (w.formalVerified || w.credentialValid)) {
        const r = checkInvariants(w);
        assert.equal(r.ok, false);
        assert.ok(r.fails.includes('INV07_RevokedUnusable'));
      }
    }),
    FC,
  );
});

test('U14: DeviceApproval missing ⇒ formal claim rejected (INV03)', () => {
  fc.assert(
    fc.property(arbFormalClaimAttempt, (w) => {
      if (!w.deviceApproval) {
        const r = checkInvariants(w);
        assert.equal(r.ok, false);
        assert.ok(r.fails.includes('INV03_DeviceApprovalRequired'));
      }
    }),
    FC,
  );
});

test('U14: INV01—INV10 — formalVerified implies full gate set or invariant fail', () => {
  fc.assert(
    fc.property(arbFormalClaimAttempt, (w) => {
      const r = checkInvariants(w);
      if (r.ok) {
        assert.equal(w.status, 'TRUST_VERIFIED');
        assert.equal(w.credentialValid, true);
        assert.equal(w.deviceApproval, true);
        assert.equal(w.crossAccountShare, false);
        assert.equal(w.revoked, false);
        assert.equal(w.evidencePresent, true);
        assert.equal(w.labOnly, true);
        assert.ok(w.accountId != null && w.accountId !== 'NONE');
      }
    }),
    FC,
  );
});

test('U14: XState — illegal transitions never report ok', () => {
  fc.assert(
    fc.property(arbMachineState, arbMachineState, (from, to) => {
      const legal = canTransition(from, to);
      const r = transition(from, to, {formalVerified: false});
      if (!legal) {
        assert.equal(r.ok, false);
        assert.equal(r.code, 'ILLEGAL_TRANSITION');
      } else {
        assert.equal(r.ok, true);
        assert.equal(r.state, to);
        // enum TRUST_VERIFIED without formal keeps DEVICE_TRUST_VERIFIED false
        if (to === STATES.TRUST_VERIFIED) {
          assert.equal(r.DEVICE_TRUST_VERIFIED, false);
        }
      }
    }),
    FC,
  );
});

test('U14: State recovery — TRUST_VERIFIED may degrade; never invents formal from illegal edge', () => {
  fc.assert(
    fc.property(fc.constantFrom(...MACHINE_STATES.filter((s) => s !== STATES.TRUST_VERIFIED)), (to) => {
      const legal = canTransition(STATES.TRUST_VERIFIED, to);
      const r = transition(STATES.TRUST_VERIFIED, to, {formalVerified: true});
      if (!legal) {
        assert.equal(r.ok, false);
      } else {
        assert.equal(r.ok, true);
        // leaving TRUST_VERIFIED clears formal in Lab transition helper semantics for target≠TRUST_VERIFIED
        if (to !== STATES.TRUST_VERIFIED) {
          assert.equal(r.DEVICE_TRUST_VERIFIED, false);
        }
      }
    }),
    FC,
  );
});

test('U14: Regression guard — fast-check package is real upstream runtime', () => {
  assert.equal(typeof fc.assert, 'function');
  assert.equal(typeof fc.property, 'function');
  const pkg = require('fast-check/package.json');
  assert.equal(pkg.version, '4.11.0');
  const sample = fc.sample(fc.boolean(), 3);
  assert.equal(sample.length, 3);
});

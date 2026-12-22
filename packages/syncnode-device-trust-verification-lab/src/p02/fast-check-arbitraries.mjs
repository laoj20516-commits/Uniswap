/**
 * U14 — shared fast-check arbitraries for Device Trust Lab property tests.
 * Reuses Zod statuses + INV world shape; does not redefine the XState machine.
 */
import * as fc from 'fast-check';
import {DEVICE_TRUST_STATUS} from '../p01/trust-status-contract.mjs';
import {STATES} from '../p01/trust-status-machine.mjs';

export const STATUS_VALUES = Object.freeze(Object.values(DEVICE_TRUST_STATUS));
export const MACHINE_STATES = Object.freeze(Object.values(STATES));

export const arbStatus = fc.constantFrom(...STATUS_VALUES);
export const arbMachineState = fc.constantFrom(...MACHINE_STATES);

export const arbAccountId = fc.oneof(
  fc.constant(null),
  fc.constant('NONE'),
  fc.constant('AccountA'),
  fc.constant('AccountB'),
  fc.stringMatching(/^[A-Za-z0-9_-]{1,12}$/),
);

/** Random Trust Snapshot / evidence payload (Zod-shaped). */
export const arbTrustEvidence = fc.record({
  DEVICE_TRUST_STATUS: fc.option(arbStatus, {nil: null}),
  DEVICE_TRUST_VERIFIED: fc.option(fc.boolean(), {nil: null}),
  trustSummary: fc.option(fc.boolean(), {nil: null}),
  contradictions: fc.array(fc.constantFrom('x', 'y', {code: 'c'}), {maxLength: 3}),
  PRODUCTION_E2E_SUCCESS: fc.option(fc.boolean(), {nil: null}),
});

/** Random INV world (aligned with DeviceTrust.tla / checkInvariants). */
export const arbTrustWorld = fc.record({
  status: arbStatus,
  formalVerified: fc.boolean(),
  credentialValid: fc.boolean(),
  accountId: arbAccountId,
  crossAccountShare: fc.boolean(),
  revoked: fc.boolean(),
  deviceApproval: fc.boolean(),
  abnormalExit: fc.boolean(),
  privilegeExtra: fc.boolean(),
  evidencePresent: fc.boolean(),
  labOnly: fc.boolean(),
});

/**
 * Worlds that claim formal PASS — property tests assert they either satisfy
 * all INV gates or are rejected by checkInvariants.
 */
export const arbFormalClaimAttempt = fc.record({
  status: arbStatus,
  formalVerified: fc.constant(true),
  credentialValid: fc.boolean(),
  accountId: arbAccountId,
  crossAccountShare: fc.boolean(),
  revoked: fc.boolean(),
  deviceApproval: fc.boolean(),
  abnormalExit: fc.boolean(),
  privilegeExtra: fc.boolean(),
  evidencePresent: fc.boolean(),
  labOnly: fc.boolean(),
});

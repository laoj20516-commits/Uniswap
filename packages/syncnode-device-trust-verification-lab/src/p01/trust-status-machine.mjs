/**
 * P01/U01 — XState machine for device-trust status transitions.
 * Uses pinned xstate@5.33.5. Does not mutate R5.59.1 stores or flip formal PASS.
 */
import {createMachine, createActor} from 'xstate';

export const STATES = Object.freeze({
  UNKNOWN: 'UNKNOWN',
  UNPAIRED: 'UNPAIRED',
  PAIRED: 'PAIRED',
  BOUND: 'BOUND',
  TRUST_VERIFIED: 'TRUST_VERIFIED',
  INCONSISTENT: 'INCONSISTENT',
  REVOKED: 'REVOKED',
  BLOCKED: 'BLOCKED',
});

export const trustStatusMachine = createMachine({
  id: 'deviceTrustStatus',
  initial: STATES.UNKNOWN,
  context: {
    formalVerified: false,
  },
  states: {
    [STATES.UNKNOWN]: {
      on: {
        TO_UNPAIRED: STATES.UNPAIRED,
        TO_PAIRED: STATES.PAIRED,
        TO_BLOCKED: STATES.BLOCKED,
        TO_INCONSISTENT: STATES.INCONSISTENT,
      },
    },
    [STATES.UNPAIRED]: {
      on: {
        TO_PAIRED: STATES.PAIRED,
        TO_BLOCKED: STATES.BLOCKED,
        TO_INCONSISTENT: STATES.INCONSISTENT,
      },
    },
    [STATES.PAIRED]: {
      on: {
        TO_BOUND: STATES.BOUND,
        TO_UNPAIRED: STATES.UNPAIRED,
        TO_INCONSISTENT: STATES.INCONSISTENT,
        TO_BLOCKED: STATES.BLOCKED,
        TO_REVOKED: STATES.REVOKED,
      },
    },
    [STATES.BOUND]: {
      on: {
        TO_TRUST_VERIFIED: STATES.TRUST_VERIFIED,
        TO_PAIRED: STATES.PAIRED,
        TO_INCONSISTENT: STATES.INCONSISTENT,
        TO_REVOKED: STATES.REVOKED,
        TO_BLOCKED: STATES.BLOCKED,
      },
    },
    [STATES.TRUST_VERIFIED]: {
      on: {
        TO_BOUND: STATES.BOUND,
        TO_INCONSISTENT: STATES.INCONSISTENT,
        TO_REVOKED: STATES.REVOKED,
        TO_BLOCKED: STATES.BLOCKED,
      },
    },
    [STATES.INCONSISTENT]: {
      on: {
        TO_UNPAIRED: STATES.UNPAIRED,
        TO_PAIRED: STATES.PAIRED,
        TO_BOUND: STATES.BOUND,
        TO_BLOCKED: STATES.BLOCKED,
        TO_REVOKED: STATES.REVOKED,
      },
    },
    [STATES.REVOKED]: {
      on: {
        TO_BLOCKED: STATES.BLOCKED,
        TO_UNPAIRED: STATES.UNPAIRED,
      },
    },
    [STATES.BLOCKED]: {
      on: {
        TO_UNPAIRED: STATES.UNPAIRED,
        TO_PAIRED: STATES.PAIRED,
        TO_INCONSISTENT: STATES.INCONSISTENT,
      },
    },
  },
});

const EVENT_BY_TARGET = {
  [STATES.UNPAIRED]: 'TO_UNPAIRED',
  [STATES.PAIRED]: 'TO_PAIRED',
  [STATES.BOUND]: 'TO_BOUND',
  [STATES.TRUST_VERIFIED]: 'TO_TRUST_VERIFIED',
  [STATES.INCONSISTENT]: 'TO_INCONSISTENT',
  [STATES.REVOKED]: 'TO_REVOKED',
  [STATES.BLOCKED]: 'TO_BLOCKED',
};

function actorAt(from) {
  const snapshot = trustStatusMachine.resolveState({
    value: from,
    context: {formalVerified: false},
  });
  const actor = createActor(trustStatusMachine, {snapshot});
  actor.start();
  return actor;
}

export function canTransition(from, to) {
  const eventType = EVENT_BY_TARGET[to];
  if (!eventType) return false;
  const actor = actorAt(from);
  actor.send({type: eventType});
  const ok = actor.getSnapshot().value === to;
  actor.stop();
  return ok;
}

/**
 * Apply one transition. TRUST_VERIFIED without formalVerified keeps DEVICE_TRUST_VERIFIED false.
 */
export function transition(from, to, {formalVerified = false} = {}) {
  const eventType = EVENT_BY_TARGET[to];
  if (!eventType) {
    return {ok: false, code: 'ILLEGAL_TRANSITION', from, to, state: from};
  }
  const actor = actorAt(from);
  actor.send({type: eventType, formalVerified});
  const value = actor.getSnapshot().value;
  actor.stop();
  if (value !== to) {
    return {ok: false, code: 'ILLEGAL_TRANSITION', from, to, state: from};
  }
  const enumWithoutFormal = to === STATES.TRUST_VERIFIED && formalVerified !== true;
  return {
    ok: true,
    state: to,
    DEVICE_TRUST_VERIFIED: to === STATES.TRUST_VERIFIED && formalVerified === true,
    code: enumWithoutFormal ? 'ENUM_TRUST_WITHOUT_FORMAL' : null,
    note: enumWithoutFormal
      ? 'Status may be TRUST_VERIFIED; formal DEVICE_TRUST_VERIFIED stays false until independent gate'
      : undefined,
    xstate: true,
  };
}

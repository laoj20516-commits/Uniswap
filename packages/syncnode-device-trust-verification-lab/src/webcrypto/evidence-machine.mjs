/**
 * L08 — XState evidence verification lifecycle (lab observation only).
 * Never transitions into formal DEVICE_TRUST_VERIFIED / authorizationGranted.
 */
import {createMachine, createActor} from 'xstate';

export const evidenceMachine = createMachine({
  id: 'l08Evidence',
  initial: 'idle',
  context: {
    formalVerified: false,
    authorizationGranted: false,
  },
  states: {
    idle: {
      on: {INSPECT: 'inspecting'},
    },
    inspecting: {
      on: {
        CONSISTENT: 'labConsistent',
        REJECT: 'labRejected',
      },
    },
    labConsistent: {
      on: {
        TRY_PROMOTE_FORMAL: 'promoteRefused',
        RESET: 'idle',
      },
    },
    labRejected: {
      on: {
        TRY_PROMOTE_FORMAL: 'promoteRefused',
        RESET: 'idle',
      },
    },
    promoteRefused: {
      // Terminal observe state: crypto/evidence never becomes formal auth
      type: 'final',
    },
  },
});

export function runEvidenceInspect({consistent = false} = {}) {
  const actor = createActor(evidenceMachine);
  actor.start();
  actor.send({type: 'INSPECT'});
  actor.send({type: consistent ? 'CONSISTENT' : 'REJECT'});
  const mid = actor.getSnapshot();
  actor.send({type: 'TRY_PROMOTE_FORMAL'});
  const after = actor.getSnapshot();
  actor.stop();
  return {
    midValue: mid.value,
    value: after.value,
    formalVerified: false,
    authorizationGranted: false,
    promoteRefused: after.value === 'promoteRefused',
    DEVICE_TRUST_VERIFIED: false,
  };
}

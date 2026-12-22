/**
 * P5-R04 / family C — LAB-ONLY custody state machine (synthetic data, no wallet credentials).
 *
 * Separates "data stored", "initialization", "integrity" and "approval" so that none of them
 * can be mistaken for transaction authorization. It does NOT touch production K04, `depositReady`
 * or any formal release flag, imports nothing from `server/` and never produces an approval.
 *
 * Rules (all fail-closed, no auto-repair):
 * - every state is `authorizes: false`; `evaluateAuthorization` never returns authorized=true;
 * - INTEGRITY_FAILED is terminal; INTEGRITY_VERIFIED is only reachable through INITIALIZATION_PENDING;
 * - every event is bound to one account; foreign-account events are rejected;
 * - a persisted machine is HMAC-sealed; tampered / inconsistent snapshots are rejected on restore.
 */
import {createHash, createHmac, timingSafeEqual} from 'node:crypto';
import {z} from 'zod';

export const LAB_STATE = Object.freeze({
  NOT_CONFIGURED: 'LAB_NOT_CONFIGURED',
  DATA_STORED: 'LAB_DATA_STORED',
  INITIALIZATION_PENDING: 'LAB_INITIALIZATION_PENDING',
  INTEGRITY_FAILED: 'LAB_INTEGRITY_FAILED',
  INTEGRITY_VERIFIED: 'LAB_INTEGRITY_VERIFIED',
  APPROVAL_PENDING: 'LAB_APPROVAL_PENDING',
});

export const LAB_EVENT = Object.freeze({
  STORE_DATA: 'STORE_DATA',
  BEGIN_INITIALIZATION: 'BEGIN_INITIALIZATION',
  COMPLETE_INITIALIZATION: 'COMPLETE_INITIALIZATION',
  REQUEST_APPROVAL: 'REQUEST_APPROVAL',
});

/** Formal production flags — this lab model can never change them. */
export const FORMAL_FLAGS = Object.freeze({
  DEVICE_TRUST_VERIFIED: false,
  DEVICE_APPROVAL_ISSUED: false,
  REAL_WALLET_V3_IMPORT_ALLOWED: false,
  BROADCAST_ENABLED: false,
  PRODUCTION_E2E_SUCCESS: false,
});

const ACCOUNT_ID = /^[A-Za-z0-9._-]{1,64}$/;
const HEX64 = /^[0-9a-f]{64}$/;

const TRANSITIONS = Object.freeze({
  [LAB_STATE.NOT_CONFIGURED]: {[LAB_EVENT.STORE_DATA]: LAB_STATE.DATA_STORED},
  [LAB_STATE.DATA_STORED]: {[LAB_EVENT.BEGIN_INITIALIZATION]: LAB_STATE.INITIALIZATION_PENDING},
  // COMPLETE_INITIALIZATION resolves to VERIFIED or FAILED depending on integrity evidence.
  [LAB_STATE.INITIALIZATION_PENDING]: {[LAB_EVENT.COMPLETE_INITIALIZATION]: 'RESOLVE_INTEGRITY'},
  [LAB_STATE.INTEGRITY_VERIFIED]: {[LAB_EVENT.REQUEST_APPROVAL]: LAB_STATE.APPROVAL_PENDING},
  [LAB_STATE.INTEGRITY_FAILED]: {}, // terminal
  [LAB_STATE.APPROVAL_PENDING]: {}, // approval is outside the lab model
});

const reject = (machine, code, detail) => ({
  ok: false,
  code,
  detail,
  state: machine.state,
  machine,
  authorizes: false,
  ...FORMAL_FLAGS,
});

export const expectedIntegrityDigest = (accountId, dataDigest) =>
  createHash('sha256').update(`lab-integrity|${accountId}|${dataDigest}`).digest('hex');

export function createLabMachine() {
  return Object.freeze({
    state: LAB_STATE.NOT_CONFIGURED,
    accountId: null,
    dataDigest: null,
    integrityEvidence: null,
    steps: 0,
  });
}

/** Pure transition: returns a new frozen machine on success, the SAME machine on rejection. */
export function applyLabEvent(machine, event) {
  if (!machine || !Object.values(LAB_STATE).includes(machine.state)) {
    return reject(createLabMachine(), 'MACHINE_INVALID', 'unknown machine state');
  }
  const type = event?.type;
  if (typeof type !== 'string' || !Object.values(LAB_EVENT).includes(type)) {
    return reject(machine, 'EVENT_UNKNOWN', 'unknown event type');
  }
  const accountId = event.accountId;
  if (typeof accountId !== 'string' || !ACCOUNT_ID.test(accountId)) {
    return reject(machine, 'ACCOUNT_INVALID', 'accountId missing or malformed');
  }
  if (machine.accountId !== null && machine.accountId !== accountId) {
    return reject(machine, 'ACCOUNT_MISMATCH', 'event belongs to a different account');
  }
  const target = TRANSITIONS[machine.state][type];
  if (target === undefined) {
    return reject(machine, 'ILLEGAL_TRANSITION', `${type} not allowed from ${machine.state}`);
  }

  if (type === LAB_EVENT.STORE_DATA) {
    if (typeof event.dataDigest !== 'string' || !HEX64.test(event.dataDigest)) {
      return reject(machine, 'DATA_DIGEST_INVALID', 'dataDigest must be 64 lowercase hex');
    }
    return {
      ok: true, code: 'OK', state: target, authorizes: false, ...FORMAL_FLAGS,
      machine: Object.freeze({...machine, state: target, accountId, dataDigest: event.dataDigest, steps: machine.steps + 1}),
    };
  }

  if (type === LAB_EVENT.COMPLETE_INITIALIZATION) {
    const evidence = event.integrityDigest;
    const verified = typeof evidence === 'string'
      && HEX64.test(evidence)
      && safeEqualHex(evidence, expectedIntegrityDigest(accountId, machine.dataDigest));
    const next = verified ? LAB_STATE.INTEGRITY_VERIFIED : LAB_STATE.INTEGRITY_FAILED;
    return {
      ok: true,
      code: verified ? 'OK' : 'INTEGRITY_FAILED',
      state: next,
      authorizes: false,
      ...FORMAL_FLAGS,
      machine: Object.freeze({
        ...machine,
        state: next,
        integrityEvidence: verified ? evidence : null,
        steps: machine.steps + 1,
      }),
    };
  }

  return {
    ok: true, code: 'OK', state: target, authorizes: false, ...FORMAL_FLAGS,
    machine: Object.freeze({...machine, state: target, steps: machine.steps + 1}),
  };
}

function safeEqualHex(a, b) {
  const x = Buffer.from(a, 'hex');
  const y = Buffer.from(b, 'hex');
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * The lab model never issues authorization. A missing/invalid holder approval is an explicit
 * rejection; even a well-formed one only reports that approval handling is outside this model.
 */
export function evaluateAuthorization(machine, approval) {
  const base = {authorized: false, ...FORMAL_FLAGS};
  if (machine?.state !== LAB_STATE.APPROVAL_PENDING) {
    return {...base, code: 'NOT_AWAITING_APPROVAL', state: machine?.state ?? null};
  }
  const wellFormed = approval
    && typeof approval === 'object'
    && approval.accountId === machine.accountId
    && typeof approval.holderSignature === 'string' && approval.holderSignature.length > 0
    && typeof approval.dataDigest === 'string' && approval.dataDigest === machine.dataDigest;
  if (!wellFormed) return {...base, code: 'HOLDER_APPROVAL_MISSING_OR_INVALID', state: machine.state};
  return {...base, code: 'APPROVAL_OUTSIDE_LAB_MODEL', state: machine.state};
}

const SnapshotSchema = z.object({
  v: z.literal(1),
  state: z.enum(Object.values(LAB_STATE)),
  accountId: z.string().regex(ACCOUNT_ID).nullable(),
  dataDigest: z.string().regex(HEX64).nullable(),
  integrityEvidence: z.string().regex(HEX64).nullable(),
  steps: z.number().int().min(0),
}).strict();

const seal = (key, payload) => createHmac('sha256', key).update(payload).digest('hex');

/** Persist: canonical JSON + HMAC seal (key is supplied by the caller; synthetic in lab tests). */
export function serializeLabMachine(machine, key) {
  const body = {
    v: 1,
    state: machine.state,
    accountId: machine.accountId,
    dataDigest: machine.dataDigest,
    integrityEvidence: machine.integrityEvidence,
    steps: machine.steps,
  };
  const payload = JSON.stringify(body);
  return JSON.stringify({payload, seal: seal(key, payload)});
}

/** Restore: never trusts the stored state — seal, schema and state/evidence consistency are re-checked. */
export function restoreLabMachine(text, key) {
  let outer;
  try { outer = JSON.parse(text); } catch { return {ok: false, code: 'SNAPSHOT_UNPARSEABLE'}; }
  if (typeof outer?.payload !== 'string' || typeof outer?.seal !== 'string' || !HEX64.test(outer.seal)) {
    return {ok: false, code: 'SNAPSHOT_MALFORMED'};
  }
  if (!safeEqualHex(outer.seal, seal(key, outer.payload))) return {ok: false, code: 'SNAPSHOT_SEAL_INVALID'};
  let body;
  try { body = SnapshotSchema.parse(JSON.parse(outer.payload)); } catch { return {ok: false, code: 'SNAPSHOT_SCHEMA_INVALID'}; }
  const configured = body.state !== LAB_STATE.NOT_CONFIGURED;
  const consistent =
    (!configured && body.accountId === null && body.dataDigest === null && body.integrityEvidence === null)
    || (configured && body.accountId !== null && body.dataDigest !== null
      && (body.state === LAB_STATE.DATA_STORED || body.state === LAB_STATE.INITIALIZATION_PENDING || body.state === LAB_STATE.INTEGRITY_FAILED
        ? body.integrityEvidence === null
        : body.integrityEvidence === expectedIntegrityDigest(body.accountId, body.dataDigest)));
  if (!consistent) return {ok: false, code: 'SNAPSHOT_STATE_INCONSISTENT'};
  return {
    ok: true,
    code: 'OK',
    machine: Object.freeze({
      state: body.state,
      accountId: body.accountId,
      dataDigest: body.dataDigest,
      integrityEvidence: body.integrityEvidence,
      steps: body.steps,
    }),
  };
}

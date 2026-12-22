/**
 * FIX09 — Lab permission state machine (XState). Simulated wallet / virtual auth only.
 * Illegal transitions rejected. Never grants production trade auth.
 */
import {assign, createActor, createMachine} from 'xstate';
import {z} from 'zod';

export const PermStates = Object.freeze({
  IDLE: 'IDLE',
  WALLET_CONNECTED: 'WALLET_CONNECTED',
  OWNER_LOGGED_IN: 'OWNER_LOGGED_IN',
  DEVICE_BOUND: 'DEVICE_BOUND',
  KEYVAULT_INITIALIZED: 'KEYVAULT_INITIALIZED',
  DEVICE_APPROVED: 'DEVICE_APPROVED',
  TRADE_AUTHORIZED: 'TRADE_AUTHORIZED',
  REVOKED: 'REVOKED',
  BLOCKED: 'BLOCKED',
});

const EventSchema = z.object({
  type: z.enum([
    'CONNECT_WALLET',
    'OWNER_LOGIN',
    'BIND_DEVICE',
    'INIT_KEYVAULT',
    'DEVICE_APPROVE',
    'GRANT_TRADE',
    'REVOKE',
    'BLOCK',
  ]),
});

export function createPermissionMachine() {
  return createMachine({
    id: 'labPermission',
    initial: PermStates.IDLE,
    context: {
      tradeAuthorizationReady: false,
      DEVICE_TRUST_VERIFIED: false,
      DEVICE_APPROVAL_ISSUED: false,
      PRODUCTION_E2E_SUCCESS: false,
    },
    states: {
      [PermStates.IDLE]: {
        on: {
          CONNECT_WALLET: PermStates.WALLET_CONNECTED,
          BLOCK: PermStates.BLOCKED,
        },
      },
      [PermStates.WALLET_CONNECTED]: {
        on: {
          OWNER_LOGIN: PermStates.OWNER_LOGGED_IN,
          REVOKE: PermStates.REVOKED,
          BLOCK: PermStates.BLOCKED,
        },
      },
      [PermStates.OWNER_LOGGED_IN]: {
        on: {
          BIND_DEVICE: PermStates.DEVICE_BOUND,
          REVOKE: PermStates.REVOKED,
          BLOCK: PermStates.BLOCKED,
        },
      },
      [PermStates.DEVICE_BOUND]: {
        on: {
          INIT_KEYVAULT: PermStates.KEYVAULT_INITIALIZED,
          DEVICE_APPROVE: PermStates.DEVICE_APPROVED,
          REVOKE: PermStates.REVOKED,
          BLOCK: PermStates.BLOCKED,
        },
      },
      [PermStates.KEYVAULT_INITIALIZED]: {
        on: {
          DEVICE_APPROVE: PermStates.DEVICE_APPROVED,
          REVOKE: PermStates.REVOKED,
          BLOCK: PermStates.BLOCKED,
          // GRANT_TRADE intentionally NOT allowed here — KeyVault ≠ trade auth
        },
      },
      [PermStates.DEVICE_APPROVED]: {
        on: {
          GRANT_TRADE: {
            target: PermStates.TRADE_AUTHORIZED,
            actions: assign({tradeAuthorizationReady: true}),
          },
          REVOKE: PermStates.REVOKED,
          BLOCK: PermStates.BLOCKED,
        },
      },
      [PermStates.TRADE_AUTHORIZED]: {
        on: {
          REVOKE: {
            target: PermStates.REVOKED,
            actions: assign({tradeAuthorizationReady: false}),
          },
          BLOCK: PermStates.BLOCKED,
        },
      },
      [PermStates.REVOKED]: {
        on: {
          BLOCK: PermStates.BLOCKED,
        },
      },
      [PermStates.BLOCKED]: {},
    },
  });
}

export function createPermissionActor() {
  const machine = createPermissionMachine();
  const actor = createActor(machine);
  actor.start();
  return actor;
}

export function safeSend(actor, event) {
  const parsed = EventSchema.safeParse(event);
  if (!parsed.success) {
    return {ok: false, code: 'LAB_EVENT_INVALID', value: actor.getSnapshot().value};
  }
  const before = actor.getSnapshot().value;
  actor.send(parsed.data);
  const after = actor.getSnapshot().value;
  const transitioned = before !== after;
  // XState ignores illegal events (no transition) — treat as REJECT for lab acceptance.
  // Only BLOCK no-op on terminal states is allowed; GRANT/others after REVOKE must fail closed.
  if (!transitioned) {
    const blockNoop = parsed.data.type === 'BLOCK'
      && (before === PermStates.BLOCKED || before === PermStates.REVOKED);
    if (!blockNoop) {
      return {ok: false, code: 'LAB_ILLEGAL_TRANSITION', from: before, event: parsed.data.type, value: after};
    }
  }
  return {
    ok: true,
    value: after,
    tradeAuthorizationReady: actor.getSnapshot().context.tradeAuthorizationReady === true,
    DEVICE_TRUST_VERIFIED: false,
  };
}

export function runFix09PermissionMachineAcceptance() {
  const cases = [];
  const push = (id, pass, detail = {}) => cases.push({id, pass, ...detail});

  try {
    const a0 = createPermissionActor();
    push('F09-01', a0.getSnapshot().value === PermStates.IDLE
      && a0.getSnapshot().context.tradeAuthorizationReady === false);

    const a1 = createPermissionActor();
    const c1 = safeSend(a1, {type: 'CONNECT_WALLET'});
    push('F09-02', c1.value === PermStates.WALLET_CONNECTED && c1.tradeAuthorizationReady === false);

    const a2 = createPermissionActor();
    safeSend(a2, {type: 'CONNECT_WALLET'});
    const c2 = safeSend(a2, {type: 'OWNER_LOGIN'});
    push('F09-03', c2.value === PermStates.OWNER_LOGGED_IN && c2.tradeAuthorizationReady === false);

    const a3 = createPermissionActor();
    safeSend(a3, {type: 'CONNECT_WALLET'});
    safeSend(a3, {type: 'OWNER_LOGIN'});
    const c3 = safeSend(a3, {type: 'BIND_DEVICE'});
    // Device bound ≠ DeviceApproval
    push('F09-04', c3.value === PermStates.DEVICE_BOUND && c3.value !== PermStates.DEVICE_APPROVED);

    const a4 = createPermissionActor();
    safeSend(a4, {type: 'CONNECT_WALLET'});
    safeSend(a4, {type: 'OWNER_LOGIN'});
    safeSend(a4, {type: 'BIND_DEVICE'});
    const c4 = safeSend(a4, {type: 'INIT_KEYVAULT'});
    const denyTrade = safeSend(a4, {type: 'GRANT_TRADE'});
    push('F09-05', c4.value === PermStates.KEYVAULT_INITIALIZED
      && denyTrade.ok === false
      && c4.tradeAuthorizationReady === false);

    const a5 = createPermissionActor();
    safeSend(a5, {type: 'CONNECT_WALLET'});
    safeSend(a5, {type: 'OWNER_LOGIN'});
    safeSend(a5, {type: 'BIND_DEVICE'});
    const c5 = safeSend(a5, {type: 'DEVICE_APPROVE'});
    push('F09-06', c5.value === PermStates.DEVICE_APPROVED && c5.tradeAuthorizationReady === false);

    const a6 = createPermissionActor();
    safeSend(a6, {type: 'CONNECT_WALLET'});
    safeSend(a6, {type: 'OWNER_LOGIN'});
    safeSend(a6, {type: 'BIND_DEVICE'});
    safeSend(a6, {type: 'DEVICE_APPROVE'});
    const c6 = safeSend(a6, {type: 'GRANT_TRADE'});
    push('F09-07', c6.ok === true && c6.value === PermStates.TRADE_AUTHORIZED
      && c6.tradeAuthorizationReady === true
      && c6.DEVICE_TRUST_VERIFIED === false);

    const a7 = createPermissionActor();
    const illegal = safeSend(a7, {type: 'GRANT_TRADE'});
    push('F09-08', illegal.ok === false && illegal.code === 'LAB_ILLEGAL_TRANSITION');

    const a8 = createPermissionActor();
    safeSend(a8, {type: 'CONNECT_WALLET'});
    safeSend(a8, {type: 'OWNER_LOGIN'});
    safeSend(a8, {type: 'BIND_DEVICE'});
    safeSend(a8, {type: 'DEVICE_APPROVE'});
    safeSend(a8, {type: 'GRANT_TRADE'});
    const rev = safeSend(a8, {type: 'REVOKE'});
    const afterRev = safeSend(a8, {type: 'GRANT_TRADE'});
    push('F09-09', rev.value === PermStates.REVOKED && afterRev.ok === false);

    // Invariant property: no path from IDLE via CONNECT→LOGIN→BIND→INIT reaches TRADE without APPROVE+GRANT
    const a9 = createPermissionActor();
    for (const ev of ['CONNECT_WALLET', 'OWNER_LOGIN', 'BIND_DEVICE', 'INIT_KEYVAULT']) {
      safeSend(a9, {type: ev});
    }
    const inv = a9.getSnapshot();
    push('F09-10', inv.value === PermStates.KEYVAULT_INITIALIZED
      && inv.context.tradeAuthorizationReady === false
      && inv.context.DEVICE_TRUST_VERIFIED === false
      && inv.context.PRODUCTION_E2E_SUCCESS === false);
  } catch (e) {
    push('F09_FATAL', false, {error: String(e?.message || e)});
  }

  const failed = cases.filter((c) => !c.pass);
  return {
    ok: failed.length === 0,
    passed: cases.filter((c) => c.pass).length,
    total: cases.length,
    failed: failed.map((c) => c.id),
    cases,
    DEVICE_TRUST_VERIFIED: false,
    FIX09_ACCEPTANCE: 'PENDING',
  };
}

// /local-wallet wired like nile-passkey-server for node --test: identity lease → runtime problems, plan-only signer
// with the signing policy, one admin registered with a soft passkey, and one clock (the harness's) for every part.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { openLocalWalletStore } from '../../scripts/local-wallet-store.mjs';
import { createLocalWalletAuth } from '../../scripts/local-wallet-auth.mjs';
import { createLocalWalletSigner } from '../../scripts/local-wallet-signer.mjs';
import { createLocalWalletService } from '../../scripts/local-wallet-service.mjs';
import { A, FEE_LIMIT, KEY_A, NILE_CHAIN_ID, USDT, WINDOW, toAddress } from './native-harness.mjs';
import { createSoftAuthenticator, softWebAuthnHooks } from './soft-webauthn.mjs';

export const ORIGIN = 'http://localhost:8792';
export const RP_ID = 'localhost';
export const HOLDER = 'server:test';
export const LEASE_TTL = 30_000;
export const owner = toAddress(A, 'A');

/** Synthetic ciphertext version and ids for provenance-mode boots (no real snapshot is involved). */
export const SOURCE_VERSION = 'ab'.repeat(32);
export const UNLOCK_TTL_MS = 30 * 60 * 1000;

/**
 * Like the TRONLINK runtime after a successful unlock: a service run, an unlock event, and a signer bound to that
 * provenance. `provenance: { runId, unlockId, ... }` overrides fields of the signer's context (e.g. to forge one).
 */
export async function bootLocalWallet(h, { maxFeeLimitSun = FEE_LIMIT, register = true, authorizationTtlMs = undefined, provenance = null } = {}) {
  const nowMs = () => h.clock.now;
  const logs = [];
  const lwStore = openLocalWalletStore({ db: h.store.db, tx: (w) => h.store.tx(w), nowMs });
  assert.equal(lwStore.acquireLease({ holder: HOLDER, purpose: 'SERVER', pid: 1, ttlMs: LEASE_TTL }).ok, true);
  const soft = createSoftAuthenticator();
  const webauthnCalls = { authenticationVerified: 0 };
  const hooks = softWebAuthnHooks(soft, { origin: ORIGIN, rpID: RP_ID });
  const auth = createLocalWalletAuth({
    store: lwStore,
    owner,
    origin: ORIGIN,
    rpID: RP_ID,
    nowMs,
    ...(authorizationTtlMs ? { authorizationTtlMs } : {}),
    webauthn: {
      ...hooks,
      verifyAuthenticationResponse: async (args) => {
        webauthnCalls.authenticationVerified += 1;
        return hooks.verifyAuthenticationResponse(args);
      },
    },
    runtimeProblems: () => (lwStore.leaseHeldBy(HOLDER) ? [] : ['本服务已失去签名身份租约']),
  });
  let session = null;
  if (register) {
    const { token } = auth.ensureInitToken();
    const { options } = await auth.registerOptions({ initToken: token, username: 'admin', displayName: 'Admin' });
    const response = await soft.register({ optionsJSON: options, origin: ORIGIN });
    const reg = await auth.registerVerify({ response });
    session = auth.readSession(reg.session.token);
  }
  let signerProvenance = null;
  let run = null;
  let unlock = null;
  if (provenance) {
    const base = {
      keySource: 'TRONLINK',
      runId: randomBytes(12).toString('hex'),
      unlockId: randomBytes(12).toString('hex'),
      ownerHex41: owner.hex41,
      configVersion: lwStore.currentConfigVersion(),
      sourceVersion: SOURCE_VERSION,
    };
    run = lwStore.beginServiceRun({ ...base, instanceId: 'default', broadcastEnabled: true }).run;
    unlock = lwStore.recordUnlock({ ...base, instanceId: 'default', userId: session?.userId ?? 'none', sessionId: session?.sessionId ?? null, expiresAtMs: h.clock.now + UNLOCK_TTL_MS });
    signerProvenance = Object.freeze({ ...base, ...(provenance === true ? {} : provenance) });
  }
  const signer = await planSigner(h, { lwStore, auth, maxFeeLimitSun, provenance: signerProvenance });
  const service = createLocalWalletService({
    store: lwStore,
    auth,
    signer,
    native: h.native,
    usdt: USDT,
    toAddress,
    chainId: NILE_CHAIN_ID,
    nowMs,
    log: (entry) => logs.push(entry),
  });
  return { lwStore, soft, auth, session, signer, service, webauthnCalls, logs, run, unlock, provenance: signerProvenance };
}

/** A plan-only signer for A with the boot's signing policy (as the runtime builds one per unlock). */
export async function planSigner(h, { lwStore, auth, maxFeeLimitSun = FEE_LIMIT, provenance = null }) {
  const signer = createLocalWalletSigner({
    privateKeyHex: KEY_A.privateKey.slice(2),
    expectedOwner: owner,
    getAccount: (hex41) => h.chain.getAccount(hex41),
    toAddress,
    nowMs: () => h.clock.now,
    store: lwStore,
    holder: HOLDER,
    policy: { tokenHex41: USDT.hex41, maxFeeLimitSun, maxWindowMs: WINDOW, minRemainingMs: 0, blockers: (plan, opts) => auth.signingBlockers(plan, opts) },
    provenance,
  });
  await signer.refreshOwnerPermission();
  return signer;
}

/** A later unlock in the same service run (after the earlier one was locked): its own id and its own signer. */
export async function unlockAgain(h, ctx) {
  const next = Object.freeze({ ...ctx.provenance, unlockId: randomBytes(12).toString('hex') });
  ctx.lwStore.recordUnlock({ ...next, instanceId: 'default', userId: ctx.session.userId, sessionId: ctx.session.sessionId, expiresAtMs: h.clock.now + UNLOCK_TTL_MS });
  return { provenance: next, signer: await planSigner(h, { lwStore: ctx.lwStore, auth: ctx.auth, provenance: next }) };
}

/** Move the shared clock forward while renewing the identity lease the way the server's timer does. */
export function advanceClock(h, lwStore, ms) {
  for (let left = ms; left > 0; left -= 10_000) {
    h.clock.now += Math.min(10_000, left);
    assert.equal(lwStore.renewLease({ holder: HOLDER, ttlMs: LEASE_TTL }).ok, true);
  }
}

/** One "确认转账" click, then wait for the background run it started. */
export async function confirmAndRun({ service, session }, body) {
  const out = await service.submitTransfer(session, body);
  await service.whenIdle();
  return out;
}

/** Re-login with the soft passkey (a new session). */
export async function login({ auth, soft }) {
  const { options } = await auth.loginOptions({ username: 'admin' });
  const response = await soft.authenticate({ optionsJSON: options, origin: ORIGIN });
  const out = await auth.loginVerify({ response });
  return auth.readSession(out.session.token);
}

import test from 'node:test';
import assert from 'node:assert/strict';
import { openSponsorStore } from '../scripts/resource-sponsor-store.mjs';
import { openLocalWalletStore } from '../scripts/local-wallet-store.mjs';
import { createLocalWalletAuth } from '../scripts/local-wallet-auth.mjs';
import { planDigest, tokenHash } from '../scripts/local-wallet-core.mjs';
import { A, toAddress } from './helpers/native-harness.mjs';
import { createSoftAuthenticator, softWebAuthnHooks } from './helpers/soft-webauthn.mjs';

const ORIGIN = 'http://localhost:8792';
const RP_ID = 'localhost';
const owner = toAddress(A, 'A');

function fresh() {
  const sponsor = openSponsorStore({ file: ':memory:' });
  const store = openLocalWalletStore({ db: sponsor.db, tx: (w) => sponsor.tx(w) });
  const soft = createSoftAuthenticator();
  const auth = createLocalWalletAuth({
    store,
    owner,
    origin: ORIGIN,
    rpID: RP_ID,
    webauthn: softWebAuthnHooks(soft, { origin: ORIGIN, rpID: RP_ID }),
  });
  return { sponsor, store, soft, auth };
}

async function initUser(auth, soft, { username = 'admin', initToken }) {
  const { options } = await auth.registerOptions({ initToken, username, displayName: username });
  const response = await soft.register({ optionsJSON: options, origin: ORIGIN });
  return auth.registerVerify({ response, label: 'primary' });
}

test('should consume the init token only once and refuse a second registration', async () => {
  const { store, soft, auth, sponsor } = fresh();
  const minted = auth.ensureInitToken();
  assert.ok(minted.token);
  const first = await initUser(auth, soft, { initToken: minted.token });
  assert.equal(first.ok, true);
  assert.equal(store.countUsers(), 1);
  assert.equal(store.getFlag('INIT_CLOSED'), '1');
  await assert.rejects(initUser(auth, soft, { initToken: minted.token }), /初始化入口已关闭|初始化失败/);
  // A brand-new token must not reopen init once a user exists.
  store.putSecret('INIT_TOKEN', { valueHash: tokenHash('another') });
  await assert.rejects(
    auth.registerOptions({ initToken: 'another', username: 'other', displayName: 'other' }),
    /初始化入口已关闭/,
  );
  sponsor.close();
});

test('should log in with the registered passkey and reject a replayed challenge', async () => {
  const { soft, auth, sponsor } = fresh();
  const { token } = auth.ensureInitToken();
  const reg = await initUser(auth, soft, { initToken: token });
  auth.logout(auth.readSession(reg.session.token));

  const { options } = await auth.loginOptions({ username: 'admin' });
  const response = await soft.authenticate({ optionsJSON: options, origin: ORIGIN });
  const logged = await auth.loginVerify({ response });
  assert.equal(logged.user.username, 'admin');
  assert.ok(logged.session.token);
  await assert.rejects(auth.loginVerify({ response }), /challenge|already used|missing/i);
  sponsor.close();
});

// ---------------------------------------------------------------- session authorization (one click = one transfer)

async function loggedIn() {
  const ctx = fresh();
  const { token } = ctx.auth.ensureInitToken();
  const reg = await initUser(ctx.auth, ctx.soft, { initToken: token });
  return { ...ctx, cookieToken: reg.session.token, session: ctx.auth.readSession(reg.session.token) };
}

function planInput(session, overrides = {}) {
  const terms = {
    version: 1, network: 'Nile', chainId: 3448148188, ownerHex41: owner.hex41, tokenHex41: '41' + 'aa'.repeat(20),
    recipientHex41: '41' + 'bb'.repeat(20), amount: '1250000', planId: 'p1', requestId: 'req-session-1',
    userId: session.userId, expiresAtMs: Date.now() + 30 * 60_000, ...overrides,
  };
  return { ...terms, recipientBase58: 'Tbb', amountText: '1.25 USDT', digestHex: planDigest(terms) };
}

const authorize = (store, session, p, ttlMs = 10 * 60_000) =>
  store.createSessionAuthorizedPlan(p, { userId: session.userId, sessionId: session.sessionId, expiresAtMs: Date.now() + ttlMs });

test('should record the plan and its SESSION authorization in one write, without any WebAuthn assertion', async () => {
  const { store, auth, sponsor, session, cookieToken } = await loggedIn();
  const challenges = Number(sponsor.db.prepare('SELECT COUNT(*) AS n FROM lw_challenges').get().n);
  const { plan } = authorize(store, session, planInput(session));
  assert.equal(plan.state, 'APPROVED');
  assert.equal(plan.authorizationMethod, 'SESSION');
  assert.equal(plan.authorizedUserId, session.userId);
  assert.equal(plan.authorizedSessionId, session.sessionId);
  assert.ok(cookieToken);
  const row = sponsor.db.prepare('SELECT * FROM lw_plans WHERE plan_id = ?').get(plan.planId);
  assert.ok(!Object.values(row).some((v) => typeof v === 'string' && v.includes(cookieToken)), 'the cookie value is never stored with the plan');
  assert.equal(plan.authorizedPlanHash, plan.digestHex);
  assert.ok(plan.authorizedAt);
  assert.equal(Number(sponsor.db.prepare('SELECT COUNT(*) AS n FROM lw_challenges').get().n), challenges, 'no challenge issued');
  assert.deepEqual(auth.signingBlockers(plan), []);
  sponsor.close();
});

test('should return the existing plan for the same requestId and refuse a second open plan for A', async () => {
  const { store, sponsor, session } = await loggedIn();
  const first = authorize(store, session, planInput(session)).plan;
  const again = authorize(store, session, planInput(session, { planId: 'p1-again' }));
  assert.equal(again.existing.planId, first.planId);
  const second = authorize(store, session, planInput(session, { planId: 'p2', requestId: 'req-session-2' }));
  assert.equal(second.conflict.planId, first.planId);
  assert.equal(store.getPlan('p2'), null);
  sponsor.close();
});

test('should refuse to authorize from a logged-out or expired session, or for another user', async () => {
  const { store, auth, sponsor, session } = await loggedIn();
  auth.logout(session);
  assert.match(authorize(store, session, planInput(session)).refused ?? '', /登录会话已失效/);
  assert.equal(store.getPlan('p1'), null);

  const other = await loggedIn();
  other.sponsor.db.prepare('UPDATE lw_sessions SET expires_at_ms = ? WHERE session_id = ?').run(Date.now() - 1, other.session.sessionId);
  assert.match(authorize(other.store, other.session, planInput(other.session)).refused ?? '', /登录会话已失效/);

  const third = await loggedIn();
  const forged = planInput(third.session, { userId: 'someone-else' });
  assert.match(authorize(third.store, third.session, forged).refused ?? '', /不一致/);
  sponsor.close();
  other.sponsor.close();
  third.sponsor.close();
});

test('should block signing once the authorization expires, is revoked, or its session ends', async () => {
  const { store, auth, sponsor, session } = await loggedIn();
  const { plan } = authorize(store, session, planInput(session), 60_000);
  assert.deepEqual(auth.signingBlockers(plan), []);

  sponsor.db.prepare('UPDATE lw_plans SET authorization_expires_at_ms = ? WHERE plan_id = ?').run(Date.now() - 1, plan.planId);
  assert.match(auth.signingBlockers(store.getPlan(plan.planId)).join(';'), /本次转账的授权已过期，请重新确认转账/);
  sponsor.db.prepare('UPDATE lw_plans SET authorization_expires_at_ms = ? WHERE plan_id = ?').run(Date.now() + 60_000, plan.planId);
  assert.deepEqual(auth.signingBlockers(store.getPlan(plan.planId)), []);

  store.revokePlanAuthorization(plan.planId);
  assert.match(auth.signingBlockers(store.getPlan(plan.planId)).join(';'), /本次转账的授权已撤销/);
  sponsor.db.prepare('UPDATE lw_plans SET authorization_revoked_at = NULL WHERE plan_id = ?').run(plan.planId);

  auth.logout(session);
  const afterLogout = store.getPlan(plan.planId);
  assert.match(auth.signingBlockers(afterLogout).join(';'), /登录会话已退出/);
  assert.match(auth.signingBlockers(afterLogout, { phase: 'broadcast' }).join(';'), /登录会话已退出/, 'logout also stops a first broadcast');
  sponsor.close();
});

test('should let a signed copy be broadcast after the authorization window, but not signed', async () => {
  const { store, auth, sponsor, session } = await loggedIn();
  const { plan } = authorize(store, session, planInput(session), 60_000);
  sponsor.db.prepare('UPDATE lw_plans SET authorization_expires_at_ms = ? WHERE plan_id = ?').run(Date.now() - 1, plan.planId);
  const expired = store.getPlan(plan.planId);
  assert.match(auth.signingBlockers(expired, { phase: 'sign' }).join(';'), /授权已过期/);
  assert.deepEqual(auth.authorizationProblems(expired, { phase: 'broadcast' }), [], 'expiry only gates signing');
  sponsor.close();
});

test('should block a plan that carries no session authorization record', async () => {
  const { store, auth, sponsor, session } = await loggedIn();
  const p = planInput(session);
  const plan = store.insertPlan({ ...p, state: 'APPROVED' });
  assert.match(auth.signingBlockers(plan).join(';'), /计划没有登录会话授权记录/);
  sponsor.close();
});

test('should block a plan whose stored terms were changed after authorization', async () => {
  const { store, auth, sponsor, session } = await loggedIn();
  const { plan } = authorize(store, session, planInput(session));
  sponsor.db.prepare("UPDATE lw_plans SET amount = '9990000' WHERE plan_id = ?").run(plan.planId);
  assert.match(auth.signingBlockers(store.getPlan(plan.planId)).join(';'), /计划摘要与内容不一致/);
  sponsor.db.prepare("UPDATE lw_plans SET amount = '1250000', authorized_plan_hash = ? WHERE plan_id = ?").run('00'.repeat(32), plan.planId);
  assert.match(auth.signingBlockers(store.getPlan(plan.planId)).join(';'), /授权绑定的计划摘要与计划不一致/);
  sponsor.close();
});

test('should block signing while paused even with a valid session authorization', async () => {
  const { store, auth, sponsor, session } = await loggedIn();
  const { plan } = authorize(store, session, planInput(session));
  store.setFlag('SIGNING_PAUSED', '1');
  assert.match(auth.signingBlockers(store.getPlan(plan.planId)).join(';'), /暂停/);
  store.setFlag('SIGNING_PAUSED', '0');
  store.setFlag('OWNER_CONFIG_VERSION', '2');
  assert.match(auth.signingBlockers(store.getPlan(plan.planId)).join(';'), /账户配置已更新/);
  sponsor.close();
});

test('should expose no per-transfer passkey approval API', async () => {
  const { auth, sponsor } = fresh();
  for (const name of ['approvalOptions', 'approvalVerify']) assert.equal(auth[name], undefined, name);
  sponsor.close();
});

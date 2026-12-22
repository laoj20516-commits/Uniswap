// WebAuthn registration / login / session for the local-wallet path, plus the signing gate for session-authorized
// transfers. Passkeys are used only to register and log in; each transfer is authorized by an explicit click inside
// a live session (recorded on the plan), never by the login alone and never by a per-transfer WebAuthn assertion.
// Uses @simplewebauthn/server for challenge options and assertion / attestation verification.
// Challenges are single-use and purpose-bound; sessions are HttpOnly cookie tokens with a CSRF companion.
import { createRequire } from 'node:module';
import {
  LOCAL_WALLET_ORIGIN,
  LOCAL_WALLET_RP_ID,
  LOCAL_WALLET_RP_NAME,
  SESSION_AUTHORIZATION_TTL_MS,
  csrfTokenFor,
  fromBase64url,
  newChallengeBytes,
  newOpaqueToken,
  planDigest,
  sessionAuthorizationProblems,
  toBase64url,
  tokenHash,
} from './local-wallet-core.mjs';

const require = createRequire(import.meta.url);
const {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} = require('@simplewebauthn/server');

const USERNAME_RE = /^[A-Za-z0-9_-]{3,32}$/;
const CHALLENGE_TTL_MS = 5 * 60 * 1000;
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

/**
 * @param {object} deps
 * @param {ReturnType<import('./local-wallet-store.mjs').openLocalWalletStore>} deps.store
 * @param {{ hex41: string, base58: string }} deps.owner  configured A
 * @param {string} [deps.origin]
 * @param {string} [deps.rpID]
 */
export function createLocalWalletAuth({
  store,
  owner,
  origin = LOCAL_WALLET_ORIGIN,
  rpID = LOCAL_WALLET_RP_ID,
  rpName = LOCAL_WALLET_RP_NAME,
  nowMs = () => Date.now(),
  challengeTtlMs = CHALLENGE_TTL_MS,
  sessionTtlMs = SESSION_TTL_MS,
  authorizationTtlMs = SESSION_AUTHORIZATION_TTL_MS,
  log = () => {},
  /** Process-level reasons signing must stop now (identity lease lost, local-wallet disabled); [] when fine. */
  runtimeProblems = () => [],
  /** Called after the first user is committed (the init token is consumed); e.g. delete the init-token file. */
  onInitConsumed = () => {},
  // Overridable in tests (soft authenticator / stubbed verify); production uses @simplewebauthn/server.
  webauthn = {
    generateRegistrationOptions,
    generateAuthenticationOptions,
    verifyRegistrationResponse,
    verifyAuthenticationResponse,
  },
}) {
  /** Soft secrets kept only in memory / DB as hashes: session HMAC material is a server-side plain secret. */
  function sessionHmacSecret() {
    let s = store.getSecret('SESSION_SECRET');
    if (!s?.valuePlain) {
      const plain = newOpaqueToken(32);
      store.putSecret('SESSION_SECRET', { valuePlain: plain, valueHash: tokenHash(plain) });
      s = store.getSecret('SESSION_SECRET');
    }
    return s.valuePlain;
  }

  function ensureInitToken() {
    if (store.countUsers() > 0 || store.getFlag('INIT_CLOSED') === '1') return null;
    let s = store.getSecret('INIT_TOKEN');
    if (s?.valueHash && !s.consumedAt) return { pending: true };
    const token = newOpaqueToken(24);
    store.putSecret('INIT_TOKEN', { valueHash: tokenHash(token) });
    return { token, pending: true };
  }

  function publicStatus() {
    const users = store.countUsers();
    return {
      origin,
      rpId: rpID,
      owner: owner.base58,
      initialized: users > 0,
      initOpen: users === 0 && store.getFlag('INIT_CLOSED') !== '1',
      signingPaused: store.getFlag('SIGNING_PAUSED') === '1',
      userCount: users,
      bindingMatches: users === 0 ? null : store.getOwnerBinding() === owner.hex41,
      configVersion: store.currentConfigVersion(),
      runtimeProblems: runtimeProblems(),
    };
  }

  // ---------------------------------------------------------------- registration (init / add)

  async function registerOptions(b, { session = null } = {}) {
    const purpose = session ? 'REGISTER_ADD' : 'REGISTER_INIT';
    let userId;
    let userName;
    let displayName;
    if (purpose === 'REGISTER_INIT') {
      if (store.countUsers() > 0 || store.getFlag('INIT_CLOSED') === '1') throw Error('初始化入口已关闭');
      const initToken = String(b?.initToken ?? '');
      if (!initToken) throw Error('需要初始化凭证');
      // Peek only: the token is consumed atomically with the user row in registerVerify.
      const secret = store.getSecret('INIT_TOKEN');
      if (!secret || secret.consumedAt || secret.valueHash !== tokenHash(initToken)) throw Error('初始化凭证无效或已使用');
      userName = String(b?.username ?? '').trim();
      displayName = String(b?.displayName ?? userName).trim();
      if (!USERNAME_RE.test(userName)) throw Error('账户名称须为 3-32 位字母、数字、_ 或 -');
      if (store.getUserByUsername(userName)) throw Error('账户名称已存在');
      userId = null;
    } else {
      if (!session) throw Error('需要已登录会话才能添加通行密钥');
      const user = store.getUser(session.userId);
      if (!user || user.disabled) throw Error('用户不可用');
      userId = user.userId;
      userName = user.username;
      displayName = user.displayName;
    }
    const challenge = newChallengeBytes(32);
    const challengeB64 = toBase64url(challenge);
    const exclude = userId
      ? store.listCredentials(userId).map((c) => ({ id: c.credentialId, transports: c.transports }))
      : [];
    const options = await webauthn.generateRegistrationOptions({
      rpName,
      rpID,
      userName,
      userDisplayName: displayName,
      userID: userId ? fromBase64url(toBase64url(Buffer.from(userId, 'utf8'))) : challenge,
      challenge,
      attestationType: 'none',
      excludeCredentials: exclude,
      authenticatorSelection: { residentKey: 'preferred', userVerification: 'required', authenticatorAttachment: 'platform' },
      supportedAlgorithmIDs: [-7],
    });
    store.insertChallenge({
      purpose,
      challengeB64: options.challenge,
      userId,
      payload: purpose === 'REGISTER_INIT' ? { username: userName, displayName, initTokenHash: tokenHash(String(b.initToken)) } : { username: userName },
      expiresAtMs: nowMs() + challengeTtlMs,
    });
    return { options, purpose };
  }

  async function registerVerify(b, { session = null } = {}) {
    const response = b?.response;
    if (!response?.id || !response?.response) throw Error('registration response missing');
    const challengeB64 = response.response.clientDataJSON
      ? JSON.parse(Buffer.from(response.response.clientDataJSON, 'base64url').toString('utf8')).challenge
      : null;
    if (!challengeB64) throw Error('registration response has no challenge');
    const pending = store.getChallengeByB64(challengeB64);
    if (!pending || pending.consumedAt) throw Error('registration challenge missing or already used');
    if (pending.purpose !== 'REGISTER_INIT' && pending.purpose !== 'REGISTER_ADD') throw Error('challenge purpose mismatch');
    if (Number(pending.expiresAtMs) < nowMs()) throw Error('registration challenge expired');

    const verified = await webauthn.verifyRegistrationResponse({
      response,
      expectedChallenge: challengeB64,
      expectedOrigin: origin,
      expectedRPID: rpID,
      requireUserVerification: true,
    });
    if (!verified.verified || !verified.registrationInfo) throw Error('registration verification failed');
    const info = verified.registrationInfo;
    const credentialId = info.credential.id;
    const publicKey = Buffer.from(info.credential.publicKey);
    const transports = response.response.transports ?? info.credential.transports;

    if (pending.purpose === 'REGISTER_INIT') {
      const created = store.createInitialUserWithCredential({
        initTokenHash: pending.payload.initTokenHash,
        challengeB64,
        username: pending.payload.username,
        displayName: pending.payload.displayName,
        ownerHex41: owner.hex41,
        credential: {
          credentialId,
          publicKey,
          counter: info.credential.counter,
          transports,
          deviceType: info.credentialDeviceType,
          backedUp: info.credentialBackedUp,
          label: String(b?.label ?? 'primary').slice(0, 64),
        },
      });
      if (!created.ok) throw Error(`初始化失败：${created.reason}`);
      const sessionOut = openSession(created.user.userId, credentialId);
      log({ event: 'local-wallet-init', userId: created.user.userId, credentialId });
      try {
        onInitConsumed();
      } catch (e) {
        log({ event: 'local-wallet-init-cleanup-failed', message: e?.message ?? String(e) });
      }
      return { ok: true, user: publicUser(created.user), session: sessionOut };
    }

    if (!session || session.userId !== pending.userId) throw Error('会话与注册挑战的用户不一致');
    const consumed = store.consumeChallenge({ challengeB64, purpose: 'REGISTER_ADD', userId: session.userId });
    if (!consumed.ok) throw Error(`注册挑战无效：${consumed.reason}`);
    store.insertCredential({
      credentialId,
      userId: session.userId,
      publicKey,
      counter: info.credential.counter,
      transports,
      deviceType: info.credentialDeviceType,
      backedUp: info.credentialBackedUp,
      label: String(b?.label ?? 'additional').slice(0, 64),
    });
    log({ event: 'local-wallet-credential-added', userId: session.userId, credentialId });
    return { ok: true, credentialId };
  }

  // ---------------------------------------------------------------- login

  async function loginOptions(b) {
    const username = String(b?.username ?? '').trim();
    const user = username ? store.getUserByUsername(username) : store.listUsers()[0] ?? null;
    if (!user || user.disabled) throw Error('用户不存在或已停用');
    const creds = store.listCredentials(user.userId);
    if (!creds.length) throw Error('该用户没有可用的通行密钥');
    const challenge = newChallengeBytes(32);
    const options = await webauthn.generateAuthenticationOptions({
      rpID,
      challenge,
      userVerification: 'required',
      allowCredentials: creds.map((c) => ({ id: c.credentialId, transports: c.transports })),
    });
    store.insertChallenge({
      purpose: 'LOGIN',
      challengeB64: options.challenge,
      userId: user.userId,
      expiresAtMs: nowMs() + challengeTtlMs,
    });
    return { options, username: user.username };
  }

  async function loginVerify(b) {
    const response = b?.response;
    if (!response?.id || !response?.response) throw Error('login response missing');
    const challengeB64 = JSON.parse(Buffer.from(response.response.clientDataJSON, 'base64url').toString('utf8')).challenge;
    const pending = store.getChallengeByB64(challengeB64);
    if (!pending || pending.purpose !== 'LOGIN') throw Error('login challenge missing');
    const credential = store.getCredential(response.id);
    if (!credential || credential.revokedAt || credential.userId !== pending.userId) throw Error('未知或已撤销的通行密钥');
    const verified = await webauthn.verifyAuthenticationResponse({
      response,
      expectedChallenge: challengeB64,
      expectedOrigin: origin,
      expectedRPID: rpID,
      requireUserVerification: true,
      credential: {
        id: credential.credentialId,
        publicKey: new Uint8Array(credential.publicKey),
        counter: credential.counter,
        transports: credential.transports,
      },
    });
    if (!verified.verified) throw Error('login verification failed');
    const consumed = store.consumeChallenge({ challengeB64, purpose: 'LOGIN', userId: pending.userId });
    if (!consumed.ok) throw Error(`login challenge invalid: ${consumed.reason}`);
    store.updateCredentialCounter(credential.credentialId, verified.authenticationInfo.newCounter);
    const user = store.getUser(pending.userId);
    const sessionOut = openSession(user.userId, credential.credentialId);
    log({ event: 'local-wallet-login', userId: user.userId, credentialId: credential.credentialId });
    return { ok: true, user: publicUser(user), session: sessionOut };
  }

  // ---------------------------------------------------------------- sessions

  function openSession(userId, credentialId, { notAfterMs = Infinity } = {}) {
    const token = newOpaqueToken(32);
    const csrf = csrfTokenFor(token, sessionHmacSecret());
    const row = store.createSession({
      userId,
      credentialId,
      token,
      csrfToken: csrf,
      expiresAtMs: Math.min(nowMs() + sessionTtlMs, notAfterMs),
    });
    return { token: row.token, csrfToken: row.csrfToken, expiresAtMs: row.expiresAtMs, sessionId: row.sessionId };
  }

  /**
   * Password / TronLink unlock: session without a WebAuthn credential id. `notAfterMs` (the unlock deadline) caps
   * the stored expiry so a session never outlives the unlock, even if the process dies before its lock timer runs.
   */
  function issueSession(userId, { notAfterMs } = {}) {
    const user = store.getUser(userId);
    if (!user || user.disabled) throw Error('用户不可用');
    if (user.ownerHex41 !== owner.hex41) throw Error('用户未关联服务配置的 A');
    if (!(Number.isFinite(notAfterMs) && notAfterMs > nowMs())) throw Error('解锁会话缺少有效期限');
    return openSession(user.userId, null, { notAfterMs });
  }

  function revokeAllSessionsForUser(userId) {
    store.revokeSessionsForUser(userId);
  }

  function publicUser(user) {
    return { userId: user.userId, username: user.username, displayName: user.displayName, owner: owner.base58 };
  }

  function readSession(token) {
    if (!token) return null;
    const row = store.getSessionByToken(token);
    if (!row || row.revokedAt) return null;
    if (Number(row.expiresAtMs) < nowMs()) return null;
    const user = store.getUser(row.userId);
    if (!user || user.disabled) return null;
    return { ...row, user };
  }

  function logout(session) {
    if (session?.sessionId) store.revokeSession(session.sessionId);
    return { ok: true };
  }

  function sessionView(session) {
    if (!session) return { authenticated: false, ...publicStatus() };
    return {
      authenticated: true,
      user: publicUser(session.user),
      csrfToken: session.csrfToken,
      expiresAtMs: session.expiresAtMs,
      credentials: store.listCredentials(session.userId).map((c) => ({
        credentialId: c.credentialId, label: c.label, createdAt: c.createdAt, deviceType: c.deviceType, backedUp: c.backedUp,
      })),
      ...publicStatus(),
    };
  }

  // ---------------------------------------------------------------- per-transfer authorization (session-bound)

  /** Fresh read of a session by its internal id: live = not revoked, not expired, user enabled. */
  function liveSession(sessionId) {
    const row = sessionId ? store.getSession(sessionId) : null;
    if (!row || row.revokedAt || Number(row.expiresAtMs) < nowMs()) return null;
    const user = store.getUser(row.userId);
    if (!user || user.disabled) return null;
    return { ...row, user };
  }

  /** Problems with the plan's own SESSION authorization only (not pause / lease / config). */
  function authorizationProblems(plan, { phase = 'sign' } = {}) {
    return sessionAuthorizationProblems(plan, {
      session: plan?.authorizedSessionId ? store.getSession(plan.authorizedSessionId) : null,
      user: plan?.authorizedUserId ? store.getUser(plan.authorizedUserId) : null,
      ownerHex41: owner.hex41,
      nowMs: nowMs(),
      phase,
    });
  }

  // ---------------------------------------------------------------- manage / recovery (local admin)

  function assertManageSession(session) {
    if (!session) throw Error('需要登录');
    const user = store.getUser(session.userId);
    if (!user || user.disabled) throw Error('用户不可用');
    return user;
  }

  async function manageAddOptions(session) {
    assertManageSession(session);
    return registerOptions({}, { session });
  }

  async function manageAddVerify(session, b) {
    assertManageSession(session);
    return registerVerify(b, { session });
  }

  async function manageRemoveOptions(session, { credentialId }) {
    const user = assertManageSession(session);
    const target = store.getCredential(credentialId);
    if (!target || target.userId !== user.userId || target.revokedAt) throw Error('通行密钥不存在');
    const live = store.listCredentials(user.userId);
    if (live.length <= 1) throw Error('不能删除唯一的通行密钥；请先添加另一把');
    const challenge = newChallengeBytes(32);
    const options = await webauthn.generateAuthenticationOptions({
      rpID,
      challenge,
      userVerification: 'required',
      allowCredentials: live.filter((c) => c.credentialId !== credentialId).map((c) => ({ id: c.credentialId, transports: c.transports })),
    });
    store.insertChallenge({
      purpose: 'MANAGE_REMOVE',
      challengeB64: options.challenge,
      userId: user.userId,
      payload: { credentialId },
      expiresAtMs: nowMs() + challengeTtlMs,
    });
    return { options };
  }

  async function manageRemoveVerify(session, b) {
    const user = assertManageSession(session);
    const response = b?.response;
    const challengeB64 = JSON.parse(Buffer.from(response.response.clientDataJSON, 'base64url').toString('utf8')).challenge;
    const pending = store.getChallengeByB64(challengeB64);
    if (!pending || pending.purpose !== 'MANAGE_REMOVE' || pending.userId !== user.userId) throw Error('删除挑战无效');
    const credential = store.getCredential(response.id);
    if (!credential || credential.userId !== user.userId || credential.revokedAt) throw Error('用于确认的通行密钥无效');
    const verified = await webauthn.verifyAuthenticationResponse({
      response,
      expectedChallenge: challengeB64,
      expectedOrigin: origin,
      expectedRPID: rpID,
      requireUserVerification: true,
      credential: {
        id: credential.credentialId,
        publicKey: new Uint8Array(credential.publicKey),
        counter: credential.counter,
        transports: credential.transports,
      },
    });
    if (!verified.verified) throw Error('delete verification failed');
    const consumed = store.consumeChallenge({ challengeB64, purpose: 'MANAGE_REMOVE', userId: user.userId });
    if (!consumed.ok) throw Error(consumed.reason);
    const targetId = pending.payload?.credentialId;
    if (!store.revokeCredential(targetId)) throw Error('通行密钥已不存在');
    store.updateCredentialCounter(credential.credentialId, verified.authenticationInfo.newCounter);
    log({ event: 'local-wallet-credential-revoked', userId: user.userId, credentialId: targetId });
    return { ok: true, revoked: targetId };
  }

  /**
   * Local recovery: pause signing, register a new passkey under a RECOVERY_ADD challenge that itself required a
   * live credential (or, when none remain, a second local init-style token is out of scope for v1 — require one live
   * key). After the new key is stored, old credentials and sessions are revoked and signing resumes.
   */
  async function recoveryBegin(session) {
    const user = assertManageSession(session);
    store.setFlag('SIGNING_PAUSED', '1');
    log({ event: 'local-wallet-signing-paused', userId: user.userId });
    return registerOptions({}, { session });
  }

  async function recoveryFinish(session, b) {
    const user = assertManageSession(session);
    const added = await registerVerify(b, { session });
    // Revoke every credential except the one just added; drop all sessions except we'll open a fresh one below.
    for (const c of store.listCredentials(user.userId, { includeRevoked: true })) {
      if (c.credentialId !== added.credentialId && !c.revokedAt) store.revokeCredential(c.credentialId);
    }
    store.revokeSessionsForUser(user.userId);
    store.setFlag('SIGNING_PAUSED', '0');
    const fresh = openSession(user.userId, added.credentialId);
    log({ event: 'local-wallet-recovered', userId: user.userId, credentialId: added.credentialId });
    return { ok: true, session: fresh, user: publicUser(user) };
  }

  function requireCsrf(session, headerToken) {
    if (!session) throw Error('需要登录');
    if (!headerToken || headerToken !== session.csrfToken) throw Error('CSRF token mismatch');
  }

  /**
   * Everything that blocks signing (`phase: 'sign'`) or the first broadcast of a stored copy (`phase: 'broadcast'`)
   * right now: process state, pause, A binding, config version, plan digest and state, and the plan's SESSION
   * authorization. Only the approval source differs from the old passkey flow; no check is skipped.
   */
  function signingBlockers(plan, { phase = 'sign' } = {}) {
    const problems = [...runtimeProblems()];
    if (store.getFlag('SIGNING_PAUSED') === '1') problems.push('签名服务已暂停');
    const bound = store.getOwnerBinding();
    if (!bound) problems.push('管理用户尚未初始化，不能签名');
    else if (bound !== owner.hex41) problems.push('服务配置的 A 与已注册用户关联的 A 不一致');
    if (!plan) return [...problems, '计划不存在'];
    if (plan.ownerHex41 !== owner.hex41) problems.push('计划的 A 不是服务配置的 A');
    const version = store.currentConfigVersion();
    if (plan.configVersion !== version) problems.push(`账户配置已更新（计划版本 ${plan.configVersion}，当前 ${version}），旧授权不能执行`);
    let digestOk = false;
    try {
      digestOk = planDigest(plan) === plan.digestHex;
    } catch { /* malformed stored terms */ }
    if (!digestOk) problems.push('计划摘要与内容不一致');
    if (plan.state !== 'APPROVED' && plan.state !== 'WAITING_CAPACITY' && plan.state !== 'SIGNED') {
      problems.push(`计划状态为 ${plan.state}，不是已授权`);
    }
    const user = typeof plan.userId === 'string' && plan.userId ? store.getUser(plan.userId) : null;
    if (!user || user.disabled) problems.push('用户不可用');
    problems.push(...authorizationProblems(plan, { phase }));
    return problems;
  }

  return {
    publicStatus,
    ensureInitToken,
    registerOptions,
    registerVerify,
    loginOptions,
    loginVerify,
    readSession,
    logout,
    issueSession,
    revokeAllSessionsForUser,
    sessionView,
    liveSession,
    authorizationProblems,
    manageAddOptions,
    manageAddVerify,
    manageRemoveOptions,
    manageRemoveVerify,
    recoveryBegin,
    recoveryFinish,
    requireCsrf,
    signingBlockers,
    runtimeProblems,
    authorizationTtlMs,
    sessionTtlMs,
  };
}

/**
 * FIX08 — Lab session integrity (JOSE JWT). Synthetic keys only.
 * Never logs full tokens. Never flips DEVICE_TRUST_VERIFIED.
 */
import {SignJWT, jwtVerify, generateKeyPair} from 'jose';
import {createHash} from 'node:crypto';

function sha256Hex(s) {
  return createHash('sha256').update(s).digest('hex');
}

function redactToken(token) {
  if (typeof token !== 'string' || token.length < 12) return '[REDACTED]';
  return `${token.slice(0, 6)}…[REDACTED,len=${token.length}]`;
}

export async function createLabSessionService({nowMs = () => Date.now()} = {}) {
  const {privateKey, publicKey} = await generateKeyPair('EdDSA');
  /** @type {Map<string, object>} jti -> meta */
  const sessions = new Map();
  /** @type {Set<string>} */
  const usedJti = new Set();
  /** @type {string[]} */
  const audit = [];

  function log(event, detail = {}) {
    const safe = {...detail};
    if (typeof safe.token === 'string') safe.token = redactToken(safe.token);
    audit.push({at: new Date(nowMs()).toISOString(), event, ...safe});
  }

  async function issue({accountId, deviceId, ttlSec = 120}) {
    if (!String(accountId || '').startsWith('LAB_')) {
      const err = new Error('LAB account required');
      err.code = 'LAB_ACCOUNT_REQUIRED';
      throw err;
    }
    const jti = sha256Hex(`${accountId}|${deviceId}|${nowMs()}|${Math.random()}`).slice(0, 32);
    const exp = Math.floor(nowMs() / 1000) + ttlSec;
    const token = await new SignJWT({
      accountId,
      deviceId,
      scope: 'lab-session',
      DEVICE_TRUST_VERIFIED: false,
    })
      .setProtectedHeader({alg: 'EdDSA', typ: 'JWT'})
      .setIssuedAt(Math.floor(nowMs() / 1000))
      .setExpirationTime(exp)
      .setJti(jti)
      .sign(privateKey);
    sessions.set(jti, {
      accountId,
      deviceId,
      revoked: false,
      exp,
    });
    log('F08_ISSUE', {jti, accountId, deviceId, token});
    return {token, jti, exp};
  }

  async function verify(token, {expectAccount, expectDevice} = {}) {
    let payload;
    try {
      const r = await jwtVerify(token, publicKey, {algorithms: ['EdDSA']});
      payload = r.payload;
    } catch (e) {
      const msg = String(e?.message || e);
      const code = String(e?.code || '');
      if (code === 'ERR_JWT_EXPIRED' || e?.claim === 'exp' || /expir/i.test(msg)) {
        const err = new Error('session expired');
        err.code = 'LAB_SESSION_EXPIRED';
        throw err;
      }
      const err = new Error('session integrity failed');
      err.code = 'LAB_SESSION_TAMPERED';
      throw err;
    }
    const jti = String(payload.jti || '');
    const meta = sessions.get(jti);
    if (!meta) {
      const err = new Error('unknown session');
      err.code = 'LAB_SESSION_UNKNOWN';
      throw err;
    }
    if (meta.revoked) {
      const err = new Error('session revoked');
      err.code = 'LAB_SESSION_REVOKED';
      throw err;
    }
    if (usedJti.has(jti)) {
      const err = new Error('session replay');
      err.code = 'LAB_SESSION_REPLAY';
      throw err;
    }
    if (expectAccount && payload.accountId !== expectAccount) {
      const err = new Error('account mismatch');
      err.code = 'LAB_SESSION_ACCOUNT_MISMATCH';
      throw err;
    }
    if (expectDevice && payload.deviceId !== expectDevice) {
      const err = new Error('device mismatch');
      err.code = 'LAB_SESSION_DEVICE_MISMATCH';
      throw err;
    }
    return {ok: true, payload, jti, DEVICE_TRUST_VERIFIED: false};
  }

  function consume(jti) {
    usedJti.add(jti);
    log('F08_CONSUME', {jti});
  }

  function revoke(jti) {
    const meta = sessions.get(jti);
    if (!meta) throw Object.assign(new Error('unknown'), {code: 'LAB_SESSION_UNKNOWN'});
    meta.revoked = true;
    sessions.set(jti, meta);
    log('F08_REVOKE', {jti});
    return {ok: true};
  }

  function exportSnapshot() {
    return {
      sessions: JSON.parse(JSON.stringify([...sessions.entries()])),
      usedJti: [...usedJti],
    };
  }

  function importSnapshot(snap) {
    sessions.clear();
    usedJti.clear();
    for (const [k, v] of snap.sessions || []) sessions.set(k, v);
    for (const j of snap.usedJti || []) usedJti.add(j);
    log('F08_RESTORE', {sessions: sessions.size});
  }

  return {
    issue,
    verify,
    consume,
    revoke,
    exportSnapshot,
    importSnapshot,
    getAuditLog: () => audit.map((e) => ({...e})),
    publicKey,
    privateKey,
    DEVICE_TRUST_VERIFIED: false,
  };
}

export async function runFix08SessionIntegrityAcceptance() {
  const cases = [];
  const push = (id, pass, detail = {}) => cases.push({id, pass, ...detail});
  const svc = await createLabSessionService();
  const account = 'LAB_SESSION_A';
  const deviceId = 'cc'.repeat(32);

  try {
    const svc2 = await createLabSessionService();
    const issued = await svc2.issue({accountId: account, deviceId, ttlSec: 120});
    await svc2.verify(issued.token, {expectAccount: account, expectDevice: deviceId});
    const tampered = `${issued.token.slice(0, -8)}zzzzzzzz`;
    let tamperReject = false;
    try {
      await svc2.verify(tampered);
    } catch (e) {
      tamperReject = e?.code === 'LAB_SESSION_TAMPERED';
    }
    push('F08-01', tamperReject === true);

    // Issue already-expired token via absolute past exp (avoid flaky wall-clock sleep).
    const {privateKey: pk} = svc2;
    const expiredToken = await new SignJWT({
      accountId: account,
      deviceId,
      scope: 'lab-session',
      DEVICE_TRUST_VERIFIED: false,
    })
      .setProtectedHeader({alg: 'EdDSA', typ: 'JWT'})
      .setIssuedAt(Math.floor(Date.now() / 1000) - 120)
      .setExpirationTime(Math.floor(Date.now() / 1000) - 60)
      .setJti('expiredjti000000000000000000001')
      .sign(pk);
    // Merge expired jti into existing session map (do not wipe live sessions).
    const snapExpired = svc2.exportSnapshot();
    snapExpired.sessions.push(['expiredjti000000000000000000001', {
      accountId: account,
      deviceId,
      revoked: false,
      exp: Math.floor(Date.now() / 1000) - 60,
    }]);
    svc2.importSnapshot(snapExpired);
    let expired = false;
    try {
      await svc2.verify(expiredToken);
    } catch (e) {
      expired = e?.code === 'LAB_SESSION_EXPIRED';
    }
    push('F08-02', expired === true);

    const issued2 = await svc2.issue({accountId: account, deviceId, ttlSec: 120});
    let acct = false;
    try {
      await svc2.verify(issued2.token, {expectAccount: 'LAB_OTHER'});
    } catch (e) {
      acct = e?.code === 'LAB_SESSION_ACCOUNT_MISMATCH';
    }
    push('F08-03', acct === true);

    let dev = false;
    try {
      await svc2.verify(issued2.token, {expectAccount: account, expectDevice: 'dd'.repeat(32)});
    } catch (e) {
      dev = e?.code === 'LAB_SESSION_DEVICE_MISMATCH';
    }
    push('F08-04', dev === true);

    const issued3 = await svc2.issue({accountId: account, deviceId, ttlSec: 120});
    const v3 = await svc2.verify(issued3.token, {expectAccount: account, expectDevice: deviceId});
    svc2.revoke(v3.jti);
    let revoked = false;
    try {
      await svc2.verify(issued3.token, {expectAccount: account, expectDevice: deviceId});
    } catch (e) {
      revoked = e?.code === 'LAB_SESSION_REVOKED';
    }
    push('F08-05', revoked === true);

    const issued4 = await svc2.issue({accountId: account, deviceId, ttlSec: 120});
    const v4 = await svc2.verify(issued4.token, {expectAccount: account, expectDevice: deviceId});
    svc2.consume(v4.jti);
    let replay = false;
    try {
      await svc2.verify(issued4.token, {expectAccount: account, expectDevice: deviceId});
    } catch (e) {
      replay = e?.code === 'LAB_SESSION_REPLAY';
    }
    push('F08-06', replay === true);

    const issued5 = await svc2.issue({accountId: account, deviceId, ttlSec: 120});
    const v5 = await svc2.verify(issued5.token, {expectAccount: account, expectDevice: deviceId});
    svc2.consume(v5.jti);
    let concurrent = false;
    try {
      await svc2.verify(issued5.token, {expectAccount: account, expectDevice: deviceId});
    } catch (e) {
      concurrent = e?.code === 'LAB_SESSION_REPLAY';
    }
    push('F08-07', concurrent === true);

    const issued6 = await svc2.issue({accountId: account, deviceId, ttlSec: 120});
    const snap = svc2.exportSnapshot();
    svc2.importSnapshot(snap);
    const restored = await svc2.verify(issued6.token, {expectAccount: account, expectDevice: deviceId});
    push('F08-08', restored.ok === true);

    let bad = false;
    try {
      await svc2.verify('not-a-jwt');
    } catch (e) {
      bad = e?.code === 'LAB_SESSION_TAMPERED';
    }
    push('F08-09', bad === true);

    const logs = svc2.getAuditLog();
    const leak = logs.some((e) => typeof e.token === 'string' && e.token.split('.').length === 3 && !e.token.includes('REDACTED'));
    push('F08-10', leak === false && logs.some((e) => String(e.token || '').includes('REDACTED')));
  } catch (e) {
    push('F08_FATAL', false, {error: String(e?.message || e), code: e?.code || null});
  }

  const failed = cases.filter((c) => !c.pass);
  return {
    ok: failed.length === 0,
    passed: cases.filter((c) => c.pass).length,
    total: cases.length,
    failed: failed.map((c) => c.id),
    cases,
    DEVICE_TRUST_VERIFIED: false,
    FIX08_ACCEPTANCE: 'PENDING',
  };
}

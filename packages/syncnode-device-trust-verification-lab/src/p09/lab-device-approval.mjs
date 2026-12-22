/**
 * FIX07 — Independent DeviceApproval lab (synthetic device + Web Crypto signatures).
 * InitializeOnly / KeyVault must never substitute holder approval.
 * Never flips DEVICE_TRUST_VERIFIED / DEVICE_APPROVAL_ISSUED formal product gates.
 */
import {webcrypto} from 'node:crypto';
import {createHash, randomUUID} from 'node:crypto';

const subtle = webcrypto.subtle;

function b64(buf) {
  return Buffer.from(buf).toString('base64url');
}
function fromB64(s) {
  return Buffer.from(s, 'base64url');
}
function sha256Hex(s) {
  return createHash('sha256').update(s).digest('hex');
}

export function createLabDeviceApprovalService({nowMs = () => Date.now()} = {}) {
  /** @type {Map<string, object>} deviceId -> device */
  const devices = new Map();
  /** @type {Map<string, object>} requestId -> request */
  const requests = new Map();
  /** @type {Set<string>} used nonce/challenge hashes */
  const usedChallenges = new Set();
  /** @type {string[]} */
  const audit = [];

  function utf8(s) {
    return new TextEncoder().encode(s);
  }

  function log(event, detail = {}) {
    audit.push({at: new Date(nowMs()).toISOString(), event, ...detail});
  }

  async function registerDevice({accountId, deviceId}) {
    if (!String(accountId || '').startsWith('LAB_')) {
      const err = new Error('LAB account required');
      err.code = 'LAB_ACCOUNT_REQUIRED';
      throw err;
    }
    if (!/^[0-9a-f]{64}$/i.test(String(deviceId || ''))) {
      const err = new Error('deviceId must be 64-hex');
      err.code = 'LAB_DEVICE_ID_INVALID';
      throw err;
    }
    const {privateKey, publicKey} = await subtle.generateKey(
      {name: 'ECDSA', namedCurve: 'P-256'},
      true,
      ['sign', 'verify'],
    );
    const pub = await subtle.exportKey('raw', publicKey);
    const priv = await subtle.exportKey('pkcs8', privateKey);
    const rec = {
      accountId,
      deviceId: deviceId.toLowerCase(),
      publicKey: b64(pub),
      privateKey: b64(priv),
      revoked: false,
      registeredAt: nowMs(),
    };
    devices.set(rec.deviceId, rec);
    log('F07-01_REGISTER', {accountId, deviceId: rec.deviceId});
    return {ok: true, deviceId: rec.deviceId, publicKey: rec.publicKey};
  }

  function issueChallenge({accountId, deviceId, ttlMs = 60_000}) {
    const id = deviceId.toLowerCase();
    const dev = devices.get(id);
    if (!dev || dev.revoked) {
      const err = new Error(dev?.revoked ? 'device revoked' : 'device not registered');
      err.code = dev?.revoked ? 'LAB_DEVICE_REVOKED' : 'LAB_DEVICE_UNKNOWN';
      throw err;
    }
    if (dev.accountId !== accountId) {
      const err = new Error('cross-account device');
      err.code = 'LAB_CROSS_ACCOUNT';
      throw err;
    }
    const challenge = b64(webcrypto.getRandomValues(new Uint8Array(32)));
    const requestId = randomUUID();
    const expiresAt = nowMs() + ttlMs;
    const req = {
      requestId,
      accountId,
      deviceId: id,
      challenge,
      expiresAt,
      status: 'PENDING_HOLDER_APPROVAL',
      approved: false,
      holderConfirmed: false,
      used: false,
    };
    requests.set(requestId, req);
    log('F07-02_CHALLENGE', {requestId, deviceId: id, expiresAt});
    return {requestId, challenge, expiresAt, status: req.status};
  }

  async function approve({requestId, holderConfirmed, signatureB64, accountId}) {
    const req = requests.get(requestId);
    if (!req) {
      const err = new Error('unknown request');
      err.code = 'LAB_REQUEST_UNKNOWN';
      throw err;
    }
    if (req.used) {
      const err = new Error('replay');
      err.code = 'LAB_REPLAY';
      throw err;
    }
    if (nowMs() > req.expiresAt) {
      const err = new Error('expired');
      err.code = 'LAB_REQUEST_EXPIRED';
      throw err;
    }
    if (accountId && accountId !== req.accountId) {
      const err = new Error('cross-account approve');
      err.code = 'LAB_CROSS_ACCOUNT';
      throw err;
    }
    if (holderConfirmed !== true) {
      const err = new Error('holder must explicitly confirm');
      err.code = 'LAB_HOLDER_NOT_CONFIRMED';
      throw err;
    }
    const dev = devices.get(req.deviceId);
    if (!dev || dev.revoked) {
      const err = new Error(dev?.revoked ? 'revoked' : 'missing device');
      err.code = 'LAB_DEVICE_REVOKED';
      throw err;
    }
    const challengeHash = sha256Hex(req.challenge);
    if (usedChallenges.has(challengeHash)) {
      const err = new Error('challenge replay');
      err.code = 'LAB_REPLAY';
      throw err;
    }
    const pub = await subtle.importKey(
      'raw',
      fromB64(dev.publicKey),
      {name: 'ECDSA', namedCurve: 'P-256'},
      false,
      ['verify'],
    );
    const payload = utf8(`${req.requestId}|${req.challenge}|${req.accountId}`);
    const okSig = await subtle.verify(
      {name: 'ECDSA', hash: 'SHA-256'},
      pub,
      fromB64(signatureB64),
      payload,
    );
    if (!okSig) {
      log('F07-04_BAD_SIG', {requestId});
      const err = new Error('invalid signature');
      err.code = 'LAB_BAD_SIGNATURE';
      throw err;
    }
    usedChallenges.add(challengeHash);
    req.used = true;
    req.holderConfirmed = true;
    req.approved = true;
    req.status = 'APPROVED';
    requests.set(requestId, req);
    log('F07-03_APPROVED', {requestId, deviceId: req.deviceId});
    return {
      ok: true,
      requestId,
      approved: true,
      DEVICE_APPROVAL_ISSUED: false, // formal product gate stays false in lab
      DEVICE_TRUST_VERIFIED: false,
      tradeAuthorizationReady: false,
    };
  }

  async function signChallenge(deviceId, requestId) {
    const dev = devices.get(deviceId.toLowerCase());
    const req = requests.get(requestId);
    if (!dev || !req) throw Object.assign(new Error('missing'), {code: 'LAB_MISSING'});
    const priv = await subtle.importKey(
      'pkcs8',
      fromB64(dev.privateKey),
      {name: 'ECDSA', namedCurve: 'P-256'},
      false,
      ['sign'],
    );
    const payload = utf8(`${req.requestId}|${req.challenge}|${req.accountId}`);
    const sig = await subtle.sign({name: 'ECDSA', hash: 'SHA-256'}, priv, payload);
    return b64(sig);
  }

  function revokeDevice(deviceId) {
    const dev = devices.get(deviceId.toLowerCase());
    if (!dev) throw Object.assign(new Error('missing'), {code: 'LAB_DEVICE_UNKNOWN'});
    dev.revoked = true;
    devices.set(dev.deviceId, dev);
    log('F07-07_REVOKE', {deviceId: dev.deviceId});
    return {ok: true, revoked: true};
  }

  return {
    registerDevice,
    issueChallenge,
    approve,
    signChallenge,
    revokeDevice,
    getRequest: (id) => requests.get(id) || null,
    getAuditLog: () => audit.map((e) => ({...e})),
    DEVICE_TRUST_VERIFIED: false,
    DEVICE_APPROVAL_ISSUED: false,
    REAL_WALLET_V3_IMPORT_ALLOWED: false,
  };
}

export async function runFix07DeviceApprovalAcceptance() {
  const cases = [];
  const push = (id, pass, detail = {}) => cases.push({id, pass, ...detail});
  const svc = createLabDeviceApprovalService();
  const account = 'LAB_OWNER_A';
  const deviceId = 'aa'.repeat(32);

  try {
    const reg = await svc.registerDevice({accountId: account, deviceId});
    push('F07-01', reg.ok === true && typeof reg.publicKey === 'string');

    const ch = svc.issueChallenge({accountId: account, deviceId, ttlMs: 60_000});
    push('F07-02', Boolean(ch.requestId && ch.challenge && ch.expiresAt > Date.now()));

    const sig = await svc.signChallenge(deviceId, ch.requestId);
    let noConfirm = false;
    try {
      await svc.approve({
        requestId: ch.requestId,
        holderConfirmed: false,
        signatureB64: sig,
        accountId: account,
      });
    } catch (e) {
      noConfirm = e?.code === 'LAB_HOLDER_NOT_CONFIRMED';
    }
    const approved = await svc.approve({
      requestId: ch.requestId,
      holderConfirmed: true,
      signatureB64: sig,
      accountId: account,
    });
    push('F07-03', noConfirm === true && approved.approved === true);

    const ch2 = svc.issueChallenge({accountId: account, deviceId});
    let badSig = false;
    try {
      await svc.approve({
        requestId: ch2.requestId,
        holderConfirmed: true,
        signatureB64: b64(Buffer.alloc(64, 7)),
        accountId: account,
      });
    } catch (e) {
      badSig = e?.code === 'LAB_BAD_SIGNATURE';
    }
    push('F07-04', badSig === true);

    // Fresh challenge then replay
    const ch3 = svc.issueChallenge({accountId: account, deviceId});
    const sig3 = await svc.signChallenge(deviceId, ch3.requestId);
    await svc.approve({
      requestId: ch3.requestId,
      holderConfirmed: true,
      signatureB64: sig3,
      accountId: account,
    });
    let replay = false;
    try {
      await svc.approve({
        requestId: ch3.requestId,
        holderConfirmed: true,
        signatureB64: sig3,
        accountId: account,
      });
    } catch (e) {
      replay = e?.code === 'LAB_REPLAY';
    }
    push('F07-05', replay === true);

    let cross = false;
    try {
      const ch4 = svc.issueChallenge({accountId: account, deviceId});
      const sig4 = await svc.signChallenge(deviceId, ch4.requestId);
      await svc.approve({
        requestId: ch4.requestId,
        holderConfirmed: true,
        signatureB64: sig4,
        accountId: 'LAB_OTHER',
      });
    } catch (e) {
      cross = e?.code === 'LAB_CROSS_ACCOUNT';
    }
    push('F07-06', cross === true);

    svc.revokeDevice(deviceId);
    let revoked = false;
    try {
      svc.issueChallenge({accountId: account, deviceId});
    } catch (e) {
      revoked = e?.code === 'LAB_DEVICE_REVOKED';
    }
    push('F07-07', revoked === true);

    // New device for expiry
    const deviceB = 'bb'.repeat(32);
    let t = Date.now();
    const svcExp = createLabDeviceApprovalService({nowMs: () => t});
    await svcExp.registerDevice({accountId: account, deviceId: deviceB});
    const chExp = svcExp.issueChallenge({accountId: account, deviceId: deviceB, ttlMs: 1000});
    const sigExp = await svcExp.signChallenge(deviceB, chExp.requestId);
    t += 5000;
    let expired = false;
    try {
      await svcExp.approve({
        requestId: chExp.requestId,
        holderConfirmed: true,
        signatureB64: sigExp,
        accountId: account,
      });
    } catch (e) {
      expired = e?.code === 'LAB_REQUEST_EXPIRED';
    }
    push('F07-08', expired === true);

    // KeyVault init must not mark approval
    push(
      'F07-09',
      approved.DEVICE_APPROVAL_ISSUED === false
        && approved.tradeAuthorizationReady === false
        && approved.DEVICE_TRUST_VERIFIED === false,
    );

    const logs = svc.getAuditLog();
    push('F07-10', logs.some((e) => e.event === 'F07-03_APPROVED') && logs.length >= 3);
  } catch (e) {
    push('F07_FATAL', false, {error: String(e?.message || e), code: e?.code || null});
  }

  const failed = cases.filter((c) => !c.pass);
  return {
    ok: failed.length === 0,
    passed: cases.filter((c) => c.pass).length,
    total: cases.length,
    failed: failed.map((c) => c.id),
    cases,
    DEVICE_TRUST_VERIFIED: false,
    DEVICE_APPROVAL_ISSUED: false,
    REAL_WALLET_V3_IMPORT_ALLOWED: false,
    FIX07_ACCEPTANCE: 'PENDING',
  };
}

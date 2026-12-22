import express from 'express';
import {createHash, createHmac, randomBytes, timingSafeEqual} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {createWebAuthnDevices} from './webauthn-device.mjs';

const root = '/api/unified-auth';
const internalPath = root + '/internal/status';
const sessionCookie = '__Host-syncnode-system';
const ceremonyCookie = '__Host-syncnode-ceremony';
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
const cookieOptions = {secure: true, httpOnly: true, sameSite: 'strict', path: '/'};
const digest = value => createHash('sha256').update(value).digest('hex');
const random = () => randomBytes(32).toString('base64url');
const rejected = (status, message) => Object.assign(Error(message), {status});

function readCookie(req, name) {
  const matches = (req.get('cookie') || '').split(';').map(value => value.trim())
    .filter(value => value.startsWith(name + '='));
  const value = matches.length === 1 ? matches[0].slice(name.length + 1) : '';
  return tokenPattern.test(value) ? value : null;
}

export function internalSignature({method, path, timestamp, nonce, body}, key) {
  return createHmac('sha256', key).update([method, path, timestamp, nonce, digest(body)].join('\n')).digest('hex');
}

export function createUnifiedAuthentication({origin, database, enrollmentToken, hmacKey, now = Date.now,
  enrollmentExpiresAt = now() + 900_000,
  devices = createWebAuthnDevices({origin, rpId: new URL(origin).hostname})}) {
  if (!database || !Number.isSafeInteger(enrollmentExpiresAt) || !tokenPattern.test(enrollmentToken || '') ||
      !Buffer.isBuffer(hmacKey) || hmacKey.length < 32) {
    throw Error('Unified authentication requires a database and separate enrollment and HMAC secrets');
  }
  const enrollmentDigest = digest(enrollmentToken);
  const db = new DatabaseSync(database);
  db.exec(`
    PRAGMA busy_timeout = 3000;
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = FULL;
    CREATE TABLE IF NOT EXISTS system_device (slot INTEGER PRIMARY KEY CHECK(slot = 1), data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS used_enrollment_tokens (digest TEXT PRIMARY KEY, consumed_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS ceremonies (id TEXT PRIMARY KEY, kind TEXT NOT NULL, challenge TEXT NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS system_sessions (id TEXT PRIMARY KEY, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS internal_nonces (id TEXT PRIMARY KEY, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS auth_audit (at INTEGER NOT NULL, event TEXT NOT NULL);
  `);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  const get = (sql, ...args) => db.prepare(sql).get(...args);
  const audit = event => run('INSERT INTO auth_audit VALUES (?, ?)', now(), event);
  function transaction(work) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = work();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  function credential() {
    const row = get('SELECT data FROM system_device WHERE slot = 1');
    return row && JSON.parse(row.data);
  }
  function enrollmentAvailable() {
    return now() < enrollmentExpiresAt && !credential() &&
      !get('SELECT 1 FROM used_enrollment_tokens WHERE digest = ?', enrollmentDigest);
  }
  function authenticated(req) {
    const token = readCookie(req, sessionCookie);
    return Boolean(token && get('SELECT 1 FROM system_sessions WHERE id = ? AND expires > ?', digest(token), now()) && credential());
  }
  function requireAccountRead(req, state, caip2) {
    if (!authenticated(req)) throw rejected(401, '需要系统 Passkey 登录');
    const scope = state.sessionApproval;
    if (state.status !== 'connected' || scope?.chain !== caip2 || !state.address ||
        scope.address !== state.address || !Number.isFinite(scope.expiresAt) || scope.expiresAt <= now()) {
      throw rejected(403, '需要匹配的有效钱包会话');
    }
  }
  function start(req, res, kind) {
    const device = credential();
    if (kind === 'register') {
      if (typeof req.body?.token !== 'string' || !tokenPattern.test(req.body.token) ||
          !timingSafeEqual(Buffer.from(enrollmentDigest), Buffer.from(digest(req.body.token)))) {
        throw rejected(403, '设备登记未获授权');
      }
    } else if (!device) throw rejected(409, '系统设备尚未登记');
    const id = random();
    const challenge = random();
    const expires = Math.min(now() + 120_000, kind === 'register' ? enrollmentExpiresAt : Infinity);
    transaction(() => {
      if (kind === 'register') {
        if (!enrollmentAvailable()) throw rejected(403, '设备登记未获授权');
        run('INSERT INTO used_enrollment_tokens VALUES (?, ?)', enrollmentDigest, now());
        audit('system_enrollment_token_consumed');
      }
      run('DELETE FROM ceremonies WHERE expires <= ?', now());
      const previous = readCookie(req, ceremonyCookie);
      if (previous) run('DELETE FROM ceremonies WHERE id = ?', digest(previous));
      if (get('SELECT count(*) AS total FROM ceremonies').total >= 64) throw rejected(429, '认证请求过多，请稍后重试');
      run('INSERT INTO ceremonies VALUES (?, ?, ?, ?)', digest(id), kind, challenge, expires);
    });
    res.cookie(ceremonyCookie, id, {...cookieOptions, maxAge: Math.max(0, expires - now())});
    const options = kind === 'register'
      ? {rp: {name: 'SyncNode', id: devices.rpId}, user: {id: random(), name: 'syncnode-system', displayName: 'SyncNode 系统设备'},
        pubKeyCredParams: [{type: 'public-key', alg: -7}, {type: 'public-key', alg: -257}],
        authenticatorSelection: {residentKey: 'preferred', userVerification: 'required'}, attestation: 'none'}
      : {rpId: devices.rpId, userVerification: 'required', allowCredentials: [{type: 'public-key', id: device.credentialId}]};
    res.json({options: {...options, challenge, timeout: Math.max(0, expires - now())}});
  }
  async function finish(req, res, kind) {
    const id = readCookie(req, ceremonyCookie);
    const challenge = id && get('DELETE FROM ceremonies WHERE id = ? AND kind = ? AND expires > ? RETURNING challenge',
      digest(id), kind, now())?.challenge;
    res.clearCookie(ceremonyCookie, cookieOptions);
    if (!challenge) throw rejected(401, '认证请求已失效');
    const response = req.body?.response;
    const credentialId = req.body?.id;
    if (typeof credentialId !== 'string' || !/^[A-Za-z0-9_-]{1,1400}$/.test(credentialId) ||
        typeof response?.clientDataJSON !== 'string') throw rejected(400, '认证响应无效');
    try {
      if (kind === 'register') {
        const device = await devices.registration({credentialId, clientDataJSON: response.clientDataJSON,
          attestationObject: response.attestationObject, expectedChallenge: challenge});
        transaction(() => {
          run('INSERT INTO system_device VALUES (1, ?)', JSON.stringify(device));
          audit('system_device_enrolled');
        });
        return res.status(201).json({deviceApproved: true});
      }
      const stored = credential();
      if (!stored || stored.credentialId !== credentialId) throw Error('Credential mismatch');
      const {signCount} = await devices.assertion({credential: stored, clientDataJSON: response.clientDataJSON,
        authenticatorData: response.authenticatorData, signature: response.signature, userHandle: response.userHandle,
        expectedChallenge: challenge});
      const token = random();
      const ttl = 15 * 60_000;
      transaction(() => {
        if (run('UPDATE system_device SET data = ? WHERE slot = 1 AND data = ?',
          JSON.stringify({...stored, signCount}), JSON.stringify(stored)).changes !== 1) throw Error('Device changed');
        const previous = readCookie(req, sessionCookie);
        if (previous) run('DELETE FROM system_sessions WHERE id = ?', digest(previous));
        run('DELETE FROM system_sessions WHERE expires <= ?', now());
        run('INSERT INTO system_sessions VALUES (?, ?)', digest(token), now() + ttl);
        audit('system_login');
      });
      res.cookie(sessionCookie, token, {...cookieOptions, maxAge: ttl});
      res.json({systemAuthenticated: true, deviceApproved: true});
    } catch (error) {
      if (error.code?.startsWith('ERR_SQLITE')) throw error;
      audit('system_ceremony_rejected');
      throw rejected(401, 'Passkey 验证失败');
    }
  }

  const router = express.Router();
  router.use((_req, res, next) => { res.set('cache-control', 'no-store'); next(); });
  router.post('/internal/status', express.raw({type: 'application/octet-stream', limit: '32kb', inflate: false}), (req, res) => {
    const timestamp = req.get('x-syncnode-timestamp');
    const nonce = req.get('x-syncnode-nonce');
    const signature = req.get('x-syncnode-signature');
    if (req.originalUrl !== internalPath || !Buffer.isBuffer(req.body) || !/^\d{13}$/.test(timestamp || '') ||
        Math.abs(now() - Number(timestamp)) > 60_000 || !tokenPattern.test(nonce || '') || !/^[0-9a-f]{64}$/.test(signature || '') ||
        !timingSafeEqual(Buffer.from(signature, 'hex'), Buffer.from(internalSignature(
          {method: req.method, path: internalPath, timestamp, nonce, body: req.body}, hmacKey), 'hex'))) {
      throw rejected(401, '内部消息认证失败');
    }
    transaction(() => {
      run('DELETE FROM internal_nonces WHERE expires < ?', now());
      if (!run('INSERT OR IGNORE INTO internal_nonces VALUES (?, ?)', digest(nonce), Number(timestamp) + 60_000).changes) {
        throw rejected(409, '内部消息已经处理');
      }
      audit('internal_message_verified');
    });
    res.json({internalMessageVerified: true});
  });
  router.get('/health', (_req, res) => {
    get('SELECT 1 FROM auth_audit LIMIT 1');
    res.json({ready: true});
  });
  router.use(express.json({limit: '32kb'}));
  router.use((req, _res, next) => {
    if ((req.get('sec-fetch-site') && req.get('sec-fetch-site') !== 'same-origin') ||
        (req.method !== 'GET' && req.get('origin') !== origin)) throw rejected(403, '认证请求来源无效');
    next();
  });
  router.get('/session', (req, res) => {
    const active = authenticated(req);
    res.json({systemAuthenticated: active, deviceApproved: active, enrollmentAvailable: enrollmentAvailable(),
      transactionExecution: false, permissionModification: false, broadcast: false});
  });
  for (const kind of ['register', 'login']) {
    router.post('/' + kind + '/options', (req, res) => start(req, res, kind));
    router.post('/' + kind + '/verify', (req, res) => finish(req, res, kind));
  }
  router.delete('/session', (req, res) => {
    const token = readCookie(req, sessionCookie);
    if (token) transaction(() => {
      if (run('DELETE FROM system_sessions WHERE id = ?', digest(token)).changes) audit('system_logout');
    });
    res.clearCookie(sessionCookie, cookieOptions).status(204).end();
  });
  router.use((_req, res) => res.status(404).json({error: '认证入口不存在'}));
  router.use((error, _req, res, _next) => res.status(error.status ?? 503).json({
    error: error.type ? '认证请求格式无效' : error.status && error.status < 500 ? error.message : '认证服务暂不可用',
  }));
  return {mount: app => app.use(root, router), requireAccountRead, close: () => db.close()};
}

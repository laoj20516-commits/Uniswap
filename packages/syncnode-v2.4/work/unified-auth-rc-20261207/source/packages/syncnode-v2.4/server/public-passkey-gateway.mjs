import express from 'express';
import helmet from 'helmet';
import {request} from 'node:https';
import {createServer} from 'node:http';
import {createHmac, timingSafeEqual} from 'node:crypto';
import {isIP} from 'node:net';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import path from 'node:path';
import {pathToFileURL, fileURLToPath} from 'node:url';

const root = '/api/unified-auth';
const assets = {
  '/': new URL('../web/public-passkey/index.html', import.meta.url),
  '/system-authentication.mjs': new URL('../web/v25/system-authentication.mjs', import.meta.url),
};
const publicActions = new Set([
  'GET /session', 'DELETE /session', 'POST /login/options', 'POST /login/verify',
]);
const registrationActions = new Set(['POST /register/options', 'POST /register/verify']);
const backendCertificate = new URL('../certs/cert.pem', import.meta.url);
const ceremonyName = '__Host-syncnode-ceremony=';
const sessionName = '__Host-syncnode-system=';
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
const normalizeAddress = address => address?.replace(/^::ffff:(?=\d)/i, '');

function addressGroup(address) {
  const normalized = normalizeAddress(address);
  if (isIP(normalized) !== 6) return isIP(normalized) === 4 ? normalized : null;
  const canonical = new URL('http://[' + normalized + ']').hostname.slice(1, -1);
  const [left, right] = canonical.split('::');
  const start = left ? left.split(':') : [];
  const end = right ? right.split(':') : [];
  return [...start, ...Array(8 - start.length - end.length).fill('0'), ...end].slice(0, 4).join(':') + '::/64';
}

export function createPublicPasskeyGateway({origin, backend = createLoopbackBackend(), rateDatabase, proxyToken,
  enrollmentUntil = 0, now = Date.now}) {
  const url = new URL(origin);
  if (url.protocol !== 'https:' || url.origin !== origin ||
      url.hostname.replace(/\.$/, '') === 'syncnode.tail99c1b6.ts.net') throw Error('Independent HTTPS origin required');
  if (!Number.isSafeInteger(enrollmentUntil) || enrollmentUntil < 0 || enrollmentUntil > now() + 900_000) {
    throw Error('Enrollment window must end within 15 minutes');
  }
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet({contentSecurityPolicy: {directives: {defaultSrc: ["'none'"], scriptSrc: ["'self'"],
    connectSrc: ["'self'"], formAction: ["'self'"], frameAncestors: ["'none'"]}}}));
  if (!rateDatabase) throw Error('Gateway rate database required');
  if (proxyToken !== undefined && (typeof proxyToken !== 'string' || !tokenPattern.test(proxyToken))) {
    throw Error('Gateway proxy token must be a 32-byte base64url token');
  }
  const digest = value => createHmac('sha256', proxyToken ?? 'local-gateway').update(value).digest('hex');
  function clientKey(req) {
    const peer = normalizeAddress(req.socket.remoteAddress);
    if (proxyToken === undefined) return addressGroup(peer);
    const supplied = req.get('x-syncnode-edge-token');
    if (peer !== '127.0.0.1' || typeof supplied !== 'string' || !tokenPattern.test(supplied) ||
        !timingSafeEqual(Buffer.from(supplied), Buffer.from(proxyToken))) return null;
    return addressGroup(req.get('x-syncnode-client-ip'));
  }
  const database = new DatabaseSync(rateDatabase);
  database.exec(`
    PRAGMA busy_timeout = 1000;
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = FULL;
    CREATE TABLE IF NOT EXISTS gateway_rate (bucket TEXT PRIMARY KEY, count INTEGER NOT NULL, until INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS gateway_security (event TEXT PRIMARY KEY, count INTEGER NOT NULL, last_seen INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS gateway_admission (challenge TEXT PRIMARY KEY, client TEXT NOT NULL, action TEXT NOT NULL, until INTEGER NOT NULL);
  `);
  app.locals.closeRateDatabase = () => database.close();
  const increment = database.prepare(`
    INSERT INTO gateway_rate VALUES (?, 1, ?)
    ON CONFLICT(bucket) DO UPDATE SET
      count = CASE WHEN until <= ? THEN 1 ELSE count + 1 END,
      until = CASE WHEN until <= ? THEN excluded.until ELSE until END
  `);
  const readBucket = database.prepare('SELECT count, until FROM gateway_rate WHERE bucket = ?');
  const expireBuckets = database.prepare('DELETE FROM gateway_rate WHERE until <= ?');
  const expireAdmissions = database.prepare('DELETE FROM gateway_admission WHERE until <= ?');
  const readAdmission = database.prepare('SELECT 1 FROM gateway_admission WHERE challenge = ? AND client = ? AND action = ? AND until > ?');
  const consumeAdmission = database.prepare('DELETE FROM gateway_admission WHERE challenge = ?');
  const admit = database.prepare('INSERT INTO gateway_admission VALUES (?, ?, ?, ?) ON CONFLICT(challenge) DO NOTHING');
  const logLimit = database.prepare(`
    INSERT INTO gateway_security VALUES ('rate_limited', 1, ?)
    ON CONFLICT(event) DO UPDATE SET count = count + 1, last_seen = excluded.last_seen
  `);
  const enrollmentOpen = () => now() < enrollmentUntil;
  function checkRate(action, client, cookieValue) {
    const time = now();
    const challenge = tokenPattern.test(cookieValue || '') ? digest(cookieValue) : null;
    database.exec('BEGIN IMMEDIATE');
    try {
      const continuation = challenge && readAdmission.get(challenge, client, action, time);
      const buckets = [[client + ':' + action, 10], [continuation ? 'admitted:' + action : action, 30], ['global', 120]];
      if (!continuation) buckets.push(['general', 90]);
      let retry = 0;
      for (const [key, limit] of buckets) {
        const row = readBucket.get(key);
        if (row && row.until > time && row.count >= limit) retry = Math.max(retry, Math.ceil((row.until - time) / 1000));
      }
      if (retry) logLimit.run(time);
      else {
        expireBuckets.run(time);
        expireAdmissions.run(time);
        for (const [key] of buckets) increment.run(key, time + 60_000, time, time);
        if (continuation) consumeAdmission.run(challenge);
      }
      database.exec('COMMIT');
      return retry;
    } catch (error) {
      database.exec('ROLLBACK');
      throw error;
    }
  }
  app.use((req, res, next) => {
    res.set('cache-control', 'no-store');
    if (req.get('host') !== url.host) return res.sendStatus(421);
    next();
  });
  app.use((req, res, next) => {
    const asset = Object.hasOwn(assets, req.originalUrl) ? assets[req.originalUrl] : null;
    if (req.method === 'GET' && asset) return res.sendFile(fileURLToPath(asset), {cacheControl: false});
    if (!req.originalUrl.startsWith(root + '/')) return res.sendStatus(404);
    const route = req.originalUrl.slice(root.length);
    const action = req.method + ' ' + route;
    const registration = registrationActions.has(action);
    if (!publicActions.has(action) && !(registration && enrollmentOpen())) return res.sendStatus(404);
    if ((req.get('sec-fetch-site') && req.get('sec-fetch-site') !== 'same-origin') ||
        (req.method !== 'GET' && (req.get('origin') !== origin || req.get('x-syncnode-csrf') !== '1'))) return res.sendStatus(403);
    const identity = clientKey(req);
    if (!identity) return res.sendStatus(403);
    const client = digest(identity);
    const cookieName = route === '/session' ? sessionName : ceremonyName;
    const cookie = (req.get('cookie') ?? '').split(';').map(value => value.trim()).find(value => value.startsWith(cookieName));
    const retry = checkRate(action, client, cookie?.slice(cookieName.length));
    if (retry) return res.set('retry-after', String(retry)).sendStatus(429);
    res.locals.authRoute = route;
    res.locals.authClient = client;
    next();
  });
  app.use(express.raw({type: 'application/json', limit: '32kb', inflate: false}));
  app.use(async (req, res) => {
    const route = res.locals.authRoute;
    if (registrationActions.has(req.method + ' ' + route) && !enrollmentOpen()) return res.sendStatus(404);
    if (req.method === 'POST' && !Buffer.isBuffer(req.body)) return res.sendStatus(415);

    const metadata = {cookie: req.get('cookie'), origin: req.get('origin')};
    if (route === '/session') {
      const session = await backend('/session', 'GET', metadata);
      if (session.status !== 200) return res.sendStatus(503);
      const {systemAuthenticated, enrollmentAvailable} = JSON.parse(session.body);
      if (systemAuthenticated !== true) {
        return res.status(401).json({error: '请先使用 Passkey 登录', enrollmentAvailable: enrollmentOpen() && enrollmentAvailable === true});
      }
      if (req.method === 'GET') return res.json({systemAuthenticated: true});
    }
    const result = await backend(route, req.method, metadata, req.body);
    const optionsRequested = route.endsWith('/options');
    if (result.status === 200 && req.method === 'POST' && (optionsRequested || route === '/login/verify')) {
      const name = optionsRequested ? ceremonyName : sessionName;
      const cookie = result.cookies?.find(value => value.startsWith(name));
      const challenge = cookie?.slice(name.length).split(';', 1)[0];
      if (tokenPattern.test(challenge || '')) {
        const action = optionsRequested ? 'POST ' + route.slice(0, -'/options'.length) + '/verify' : 'GET /session';
        admit.run(digest(challenge), res.locals.authClient, action, now() + 120_000);
      }
    }
    if (result.cookies) res.set('set-cookie', result.cookies);
    res.status(result.status).type('application/json').send(result.body);
  });
  app.use((error, _req, res, _next) => res.sendStatus(error.status && error.status < 500 ? error.status : 503));
  return app;
}

export function createLoopbackBackend({port = 8826, ca = readFileSync(backendCertificate)} = {}) {
 return function callBackend(route, method, {cookie, origin}, body) {
  const headers = {};
  if (cookie) headers.cookie = cookie;
  if (origin) headers.origin = origin;
  if (body) Object.assign(headers, {'content-type': 'application/json', 'content-length': body.length});
  return new Promise((resolve, reject) => {
    const req = request({
      hostname: 'localhost', family: 4, port, path: root + route,
      method, headers, ca, timeout: 5000,
    }, res => {
      let length = 0;
      const chunks = [];
      res.on('data', chunk => {
        length += chunk.length;
        if (length > 64 * 1024) req.destroy(Error('Backend response too large'));
        else chunks.push(chunk);
      });
      res.on('error', reject);
      res.on('end', () => resolve({status: res.statusCode, cookies: res.headers['set-cookie'], body: Buffer.concat(chunks)}));
    });
    req.on('error', reject);
    req.on('timeout', () => req.destroy(Error('Authentication backend timeout')));
    req.end(body);
  });
 };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const rateDatabase = process.env.SYNCNODE_GATEWAY_RATE_DB;
  if (!path.isAbsolute(rateDatabase || '')) throw Error('Set a private, absolute SYNCNODE_GATEWAY_RATE_DB path');
  const app = createPublicPasskeyGateway({
    origin: process.env.SYNCNODE_AUTH_CANDIDATE_ORIGIN,
    rateDatabase,
    proxyToken: process.env.SYNCNODE_GATEWAY_PROXY_TOKEN_FILE
      ? readFileSync(process.env.SYNCNODE_GATEWAY_PROXY_TOKEN_FILE, 'utf8').trim() : undefined,
    enrollmentUntil: process.env.SYNCNODE_AUTH_ENROLLMENT_UNTIL ? Date.parse(process.env.SYNCNODE_AUTH_ENROLLMENT_UNTIL) : 0,
  });
  const server = createServer({headersTimeout: 5000, requestTimeout: 10_000, connectionsCheckingInterval: 1000}, app);
  server.maxConnections = 64;
  server.listen(8827, '127.0.0.1');
  server.on('close', app.locals.closeRateDatabase);
}

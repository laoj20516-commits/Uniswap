import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {randomBytes, randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {mkdtemp, rm} from 'node:fs/promises';
import {createServer} from 'node:https';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {createUnifiedAuthentication, internalSignature} from '../server/unified-authentication.mjs';
import {mountTronWalletRc2} from '../server/tron-wallet-rc2.mjs';
import {createLoopbackBackend, createPublicPasskeyGateway} from '../server/public-passkey-gateway.mjs';
import {withFailureDiagnostics} from './helpers/failure-diagnostics.mjs';

const {chromium} = createRequire(import.meta.url)('playwright');
const root = '/api/unified-auth';

test('WebAuthn through the HTTPS gateway, scoped account read, and durable HMAC replay protection', {timeout: 40_000}, withFailureDiagnostics('unified-authentication-webauthn-gateway', async (t, diag) => {
  diag.phase('setup-tls-and-servers');
  const directory = await mkdtemp(join(tmpdir(), 'syncnode-auth-'));
  const windowsOpenSsl = join(process.env.ProgramFiles || 'C:/Program Files', 'Git/usr/bin/openssl.exe');
  const openssl = process.env.SYNCNODE_TEST_OPENSSL ||
    (process.platform === 'win32' && existsSync(windowsOpenSsl) ? windowsOpenSsl : 'openssl');
  const certFile = join(directory, 'cert.pem');
  const keyFile = join(directory, 'key.pem');
  const configFile = join(directory, 'openssl.cnf');
  writeFileSync(configFile, '[req]\ndistinguished_name = name\n[name]\nCN = localhost\n');
  execFileSync(openssl, ['req', '-config', configFile, '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1',
    '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost', '-keyout', keyFile, '-out', certFile],
  {stdio: 'pipe', timeout: 10_000});
  let app, auth, gateway;
  const tls = {cert: readFileSync(certFile), key: readFileSync(keyFile)};
  const server = createServer(tls, (req, res) => app(req, res));
  server.listen(0, '127.0.0.1');
  const edge = createServer(tls, (req, res) => gateway(req, res));
  edge.listen(0, '127.0.0.1');
  await once(server, 'listening');
  if (!edge.listening) await once(edge, 'listening');
  diag.watchServer(server, 'backend-https');
  diag.watchServer(edge, 'edge-gateway-https');
  const origin = 'https://localhost:' + edge.address().port;
  const backendUrl = 'https://localhost:' + server.address().port;
  const enrollmentToken = randomBytes(32).toString('base64url');
  const hmacKey = randomBytes(32);
  const proxyToken = randomBytes(32).toString('base64url');
  let now = Date.now();
  const backend = createLoopbackBackend({port: server.address().port, ca: tls.cert});
  gateway = createPublicPasskeyGateway({origin, backend, proxyToken, rateDatabase: join(directory, 'rate.sqlite'),
    now: () => now, enrollmentUntil: now + 120_000});
  const settings = {origin, enrollmentToken, hmacKey, database: join(directory, 'auth.sqlite'), now: () => now};
  const scope = {chain: 'tron:0x2b6653dc', address: 'fixture', expiresAt: now + 3_600_000};
  const pairId = randomUUID();
  const snapshot = {status: 'connected', address: scope.address, sessionApproval: scope};
  function loadApp() {
    auth = createUnifiedAuthentication(settings);
    app = express();
    auth.mount(app);
    mountTronWalletRc2(app, {
      origin, systemAuth: auth, env: {}, now: () => now,
      makePairs: () => ({getPair: id => id === pairId ? snapshot : null, publicStatus: pair => pair}),
      makeChain: () => ({accountInfo: async address => ({address})}),
    });
    app.use('/workflow', express.static(fileURLToPath(new URL('../web/v25/', import.meta.url))));
    app.use((error, _req, res, _next) => res.sendStatus(error.status || 500));
  }
  t.after(async () => {
    server.closeAllConnections();
    edge.closeAllConnections();
    await Promise.all([server, edge].map(listener => new Promise(resolve => listener.close(resolve))));
    auth?.close();
    gateway.locals.closeRateDatabase();
    await rm(directory, {recursive: true, force: true});
  });
  loadApp();
  diag.phase('browser-launch');
  const browser = await chromium.launch({headless: true, channel: process.platform === 'win32' ? 'chrome' : undefined});
  t.after(() => browser.close());
  diag.watchBrowser(browser);
  const edgeHeaders = address => ({'x-syncnode-edge-token': proxyToken, 'x-syncnode-client-ip': address});
  const context = await browser.newContext({ignoreHTTPSErrors: true, extraHTTPHeaders: edgeHeaders('192.0.2.1')});
  const loadContext = await browser.newContext({ignoreHTTPSErrors: true});
  const page = await context.newPage();
  diag.watchPage(page, 'page');
  diag.phase('webauthn-virtual-authenticator');
  const cdp = await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', {options: {
    protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true,
    isUserVerified: true, automaticPresenceSimulation: true,
  }});
  diag.phase('initial-goto');
  diag.navStart('initial-goto');
  await page.goto(origin + '/');
  diag.phase('enrollment-and-login');
  const read = (network = 'Mainnet') => context.request.get(backendUrl + '/api/rc2/tron/account-info?network=' + network,
    {headers: {'x-syncnode-wallet-pair': pairId}});
  assert.equal((await read()).status(), 401);
  assert.equal((await context.request.post(origin + root + '/register/options',
    {data: {token: randomBytes(32).toString('base64url')}, headers: {origin, 'x-syncnode-csrf': '1'}})).status(), 403);
  await page.route('**/register/verify', async route => {
    const duplicate = await context.request.post(origin + root + '/register/options',
      {data: {token: enrollmentToken}, headers: {origin, 'x-syncnode-csrf': '1'}});
    assert.equal(duplicate.status(), 403);
    await route.continue();
  });
  await page.locator('#system-enrollment input').fill(enrollmentToken);
  await page.locator('#system-enrollment button').click();
  await page.locator('#system-login').waitFor();
  assert.equal((await read()).status(), 401);
  assert.equal((await loadContext.request.post(origin + root + '/login/options', {
    headers: {origin, 'x-syncnode-csrf': '1', 'x-syncnode-client-ip': '192.0.2.9'}, data: {},
  })).status(), 403);
  const busyClientHeaders = {...edgeHeaders('192.0.2.9'), origin, 'x-syncnode-csrf': '1'};
  for (let i = 0; i < 11; i++) {
    const result = await loadContext.request.post(origin + root + '/login/options', {headers: busyClientHeaders, data: {}});
    assert.equal(result.status(), i < 10 ? 200 : 429);
  }
  await page.route('**/login/verify', async route => {
    // Drive the ordinary quota to its ceiling with test clients and keep the real
    // browser's challenge and client identity independent of the load.
    for (const target of ['/session', '/login/options', '/login/verify']) {
      for (let i = 0; i < 31; i++) {
        const headers = {...edgeHeaders('192.0.2.' + (10 + i % 4)), origin, 'x-syncnode-csrf': '1'};
        if (target === '/session') await loadContext.request.get(origin + root + target, {headers});
        else await loadContext.request.post(origin + root + target, {headers, data: {}});
      }
    }
    const blocked = await loadContext.request.delete(origin + root + '/session', {
      headers: {...edgeHeaders('192.0.2.30'), origin, 'x-syncnode-csrf': '1'},
    });
    assert.equal(blocked.status(), 429);
    await route.continue();
  }, {times: 1});
  await page.locator('#system-login').click();
  await page.locator('#system-logout').waitFor();
  diag.phase('scoped-read-and-hmac-replay');
  const cookie = (await context.cookies(origin)).find(item => item.name === '__Host-syncnode-system');
  assert.ok(cookie.secure && cookie.httpOnly);
  assert.equal(cookie.sameSite, 'Strict');
  now += 60_000;
  assert.deepEqual(await (await read()).json(), {address: scope.address});
  assert.equal((await read('Nile')).status(), 403);
  snapshot.status = 'disconnected';
  assert.equal((await read()).status(), 409);
  snapshot.status = 'connected';
  const expiresAt = scope.expiresAt;
  scope.expiresAt = now;
  assert.equal((await read()).status(), 403);
  scope.expiresAt = expiresAt;
  assert.deepEqual(await (await context.request.get(origin + root + '/session')).json(), {systemAuthenticated: true});
  const state = await (await context.request.get(backendUrl + root + '/session')).json();
  assert.equal(state.systemAuthenticated, true);
  assert.equal(state.broadcast, false);
  assert.equal(state.transactionExecution, false);
  assert.equal(state.permissionModification, false);
  assert.equal((await context.request.delete(origin + root + '/session', {headers: {origin: 'https://other.example'}})).status(), 403);
  const path = root + '/internal/status';
  const body = Buffer.from('service status');
  const timestamp = String(now);
  const nonce = randomBytes(32).toString('base64url');
  const signature = internalSignature({method: 'POST', path, timestamp, nonce, body}, hmacKey);
  const request = (data, target = backendUrl) => context.request.post(target + path, {data, headers: {
    'content-type': 'application/octet-stream', 'x-syncnode-timestamp': timestamp,
    'x-syncnode-nonce': nonce, 'x-syncnode-signature': signature,
  }});
  assert.equal((await request(Buffer.from('different message'))).status(), 401);
  assert.equal((await request(body, origin)).status(), 404);
  assert.equal((await request(body)).status(), 200);
  auth.close();
  loadApp();
  assert.equal((await request(body)).status(), 409);
  assert.equal((await read()).status(), 200);
  await page.locator('#system-logout').click();
  await page.locator('#system-login').waitFor();
  assert.equal((await read()).status(), 401);
  await page.locator('#system-login').click();
  await page.locator('#system-logout').waitFor();
  now += 15 * 60_000;
  assert.equal((await read()).status(), 401);
  assert.equal((await context.request.get(origin + root + '/session')).status(), 401);
  assert.equal((await request(body)).status(), 401);
}));

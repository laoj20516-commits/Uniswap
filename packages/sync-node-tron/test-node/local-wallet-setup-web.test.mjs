import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { openSponsorStore } from '../scripts/resource-sponsor-store.mjs';
import { openLocalWalletStore } from '../scripts/local-wallet-store.mjs';
import { KEY_FILE_NAME, base58FromHex41 } from '../scripts/local-wallet-keyfile.mjs';
import { ENV_KEY_FILE, ENV_OWNER, readEnvText } from '../scripts/local-wallet-config.mjs';
import {
  SETUP_CSRF_HEADER,
  SETUP_SESSION_COOKIE,
  startSetupWeb,
} from '../scripts/local-wallet-setup-web.mjs';
import { A, B, KEY_A, NILE_CHAIN_ID, R, accountOf } from './helpers/native-harness.mjs';
import { fakeAcl } from './helpers/fake-acl.mjs';

const TEST_KEY = KEY_A.privateKey.slice(2);
const A58 = base58FromHex41(A);
const BASE_ENV = '# keep\r\nTRONGRID_API_KEY=keep-me\r\n';
const keyVariants = [TEST_KEY, TEST_KEY.toUpperCase(), `0x${TEST_KEY}`];
const assertNoKey = (label, text) => {
  for (const v of keyVariants) assert.equal(String(text).includes(v), false, `${label} must not contain the key`);
};

function fixture(t, { env = BASE_ENV, account = accountOf(A), chainError = null } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lw-setup-web-'));
  const opened = [];
  t.after(() => {
    for (const close of opened) {
      try { close(); } catch { /* already */ }
    }
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });
  const f = {
    root,
    envFile: path.join(root, 'tron-policy', '.env'),
    repoRoot: path.join(root, 'repo'),
    keyDir: path.join(root, 'private', 'local-wallet'),
    dbFile: path.join(root, 'cache', 'sponsor.sqlite'),
    progressFile: path.join(root, 'cache', 'local-wallet-setup.json'),
    accounts: { [A]: account },
    acl: fakeAcl(),
  };
  fs.mkdirSync(path.dirname(f.envFile), { recursive: true });
  fs.mkdirSync(f.repoRoot, { recursive: true });
  if (env !== null) fs.writeFileSync(f.envFile, env);
  f.chain = {
    assertChain: async () => {
      if (chainError) throw Error(chainError);
      return NILE_CHAIN_ID;
    },
    getAccount: async (hex41) => structuredClone(f.accounts[hex41] ?? {}),
  };
  f.openStores = (file) => {
    const sponsor = openSponsorStore({ file });
    const lw = openLocalWalletStore({ db: sponsor.db, tx: (w) => sponsor.tx(w) });
    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      sponsor.close();
    };
    opened.push(close);
    return { lw, sponsor, close };
  };
  f.withStore = (fn) => {
    const s = f.openStores(f.dbFile);
    try { return fn(s.lw, s.sponsor); } finally { s.close(); }
  };
  return f;
}

async function start(f, extra = {}) {
  const session = await startSetupWeb({
    envFile: f.envFile, repoRoot: f.repoRoot, dbFile: f.dbFile, progressFile: f.progressFile, keyDir: f.keyDir,
    chain: f.chain, expectedChainId: NILE_CHAIN_ID, acl: f.acl, openStores: f.openStores,
    openBrowser: null, ttlMs: 60_000, ...extra,
  });
  f._session = session;
  return session;
}

function request(session, { method = 'GET', path: p = '/setup', headers = {}, body = null, host } = {}) {
  const payload = body == null ? null : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body), 'utf8');
  return new Promise((resolve, reject) => {
    const req = http.request({
      host: '127.0.0.1',
      port: session.port,
      path: p,
      method,
      headers: {
        host: host ?? `localhost:${session.port}`,
        ...(payload ? { 'content-type': 'application/json', 'content-length': payload.length } : {}),
        ...headers,
      },
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = text ? JSON.parse(text) : null; } catch { json = null; }
        resolve({ status: res.statusCode, headers: res.headers, text, json });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function cookieFrom(res) {
  const raw = res.headers['set-cookie'];
  const line = Array.isArray(raw) ? raw[0] : raw;
  const m = String(line ?? '').match(new RegExp(`${SETUP_SESSION_COOKIE}=([^;]+)`));
  return m ? m[1] : null;
}

async function openSession(session, { token = session.token, origin, cookie } = {}) {
  const res = await request(session, {
    method: 'POST',
    path: '/setup/session',
    headers: {
      ...(origin ? { origin } : { origin: session.origin }),
    },
    body: { token },
  });
  return { res, cookie: cookie ?? cookieFrom(res), csrf: res.json?.csrfToken };
}

async function authed(session, path, body, auth) {
  return request(session, {
    method: 'POST',
    path,
    headers: {
      origin: session.origin,
      cookie: `${SETUP_SESSION_COOKIE}=${auth.cookie}`,
      [SETUP_CSRF_HEADER]: auth.csrf,
    },
    body,
  });
}

test('should advertise http://localhost, listen on loopback only and serve the page without third-party URLs', async (t) => {
  const f = fixture(t);
  const session = await start(f);
  t.after(() => session.close());
  assert.match(session.origin, /^http:\/\/localhost:\d+$/);
  assert.ok(session.url.startsWith(`${session.origin}/setup#token=`), 'the token stays in the fragment');
  const page = await request(session, { path: '/setup' });
  assert.equal(page.status, 200, 'the localhost name reaches the 127.0.0.1 listener');
  assert.match(page.text, /导入已有钱包 A/);
  assert.match(page.text, /不会自动转账、激活账户或广播/);
  assert.equal(/https?:\/\//.test(page.text), false, 'no absolute URLs: nothing third-party is loaded');
  assert.equal((await request(session, { path: '/setup', host: `127.0.0.1:${session.port}` })).status, 200);

  for (const host of [`evil.example:${session.port}`, `localhost:${session.port + 1}`, 'localhost']) {
    const bad = await request(session, { path: '/setup', host });
    assert.equal(bad.status, 403, host);
    assert.equal(bad.json.code, 'BAD_HOST', host);
  }
});

test('should not let a request without the setup session cancel the window', async (t) => {
  const f = fixture(t);
  const session = await start(f);
  t.after(() => session.close());
  await openSession(session);
  const anon = await request(session, { method: 'POST', path: '/setup/cancel', headers: { origin: session.origin }, body: {} });
  assert.equal(anon.status, 403);
  assert.equal(anon.json.code, 'NO_SESSION');
  assert.equal((await request(session, { path: '/setup' })).status, 200, 'the window is still open');
});

test('should refuse session without token, wrong Origin, or missing CSRF on mutating routes', async (t) => {
  const f = fixture(t);
  const session = await start(f);
  t.after(() => session.close());

  const noToken = await request(session, {
    method: 'POST', path: '/setup/session', headers: { origin: session.origin }, body: {},
  });
  assert.equal(noToken.status, 403);
  assert.equal(noToken.json.code, 'BAD_TOKEN');

  const badOrigin = await request(session, {
    method: 'POST', path: '/setup/session', headers: { origin: 'http://evil.example' }, body: { token: session.token },
  });
  assert.equal(badOrigin.status, 403);
  assert.equal(badOrigin.json.code, 'BAD_ORIGIN');

  const { res, cookie, csrf } = await openSession(session);
  assert.equal(res.status, 200);
  assert.ok(cookie);
  assert.ok(csrf);

  const noCsrf = await request(session, {
    method: 'POST',
    path: '/setup/import/validate',
    headers: { origin: session.origin, cookie: `${SETUP_SESSION_COOKIE}=${cookie}` },
    body: { first: TEST_KEY, second: TEST_KEY },
  });
  assert.equal(noCsrf.status, 403);
  assert.equal(noCsrf.json.code, 'CSRF');
  assertNoKey('csrf error', JSON.stringify(noCsrf.json));
});

test('should not query the node or write key/.env until the derived A is confirmed', async (t) => {
  const f = fixture(t, { chainError: 'fetch failed ECONNREFUSED' });
  const session = await start(f);
  t.after(() => session.close());
  const auth = await openSession(session);

  const mismatch = await authed(session, '/setup/import/validate', { first: TEST_KEY, second: 'cd'.repeat(32) }, auth);
  assert.equal(mismatch.json.code, 'CONFIRM_MISMATCH');
  assert.equal(fs.existsSync(f.keyDir), false);

  const ok = await authed(session, '/setup/import/validate', { first: TEST_KEY, second: `0x${TEST_KEY}` }, auth);
  assert.equal(ok.status, 200);
  assert.equal(ok.json.ownerBase58, A58);
  assert.equal('keyHex' in (ok.json || {}), false);
  assert.equal(fs.existsSync(f.keyDir), false);
  assert.equal(fs.readFileSync(f.envFile, 'utf8'), BASE_ENV);
  assert.equal(f.chain._queried, undefined);

  // Confirm would hit the node — prove validate did not.
  const confirm = await authed(session, '/setup/import/confirm', { importId: ok.json.importId }, auth);
  assert.equal(confirm.json.code, 'NODE_UNREACHABLE');
  assert.equal(fs.existsSync(f.keyDir), false);
  assert.equal(fs.readFileSync(f.envFile, 'utf8'), BASE_ENV);
});

test('should reject a reused, cross-session or stale import id, and ignore a different submitted address', async (t) => {
  const f = fixture(t);
  const session = await start(f);
  t.after(() => session.close());
  const auth = await openSession(session);
  const v1 = await authed(session, '/setup/import/validate', { first: TEST_KEY, second: TEST_KEY }, auth);
  const importId = v1.json.importId;

  // A new session replaces the previous cookie; the old import id cannot be confirmed under another session.
  const auth2 = await openSession(session);
  const cross = await authed(session, '/setup/import/confirm', { importId }, auth);
  assert.equal(cross.json.code, 'NO_SESSION');
  const foreign = await authed(session, '/setup/import/confirm', { importId }, auth2);
  assert.equal(foreign.json.code, 'IMPORT_ID');

  const vFresh = await authed(session, '/setup/import/validate', { first: TEST_KEY, second: TEST_KEY }, auth2);
  await authed(session, '/setup/import/invalidate', {}, auth2);
  const stale = await authed(session, '/setup/import/confirm', { importId: vFresh.json.importId }, auth2);
  assert.equal(stale.json.code, 'IMPORT_ID');

  const v2 = await authed(session, '/setup/import/validate', { first: TEST_KEY, second: TEST_KEY }, auth2);
  // Confirm only accepts importId — a forged owner field must not change what is saved.
  const saved = await authed(session, '/setup/import/confirm', {
    importId: v2.json.importId, ownerBase58: base58FromHex41(B), first: 'ab'.repeat(32),
  }, auth2);
  assert.equal(saved.status, 200);
  assert.equal(saved.json.owner, A58);
  assert.equal(readEnvText(fs.readFileSync(f.envFile, 'utf8'), ENV_OWNER), A58);
});

test('should import once, make confirm idempotent, then close the temporary entry', async (t) => {
  const f = fixture(t);
  const session = await start(f);
  const auth = await openSession(session);
  const v = await authed(session, '/setup/import/validate', { first: TEST_KEY, second: TEST_KEY }, auth);
  const first = await authed(session, '/setup/import/confirm', { importId: v.json.importId }, auth);
  assert.equal(first.json.status, 'IMPORTED');
  assert.equal(first.json.owner, A58);
  const keyFile = path.join(f.keyDir, KEY_FILE_NAME);
  assert.equal(fs.readFileSync(keyFile, 'utf8').trim(), TEST_KEY);
  assert.equal(path.resolve(readEnvText(fs.readFileSync(f.envFile, 'utf8'), ENV_KEY_FILE)), path.resolve(keyFile));
  assertNoKey('progress', fs.readFileSync(f.progressFile, 'utf8'));

  const again = await authed(session, '/setup/import/confirm', { importId: v.json.importId }, auth);
  assert.equal(again.json.idempotent, true);
  assert.equal(again.json.owner, A58);

  const shut = await authed(session, '/setup/shutdown', {}, auth);
  assert.equal(shut.json.status, 'IMPORTED');
  assert.match(String(shut.headers['set-cookie']), new RegExp(`${SETUP_SESSION_COOKIE}=;.*Max-Age=0`), 'the localhost setup cookie is cleared');
  const result = await session.done;
  assert.equal(result.status, 'IMPORTED');

  await assert.rejects(
    () => request(session, { path: '/setup' }),
    (e) => e && (e.code === 'ECONNREFUSED' || e.code === 'ECONNRESET'),
  );
});

test('should refuse setup-web when configuration is complete, lease held, or a transfer is unsettled', async (t) => {
  const f = fixture(t);
  const session = await start(f);
  const auth = await openSession(session);
  const v = await authed(session, '/setup/import/validate', { first: TEST_KEY, second: TEST_KEY }, auth);
  await authed(session, '/setup/import/confirm', { importId: v.json.importId }, auth);
  await authed(session, '/setup/shutdown', {}, auth);
  await session.done;

  await assert.rejects(() => start(f), { code: 'ALREADY_CONFIGURED' });

  const f2 = fixture(t);
  f2.withStore((lw) => lw.acquireLease({ holder: 'server:x', purpose: 'SERVER', pid: 1, ttlMs: 60_000 }));
  await assert.rejects(() => start(f2), { code: 'LEASE_HELD' });

  const f3 = fixture(t);
  f3.withStore((_lw, sponsor) => {
    const { task } = sponsor.createTask({
      requestId: 'req-p', chainId: NILE_CHAIN_ID, providerHex41: R, ownerHex41: A, ownerBase58: A58,
      accountHex41: A, tokenHex41: R, mode: 'SERVER_OWNER_USDT_TRANSFER', sponsored: false,
    });
    sponsor.insertOperation({
      sponsorId: task.sponsorId, kind: 'SERVER_TRANSFER', expected: {}, signedTx: { txID: 'ab' },
      txID: 'ab'.repeat(32), broadcastState: 'UNKNOWN',
    });
  });
  await assert.rejects(() => start(f3), { code: 'PENDING_TASKS' });
});

test('should refuse a binding mismatch and keep page/progress free of the private key', async (t) => {
  const f = fixture(t);
  f.withStore((lw) => lw.setFlag('OWNER_BINDING_HEX41', B));
  const session = await start(f);
  t.after(() => session.close());
  const auth = await openSession(session);
  const res = await authed(session, '/setup/import/validate', { first: TEST_KEY, second: TEST_KEY }, auth);
  assert.equal(res.json.code, 'OWNER_BOUND_ELSEWHERE');
  assert.equal(fs.existsSync(f.keyDir), false);
  assertNoKey('response', JSON.stringify(res.json));
});

test('should resume after key saved / env failed without asking for the key again', async (t) => {
  const f = fixture(t);
  let failEnv = true;
  f.acl = fakeAcl({ failOn: (target) => failEnv && path.basename(target).includes('.lw-tmp-') });
  const session = await start(f);
  const auth = await openSession(session);
  const v = await authed(session, '/setup/import/validate', { first: TEST_KEY, second: TEST_KEY }, auth);
  const failed = await authed(session, '/setup/import/confirm', { importId: v.json.importId }, auth);
  assert.equal(failed.json.code, 'ENV_WRITE_FAILED_KEY_SAVED');
  assert.equal(fs.readFileSync(path.join(f.keyDir, KEY_FILE_NAME), 'utf8').trim(), TEST_KEY);
  await session.close();

  failEnv = false;
  const resume = await start(f);
  t.after(() => resume.close());
  const auth2 = await openSession(resume);
  assert.equal(auth2.res.json.mode, 'RESUME');
  assert.equal(auth2.res.json.ownerBase58, A58);
  const done = await authed(resume, '/setup/import/confirm', { importId: 'resume' }, auth2);
  assert.equal(done.json.status, 'RESUMED');
  assert.equal(readEnvText(fs.readFileSync(f.envFile, 'utf8'), ENV_OWNER), A58);
});

test('should cancel and release the lease without leaving a long-lived import endpoint', async (t) => {
  const f = fixture(t);
  const session = await start(f);
  const auth = await openSession(session);
  await authed(session, '/setup/import/validate', { first: TEST_KEY, second: TEST_KEY }, auth);
  const cancel = await authed(session, '/setup/cancel', {}, auth);
  assert.equal(cancel.json.status, 'CANCELLED');
  const result = await session.done;
  assert.equal(result.status, 'CANCELLED');
  assert.equal(f.withStore((lw) => lw.getLease()), null);
  assert.equal(fs.existsSync(f.keyDir), false);
  await assert.rejects(() => request(session, { path: '/setup' }), (e) => !!e.code);
});

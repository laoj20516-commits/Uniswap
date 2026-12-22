import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createCipheriv, createHash, pbkdf2Sync, randomBytes, webcrypto } from 'node:crypto';
import { createRequire } from 'node:module';
import { base58FromHex41, deriveOwnerHex41 } from '../scripts/local-wallet-keyfile.mjs';
import {
  TRONLINK_EXTENSION_ID,
  TRONLINK_KEYRING_FORMAT,
  TRONLINK_UNLOCK_FAILED_MESSAGE,
  countChromeProcesses,
  decryptKeyring,
  loadTronlinkKeyringSnapshot,
  ownerKeyFromKeyring,
  parseKeyringValue,
  tronlinkStorageDir,
  unlockOwnerKey,
  verifyTronlinkUnlock,
} from '../scripts/local-wallet-tronlink-source.mjs';
import { TRONLINK_VERIFY_COOKIE, TRONLINK_VERIFY_CSRF_HEADER, startTronlinkVerifyWeb } from '../scripts/local-wallet-tronlink-verify-web.mjs';
import { fakeAcl } from './helpers/fake-acl.mjs';

const require = createRequire(import.meta.url);
const { ClassicLevel } = require('classic-level');
const reference = require('../scripts/tl-keyring-read-leveldb.cjs');

/** Synthetic keys, password and mnemonic only. */
const KEY_A = '11'.repeat(32);
const KEY_B = '22'.repeat(32);
const KEY_C = '33'.repeat(32);
const A = deriveOwnerHex41(KEY_A);
const A58 = base58FromHex41(A);
const B58 = base58FromHex41(deriveOwnerHex41(KEY_B));
const PASSWORD = 'synthetic-Pässwort-123';
const MNEMONIC = 'synthetic mnemonic words for test only';
const pw = (s = PASSWORD) => Buffer.from(s, 'utf8');

const keyringTree = (accounts = { [A58]: KEY_A, [B58]: KEY_B }) => ({
  'wallet-uuid-1': {
    type: 'mnemonic',
    mnemonicPhase: MNEMONIC,
    addressDetails: Object.fromEntries(Object.entries(accounts).map(([addr, privateKey], i) => [addr, { privateKey, accountIndex: i, addressIndex: 0, coinType: 195 }])),
    remind: false,
  },
});

/** browser-passworder as TronLink uses it: K = hex(sha256(pw + "<trlk>")), PBKDF2-SHA256 10000, AES-256-GCM, iv 16. */
function encryptKeyring(tree, password = PASSWORD, { iv = randomBytes(16), salt = randomBytes(32) } = {}) {
  const k = createHash('sha256').update(`${password}<trlk>`).digest('hex');
  const key = pbkdf2Sync(Buffer.from(k, 'utf8'), salt, 10_000, 32, 'sha256');
  const c = createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([c.update(JSON.stringify(tree), 'utf8'), c.final(), c.getAuthTag()]);
  return { data: data.toString('base64'), iv: iv.toString('base64'), salt: salt.toString('base64') };
}

async function webCryptoEncrypt(tree, password) {
  const k = createHash('sha256').update(`${password}<trlk>`).digest('hex');
  const salt = webcrypto.getRandomValues(new Uint8Array(32));
  const iv = webcrypto.getRandomValues(new Uint8Array(16));
  const base = await webcrypto.subtle.importKey('raw', new TextEncoder().encode(k), 'PBKDF2', false, ['deriveKey']);
  const key = await webcrypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 10_000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
  const data = new Uint8Array(await webcrypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(tree))));
  const b64 = (u8) => Buffer.from(u8).toString('base64');
  return { data: b64(data), iv: b64(iv), salt: b64(salt) };
}

const storedAsChrome = (blob) => JSON.stringify(JSON.stringify(blob));
const snapshotOf = (blob) => parseKeyringValue(storedAsChrome(blob));

function tmpRoot(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lw-tronlink-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const tmpParent = path.join(root, 'tmp');
  fs.mkdirSync(tmpParent);
  return { root, tmpParent, userDataDir: path.join(root, 'User Data') };
}

async function makeProfile(userDataDir, profile, entries) {
  const dir = path.join(userDataDir, profile, 'Local Extension Settings', TRONLINK_EXTENSION_ID);
  fs.mkdirSync(dir, { recursive: true });
  const db = new ClassicLevel(dir, { keyEncoding: 'utf8', valueEncoding: 'utf8' });
  await db.open();
  for (const [k, v] of Object.entries(entries)) await db.put(k, v);
  await db.close();
  return dir;
}

const noChrome = () => 0;
const isEmptyDir = (dir) => fs.readdirSync(dir).length === 0;

// ---------------------------------------------------------------- algorithm and format

test('should decrypt a TronLink keyring compatibly with WebCrypto and the reference algorithm', async () => {
  const fromWeb = await webCryptoEncrypt(keyringTree(), PASSWORD);
  const plain = decryptKeyring(snapshotOf(fromWeb), pw());
  assert.equal(JSON.parse(plain.toString('utf8'))['wallet-uuid-1'].addressDetails[A58].privateKey, KEY_A);
  plain.fill(0);
  const fromNode = encryptKeyring(keyringTree());
  const refPlain = await reference.bpDecrypt(fromNode, reference.deriveK(PASSWORD));
  assert.equal(JSON.parse(refPlain)['wallet-uuid-1'].addressDetails[A58].privateKey, KEY_A);
});

test('should reject a wrong password or damaged ciphertext with one message and no plaintext', () => {
  const blob = encryptKeyring(keyringTree());
  const flip = (b64, i) => { const b = Buffer.from(b64, 'base64'); b[i] ^= 1; return b.toString('base64'); };
  const cases = [
    [blob, pw('wrong password')],
    [{ ...blob, data: flip(blob.data, 3) }, pw()],
    [{ ...blob, data: flip(blob.data, Buffer.from(blob.data, 'base64').length - 1) }, pw()],
    [{ ...blob, iv: flip(blob.iv, 0) }, pw()],
    [{ ...blob, salt: flip(blob.salt, 0) }, pw()],
  ];
  for (const [b, p] of cases) {
    assert.throws(() => decryptKeyring(snapshotOf(b), p), (e) => e.code === 'DECRYPT_FAILED' && e.message === TRONLINK_UNLOCK_FAILED_MESSAGE);
  }
  assert.throws(() => decryptKeyring(snapshotOf(blob), Buffer.alloc(0)), { code: 'PASSWORD_FORMAT' });
  assert.throws(() => decryptKeyring(snapshotOf(blob), Buffer.alloc(1025, 1)), { code: 'PASSWORD_FORMAT' });
});

test('should accept only {data, iv, salt} in canonical Base64 with a 16-byte iv and a 32-byte salt', () => {
  const blob = encryptKeyring(keyringTree());
  assert.equal(parseKeyringValue(JSON.stringify(blob)).encoding, 'object');
  const parsed = parseKeyringValue(storedAsChrome(blob));
  assert.equal(parsed.encoding, 'json-string');
  assert.equal(parsed.format, TRONLINK_KEYRING_FORMAT);
  assert.equal(parsed.iv.length, 16);
  assert.equal(parsed.salt.length, 32);
  assert.match(parsed.ciphertextSha256, /^[0-9a-f]{64}$/);

  const bad = [
    'not json',
    JSON.stringify(JSON.stringify(JSON.stringify(blob))),
    JSON.stringify([blob]),
    JSON.stringify({ ...blob, keyMetadata: { algorithm: 'PBKDF2', params: { iterations: 900000 } } }),
    JSON.stringify({ ...blob, version: 2 }),
    JSON.stringify({ data: blob.data, iv: blob.iv }),
    JSON.stringify({ ...blob, data: blob.data.slice(0, -1) }),
    JSON.stringify({ ...blob, data: `${blob.data}AB==` }),
    JSON.stringify({ ...blob, data: ` ${blob.data}` }),
    JSON.stringify({ ...blob, data: `-_${blob.data.slice(2)}` }),
    JSON.stringify({ ...blob, iv: randomBytes(12).toString('base64') }),
    JSON.stringify({ ...blob, salt: randomBytes(16).toString('base64') }),
    JSON.stringify({ ...blob, data: randomBytes(16).toString('base64') }),
    JSON.stringify({ ...blob, data: randomBytes(128 * 1024 + 1).toString('base64') }),
    `prefix ${JSON.stringify(blob)} suffix`,
    JSON.stringify(`garbage {"data":"${blob.data}","iv":"${blob.iv}","salt":"${blob.salt}"} trailing`),
  ];
  for (const text of bad) assert.throws(() => parseKeyringValue(text), { code: 'UNSUPPORTED_FORMAT' }, text.slice(0, 60));
});

test('should find exactly A and require its key to derive A', () => {
  const plainOf = (tree) => Buffer.from(JSON.stringify(tree), 'utf8');
  assert.equal(ownerKeyFromKeyring(plainOf(keyringTree()), { ownerHex41: A }), KEY_A);
  // Same key listed twice (two wallets) is fine; different keys for A are a conflict.
  const twice = { ...keyringTree(), w2: { addressDetails: { [A58]: { privateKey: KEY_A.toUpperCase() } } } };
  assert.equal(ownerKeyFromKeyring(plainOf(twice), { ownerHex41: A }), KEY_A);
  const conflict = { ...keyringTree(), w2: { addressDetails: { [A58]: { privateKey: KEY_C } } } };
  assert.throws(() => ownerKeyFromKeyring(plainOf(conflict), { ownerHex41: A }), { code: 'OWNER_CONFLICT' });
  assert.throws(() => ownerKeyFromKeyring(plainOf(keyringTree({ [B58]: KEY_B })), { ownerHex41: A }), { code: 'OWNER_NOT_FOUND' });
  assert.throws(() => ownerKeyFromKeyring(plainOf(keyringTree({ [A58]: KEY_B })), { ownerHex41: A }), { code: 'OWNER_KEY_MISMATCH' });
  assert.throws(() => ownerKeyFromKeyring(plainOf(keyringTree({ [A58]: `0x${KEY_A}` })), { ownerHex41: A }), { code: 'OWNER_KEY_INVALID' });
  assert.throws(() => ownerKeyFromKeyring(plainOf(keyringTree({ [A58]: '00'.repeat(32) })), { ownerHex41: A }), { code: 'OWNER_KEY_INVALID' });
  assert.throws(() => ownerKeyFromKeyring(plainOf(keyringTree({ [A58]: 'ff'.repeat(32) })), { ownerHex41: A }), { code: 'OWNER_KEY_INVALID' });
  assert.throws(() => ownerKeyFromKeyring(plainOf({ w: { addressDetails: [] } }), { ownerHex41: A }), { code: 'KEYRING_STRUCTURE' });
  assert.throws(() => ownerKeyFromKeyring(plainOf({ w: { addressDetails: { [A58]: 'x' } } }), { ownerHex41: A }), { code: 'KEYRING_STRUCTURE' });
  assert.throws(() => ownerKeyFromKeyring(plainOf([1]), { ownerHex41: A }), { code: 'KEYRING_STRUCTURE' });
  assert.throws(() => ownerKeyFromKeyring(Buffer.from('not json'), { ownerHex41: A }), { code: 'KEYRING_STRUCTURE' });

  const snap = snapshotOf(encryptKeyring(keyringTree()));
  assert.deepEqual(verifyTronlinkUnlock(snap, pw(), { ownerHex41: A }), { passwordDecrypt: 'PASS', targetAccount: 'MATCH', owner: A58 });
  assert.equal(unlockOwnerKey(snap, pw(), { ownerHex41: A }).privateKeyHex, KEY_A);
});

// ---------------------------------------------------------------- consistent copy of the live storage

test('should copy the storage whole into a restricted temp dir, read the current keyring and remove the copy', async (t) => {
  const { tmpParent, userDataDir } = tmpRoot(t);
  const dir = await makeProfile(userDataDir, 'Profile 29', {
    keyring: storedAsChrome(encryptKeyring(keyringTree({ [B58]: KEY_B }), 'old password')),
    account_info: JSON.stringify({ selected: A58 }),
  });
  // The wallet changes later: the current value (not an older blob still in the files) must be read.
  const db = new ClassicLevel(dir, { keyEncoding: 'utf8', valueEncoding: 'utf8' });
  await db.open();
  await db.put('keyring', storedAsChrome(encryptKeyring(keyringTree())));
  await db.close();

  const acl = fakeAcl();
  const snap = await loadTronlinkKeyringSnapshot({ userDataDir, profile: 'Profile 29', acl, countChrome: noChrome, tmpParent });
  assert.equal(snap.format, TRONLINK_KEYRING_FORMAT);
  assert.equal(snap.source.type, 'TRONLINK_KEYRING');
  assert.equal(snap.source.profile, 'Profile 29');
  assert.equal(snap.source.filesCopied, fs.readdirSync(dir).length);
  assert.deepEqual(verifyTronlinkUnlock(snap, pw(), { ownerHex41: A }), { passwordDecrypt: 'PASS', targetAccount: 'MATCH', owner: A58 });
  assert.throws(() => decryptKeyring(snap, pw('old password')), { code: 'DECRYPT_FAILED' });
  assert.ok(isEmptyDir(tmpParent), 'temp copy removed');
  const restricted = acl.calls.map((c) => path.basename(c.target));
  assert.ok(restricted[0].startsWith('lw-tronlink-'), 'temp dir restricted before any copy');
  for (const name of fs.readdirSync(dir)) assert.ok(restricted.includes(name), `${name} restricted`);
});

test('should refuse while Chrome runs, on any copy error, when the source changes, and on a bad profile, storage or database', async (t) => {
  const { tmpParent, userDataDir } = tmpRoot(t);
  const dir = await makeProfile(userDataDir, 'Profile 29', { keyring: storedAsChrome(encryptKeyring(keyringTree())) });
  const load = (extra = {}) => loadTronlinkKeyringSnapshot({ userDataDir, profile: 'Profile 29', acl: fakeAcl(), countChrome: noChrome, tmpParent, ...extra });

  await assert.rejects(load({ countChrome: () => 2 }), { code: 'CHROME_RUNNING' });
  assert.equal(countChromeProcesses({ run: () => '"chrome.exe","1","Console","1","10 K"\r\n"chrome.exe","2","Console","1","9 K"\r\n' }), 2);
  assert.equal(countChromeProcesses({ run: () => 'INFO: No tasks are running which match the specified criteria.\r\n' }), 0);
  assert.throws(() => countChromeProcesses({ run: () => { throw new Error('tasklist missing'); } }), { code: 'PROCESS_CHECK_FAILED' });

  let copies = 0;
  await assert.rejects(load({ copyFile: (s, d) => { copies += 1; if (copies === 2) throw Object.assign(new Error('busy'), { code: 'EBUSY' }); fs.copyFileSync(s, d); } }),
    (e) => e.code === 'COPY_FAILED' && /EBUSY/.test(e.message));
  assert.ok(isEmptyDir(tmpParent), 'temp removed after a copy error');

  const victim = fs.readdirSync(dir).find((n) => n.endsWith('.log')) ?? 'CURRENT';
  await assert.rejects(load({ copyFile: (s, d) => { fs.copyFileSync(s, d); fs.appendFileSync(path.join(dir, victim), 'x'); } }), { code: 'STORAGE_CHANGING' });
  assert.ok(isEmptyDir(tmpParent), 'temp removed after a change during copy');

  await assert.rejects(load({ profile: '..\\Profile 29' }), { code: 'PROFILE_NAME' });
  await assert.rejects(load({ profile: 'Profile 30' }), { code: 'STORAGE_MISSING' });
  assert.throws(() => tronlinkStorageDir({ userDataDir, profile: 'profile 29' }), { code: 'PROFILE_NAME' });

  const dir2 = await makeProfile(userDataDir, 'Profile 31', { account_info: '{}' });
  await assert.rejects(load({ profile: 'Profile 31' }), { code: 'KEYRING_MISSING' });
  fs.mkdirSync(path.join(dir2, 'sub'));
  await assert.rejects(load({ profile: 'Profile 31' }), { code: 'STORAGE_UNEXPECTED_ENTRY' });

  const dir3 = await makeProfile(userDataDir, 'Profile 32', { keyring: storedAsChrome(encryptKeyring(keyringTree())) });
  fs.writeFileSync(path.join(dir3, 'CURRENT'), 'MANIFEST-999999\n');
  await assert.rejects(load({ profile: 'Profile 32' }), { code: 'LEVELDB_OPEN_FAILED' });

  await makeProfile(userDataDir, 'Profile 33', { keyring: JSON.stringify({ ...encryptKeyring(keyringTree()), keyMetadata: {} }) });
  await assert.rejects(load({ profile: 'Profile 33' }), { code: 'UNSUPPORTED_FORMAT' });

  fs.mkdirSync(path.join(userDataDir, 'Profile 34'));
  fs.symlinkSync(path.join(userDataDir, 'Profile 29', 'Local Extension Settings'), path.join(userDataDir, 'Profile 34', 'Local Extension Settings'), 'junction');
  await assert.rejects(load({ profile: 'Profile 34' }), { code: 'STORAGE_REPARSE' });
  assert.ok(isEmptyDir(tmpParent), 'no temp copy left after any refusal');
});

// ---------------------------------------------------------------- one-time verify page

function request(session, { method = 'GET', path: p = '/verify', headers = {}, body = null } = {}) {
  const payload = body == null ? null : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body), 'utf8');
  return new Promise((resolve, reject) => {
    const req = http.request({
      host: '127.0.0.1', port: session.port, path: p, method,
      headers: { host: `localhost:${session.port}`, ...(payload ? { 'content-type': 'application/json', 'content-length': payload.length } : {}), ...headers },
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

async function verifyClient(t, { tree = keyringTree(), maxAttempts } = {}) {
  const logs = [];
  const session = await startTronlinkVerifyWeb({
    snapshot: snapshotOf(encryptKeyring(tree)), ownerHex41: A, profile: 'Profile 29', log: (l) => logs.push(l), ...(maxAttempts ? { maxAttempts } : {}),
  });
  t.after(() => session.close());
  const res = await request(session, { method: 'POST', path: '/verify/session', headers: { origin: session.origin }, body: { token: session.token } });
  assert.equal(res.status, 200, res.text);
  const cookie = String([res.headers['set-cookie']].flat()[0]).match(new RegExp(`${TRONLINK_VERIFY_COOKIE}=([^;]+)`))[1];
  const texts = [res.text];
  const post = async (p, body, headers = {}) => {
    const r = await request(session, {
      method: 'POST', path: p, body,
      headers: { origin: session.origin, cookie: `${TRONLINK_VERIFY_COOKIE}=${cookie}`, [TRONLINK_VERIFY_CSRF_HEADER]: res.json.csrfToken, ...headers },
    });
    texts.push(r.text);
    return r;
  };
  return { session, post, logs, texts };
}

const SECRETS = [PASSWORD, KEY_A, KEY_B, KEY_A.toUpperCase(), MNEMONIC, 'mnemonicPhase', 'addressDetails'];

test('should serve the verify page with script-src self and no inline script, local Host only', async (t) => {
  const { session } = await verifyClient(t);
  const page = await request(session);
  assert.equal(page.status, 200);
  assert.match(page.headers['content-security-policy'], /script-src 'self'/);
  assert.doesNotMatch(page.text, /<script(?![^>]*\bsrc=)/, 'no inline script');
  assert.match(page.text, /Chrome Profile 29/);
  assert.ok(page.text.includes(`${A58.slice(0, 7)}…${A58.slice(-4)}`), 'masked A shown');
  assert.equal((await request(session, { path: '/verify/assets/local-wallet-tronlink-verify-page.mjs' })).status, 200);
  assert.equal((await request(session, { path: '/verify/assets/local-wallet-tronlink-source.mjs' })).status, 404);
  assert.equal((await request(session, { headers: { host: 'evil.example' } })).status, 403);
});

test('should unlock with the right password, report only PASS / MATCH / A, and leak nothing', async (t) => {
  const { session, post, logs, texts } = await verifyClient(t);
  const wrong = await post('/verify/unlock', { password: 'wrong password' });
  assert.equal(wrong.status, 400);
  assert.equal(wrong.json.code, 'DECRYPT_FAILED');
  assert.equal(wrong.json.message, TRONLINK_UNLOCK_FAILED_MESSAGE);
  assert.equal(wrong.json.attemptsLeft, 4);
  assert.equal((await post('/verify/unlock', { password: PASSWORD, privateKey: KEY_A })).json.code, 'UNEXPECTED_FIELD');
  assert.equal((await post('/verify/unlock', { password: PASSWORD }, { [TRONLINK_VERIFY_CSRF_HEADER]: 'nope' })).status, 403);
  assert.equal((await post('/verify/unlock', { password: PASSWORD }, { origin: 'http://evil.example' })).status, 403);
  const reused = await request(session, { method: 'POST', path: '/verify/session', headers: { origin: session.origin }, body: { token: session.token } });
  assert.equal(reused.status, 403);
  assert.equal(reused.json.code, 'TOKEN_USED');
  assert.equal(reused.headers['set-cookie'], undefined);

  const ok = await post('/verify/unlock', { password: PASSWORD });
  assert.equal(ok.status, 200, ok.text);
  assert.deepEqual({ ...ok.json }, { ok: true, passwordDecrypt: 'PASS', targetAccount: 'MATCH', owner: A58 });
  assert.equal((await post('/verify/unlock', { password: 'anything' })).json.idempotent, true);
  assert.equal((await post('/verify/shutdown', {})).json.status, 'VERIFIED');
  assert.equal((await session.done).status, 'VERIFIED');
  for (const s of SECRETS) {
    for (const text of texts) assert.equal(text.includes(s), false, `response leaks ${s.slice(0, 8)}`);
    for (const line of logs) assert.equal(line.includes(s), false, `log leaks ${s.slice(0, 8)}`);
  }
  assert.deepEqual(logs, ['解锁尝试 1/5：失败［DECRYPT_FAILED］', '解锁尝试 2/5：密码解密通过，目标账户匹配']);
});

test('should stop when A is missing from the wallet, and after the last failed attempt', async (t) => {
  const missing = await verifyClient(t, { tree: keyringTree({ [B58]: KEY_B }) });
  const r = await missing.post('/verify/unlock', { password: PASSWORD });
  assert.equal(r.json.code, 'OWNER_NOT_FOUND');
  assert.equal(r.json.passwordDecrypt, 'PASS');
  assert.equal(r.json.targetAccount, 'MISMATCH');
  assert.equal((await missing.session.done).status, 'OWNER_NOT_FOUND');

  const limited = await verifyClient(t, { maxAttempts: 2 });
  assert.equal((await limited.post('/verify/unlock', { password: 'bad 1' })).json.attemptsLeft, 1);
  assert.equal((await limited.post('/verify/unlock', { password: 'bad 2' })).json.attemptsLeft, 0);
  assert.equal((await limited.session.done).status, 'TOO_MANY_ATTEMPTS');
});

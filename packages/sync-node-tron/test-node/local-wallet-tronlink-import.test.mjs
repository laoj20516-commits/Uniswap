import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createCipheriv, createHash, pbkdf2Sync, randomBytes } from 'node:crypto';
import {
  ENV_KEY_FILE, ENV_OWNER, readEnvText, resolveLocalWalletConfig,
} from '../scripts/local-wallet-config.mjs';
import { base58FromHex41, deriveOwnerHex41 } from '../scripts/local-wallet-keyfile.mjs';
import {
  TRONLINK_KEYRING_FILE_NAME,
  assessTronlinkImportGate,
  assessTronlinkReplaceGate,
  buildTronlinkSnapshotRecord,
  commitTronlinkImport,
  commitTronlinkReplace,
  inspectTronlinkAtStartup,
  parseTronlinkSnapshotText,
} from '../scripts/local-wallet-tronlink-import.mjs';
import { parseKeyringValue, verifyTronlinkUnlock } from '../scripts/local-wallet-tronlink-source.mjs';
import { TRONLINK_VERIFY_COOKIE, TRONLINK_VERIFY_CSRF_HEADER, startTronlinkVerifyWeb } from '../scripts/local-wallet-tronlink-verify-web.mjs';
import { fakeAcl } from './helpers/fake-acl.mjs';

const KEY_A = '11'.repeat(32);
const KEY_B = '22'.repeat(32);
const A = deriveOwnerHex41(KEY_A);
const A58 = base58FromHex41(A);
const B58 = base58FromHex41(deriveOwnerHex41(KEY_B));
const PASSWORD = 'synthetic-Pässwort-123';
const OTHER = 'TXX5AmtQzq8BAo9yny31hAWXmgoHK5CUyx';

function encryptKeyring(tree, password = PASSWORD, { iv = randomBytes(16), salt = randomBytes(32) } = {}) {
  const k = createHash('sha256').update(`${password}<trlk>`).digest('hex');
  const key = pbkdf2Sync(Buffer.from(k, 'utf8'), salt, 10_000, 32, 'sha256');
  const c = createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([c.update(JSON.stringify(tree), 'utf8'), c.final(), c.getAuthTag()]);
  return { data: data.toString('base64'), iv: iv.toString('base64'), salt: salt.toString('base64') };
}

const keyringTree = () => ({
  'wallet-uuid-1': {
    type: 'mnemonic',
    mnemonicPhase: 'synthetic mnemonic words for test only',
    addressDetails: {
      [A58]: { privateKey: KEY_A, accountIndex: 0, addressIndex: 0, coinType: 195 },
      [B58]: { privateKey: KEY_B, accountIndex: 1, addressIndex: 0, coinType: 195 },
    },
    remind: false,
  },
});

const snapshotOf = (blob) => ({
  ...parseKeyringValue(JSON.stringify(JSON.stringify(blob))),
  source: { type: 'TRONLINK_KEYRING', profile: 'Profile 29', extensionId: 'ibnejdfjmmkpcnlpebklmnkoeoihofec', filesCopied: 7 },
});

function tmpRoot(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lw-tronlink-import-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const keyDir = path.join(root, 'keys');
  const envFile = path.join(root, 'local-wallet.env');
  fs.mkdirSync(keyDir, { recursive: true });
  return { root, keyDir, envFile };
}

test('should round-trip a snapshot without password or plaintext and keep A binding', () => {
  const blob = snapshotOf(encryptKeyring(keyringTree()));
  const recordText = `${JSON.stringify(buildTronlinkSnapshotRecord({
    blob, ownerHex41: A, profile: 'Profile 29', importedAtMs: 1_700_000_000_000,
  }), null, 2)}\n`;
  assert.equal(recordText.includes(PASSWORD), false);
  assert.equal(recordText.includes(KEY_A), false);
  assert.equal(recordText.includes('mnemonic'), false);
  const snap = parseTronlinkSnapshotText(recordText);
  assert.equal(snap.owner.hex41, A);
  assert.equal(snap.source.profile, 'Profile 29');
  const unlocked = verifyTronlinkUnlock(snap, Buffer.from(PASSWORD, 'utf8'), { ownerHex41: A });
  assert.deepEqual(unlocked, { passwordDecrypt: 'PASS', targetAccount: 'MATCH', owner: A58 });
});

test('should commit ciphertext + OWNER under TRONLINK exclusively and stay inspectable as locked', (t) => {
  const { keyDir, envFile } = tmpRoot(t);
  const blob = snapshotOf(encryptKeyring(keyringTree()));
  const acl = fakeAcl();
  const written = commitTronlinkImport({
    blob, ownerHex41: A, profile: 'Profile 29', envFile, keyDir, acl, importedAtMs: 1_700_000_000_000,
  });
  assert.equal(written.locked, true);
  assert.equal(written.owner, A58);
  assert.ok(fs.existsSync(path.join(keyDir, TRONLINK_KEYRING_FILE_NAME)));
  const envText = fs.readFileSync(envFile, 'utf8');
  assert.equal(envText.includes(PASSWORD), false);
  assert.equal(envText.includes(KEY_A), false);
  const cfg = resolveLocalWalletConfig(envText);
  assert.equal(cfg.complete, true);
  assert.equal(cfg.keySource, 'TRONLINK');
  assert.equal(cfg.owner, A58);
  assert.equal(path.normalize(cfg.tronlinkKeyringFile), path.normalize(written.keyringFile));
  assert.equal(readEnvText(envText, ENV_KEY_FILE), null);

  const insp = inspectTronlinkAtStartup({ keyringFile: written.keyringFile, ownerHex41: A });
  assert.equal(insp.snapshotReadable, true);
  assert.equal(insp.bindingTrusted, true);
  assert.equal(insp.unlocked, false);
  assert.equal(insp.signerAvailable, false);

  assert.throws(
    () => commitTronlinkImport({
      blob, ownerHex41: A, profile: 'Profile 29', envFile, keyDir, acl, importedAtMs: 1_700_000_000_001,
    }),
    (e) => e.code === 'FILE_EXISTS',
  );
});

test('should replace the snapshot of the same A only through the explicit re-import, after the new password verifies', (t) => {
  const { keyDir, envFile } = tmpRoot(t);
  const acl = fakeAcl();
  const first = commitTronlinkImport({
    blob: snapshotOf(encryptKeyring(keyringTree())), ownerHex41: A, profile: 'Profile 29', envFile, keyDir, acl, importedAtMs: 1_700_000_000_000,
  });
  const envBefore = fs.readFileSync(envFile, 'utf8');

  // TronLink password changed: TronLink re-encrypted the same accounts under the new password.
  const NEW_PASSWORD = 'synthetic-new-Pässwort-456';
  const rotated = snapshotOf(encryptKeyring(keyringTree(), NEW_PASSWORD));
  assert.equal(verifyTronlinkUnlock(rotated, Buffer.from(NEW_PASSWORD, 'utf8'), { ownerHex41: A }).targetAccount, 'MATCH');
  assert.throws(
    () => commitTronlinkImport({ blob: rotated, ownerHex41: A, profile: 'Profile 29', envFile, keyDir, acl }),
    (e) => e.code === 'FILE_EXISTS',
    'a first import never overwrites',
  );

  const replaced = commitTronlinkReplace({ blob: rotated, ownerHex41: A, profile: 'Profile 29', envFile, keyDir, acl, importedAtMs: 1_700_000_100_000 });
  assert.equal(replaced.unchanged, false);
  assert.equal(replaced.previousCiphertextSha256, first.ciphertextSha256);
  assert.notEqual(replaced.ciphertextSha256, first.ciphertextSha256);
  assert.equal(fs.readFileSync(envFile, 'utf8'), envBefore, '.env (A, path) is untouched');
  assert.deepEqual(fs.readdirSync(keyDir), [TRONLINK_KEYRING_FILE_NAME], 'no staged copy left behind');

  const text = fs.readFileSync(replaced.keyringFile, 'utf8');
  assert.equal(text.includes(NEW_PASSWORD), false);
  assert.equal(text.includes(KEY_A), false);
  const snap = parseTronlinkSnapshotText(text);
  assert.equal(snap.ciphertextSha256, replaced.ciphertextSha256);
  assert.throws(() => verifyTronlinkUnlock(snap, Buffer.from(PASSWORD, 'utf8'), { ownerHex41: A }), (e) => e.code === 'DECRYPT_FAILED');
  assert.equal(verifyTronlinkUnlock(snap, Buffer.from(NEW_PASSWORD, 'utf8'), { ownerHex41: A }).targetAccount, 'MATCH');

  const again = commitTronlinkReplace({ blob: rotated, ownerHex41: A, profile: 'Profile 29', envFile, keyDir, acl });
  assert.equal(again.unchanged, true);
  assert.equal(fs.readFileSync(replaced.keyringFile, 'utf8'), text, 'identical ciphertext: no write');
});

test('should refuse a re-import that is a first import, another A, or another key source', (t) => {
  const { keyDir, envFile } = tmpRoot(t);
  const gate = (owner = A) => assessTronlinkReplaceGate({ envText: fs.existsSync(envFile) ? fs.readFileSync(envFile, 'utf8') : '', keyDir, ownerHex41: owner });
  assert.equal(gate().code, 'TRONLINK_NOT_CONFIGURED');

  commitTronlinkImport({
    blob: snapshotOf(encryptKeyring(keyringTree())), ownerHex41: A, profile: 'Profile 29', envFile, keyDir, acl: fakeAcl(),
  });
  assert.equal(gate().ok, true);
  assert.equal(gate(deriveOwnerHex41(KEY_B)).code, 'OWNER_CONFIG_MISMATCH');

  const snapshotFile = path.join(keyDir, TRONLINK_KEYRING_FILE_NAME);
  const foreign = `${JSON.stringify(buildTronlinkSnapshotRecord({
    blob: snapshotOf(encryptKeyring(keyringTree())), ownerHex41: deriveOwnerHex41(KEY_B), profile: 'Profile 29', importedAtMs: 1_700_000_000_000,
  }), null, 2)}\n`;
  fs.writeFileSync(snapshotFile, foreign);
  assert.equal(gate().code, 'TRONLINK_OWNER_MISMATCH');
  assert.throws(
    () => commitTronlinkReplace({ blob: snapshotOf(encryptKeyring(keyringTree())), ownerHex41: A, profile: 'Profile 29', envFile, keyDir, acl: fakeAcl() }),
    (e) => e.code === 'TRONLINK_OWNER_MISMATCH',
  );
  assert.equal(fs.readFileSync(snapshotFile, 'utf8'), foreign, 'a refused re-import leaves the snapshot untouched');

  fs.appendFileSync(envFile, `${ENV_KEY_FILE}="C:/elsewhere/key"\n`);
  assert.equal(gate().code, 'KEY_SOURCE_PRESENT');
});

test('should refuse import when another key source or a different OWNER is already configured', (t) => {
  const { keyDir, envFile } = tmpRoot(t);
  fs.writeFileSync(envFile, `${ENV_OWNER}=${A58}\n${ENV_KEY_FILE}="C:/elsewhere/key"\n`);
  const gate = assessTronlinkImportGate({ envText: fs.readFileSync(envFile, 'utf8'), keyDir, ownerHex41: A });
  assert.equal(gate.ok, false);
  assert.equal(gate.code, 'KEY_SOURCE_PRESENT');

  fs.writeFileSync(envFile, `${ENV_OWNER}=${OTHER}\n`);
  const mismatch = assessTronlinkImportGate({ envText: fs.readFileSync(envFile, 'utf8'), keyDir, ownerHex41: A });
  assert.equal(mismatch.ok, false);
  assert.equal(mismatch.code, 'OWNER_CONFIG_MISMATCH');
});

async function request(session, { method = 'GET', path: p = '/verify', body, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const payload = body == null ? null : Buffer.from(JSON.stringify(body), 'utf8');
    const req = http.request({
      hostname: '127.0.0.1', port: session.port, path: p, method,
      headers: {
        host: `localhost:${session.port}`,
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

test('should import only after confirm, and cancel after verify must leave no snapshot', async (t) => {
  const { keyDir, envFile } = tmpRoot(t);
  const blob = snapshotOf(encryptKeyring(keyringTree()));
  const acl = fakeAcl();
  const logs = [];
  const session = await startTronlinkVerifyWeb({
    snapshot: blob, ownerHex41: A, profile: 'Profile 29', log: (l) => logs.push(l),
    importCommit: () => commitTronlinkImport({ blob, ownerHex41: A, profile: 'Profile 29', envFile, keyDir, acl, importedAtMs: 1_700_000_000_000 }),
  });
  t.after(() => session.close());

  const boot = await request(session, { method: 'POST', path: '/verify/session', headers: { origin: session.origin }, body: { token: session.token } });
  assert.equal(boot.status, 200);
  assert.equal(boot.json.importEnabled, true);
  const cookie = String([boot.headers['set-cookie']].flat()[0]).match(new RegExp(`${TRONLINK_VERIFY_COOKIE}=([^;]+)`))[1];
  const post = (p, body) => request(session, {
    method: 'POST', path: p, body,
    headers: {
      origin: session.origin,
      cookie: `${TRONLINK_VERIFY_COOKIE}=${cookie}`,
      [TRONLINK_VERIFY_CSRF_HEADER]: boot.json.csrfToken,
    },
  });

  assert.equal((await post('/verify/import', {})).json.code, 'NOT_VERIFIED');
  const unlocked = await post('/verify/unlock', { password: PASSWORD });
  assert.equal(unlocked.status, 200);
  assert.equal(unlocked.json.canImport, true);
  assert.equal(fs.existsSync(path.join(keyDir, TRONLINK_KEYRING_FILE_NAME)), false);

  const cancelSession = await startTronlinkVerifyWeb({
    snapshot: blob, ownerHex41: A, profile: 'Profile 29',
    importCommit: () => commitTronlinkImport({ blob, ownerHex41: A, profile: 'Profile 29', envFile, keyDir, acl }),
  });
  t.after(() => cancelSession.close());
  const boot2 = await request(cancelSession, { method: 'POST', path: '/verify/session', headers: { origin: cancelSession.origin }, body: { token: cancelSession.token } });
  const cookie2 = String([boot2.headers['set-cookie']].flat()[0]).match(new RegExp(`${TRONLINK_VERIFY_COOKIE}=([^;]+)`))[1];
  const post2 = (p, body) => request(cancelSession, {
    method: 'POST', path: p, body,
    headers: { origin: cancelSession.origin, cookie: `${TRONLINK_VERIFY_COOKIE}=${cookie2}`, [TRONLINK_VERIFY_CSRF_HEADER]: boot2.json.csrfToken },
  });
  assert.equal((await post2('/verify/unlock', { password: PASSWORD })).json.canImport, true);
  assert.equal((await post2('/verify/cancel', {})).json.status, 'CANCELLED');
  assert.equal((await cancelSession.done).status, 'CANCELLED');
  assert.equal(fs.existsSync(path.join(keyDir, TRONLINK_KEYRING_FILE_NAME)), false);
  assert.equal(fs.existsSync(envFile), false);

  const imported = await post('/verify/import', {});
  assert.equal(imported.status, 200, imported.text);
  assert.equal(imported.json.locked, true);
  assert.equal(imported.json.owner, A58);
  assert.equal((await post('/verify/shutdown', {})).json.status, 'IMPORTED');
  assert.equal((await session.done).status, 'IMPORTED');
  assert.ok(fs.existsSync(path.join(keyDir, TRONLINK_KEYRING_FILE_NAME)));
  assert.equal(resolveLocalWalletConfig(fs.readFileSync(envFile, 'utf8')).keySource, 'TRONLINK');
  assert.ok(logs.some((l) => l.includes('已导入密文快照')));
  for (const line of logs) {
    assert.equal(line.includes(PASSWORD), false);
    assert.equal(line.includes(KEY_A), false);
  }
});

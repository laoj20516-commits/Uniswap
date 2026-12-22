import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createCipheriv, createHash, pbkdf2Sync, randomBytes } from 'node:crypto';
import { ENV_OWNER, ENV_TRONLINK_KEYRING_FILE, formatEnvPathValue } from '../scripts/local-wallet-config.mjs';
import { base58FromHex41, deriveOwnerHex41 } from '../scripts/local-wallet-keyfile.mjs';
import { createLocalWalletAuth } from '../scripts/local-wallet-auth.mjs';
import { openLocalWalletStore } from '../scripts/local-wallet-store.mjs';
import { claimProvenanceProblems } from '../scripts/local-wallet-provenance.mjs';
import { openSponsorStore } from '../scripts/resource-sponsor-store.mjs';
import { commitTronlinkImport } from '../scripts/local-wallet-tronlink-import.mjs';
import {
  TRONLINK_UNLOCK_FAILED_MESSAGE,
  createTronlinkUnlockRuntime,
} from '../scripts/local-wallet-tronlink-runtime.mjs';
import { parseKeyringValue } from '../scripts/local-wallet-tronlink-source.mjs';
import { fakeAcl } from './helpers/fake-acl.mjs';

const KEY_A = '11'.repeat(32);
const KEY_B = '22'.repeat(32);
const A = deriveOwnerHex41(KEY_A);
const A58 = base58FromHex41(A);
const B58 = base58FromHex41(deriveOwnerHex41(KEY_B));
const PASSWORD = 'synthetic-Pässwort-123';

function encryptKeyring(tree, password = PASSWORD) {
  const iv = randomBytes(16);
  const salt = randomBytes(32);
  const k = createHash('sha256').update(`${password}<trlk>`).digest('hex');
  const key = pbkdf2Sync(Buffer.from(k, 'utf8'), salt, 10_000, 32, 'sha256');
  const c = createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([c.update(JSON.stringify(tree), 'utf8'), c.final(), c.getAuthTag()]);
  return { data: data.toString('base64'), iv: iv.toString('base64'), salt: salt.toString('base64') };
}

const tree = () => ({
  w1: {
    type: 'mnemonic',
    mnemonicPhase: 'synthetic mnemonic words for test only',
    addressDetails: {
      [A58]: { privateKey: KEY_A, accountIndex: 0, addressIndex: 0, coinType: 195 },
      [B58]: { privateKey: KEY_B, accountIndex: 1, addressIndex: 0, coinType: 195 },
    },
    remind: false,
  },
});

function tmpCtx(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lw-tronlink-rt-'));
  let closer = () => {};
  t.after(() => {
    try { closer(); } catch { /* */ }
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 50 });
  });
  const keyDir = path.join(root, 'keys');
  const envFile = path.join(root, 'local-wallet.env');
  const dbFile = path.join(root, 'db.sqlite');
  fs.mkdirSync(keyDir, { recursive: true });
  const blob = {
    ...parseKeyringValue(JSON.stringify(JSON.stringify(encryptKeyring(tree())))),
    source: { type: 'TRONLINK_KEYRING', profile: 'Profile 29', extensionId: 'x', filesCopied: 1 },
  };
  const written = commitTronlinkImport({
    blob, ownerHex41: A, profile: 'Profile 29', envFile, keyDir, acl: fakeAcl(), importedAtMs: 1_700_000_000_000,
  });
  const sponsor = openSponsorStore({ file: dbFile });
  const store = openLocalWalletStore({ db: sponsor.db, tx: (w) => sponsor.tx(w) });
  const owner = { hex41: A, base58: A58 };
  const auth = createLocalWalletAuth({ store, owner, origin: 'http://localhost:8793', rpID: 'localhost' });
  const getAccount = async () => ({
    address: A,
    balance: 1,
    owner_permission: { permission_name: 'owner', threshold: 1, keys: [{ address: A, weight: 1 }] },
    active_permission: [{ type: 'Active', id: 2, permission_name: 'active', threshold: 1, keys: [{ address: A, weight: 1 }], operations: '7fff1fc0033e0000000000000000000000000000000000000000000000000000' }],
  });
  const logs = [];
  const runtimes = [];
  /** A fresh runtime on the same DB — what a restarted process gets. */
  const startRuntime = ({ unlockTtlMs = 50, ...extra } = {}) => {
    const rt = createTronlinkUnlockRuntime({
      keyringFile: written.keyringFile,
      owner,
      store,
      auth,
      getAccount,
      ...extra,
      toAddress: (raw) => {
        const hex41 = String(raw).replace(/^0x/i, '').toLowerCase();
        return { hex41, base58: base58FromHex41(hex41) };
      },
      unlockTtlMs,
      nowMs: () => Date.now(),
      log: (l) => logs.push(l),
    });
    runtimes.push(rt);
    return rt;
  };
  const runtime = startRuntime();
  closer = () => {
    for (const rt of runtimes) {
      try { rt.dispose(); } catch { /* */ }
    }
    try { sponsor.close(); } catch { /* */ }
  };
  return {
    runtime, startRuntime, logs, auth, store, db: sponsor.db, envText: fs.readFileSync(envFile, 'utf8'),
    keyringFile: written.keyringFile, ciphertextSha256: written.ciphertextSha256,
  };
}

test('should stay locked until the right password unlocks, and wipe signer on lock / TTL', async (t) => {
  const { runtime, logs } = tmpCtx(t);
  assert.equal(runtime.publicStatus().locked, true);
  assert.equal(runtime.getSigner(), null);

  await assert.rejects(() => runtime.unlock(Buffer.from('wrong', 'utf8')), (e) => e.code === 'DECRYPT_FAILED' && e.message === TRONLINK_UNLOCK_FAILED_MESSAGE);
  assert.equal(runtime.publicStatus().locked, true);
  assert.equal(runtime.getSigner(), null);

  const ok = await runtime.unlock(Buffer.from(PASSWORD, 'utf8'));
  assert.equal(ok.passwordDecrypt, 'PASS');
  assert.equal(ok.targetAccount, 'MATCH');
  assert.equal(ok.owner, A58);
  assert.equal(ok.locked, false);
  assert.ok(ok.session?.token);
  assert.ok(runtime.getSigner());
  assert.equal(runtime.getSigner().owner.base58, A58);

  runtime.lock({ reason: 'USER' });
  assert.equal(runtime.publicStatus().locked, true);
  assert.equal(runtime.getSigner(), null);

  const again = await runtime.unlock(Buffer.from(PASSWORD, 'utf8'));
  assert.equal(again.locked, false);
  await new Promise((r) => setTimeout(r, 80));
  assert.equal(runtime.getSigner(), null);
  assert.equal(runtime.publicStatus().locked, true);
  assert.ok(logs.some((l) => l.includes('DECRYPT_FAILED')));
  assert.ok(logs.some((l) => l.includes('解锁成功')));
  for (const line of logs) {
    assert.equal(line.includes(PASSWORD), false);
    assert.equal(line.includes(KEY_A), false);
  }
});

test('should cap the login session at the unlock deadline and revoke it when a restarted process starts locked', async (t) => {
  const { startRuntime, auth } = tmpCtx(t);
  const first = startRuntime({ unlockTtlMs: 10 * 60_000 });
  const before = Date.now();
  const { session, unlockExpiresAtMs } = await first.unlock(Buffer.from(PASSWORD, 'utf8'));
  assert.equal(session.expiresAtMs, unlockExpiresAtMs);
  assert.ok(session.expiresAtMs <= before + 10 * 60_000 + 1000, 'session must not outlive the unlock');
  assert.ok(auth.readSession(session.token), 'session works while unlocked');

  // Process killed without running lock(): its timer never fires. The next process must not accept the old session.
  const restarted = startRuntime({ unlockTtlMs: 10 * 60_000 });
  assert.equal(restarted.publicStatus().locked, true);
  assert.equal(restarted.getSigner(), null);
  assert.equal(auth.readSession(session.token), null);
});

const LONG = 10 * 60_000;

test('should disable the released signer and notify the host on every lock path', async (t) => {
  const { startRuntime } = tmpCtx(t);
  const reasons = [];
  const rt = startRuntime({ unlockTtlMs: LONG, onLock: (r) => reasons.push(r) });

  await rt.unlock(Buffer.from(PASSWORD, 'utf8'));
  const held = rt.getSigner();
  assert.equal(held.disabled, false);
  rt.lock({ reason: 'USER' });
  assert.deepEqual(reasons, ['USER']);
  assert.equal(held.disabled, true, 'a run that kept the old reference holds a dead signer');
  assert.equal(held.status().ready, false);
  await assert.rejects(() => held.signApprovedPlan('p', { operationId: 'o' }), /签名器已释放（USER）/);
  rt.lock({ reason: 'USER' });
  assert.deepEqual(reasons, ['USER'], 'locking twice notifies once');

  const ttl = startRuntime({ unlockTtlMs: 40, onLock: (r) => reasons.push(r) });
  await ttl.unlock(Buffer.from(PASSWORD, 'utf8'));
  const ttlSigner = ttl.getSigner();
  await new Promise((r) => setTimeout(r, 80));
  assert.deepEqual(reasons, ['USER', 'TTL'], 'the TTL timer reaches the host, not only the runtime');
  assert.equal(ttlSigner.disabled, true);
});

test('should report config changes without side effects inside signing, then lock on the next check', async (t) => {
  const { startRuntime } = tmpCtx(t);
  const reasons = [];
  let changed = [];
  const rt = startRuntime({ unlockTtlMs: LONG, onLock: (r) => reasons.push(r), configProbe: () => changed });
  await rt.unlock(Buffer.from(PASSWORD, 'utf8'));
  const held = rt.getSigner();
  assert.deepEqual(rt.signProblems(), []);

  changed = ['实例配置文件已修改'];
  assert.match(rt.signProblems().join(), /配置已变化.*实例配置文件已修改/);
  assert.equal(reasons.length, 0, 'signProblems never locks (it runs inside the claim transaction)');
  assert.equal(held.disabled, false);

  assert.match(rt.unlockProblems().join(), /配置已变化/);
  assert.deepEqual(reasons, ['CONFIG_CHANGED']);
  assert.equal(held.disabled, true);
  assert.equal(rt.getSigner(), null);

  await assert.rejects(() => rt.unlock(Buffer.from(PASSWORD, 'utf8')), (e) => e.code === 'CONFIG_CHANGED');
  assert.equal(rt.publicStatus().locked, true);
});

test('should lock by itself when the config changes while unlocked (periodic check)', async (t) => {
  const { startRuntime } = tmpCtx(t);
  const reasons = [];
  let changed = [];
  const rt = startRuntime({ unlockTtlMs: LONG, watchIntervalMs: 20, onLock: (r) => reasons.push(r), configProbe: () => changed });
  await rt.unlock(Buffer.from(PASSWORD, 'utf8'));
  changed = ['TronLink 密文快照已替换或修改'];
  await new Promise((r) => setTimeout(r, 80));
  assert.deepEqual(reasons, ['CONFIG_CHANGED']);
  assert.equal(rt.publicStatus().locked, true);
});

test('should refuse to unlock a snapshot other than the one trusted at startup', async (t) => {
  const { startRuntime, ciphertextSha256 } = tmpCtx(t);
  const pinned = startRuntime({ unlockTtlMs: LONG, expectedSourceVersion: ciphertextSha256 });
  const ok = await pinned.unlock(Buffer.from(PASSWORD, 'utf8'));
  assert.equal(ok.locked, false);
  pinned.lock();

  const other = startRuntime({ unlockTtlMs: LONG, expectedSourceVersion: 'f'.repeat(64) });
  await assert.rejects(() => other.unlock(Buffer.from(PASSWORD, 'utf8')), (e) => e.code === 'TRONLINK_SOURCE_CHANGED');
  assert.equal(other.getSigner(), null);
});

test('should disable a signer built during a failed unlock and stay locked without notifying', async (t) => {
  const { startRuntime } = tmpCtx(t);
  const reasons = [];
  const rt = startRuntime({ unlockTtlMs: LONG, onLock: (r) => reasons.push(r), getAccount: async () => ({}) });
  await assert.rejects(() => rt.unlock(Buffer.from(PASSWORD, 'utf8')), (e) => e.code === 'OWNER_INACTIVE');
  assert.equal(rt.publicStatus().locked, true);
  assert.equal(rt.getSigner(), null);
  assert.deepEqual(reasons, []);
});

test('should refuse to issue an unlock session without a future deadline', async (t) => {
  const { auth, store } = tmpCtx(t);
  const ensured = store.ensureTronlinkOwnerUser({ username: 'tronlink-owner', displayName: 'TronLink Owner', ownerHex41: A });
  assert.throws(() => auth.issueSession(ensured.user.userId), /有效期限/);
  assert.throws(() => auth.issueSession(ensured.user.userId, { notAfterMs: Date.now() - 1 }), /有效期限/);
});

const UNLOCK_EVENT_COLUMNS = [
  'unlock_id', 'run_id', 'instance_id', 'key_source', 'owner_hex41', 'config_version', 'source_version', 'user_id',
  'session_id', 'unlocked_at', 'expires_at_ms', 'locked_at', 'lock_reason', 'end_state', 'end_detected_at',
];
const auditRows = (db) => ['lw_service_runs', 'lw_unlock_events', 'lw_unlock_failures']
  .flatMap((table) => db.prepare(`SELECT * FROM ${table}`).all());

test('should record a successful unlock with its run, A, config and ciphertext version and nothing secret', async (t) => {
  const { startRuntime, store, db, auth, ciphertextSha256 } = tmpCtx(t);
  const rt = startRuntime({ unlockTtlMs: LONG, expectedSourceVersion: ciphertextSha256, instanceId: 'tronlink-a', configDigest: 'c'.repeat(64), broadcastEnabled: false });
  const run = store.getServiceRun(rt.runId);
  assert.equal(run.key_source, 'TRONLINK');
  assert.equal(run.owner_hex41, A);
  assert.equal(run.source_version, ciphertextSha256);
  assert.equal(run.instance_id, 'tronlink-a');
  assert.equal(Number(run.broadcast_enabled), 0);
  assert.equal(Number(run.config_version), store.currentConfigVersion());

  const out = await rt.unlock(Buffer.from(PASSWORD, 'utf8'));
  const p = rt.provenance();
  assert.equal(p.runId, rt.runId);
  assert.match(p.unlockId, /^[0-9a-f]{24}$/);
  assert.equal(Object.isFrozen(p), true);
  assert.deepEqual(rt.getSigner().provenance, {
    keySource: 'TRONLINK', runId: rt.runId, unlockId: p.unlockId, ownerHex41: A, configVersion: store.currentConfigVersion(), sourceVersion: ciphertextSha256,
  });
  const ev = store.getUnlockEvent(p.unlockId);
  assert.deepEqual(Object.keys(ev).sort(), [...UNLOCK_EVENT_COLUMNS].sort(), 'no password / key fingerprint column');
  assert.equal(ev.run_id, rt.runId);
  assert.equal(ev.instance_id, 'tronlink-a');
  assert.equal(ev.source_version, ciphertextSha256);
  const live = auth.readSession(out.session.token);
  assert.equal(ev.user_id, live.userId);
  assert.equal(ev.session_id, live.sessionId);
  assert.equal(Number(ev.expires_at_ms), out.unlockExpiresAtMs);
  assert.equal(ev.locked_at, null);

  const dump = JSON.stringify(auditRows(db));
  const passwordHash = createHash('sha256').update(PASSWORD).digest('hex');
  for (const secret of [PASSWORD, KEY_A, out.session.token, passwordHash]) assert.equal(dump.includes(secret), false);
});

test('should record a failed unlock only as a reason code, never as an unlock event', async (t) => {
  const { startRuntime, db } = tmpCtx(t);
  const rt = startRuntime({ unlockTtlMs: LONG });
  await assert.rejects(() => rt.unlock(Buffer.from('wrong-password', 'utf8')), (e) => e.code === 'DECRYPT_FAILED');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM lw_unlock_events').get().n, 0);
  const failures = db.prepare('SELECT * FROM lw_unlock_failures').all();
  assert.equal(failures.length, 1);
  assert.equal(failures[0].run_id, rt.runId);
  assert.equal(failures[0].reason_code, 'DECRYPT_FAILED');
  assert.equal(JSON.stringify(failures).includes('wrong-password'), false);
  assert.equal(rt.provenance(), null);
});

test('should stay locked with no usable signer and no live session when the unlock audit cannot be written', async (t) => {
  const { startRuntime, store, db } = tmpCtx(t);
  const reasons = [];
  const rt = startRuntime({ unlockTtlMs: LONG, onLock: (r) => reasons.push(r) });
  const real = store.recordUnlock;
  store.recordUnlock = () => { throw Error('disk full (test)'); };
  t.after(() => { store.recordUnlock = real; });
  await assert.rejects(() => rt.unlock(Buffer.from(PASSWORD, 'utf8')), (e) => e.code === 'AUDIT_WRITE_FAILED');
  assert.equal(rt.publicStatus().locked, true);
  assert.equal(rt.getSigner(), null);
  assert.equal(rt.provenance(), null);
  assert.deepEqual(reasons, []);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM lw_sessions WHERE revoked_at IS NULL').get().n, 0, 'the new session is revoked');
  assert.equal(db.prepare("SELECT reason_code FROM lw_unlock_failures").get().reason_code, 'AUDIT_WRITE_FAILED');
});

test('should close the unlock event on every lock path, and still disable the signer when that write fails', async (t) => {
  const { startRuntime, store, logs } = tmpCtx(t);
  const ended = [];
  for (const [reason, trigger] of [
    ['USER', (rt) => rt.lock({ reason: 'USER' })],
    ['LOGOUT', (rt) => rt.lock({ reason: 'LOGOUT' })],
    ['LEASE_LOST', (rt) => rt.lock({ reason: 'LEASE_LOST' })],
    ['DISPOSE', (rt) => rt.dispose()],
  ]) {
    const rt = startRuntime({ unlockTtlMs: LONG });
    await rt.unlock(Buffer.from(PASSWORD, 'utf8'));
    const { unlockId } = rt.provenance();
    trigger(rt);
    const ev = store.getUnlockEvent(unlockId);
    assert.equal(ev.lock_reason, reason);
    assert.equal(ev.end_state, 'LOCKED');
    assert.ok(ev.locked_at);
    ended.push(rt.runId);
    if (reason === 'DISPOSE') assert.equal(store.getServiceRun(rt.runId).end_state, 'STOPPED');
  }

  let changed = [];
  const cfg = startRuntime({ unlockTtlMs: LONG, configProbe: () => changed });
  await cfg.unlock(Buffer.from(PASSWORD, 'utf8'));
  const cfgUnlock = cfg.provenance().unlockId;
  changed = ['实例配置文件已修改'];
  cfg.unlockProblems();
  assert.equal(store.getUnlockEvent(cfgUnlock).lock_reason, 'CONFIG_CHANGED');

  const ttl = startRuntime({ unlockTtlMs: 40 });
  await ttl.unlock(Buffer.from(PASSWORD, 'utf8'));
  const ttlUnlock = ttl.provenance().unlockId;
  await new Promise((r) => setTimeout(r, 80));
  assert.equal(store.getUnlockEvent(ttlUnlock).lock_reason, 'TTL');

  const broken = startRuntime({ unlockTtlMs: LONG });
  await broken.unlock(Buffer.from(PASSWORD, 'utf8'));
  const held = broken.getSigner();
  const real = store.closeUnlock;
  store.closeUnlock = () => { throw Error('disk full (test)'); };
  try {
    broken.lock({ reason: 'USER' });
  } finally {
    store.closeUnlock = real;
  }
  assert.equal(held.disabled, true, 'disabled even though the audit write failed');
  assert.equal(broken.getSigner(), null);
  assert.ok(logs.some((l) => l.includes('锁定审计写入失败')));
});

test('should mark a killed process unlock as interrupted at the next start, stay locked and refuse its old context', async (t) => {
  const { startRuntime, store } = tmpCtx(t);
  const first = startRuntime({ unlockTtlMs: LONG });
  await first.unlock(Buffer.from(PASSWORD, 'utf8'));
  const old = first.provenance();

  // Killed: no lock(), no dispose(). The next process starts on the same database.
  const next = startRuntime({ unlockTtlMs: LONG });
  const nextRun = store.getServiceRun(next.runId);
  const ev = store.getUnlockEvent(old.unlockId);
  assert.equal(ev.end_state, 'PROCESS_INTERRUPTED');
  assert.equal(ev.end_detected_at, nextRun.started_at, 'detection time of this start, not an invented stop time');
  assert.equal(ev.locked_at, null);
  assert.equal(store.getServiceRun(first.runId).end_state, 'PROCESS_INTERRUPTED');
  assert.equal(next.publicStatus().locked, true);
  assert.equal(next.getSigner(), null);
  const problems = claimProvenanceProblems({
    provenance: old, unlock: ev, run: store.getServiceRun(first.runId),
    plan: { ownerHex41: A, configVersion: old.configVersion }, task: { ownerHex41: A },
    currentConfigVersion: store.currentConfigVersion(), nowMs: Date.now(),
  });
  assert.match(problems.join(), /服务进程记录已结束/);
  assert.match(problems.join(), /本次解锁已结束/);
});

test('should not write password or private key when unlocking', async (t) => {
  const { runtime, envText, keyringFile } = tmpCtx(t);
  await runtime.unlock(Buffer.from(PASSWORD, 'utf8'));
  const snap = fs.readFileSync(keyringFile, 'utf8');
  assert.equal(envText.includes(PASSWORD), false);
  assert.equal(snap.includes(PASSWORD), false);
  assert.equal(snap.includes(KEY_A), false);
  assert.match(envText, new RegExp(ENV_OWNER));
  assert.match(envText, new RegExp(ENV_TRONLINK_KEYRING_FILE));
  assert.ok(formatEnvPathValue(keyringFile));
});

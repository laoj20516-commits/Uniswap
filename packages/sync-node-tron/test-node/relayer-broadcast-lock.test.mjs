import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { RELAYER_LOCK_STALE_MS, acquireRelayerBroadcastLock, relayerLockDir } from '../scripts/relayer-broadcast-lock.mjs';

const R = 'TKvQtJNpvf7KbwH6nBqEbQ3i5foXvpKyLD';

const tmpDir = (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'r-lock-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};

test('should let only one live process broadcast with the same R', (t) => {
  const dir = tmpDir(t);
  const first = acquireRelayerBroadcastLock({ dir, relayerBase58: R, instance: null, port: 8792, pid: 101, isAlive: () => true });
  const saved = JSON.parse(fs.readFileSync(first.file, 'utf8'));
  assert.deepEqual({ pid: saved.pid, instance: saved.instance, port: saved.port }, { pid: 101, instance: null, port: 8792 });

  assert.throws(
    () => acquireRelayerBroadcastLock({ dir, relayerBase58: R, instance: 'wallet5', port: 8793, pid: 202, isAlive: () => true }),
    (e) => e.code === 'BROADCAST_LOCK_HELD' && e.holder.pid === 101 && /PID 101/.test(e.message),
  );
  assert.equal(JSON.parse(fs.readFileSync(first.file, 'utf8')).pid, 101, 'the holder is untouched');

  first.release();
  assert.equal(fs.existsSync(first.file), false);
  const second = acquireRelayerBroadcastLock({ dir, relayerBase58: R, instance: 'wallet5', port: 8793, pid: 202, isAlive: () => true });
  assert.equal(JSON.parse(fs.readFileSync(second.file, 'utf8')).pid, 202);
});

test('should take over a lock whose process is gone', (t) => {
  const dir = tmpDir(t);
  acquireRelayerBroadcastLock({ dir, relayerBase58: R, pid: 101, isAlive: () => true });
  const next = acquireRelayerBroadcastLock({ dir, relayerBase58: R, pid: 202, isAlive: (pid) => pid !== 101 });
  assert.equal(JSON.parse(fs.readFileSync(next.file, 'utf8')).pid, 202);
});

test('should take over a lock whose PID is alive again but whose heartbeat stopped (PID reuse)', (t) => {
  const dir = tmpDir(t);
  const first = acquireRelayerBroadcastLock({ dir, relayerBase58: R, pid: 101, isAlive: () => true });
  const beat = fs.statSync(first.file).mtimeMs;
  assert.throws(
    () => acquireRelayerBroadcastLock({ dir, relayerBase58: R, pid: 202, isAlive: () => true, nowMs: () => beat + RELAYER_LOCK_STALE_MS - 1_000 }),
    { code: 'BROADCAST_LOCK_HELD' },
  );
  const next = acquireRelayerBroadcastLock({ dir, relayerBase58: R, pid: 202, isAlive: () => true, nowMs: () => beat + RELAYER_LOCK_STALE_MS + 1_000 });
  assert.equal(JSON.parse(fs.readFileSync(next.file, 'utf8')).pid, 202);
});

test('should keep a live holder fresh through heartbeats and report a lost lock', (t) => {
  const dir = tmpDir(t);
  let now = Date.now();
  const first = acquireRelayerBroadcastLock({ dir, relayerBase58: R, pid: 101, isAlive: () => true, nowMs: () => now });
  now += RELAYER_LOCK_STALE_MS + 5_000;
  assert.equal(first.heartbeat(), true);
  assert.throws(
    () => acquireRelayerBroadcastLock({ dir, relayerBase58: R, pid: 202, isAlive: () => true, nowMs: () => now + 1_000 }),
    { code: 'BROADCAST_LOCK_HELD' },
  );

  fs.rmSync(first.file);
  assert.equal(first.heartbeat(), false, 'a deleted lock is not recreated by the heartbeat');
  acquireRelayerBroadcastLock({ dir, relayerBase58: R, pid: 202, isAlive: () => true });
  assert.equal(first.heartbeat(), false, "another holder's lock is not refreshed");
  assert.equal(JSON.parse(fs.readFileSync(first.file, 'utf8')).pid, 202);
});

test('should treat a fresh unreadable lock as held and take over an old one', (t) => {
  const dir = tmpDir(t);
  const file = path.join(dir, `${R}.lock`);
  fs.writeFileSync(file, '');
  const mtime = fs.statSync(file).mtimeMs;
  assert.throws(
    () => acquireRelayerBroadcastLock({ dir, relayerBase58: R, pid: 202, nowMs: () => mtime + 1_000 }),
    { code: 'BROADCAST_LOCK_HELD' },
  );
  const taken = acquireRelayerBroadcastLock({ dir, relayerBase58: R, pid: 202, nowMs: () => mtime + 60_000 });
  assert.equal(JSON.parse(fs.readFileSync(taken.file, 'utf8')).pid, 202);
});

test("should not remove another process's lock on release", (t) => {
  const dir = tmpDir(t);
  const stale = acquireRelayerBroadcastLock({ dir, relayerBase58: R, pid: 101 });
  fs.rmSync(stale.file);
  acquireRelayerBroadcastLock({ dir, relayerBase58: R, pid: 202 });
  stale.release();
  assert.equal(JSON.parse(fs.readFileSync(stale.file, 'utf8')).pid, 202);
});

test('should keep separate locks for different relayers and refuse a malformed address', (t) => {
  const dir = tmpDir(t);
  acquireRelayerBroadcastLock({ dir, relayerBase58: R, pid: 101, isAlive: () => true });
  const other = acquireRelayerBroadcastLock({ dir, relayerBase58: 'TXV32sBLxTsVAyAcsJrpdFdrFxGvonZiW9', pid: 202, isAlive: () => true });
  assert.ok(fs.existsSync(other.file));
  for (const bad of ['', '../x', 'T0000000000000000000000000000000000', null]) {
    assert.throws(() => acquireRelayerBroadcastLock({ dir, relayerBase58: bad, pid: 303 }), /base58/);
  }
});

test('should keep the lock directory outside the repository, next to the key directories', () => {
  const dir = relayerLockDir({ LOCALAPPDATA: 'C:\\Users\\x\\AppData\\Local' });
  assert.equal(dir, path.join('C:\\Users\\x\\AppData\\Local', 'SyncNodeTron', 'relayer-broadcast'));
});

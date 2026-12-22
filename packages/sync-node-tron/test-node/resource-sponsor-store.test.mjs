import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openSponsorStore } from '../scripts/resource-sponsor-store.mjs';

const PROVIDER = '41bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
const OWNER = '41aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const ACCOUNT = '41dddddddddddddddddddddddddddddddddddddddd';
const TOKEN = '41cccccccccccccccccccccccccccccccccccccccc';

function baseTask(requestId, extra = {}) {
  return {
    requestId,
    chainId: 3448148188,
    providerHex41: PROVIDER,
    ownerHex41: OWNER,
    ownerBase58: 'TOwner',
    accountHex41: ACCOUNT,
    tokenHex41: TOKEN,
    mode: 'grant',
    sponsored: true,
    bandwidthMode: 'STAKED_POOL_ONLY',
    ...extra,
  };
}

test('should return the same task for a repeated requestId and refuse a second open R→A slot', () => {
  const store = openSponsorStore({ file: ':memory:' });
  const a = store.createTask(baseTask('req-1'));
  assert.equal(a.created, true);
  const again = store.createTask(baseTask('req-1'));
  assert.equal(again.created, false);
  assert.equal(again.task.sponsorId, a.task.sponsorId);
  const conflict = store.createTask(baseTask('req-2'));
  assert.ok(conflict.conflict);
  assert.equal(conflict.conflict.sponsorId, a.task.sponsorId);
  store.close();
});

test('should reserve under the allocation lock and never double-deduct unconfirmed shares', () => {
  const store = openSponsorStore({ file: ':memory:' });
  const { task } = store.createTask(baseTask('req-lock'));
  assert.equal(store.tryAcquireLock('k|ENERGY', 'owner-a', 60_000), true);
  const first = store.reserve({
    lockKey: 'k|ENERGY', lockOwner: 'owner-a', sponsorId: task.sponsorId, providerHex41: PROVIDER, ownerHex41: OWNER,
    resource: 'ENERGY', phase: 'pre', sun: 100_000_000n, chainCapacitySun: 150_000_000n,
  });
  assert.equal(first.kind, 'RESERVED');
  assert.equal(store.unconfirmedReservedSun(PROVIDER, 'ENERGY'), 100_000_000n);
  const second = store.reserve({
    lockKey: 'k|ENERGY', lockOwner: 'owner-a', sponsorId: task.sponsorId, providerHex41: PROVIDER, ownerHex41: OWNER,
    resource: 'ENERGY', phase: 'pre2', sun: 60_000_000n, chainCapacitySun: 150_000_000n,
  });
  assert.equal(second.kind, 'INSUFFICIENT');
  assert.equal(second.availableSun, '50000000');
  assert.equal(store.reserve({
    lockKey: 'k|ENERGY', lockOwner: 'someone-else', sponsorId: task.sponsorId, providerHex41: PROVIDER, ownerHex41: OWNER,
    resource: 'ENERGY', phase: 'x', sun: 1_000_000n, chainCapacitySun: 150_000_000n,
  }).kind, 'LOCK_LOST');
  store.releaseLock('k|ENERGY', 'owner-a');
  store.close();
});

test('should serialise two store instances on one SQLite file with IMMEDIATE + lease lock', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sponsor-store-'));
  const file = path.join(dir, 's.sqlite');
  const a = openSponsorStore({ file });
  const b = openSponsorStore({ file });
  const { task } = a.createTask(baseTask('shared'));
  assert.equal(a.tryAcquireLock('shared|ENERGY', 'proc-a', 60_000), true);
  assert.equal(b.tryAcquireLock('shared|ENERGY', 'proc-b', 60_000), false);
  const reserved = a.reserve({
    lockKey: 'shared|ENERGY', lockOwner: 'proc-a', sponsorId: task.sponsorId, providerHex41: PROVIDER, ownerHex41: OWNER,
    resource: 'ENERGY', phase: 'a', sun: 80_000_000n, chainCapacitySun: 100_000_000n,
  });
  assert.equal(reserved.kind, 'RESERVED');
  // Process B sees the same unconfirmed deduction even though it cannot hold the lock.
  assert.equal(b.unconfirmedReservedSun(PROVIDER, 'ENERGY'), 80_000_000n);
  a.releaseLock('shared|ENERGY', 'proc-a');
  assert.equal(b.tryAcquireLock('shared|ENERGY', 'proc-b', 60_000), true);
  assert.equal(b.reserve({
    lockKey: 'shared|ENERGY', lockOwner: 'proc-b', sponsorId: task.sponsorId, providerHex41: PROVIDER, ownerHex41: OWNER,
    resource: 'ENERGY', phase: 'b', sun: 30_000_000n, chainCapacitySun: 100_000_000n,
  }).kind, 'INSUFFICIENT');
  b.releaseLock('shared|ENERGY', 'proc-b');
  a.close();
  b.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('should transition reservation with insertDelegateOperation atomically', () => {
  const store = openSponsorStore({ file: ':memory:' });
  const { task } = store.createTask(baseTask('req-del'));
  store.tryAcquireLock('k', 'o', 60_000);
  const { reservation } = store.reserve({
    lockKey: 'k', lockOwner: 'o', sponsorId: task.sponsorId, providerHex41: PROVIDER, ownerHex41: OWNER,
    resource: 'ENERGY', phase: 'p', sun: 10_000_000n, chainCapacitySun: 50_000_000n,
  });
  const op = store.insertDelegateOperation({
    sponsorId: task.sponsorId, reservationId: reservation.reservationId, kind: 'DELEGATE', resource: 'ENERGY',
    expected: { balanceSun: '10000000' }, signedTx: { txID: 'd1' }, txID: 'd1', broadcastState: 'BROADCASTING',
  });
  assert.equal(store.getReservation(reservation.reservationId).state, 'DELEGATING');
  assert.equal(op.broadcastState, 'BROADCASTING');
  assert.throws(() => store.insertDelegateOperation({
    sponsorId: task.sponsorId, reservationId: reservation.reservationId, kind: 'DELEGATE', resource: 'ENERGY',
    expected: {}, signedTx: {}, txID: 'd2', broadcastState: 'BROADCASTING',
  }), /not RESERVED/);
  store.close();
});

test('should settle a closed task only once', () => {
  const store = openSponsorStore({ file: ':memory:' });
  const { task } = store.createTask(baseTask('req-settle'));
  store.updateTask(task.sponsorId, { approvalState: 'SUCCESS', resourceState: 'RECLAIMED' });
  store.closeTaskIfDone(task.sponsorId);
  assert.equal(store.getTask(task.sponsorId).open, false);
  assert.equal(store.settleTask(task.sponsorId, { business: 'SUCCESS' }), true);
  assert.equal(store.settleTask(task.sponsorId, { business: 'again' }), false);
  assert.equal(store.getTask(task.sponsorId).settlement.business, 'SUCCESS');
  store.close();
});

test('should rebuild an old-schema DB once: rows and reservations kept, native modes and kinds accepted', async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sponsor-migrate-'));
  const file = path.join(dir, 'old.sqlite');
  const old = new DatabaseSync(file);
  old.exec(`
    CREATE TABLE sponsor_tasks (sponsor_id TEXT PRIMARY KEY, request_id TEXT NOT NULL UNIQUE, chain_id INTEGER NOT NULL,
      provider_hex41 TEXT NOT NULL, owner_hex41 TEXT NOT NULL, owner_base58 TEXT NOT NULL, account_hex41 TEXT NOT NULL,
      token_hex41 TEXT NOT NULL, mode TEXT NOT NULL CHECK (mode IN ('grant','revoke')), sponsored INTEGER NOT NULL,
      approval_state TEXT NOT NULL, resource_state TEXT NOT NULL, current_step TEXT, current_operation_id TEXT,
      resource_check TEXT, open_slot TEXT UNIQUE, error TEXT, settlement TEXT, settled_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE TABLE sponsor_reservations (reservation_id TEXT PRIMARY KEY, sponsor_id TEXT NOT NULL REFERENCES sponsor_tasks(sponsor_id),
      provider_hex41 TEXT NOT NULL, owner_hex41 TEXT NOT NULL, resource TEXT NOT NULL CHECK (resource IN ('ENERGY','BANDWIDTH')),
      phase TEXT NOT NULL, reserved_sun TEXT NOT NULL, delegated_sun TEXT NOT NULL DEFAULT '0', reclaimed_sun TEXT NOT NULL DEFAULT '0',
      state TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE TABLE sponsor_operations (operation_id TEXT PRIMARY KEY, sponsor_id TEXT, reservation_id TEXT,
      kind TEXT NOT NULL CHECK (kind IN ('FREEZE','DELEGATE','UNDELEGATE','APPROVE')), resource TEXT, expected TEXT NOT NULL,
      unsigned_tx TEXT, signed_tx TEXT, tx_id TEXT UNIQUE, expiration_ms INTEGER, broadcast_state TEXT NOT NULL,
      chain_state TEXT NOT NULL DEFAULT 'NONE', block_number INTEGER, receipt TEXT, fees TEXT, evidence TEXT, error TEXT,
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
    INSERT INTO sponsor_tasks VALUES ('t1','req-old',1,'${PROVIDER}','${OWNER}','TOwner','${ACCOUNT}','${TOKEN}','grant',1,'SUCCESS','RECLAIMED',
      NULL,NULL,NULL,NULL,NULL,NULL,NULL,'2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z');
    INSERT INTO sponsor_reservations VALUES ('r1','t1','${PROVIDER}','${OWNER}','ENERGY','pre','5','5','5','RECLAIMED','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z');
    INSERT INTO sponsor_operations (operation_id, sponsor_id, kind, expected, tx_id, broadcast_state, created_at, updated_at)
      VALUES ('o1','t1','APPROVE','{}','${'ab'.repeat(32)}','SUBMITTED','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z');
  `);
  old.close();

  const store = openSponsorStore({ file });
  assert.equal(store.getTask('t1').mode, 'grant');
  assert.equal(store.getTask('t1').bandwidthMode, 'FREE_OR_STAKED');
  assert.equal(store.listReservations('t1')[0].state, 'RECLAIMED');
  assert.equal(store.getOperation('o1').txID, 'ab'.repeat(32));
  const native = store.createTask(baseTask('req-native', { mode: 'NATIVE_USDT_TRANSFER', details: { recipientHex41: ACCOUNT, amount: '7' } }));
  assert.equal(native.created, true);
  assert.deepEqual(store.getTask(native.task.sponsorId).details, { recipientHex41: ACCOUNT, amount: '7' });
  for (const kind of ['ACTIVATE_ACCOUNT', 'FUND_TRX', 'PERMISSION_UPDATE', 'NATIVE_TRANSFER']) {
    store.insertOperation({ sponsorId: native.task.sponsorId, kind, expected: {}, broadcastState: 'PREPARED' });
  }
  assert.throws(() => store.insertOperation({ sponsorId: native.task.sponsorId, kind: 'BOGUS', expected: {}, broadcastState: 'PREPARED' }), /CHECK/);
  assert.throws(() => store.createTask(baseTask('req-bogus', { ownerHex41: ACCOUNT, mode: 'bogus' })), /CHECK/);
  assert.equal(store.listUnsentOwnerOperations().map((o) => o.kind).sort().join(), 'NATIVE_TRANSFER,PERMISSION_UPDATE');
  // FK still points at sponsor_tasks after the rebuild.
  assert.throws(() => store.db.prepare(`INSERT INTO sponsor_reservations (reservation_id, sponsor_id, provider_hex41, owner_hex41, resource, phase, reserved_sun, state, created_at, updated_at)
    VALUES ('r2','missing','p','o','ENERGY','x','1','RESERVED','t','t')`).run(), /FOREIGN KEY/);
  store.close();
  const reopened = openSponsorStore({ file });
  assert.equal(reopened.getTask('t1').requestId, 'req-old');
  reopened.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

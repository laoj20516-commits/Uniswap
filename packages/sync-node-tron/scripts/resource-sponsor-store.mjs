// Durable ledger for R → A resource sponsorship: tasks, per-resource reservations and every transaction
// (freeze / activate / fund / delegate / A's wallet-signed approve, permission update or transfer / undelegate). SQLite (node:sqlite) in WAL mode: writes go through
// BEGIN IMMEDIATE, so two processes on the same file serialise; every state change is a conditional UPDATE.
// BigInt amounts are stored as decimal strings. A task holds `open_slot = provider|owner` until it is closed,
// so the UNIQUE index allows at most one open task per R → A at a time.
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import {
  APPROVAL_FINAL,
  BANDWIDTH_MODES,
  OPERATION_KINDS,
  OWNER_OPERATION_KINDS,
  RESERVATION_UNCONFIRMED,
  TASK_MODES,
  normalizeBandwidthMode,
} from './resource-sponsor-core.mjs';

const sqlList = (values) => values.map((v) => `'${v}'`).join(',');

const tasksTable = (name) => `
CREATE TABLE IF NOT EXISTS ${name} (
  sponsor_id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL UNIQUE,
  chain_id INTEGER NOT NULL,
  provider_hex41 TEXT NOT NULL,
  owner_hex41 TEXT NOT NULL,
  owner_base58 TEXT NOT NULL,
  account_hex41 TEXT NOT NULL,
  token_hex41 TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN (${sqlList(TASK_MODES)})),
  sponsored INTEGER NOT NULL,
  approval_state TEXT NOT NULL,
  resource_state TEXT NOT NULL,
  current_step TEXT,
  current_operation_id TEXT,
  resource_check TEXT,
  open_slot TEXT UNIQUE,
  error TEXT,
  settlement TEXT,
  settled_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  bandwidth_mode TEXT,
  details TEXT
);`;

const operationsTable = (name) => `
CREATE TABLE IF NOT EXISTS ${name} (
  operation_id TEXT PRIMARY KEY,
  sponsor_id TEXT,
  reservation_id TEXT,
  kind TEXT NOT NULL CHECK (kind IN (${sqlList(OPERATION_KINDS)})),
  resource TEXT,
  expected TEXT NOT NULL,
  unsigned_tx TEXT,
  signed_tx TEXT,
  tx_id TEXT UNIQUE,
  expiration_ms INTEGER,
  broadcast_state TEXT NOT NULL,
  chain_state TEXT NOT NULL DEFAULT 'NONE',
  block_number INTEGER,
  receipt TEXT,
  fees TEXT,
  evidence TEXT,
  error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  resource_before TEXT,
  resource_after TEXT
);`;

const SCHEMA = `
${tasksTable('sponsor_tasks')}
CREATE TABLE IF NOT EXISTS sponsor_reservations (
  reservation_id TEXT PRIMARY KEY,
  sponsor_id TEXT NOT NULL REFERENCES sponsor_tasks(sponsor_id),
  provider_hex41 TEXT NOT NULL,
  owner_hex41 TEXT NOT NULL,
  resource TEXT NOT NULL CHECK (resource IN ('ENERGY','BANDWIDTH')),
  phase TEXT NOT NULL,
  reserved_sun TEXT NOT NULL,
  delegated_sun TEXT NOT NULL DEFAULT '0',
  reclaimed_sun TEXT NOT NULL DEFAULT '0',
  state TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS sponsor_reservations_provider ON sponsor_reservations (provider_hex41, resource, state);
${operationsTable('sponsor_operations')}
CREATE INDEX IF NOT EXISTS sponsor_operations_sponsor ON sponsor_operations (sponsor_id);
CREATE TABLE IF NOT EXISTS sponsor_locks (
  lock_key TEXT PRIMARY KEY,
  owner TEXT,
  until_ms INTEGER NOT NULL DEFAULT 0
);
`;

const json = (v) => (v == null ? null : JSON.stringify(v, (_k, x) => (typeof x === 'bigint' ? x.toString() : x)));
const parse = (s) => (s == null ? null : JSON.parse(s));
const newId = () => randomBytes(12).toString('hex');
const iso = (ms) => new Date(ms).toISOString();

function taskRow(r) {
  if (!r) return null;
  return {
    sponsorId: r.sponsor_id,
    requestId: r.request_id,
    chainId: Number(r.chain_id),
    providerHex41: r.provider_hex41,
    ownerHex41: r.owner_hex41,
    ownerBase58: r.owner_base58,
    accountHex41: r.account_hex41,
    tokenHex41: r.token_hex41,
    mode: r.mode,
    sponsored: Number(r.sponsored) === 1,
    approvalState: r.approval_state,
    resourceState: r.resource_state,
    currentStep: r.current_step,
    currentOperationId: r.current_operation_id,
    resourceCheck: parse(r.resource_check),
    // Rows from before the column existed were sponsored under the free-or-staked rule.
    bandwidthMode: r.bandwidth_mode ?? (Number(r.sponsored) === 1 ? BANDWIDTH_MODES.FREE_OR_STAKED : null),
    details: parse(r.details),
    open: r.open_slot != null,
    error: r.error,
    settlement: parse(r.settlement),
    settledAt: r.settled_at,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function reservationRow(r) {
  if (!r) return null;
  return {
    reservationId: r.reservation_id,
    sponsorId: r.sponsor_id,
    providerHex41: r.provider_hex41,
    ownerHex41: r.owner_hex41,
    resource: r.resource,
    phase: r.phase,
    reservedSun: r.reserved_sun,
    delegatedSun: r.delegated_sun,
    reclaimedSun: r.reclaimed_sun,
    state: r.state,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function operationRow(r) {
  if (!r) return null;
  return {
    operationId: r.operation_id,
    sponsorId: r.sponsor_id,
    reservationId: r.reservation_id,
    kind: r.kind,
    resource: r.resource,
    expected: parse(r.expected),
    unsignedTx: parse(r.unsigned_tx),
    signedTx: parse(r.signed_tx),
    txID: r.tx_id,
    expirationMs: r.expiration_ms == null ? null : Number(r.expiration_ms),
    broadcastState: r.broadcast_state,
    chainState: r.chain_state,
    blockNumber: r.block_number == null ? null : Number(r.block_number),
    receipt: parse(r.receipt),
    fees: parse(r.fees),
    evidence: parse(r.evidence),
    error: r.error,
    resourceBefore: parse(r.resource_before),
    resourceAfter: parse(r.resource_after),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

const TASK_COLUMNS = {
  approvalState: 'approval_state',
  resourceState: 'resource_state',
  currentStep: 'current_step',
  currentOperationId: 'current_operation_id',
  resourceCheck: 'resource_check',
  details: 'details',
  error: 'error',
};
const OP_COLUMNS = {
  signedTx: 'signed_tx',
  txID: 'tx_id',
  expirationMs: 'expiration_ms',
  broadcastState: 'broadcast_state',
  chainState: 'chain_state',
  blockNumber: 'block_number',
  receipt: 'receipt',
  fees: 'fees',
  evidence: 'evidence',
  error: 'error',
  resourceBefore: 'resource_before',
  resourceAfter: 'resource_after',
};
const JSON_COLUMNS = new Set(['resource_check', 'details', 'signed_tx', 'receipt', 'fees', 'evidence', 'resource_before', 'resource_after']);

function setClause(columns, patch) {
  const sets = [];
  const values = [];
  for (const [key, col] of Object.entries(columns)) {
    if (!(key in patch)) continue;
    sets.push(`${col} = ?`);
    values.push(JSON_COLUMNS.has(col) ? json(patch[key]) : patch[key] ?? null);
  }
  return { sets, values };
}

const inList = (n) => Array(n).fill('?').join(',');

/** Columns appended after the first release; added in place (at the end, so `SELECT *` copies stay aligned). */
const ADDED_COLUMNS = [
  ['sponsor_tasks', 'bandwidth_mode', 'TEXT'],
  ['sponsor_tasks', 'details', 'TEXT'],
  ['sponsor_operations', 'resource_before', 'TEXT'],
  ['sponsor_operations', 'resource_after', 'TEXT'],
];

function addMissingColumns(db) {
  for (const [table, column, type] of ADDED_COLUMNS) {
    const has = db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === column);
    if (!has) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
  }
}

/**
 * Older DBs carry a CHECK list without the newer modes / kinds. SQLite cannot alter a CHECK, so such a table is
 * rebuilt once (new table, copy by column name, drop, rename). Foreign keys are off meanwhile so reservations keep
 * pointing at `sponsor_tasks`; indexes are recreated by the SCHEMA run that follows.
 */
function rebuildStaleChecks(db) {
  const stale = [
    ['sponsor_tasks', tasksTable, TASK_MODES],
    ['sponsor_operations', operationsTable, OPERATION_KINDS],
  ].filter(([table, , values]) => {
    const sql = db.prepare(`SELECT sql FROM sqlite_master WHERE type='table' AND name=?`).get(table)?.sql ?? '';
    return values.some((v) => !sql.includes(`'${v}'`));
  });
  if (!stale.length) return;
  db.exec('PRAGMA foreign_keys = OFF;');
  db.exec('BEGIN IMMEDIATE');
  try {
    for (const [table, ddl] of stale) {
      const columns = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name).join(', ');
      db.exec(`DROP TABLE IF EXISTS ${table}_rebuild`);
      db.exec(ddl(`${table}_rebuild`));
      db.exec(`INSERT INTO ${table}_rebuild (${columns}) SELECT ${columns} FROM ${table}`);
      db.exec(`DROP TABLE ${table}`);
      db.exec(`ALTER TABLE ${table}_rebuild RENAME TO ${table}`);
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  } finally {
    db.exec('PRAGMA foreign_keys = ON;');
  }
}

/**
 * @param {{ file: string, nowMs?: () => number }} opts  file ':memory:' for tests
 */
export function openSponsorStore({ file, nowMs = () => Date.now() }) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA busy_timeout = 10000;');
  if (file !== ':memory:') db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA);
  addMissingColumns(db);
  rebuildStaleChecks(db);
  db.exec(SCHEMA);

  const now = () => iso(nowMs());

  function tx(work) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const out = work();
      db.exec('COMMIT');
      return out;
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  }

  // ---------------------------------------------------------------- tasks

  function getTask(sponsorId) {
    return taskRow(db.prepare('SELECT * FROM sponsor_tasks WHERE sponsor_id = ?').get(sponsorId));
  }

  function getTaskByRequest(requestId) {
    return taskRow(db.prepare('SELECT * FROM sponsor_tasks WHERE request_id = ?').get(requestId));
  }

  /**
   * Same requestId → the original task. Otherwise a new task, unless R → A already has an open task
   * (returned as `conflict`; tasks for one R → A run one at a time).
   */
  function createTask(t) {
    // Unsponsored tasks may still carry a mode (A = R checks its own pools under it); sponsored ones must.
    const bandwidthMode = t.bandwidthMode == null ? null : normalizeBandwidthMode(t.bandwidthMode);
    if ((t.bandwidthMode != null || t.sponsored) && !bandwidthMode) throw Error(`sponsored task needs a bandwidthMode (${Object.values(BANDWIDTH_MODES).join(' | ')})`);
    return tx(() => {
      const existing = db.prepare('SELECT * FROM sponsor_tasks WHERE request_id = ?').get(t.requestId);
      if (existing) return { task: taskRow(existing), created: false };
      const slot = `${t.providerHex41}|${t.ownerHex41}`;
      const busy = db.prepare('SELECT * FROM sponsor_tasks WHERE open_slot = ?').get(slot);
      if (busy) return { conflict: taskRow(busy) };
      const sponsorId = newId();
      const at = now();
      db.prepare(`INSERT INTO sponsor_tasks (sponsor_id, request_id, chain_id, provider_hex41, owner_hex41, owner_base58,
        account_hex41, token_hex41, mode, sponsored, approval_state, resource_state, open_slot, created_at, updated_at, bandwidth_mode, details)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        sponsorId, t.requestId, t.chainId, t.providerHex41, t.ownerHex41, t.ownerBase58, t.accountHex41, t.tokenHex41,
        t.mode, t.sponsored ? 1 : 0, 'PREPARING', t.sponsored ? 'CHECKING' : 'NONE', slot, at, at, bandwidthMode, json(t.details ?? null),
      );
      return { task: getTask(sponsorId), created: true };
    });
  }

  /** Conditional update: only when the current approval state is in `fromApproval` (if given). */
  function updateTask(sponsorId, patch, { fromApproval = null } = {}) {
    const { sets, values } = setClause(TASK_COLUMNS, patch);
    if (!sets.length) return false;
    let sql = `UPDATE sponsor_tasks SET ${sets.join(', ')}, updated_at = ? WHERE sponsor_id = ?`;
    const args = [...values, now(), sponsorId];
    if (fromApproval) {
      sql += ` AND approval_state IN (${inList(fromApproval.length)})`;
      args.push(...fromApproval);
    }
    return Number(db.prepare(sql).run(...args).changes) === 1;
  }

  /** Frees the R → A slot once approval is final and nothing is delegated any more. */
  function closeTaskIfDone(sponsorId) {
    const r = db.prepare(`UPDATE sponsor_tasks SET open_slot = NULL, updated_at = ?
      WHERE sponsor_id = ? AND open_slot IS NOT NULL
        AND approval_state IN (${inList(APPROVAL_FINAL.length)}) AND resource_state IN ('RECLAIMED','NONE')`)
      .run(now(), sponsorId, ...APPROVAL_FINAL);
    return Number(r.changes) === 1;
  }

  function listOpenTasks() {
    return db.prepare('SELECT * FROM sponsor_tasks WHERE open_slot IS NOT NULL ORDER BY created_at').all().map(taskRow);
  }

  function listUnsettledClosedTasks() {
    return db.prepare(`SELECT * FROM sponsor_tasks WHERE open_slot IS NULL AND settled_at IS NULL
      AND approval_state IN (${inList(APPROVAL_FINAL.length)}) ORDER BY created_at`).all(...APPROVAL_FINAL).map(taskRow);
  }

  /** Settles once: a second call (or a concurrent recovery run) finds settled_at already set. */
  function settleTask(sponsorId, settlement) {
    const r = db.prepare('UPDATE sponsor_tasks SET settlement = ?, settled_at = ?, updated_at = ? WHERE sponsor_id = ? AND settled_at IS NULL')
      .run(json(settlement), now(), now(), sponsorId);
    return Number(r.changes) === 1;
  }

  // ---------------------------------------------------------------- allocation lock (cross-process lease)

  function tryAcquireLock(key, owner, leaseMs) {
    const t = nowMs();
    return tx(() => {
      db.prepare('INSERT OR IGNORE INTO sponsor_locks (lock_key, owner, until_ms) VALUES (?, NULL, 0)').run(key);
      const r = db.prepare('UPDATE sponsor_locks SET owner = ?, until_ms = ? WHERE lock_key = ? AND (owner IS NULL OR until_ms < ? OR owner = ?)')
        .run(owner, t + leaseMs, key, t, owner);
      return Number(r.changes) === 1;
    });
  }

  function holdsLock(key, owner) {
    const r = db.prepare('SELECT owner, until_ms FROM sponsor_locks WHERE lock_key = ?').get(key);
    return !!r && r.owner === owner && Number(r.until_ms) >= nowMs();
  }

  function releaseLock(key, owner) {
    db.prepare('UPDATE sponsor_locks SET owner = NULL, until_ms = 0 WHERE lock_key = ? AND owner = ?').run(key, owner);
  }

  // ---------------------------------------------------------------- reservations

  /** Shares reserved for R's `resource` that are not confirmed on chain yet (RESERVED / DELEGATING). */
  function unconfirmedReservedSun(providerHex41, resource) {
    const rows = db.prepare(`SELECT reserved_sun FROM sponsor_reservations
      WHERE provider_hex41 = ? AND resource = ? AND state IN (${inList(RESERVATION_UNCONFIRMED.length)})`)
      .all(providerHex41, resource, ...RESERVATION_UNCONFIRMED);
    return rows.reduce((s, r) => s + BigInt(r.reserved_sun), 0n);
  }

  /**
   * Inserts a reservation only while `lockOwner` still holds the allocation lock and
   * `sun <= chainCapacitySun − unconfirmed` (unconfirmed re-read inside the same write transaction).
   */
  function reserve({ lockKey, lockOwner, sponsorId, providerHex41, ownerHex41, resource, phase, sun, chainCapacitySun }) {
    return tx(() => {
      if (!holdsLock(lockKey, lockOwner)) return { kind: 'LOCK_LOST' };
      const unconfirmed = unconfirmedReservedSun(providerHex41, resource);
      const available = BigInt(chainCapacitySun) - unconfirmed;
      if (BigInt(sun) > available) return { kind: 'INSUFFICIENT', availableSun: (available > 0n ? available : 0n).toString(), unconfirmedSun: unconfirmed.toString() };
      const reservationId = newId();
      const at = now();
      db.prepare(`INSERT INTO sponsor_reservations (reservation_id, sponsor_id, provider_hex41, owner_hex41, resource, phase,
        reserved_sun, state, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)`)
        .run(reservationId, sponsorId, providerHex41, ownerHex41, resource, phase, BigInt(sun).toString(), 'RESERVED', at, at);
      return { kind: 'RESERVED', reservation: getReservation(reservationId) };
    });
  }

  function getReservation(id) {
    return reservationRow(db.prepare('SELECT * FROM sponsor_reservations WHERE reservation_id = ?').get(id));
  }

  function listReservations(sponsorId) {
    return db.prepare('SELECT * FROM sponsor_reservations WHERE sponsor_id = ? ORDER BY created_at').all(sponsorId).map(reservationRow);
  }

  function transitionReservation(id, from, to, patch = {}) {
    const sets = ['state = ?', 'updated_at = ?'];
    const args = [to, now()];
    if (patch.delegatedSun != null) { sets.push('delegated_sun = ?'); args.push(BigInt(patch.delegatedSun).toString()); }
    if (patch.reclaimedSun != null) { sets.push('reclaimed_sun = ?'); args.push(BigInt(patch.reclaimedSun).toString()); }
    const r = db.prepare(`UPDATE sponsor_reservations SET ${sets.join(', ')} WHERE reservation_id = ? AND state IN (${inList(from.length)})`)
      .run(...args, id, ...from);
    return Number(r.changes) === 1;
  }

  // ---------------------------------------------------------------- operations

  /** Records an operation before anything is sent; for R's transactions the signed tx and txID are already here. */
  function insertOperation(op) {
    const operationId = op.operationId ?? newId();
    const at = now();
    db.prepare(`INSERT INTO sponsor_operations (operation_id, sponsor_id, reservation_id, kind, resource, expected, unsigned_tx,
      signed_tx, tx_id, expiration_ms, broadcast_state, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(operationId, op.sponsorId ?? null, op.reservationId ?? null, op.kind, op.resource ?? null, json(op.expected ?? {}),
        json(op.unsignedTx), json(op.signedTx), op.txID ?? null, op.expirationMs ?? null, op.broadcastState, at, at);
    return getOperation(operationId);
  }

  /** Delegate path: reservation RESERVED → DELEGATING and the signed delegate tx, in one transaction. */
  function insertDelegateOperation(op) {
    return tx(() => {
      if (!transitionReservation(op.reservationId, ['RESERVED'], 'DELEGATING')) throw Error('reservation is not RESERVED');
      return insertOperation(op);
    });
  }

  /** Reclaim path: the listed DELEGATED reservations → RECLAIMING with the signed undelegate tx, atomically. */
  function insertUndelegateOperation(op, reservationIds) {
    return tx(() => {
      for (const id of reservationIds) {
        if (!transitionReservation(id, ['DELEGATED'], 'RECLAIMING')) throw Error(`reservation ${id} is not DELEGATED`);
      }
      return insertOperation(op);
    });
  }

  function getOperation(id) {
    return operationRow(db.prepare('SELECT * FROM sponsor_operations WHERE operation_id = ?').get(id));
  }

  function listOperations(sponsorId) {
    return db.prepare('SELECT * FROM sponsor_operations WHERE sponsor_id = ? ORDER BY created_at, rowid').all(sponsorId).map(operationRow);
  }

  function listOperationsByKind(kind) {
    return db.prepare('SELECT * FROM sponsor_operations WHERE kind = ? ORDER BY created_at, rowid').all(kind).map(operationRow);
  }

  /** Sent (or possibly sent) transactions whose chain outcome is not known yet. */
  function listUnresolvedOperations() {
    return db.prepare(`SELECT * FROM sponsor_operations WHERE broadcast_state IN ('BROADCASTING','SUBMITTED','UNKNOWN')
      AND chain_state NOT IN ('SUCCESS','FAILED') ORDER BY created_at`).all().map(operationRow);
  }

  /** A-wallet transactions not broadcast yet (unsigned PREPARED, or SIGNED waiting for resources). */
  function listUnsentOwnerOperations() {
    return db.prepare(`SELECT * FROM sponsor_operations WHERE kind IN (${inList(OWNER_OPERATION_KINDS.length)})
      AND broadcast_state IN ('PREPARED','SIGNED') ORDER BY created_at`).all(...OWNER_OPERATION_KINDS).map(operationRow);
  }

  function updateOperation(id, patch, { fromBroadcast = null, fromChain = null } = {}) {
    const { sets, values } = setClause(OP_COLUMNS, patch);
    if (!sets.length) return false;
    let sql = `UPDATE sponsor_operations SET ${sets.join(', ')}, updated_at = ? WHERE operation_id = ?`;
    const args = [...values, now(), id];
    if (fromBroadcast) {
      sql += ` AND broadcast_state IN (${inList(fromBroadcast.length)})`;
      args.push(...fromBroadcast);
    }
    if (fromChain) {
      sql += ` AND chain_state IN (${inList(fromChain.length)})`;
      args.push(...fromChain);
    }
    return Number(db.prepare(sql).run(...args).changes) === 1;
  }

  return {
    db,
    tx,
    close: () => db.close(),
    getTask,
    getTaskByRequest,
    createTask,
    updateTask,
    closeTaskIfDone,
    listOpenTasks,
    listUnsettledClosedTasks,
    settleTask,
    tryAcquireLock,
    holdsLock,
    releaseLock,
    unconfirmedReservedSun,
    reserve,
    getReservation,
    listReservations,
    transitionReservation,
    insertOperation,
    insertDelegateOperation,
    insertUndelegateOperation,
    getOperation,
    listOperations,
    listOperationsByKind,
    listUnresolvedOperations,
    listUnsentOwnerOperations,
    updateOperation,
  };
}

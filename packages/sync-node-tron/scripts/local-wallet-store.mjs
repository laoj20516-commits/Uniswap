// Durable store for the local-wallet passkey path, on the same SQLite file as the resource-sponsor ledger:
// one admin user, WebAuthn credentials, single-use challenges, sessions, secrets / flags, and transfer plans.
// Writes that must not race (init token + first user, plan + its session authorization) run in BEGIN IMMEDIATE.
import { randomBytes } from 'node:crypto';
import {
  CHALLENGE_PURPOSES,
  FLAG_KEYS,
  PLAN_FINAL,
  PLAN_STATES,
  SECRET_KINDS,
  tokenHash,
} from './local-wallet-core.mjs';
import {
  RUN_END_STATES,
  SIGN_ATTEMPT_STATES,
  SIGN_FAILURE_CODES,
  UNLOCK_END_STATES,
  claimProvenanceProblems,
  provenanceConsistency,
} from './local-wallet-provenance.mjs';

const sqlList = (values) => values.map((v) => `'${v}'`).join(',');
const newId = () => randomBytes(12).toString('hex');
const iso = (ms) => new Date(ms).toISOString();
const json = (v) => (v == null ? null : JSON.stringify(v, (_k, x) => (typeof x === 'bigint' ? x.toString() : x)));
const parse = (s) => (s == null ? null : JSON.parse(s));

/** Per-transfer authorization recorded with the plan (session id is the internal row id, never the cookie token). */
const PLAN_AUTHORIZATION_COLUMNS = [
  ['authorization_method', 'TEXT'],
  ['authorized_user_id', 'TEXT'],
  ['authorized_session_id', 'TEXT'],
  ['authorized_at', 'TEXT'],
  ['authorization_expires_at_ms', 'INTEGER'],
  ['authorized_plan_hash', 'TEXT'],
  ['authorization_revoked_at', 'TEXT'],
];

const SCHEMA = `
CREATE TABLE IF NOT EXISTS lw_users (
  user_id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  owner_hex41 TEXT NOT NULL,
  created_at TEXT NOT NULL,
  disabled INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS lw_credentials (
  credential_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES lw_users(user_id),
  public_key BLOB NOT NULL,
  counter INTEGER NOT NULL DEFAULT 0,
  transports TEXT,
  device_type TEXT,
  backed_up INTEGER NOT NULL DEFAULT 0,
  label TEXT,
  created_at TEXT NOT NULL,
  revoked_at TEXT
);
CREATE INDEX IF NOT EXISTS lw_credentials_user ON lw_credentials (user_id);
CREATE TABLE IF NOT EXISTS lw_challenges (
  challenge_id TEXT PRIMARY KEY,
  purpose TEXT NOT NULL CHECK (purpose IN (${sqlList(CHALLENGE_PURPOSES)})),
  challenge_b64 TEXT NOT NULL UNIQUE,
  user_id TEXT,
  plan_id TEXT,
  plan_digest TEXT,
  payload TEXT,
  expires_at_ms INTEGER NOT NULL,
  consumed_at TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS lw_sessions (
  session_id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL REFERENCES lw_users(user_id),
  credential_id TEXT,
  csrf_token TEXT NOT NULL,
  expires_at_ms INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  revoked_at TEXT
);
CREATE INDEX IF NOT EXISTS lw_sessions_user ON lw_sessions (user_id);
CREATE TABLE IF NOT EXISTS lw_secrets (
  kind TEXT PRIMARY KEY CHECK (kind IN (${sqlList(SECRET_KINDS)})),
  value_hash TEXT,
  value_plain TEXT,
  created_at TEXT NOT NULL,
  consumed_at TEXT
);
${flagsTable('lw_flags')}
CREATE TABLE IF NOT EXISTS lw_plans (
  plan_id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL REFERENCES lw_users(user_id),
  version INTEGER NOT NULL,
  network TEXT NOT NULL,
  chain_id INTEGER NOT NULL,
  owner_hex41 TEXT NOT NULL,
  token_hex41 TEXT NOT NULL,
  recipient_hex41 TEXT NOT NULL,
  recipient_base58 TEXT NOT NULL,
  virtual_recipient_base58 TEXT,
  amount TEXT NOT NULL,
  amount_text TEXT NOT NULL,
  digest_hex TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN (${sqlList(PLAN_STATES)})),
  approved_at TEXT,
  approved_by_credential TEXT,
  approval_expires_at_ms INTEGER,
  expires_at_ms INTEGER NOT NULL,
  sponsor_id TEXT,
  current_operation_id TEXT,
  error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  config_version INTEGER NOT NULL DEFAULT 1,
${PLAN_AUTHORIZATION_COLUMNS.map(([name, type]) => `  ${name} ${type}`).join(',\n')}
);
CREATE INDEX IF NOT EXISTS lw_plans_user ON lw_plans (user_id, state);
CREATE INDEX IF NOT EXISTS lw_plans_owner_open ON lw_plans (owner_hex41, state);
CREATE TABLE IF NOT EXISTS lw_identity_lease (
  lease_key TEXT PRIMARY KEY CHECK (lease_key = 'IDENTITY'),
  holder TEXT NOT NULL,
  purpose TEXT NOT NULL,
  pid INTEGER,
  acquired_at TEXT NOT NULL,
  expires_at_ms INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS lw_sign_claims (
  operation_id TEXT PRIMARY KEY,
  plan_id TEXT NOT NULL,
  tx_id TEXT NOT NULL,
  holder TEXT NOT NULL,
  config_version INTEGER NOT NULL,
  claimed_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS lw_service_runs (
  run_id TEXT PRIMARY KEY,
  instance_id TEXT NOT NULL,
  key_source TEXT NOT NULL,
  owner_hex41 TEXT NOT NULL,
  config_version INTEGER NOT NULL,
  config_digest TEXT,
  source_version TEXT,
  broadcast_enabled INTEGER NOT NULL,
  pid INTEGER,
  started_at TEXT NOT NULL,
  ended_at TEXT,
  end_state TEXT CHECK (end_state IS NULL OR end_state IN (${sqlList(RUN_END_STATES)})),
  end_detected_at TEXT
);
CREATE TABLE IF NOT EXISTS lw_unlock_events (
  unlock_id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES lw_service_runs(run_id),
  instance_id TEXT NOT NULL,
  key_source TEXT NOT NULL,
  owner_hex41 TEXT NOT NULL,
  config_version INTEGER NOT NULL,
  source_version TEXT NOT NULL,
  user_id TEXT NOT NULL,
  session_id TEXT,
  unlocked_at TEXT NOT NULL,
  expires_at_ms INTEGER NOT NULL,
  locked_at TEXT,
  lock_reason TEXT,
  end_state TEXT CHECK (end_state IS NULL OR end_state IN (${sqlList(UNLOCK_END_STATES)})),
  end_detected_at TEXT
);
CREATE INDEX IF NOT EXISTS lw_unlock_events_run ON lw_unlock_events (run_id);
CREATE TABLE IF NOT EXISTS lw_unlock_failures (
  event_id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL,
  reason_code TEXT NOT NULL,
  at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS lw_sign_attempts (
  attempt_id TEXT PRIMARY KEY,
  operation_id TEXT NOT NULL,
  plan_id TEXT NOT NULL,
  tx_id TEXT NOT NULL,
  run_id TEXT NOT NULL,
  unlock_id TEXT NOT NULL,
  key_source TEXT NOT NULL,
  owner_hex41 TEXT NOT NULL,
  config_version INTEGER NOT NULL,
  source_version TEXT NOT NULL,
  holder TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN (${sqlList(SIGN_ATTEMPT_STATES)})),
  reason_code TEXT CHECK (reason_code IS NULL OR reason_code IN (${sqlList(SIGN_FAILURE_CODES)})),
  signature_count INTEGER,
  claimed_at TEXT NOT NULL,
  signed_at TEXT,
  failed_at TEXT,
  broadcast_released_at TEXT,
  broadcast_run_id TEXT
);
CREATE INDEX IF NOT EXISTS lw_sign_attempts_operation ON lw_sign_attempts (operation_id);
CREATE INDEX IF NOT EXISTS lw_sign_attempts_tx ON lw_sign_attempts (tx_id);
`;

/** Provenance columns on the claim row (current claim; the full history is lw_sign_attempts). */
const CLAIM_PROVENANCE_COLUMNS = [
  ['run_id', 'TEXT'],
  ['unlock_id', 'TEXT'],
  ['key_source', 'TEXT'],
  ['source_version', 'TEXT'],
];

export const PROVENANCE_TABLES = Object.freeze(['lw_service_runs', 'lw_unlock_events', 'lw_unlock_failures', 'lw_sign_attempts']);

/** Key-provenance tables / claim columns this database still lacks (read-only; [] when up to date). */
export function missingProvenanceSchema(db) {
  const tables = new Set(db.prepare(`SELECT name FROM sqlite_master WHERE type='table'`).all().map((r) => r.name));
  const missing = PROVENANCE_TABLES.filter((t) => !tables.has(t));
  if (!tables.has('lw_sign_claims')) return [...missing, 'lw_sign_claims'];
  const claimCols = new Set(db.prepare('PRAGMA table_info(lw_sign_claims)').all().map((c) => c.name));
  return [...missing, ...CLAIM_PROVENANCE_COLUMNS.filter(([name]) => !claimCols.has(name)).map(([name]) => `lw_sign_claims.${name}`)];
}

/** Server-signed transfers whose outcome is not final: a signed copy exists (sent or not) and the chain has not settled it. */
export const PENDING_SERVER_TRANSFERS_SQL = `
SELECT t.sponsor_id AS sponsor_id, t.owner_hex41 AS owner_hex41, o.operation_id AS operation_id, o.tx_id AS tx_id,
       o.broadcast_state AS broadcast_state, o.chain_state AS chain_state
FROM sponsor_operations o JOIN sponsor_tasks t ON t.sponsor_id = o.sponsor_id
WHERE t.mode = 'SERVER_OWNER_USDT_TRANSFER' AND o.kind = 'SERVER_TRANSFER'
  AND (o.broadcast_state IN ('SIGNED','BROADCASTING','UNKNOWN')
       OR (o.broadcast_state = 'SUBMITTED' AND o.chain_state NOT IN ('SUCCESS','FAILED')))
ORDER BY o.created_at`;
export const PENDING_PLAN_STATES = Object.freeze(['SIGNED', 'SUBMITTED', 'UNKNOWN']);

export const pendingRow = (r) => ({
  sponsorId: r.sponsor_id, ownerHex41: r.owner_hex41, operationId: r.operation_id, txID: r.tx_id,
  broadcastState: r.broadcast_state, chainState: r.chain_state,
});

function flagsTable(name) {
  return `CREATE TABLE IF NOT EXISTS ${name} (
  flag_key TEXT PRIMARY KEY CHECK (flag_key IN (${sqlList(FLAG_KEYS)})),
  flag_value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);`;
}

/** Existing databases keep the CHECK list they were created with: rebuild lw_flags when a key is missing. */
function migrate(db) {
  const flagsSql = db.prepare(`SELECT sql FROM sqlite_master WHERE type='table' AND name='lw_flags'`).get()?.sql ?? '';
  if (flagsSql && FLAG_KEYS.some((k) => !flagsSql.includes(`'${k}'`))) {
    db.exec('BEGIN IMMEDIATE');
    try {
      db.exec('DROP TABLE IF EXISTS lw_flags_rebuild');
      db.exec(flagsTable('lw_flags_rebuild'));
      db.exec('INSERT INTO lw_flags_rebuild (flag_key, flag_value, updated_at) SELECT flag_key, flag_value, updated_at FROM lw_flags');
      db.exec('DROP TABLE lw_flags');
      db.exec('ALTER TABLE lw_flags_rebuild RENAME TO lw_flags');
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  }
  const planCols = db.prepare('PRAGMA table_info(lw_plans)').all().map((c) => c.name);
  if (!planCols.includes('config_version')) db.exec('ALTER TABLE lw_plans ADD COLUMN config_version INTEGER NOT NULL DEFAULT 1');
  if (!planCols.includes('virtual_recipient_base58')) db.exec('ALTER TABLE lw_plans ADD COLUMN virtual_recipient_base58 TEXT');
  for (const [name, type] of PLAN_AUTHORIZATION_COLUMNS) {
    if (!planCols.includes(name)) db.exec(`ALTER TABLE lw_plans ADD COLUMN ${name} ${type}`);
  }
  const claimCols = db.prepare('PRAGMA table_info(lw_sign_claims)').all().map((c) => c.name);
  for (const [name, type] of CLAIM_PROVENANCE_COLUMNS) {
    if (!claimCols.includes(name)) db.exec(`ALTER TABLE lw_sign_claims ADD COLUMN ${name} ${type}`);
  }
}

function userRow(r) {
  if (!r) return null;
  return {
    userId: r.user_id,
    username: r.username,
    displayName: r.display_name,
    ownerHex41: r.owner_hex41,
    createdAt: r.created_at,
    disabled: Number(r.disabled) === 1,
  };
}

function credentialRow(r) {
  if (!r) return null;
  return {
    credentialId: r.credential_id,
    userId: r.user_id,
    publicKey: r.public_key instanceof Uint8Array ? Buffer.from(r.public_key) : Buffer.from(r.public_key),
    counter: Number(r.counter),
    transports: parse(r.transports) ?? undefined,
    deviceType: r.device_type ?? undefined,
    backedUp: Number(r.backed_up) === 1,
    label: r.label ?? null,
    createdAt: r.created_at,
    revokedAt: r.revoked_at,
  };
}

function challengeRow(r) {
  if (!r) return null;
  return {
    challengeId: r.challenge_id,
    purpose: r.purpose,
    challengeB64: r.challenge_b64,
    userId: r.user_id,
    planId: r.plan_id,
    planDigest: r.plan_digest,
    payload: parse(r.payload),
    expiresAtMs: Number(r.expires_at_ms),
    consumedAt: r.consumed_at,
    createdAt: r.created_at,
  };
}

function sessionRow(r) {
  if (!r) return null;
  return {
    sessionId: r.session_id,
    tokenHash: r.token_hash,
    userId: r.user_id,
    credentialId: r.credential_id,
    csrfToken: r.csrf_token,
    expiresAtMs: Number(r.expires_at_ms),
    createdAt: r.created_at,
    revokedAt: r.revoked_at,
  };
}

function planRow(r) {
  if (!r) return null;
  return {
    planId: r.plan_id,
    requestId: r.request_id,
    userId: r.user_id,
    version: Number(r.version),
    network: r.network,
    chainId: Number(r.chain_id),
    ownerHex41: r.owner_hex41,
    tokenHex41: r.token_hex41,
    recipientHex41: r.recipient_hex41,
    recipientBase58: r.recipient_base58,
    virtualRecipientBase58: r.virtual_recipient_base58 ?? null,
    amount: r.amount,
    amountText: r.amount_text,
    digestHex: r.digest_hex,
    state: r.state,
    approvedAt: r.approved_at,
    approvedByCredential: r.approved_by_credential,
    approvalExpiresAtMs: r.approval_expires_at_ms == null ? null : Number(r.approval_expires_at_ms),
    expiresAtMs: Number(r.expires_at_ms),
    sponsorId: r.sponsor_id,
    currentOperationId: r.current_operation_id,
    error: r.error,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    configVersion: Number(r.config_version ?? 1),
    authorizationMethod: r.authorization_method ?? null,
    authorizedUserId: r.authorized_user_id ?? null,
    authorizedSessionId: r.authorized_session_id ?? null,
    authorizedAt: r.authorized_at ?? null,
    authorizationExpiresAtMs: r.authorization_expires_at_ms == null ? null : Number(r.authorization_expires_at_ms),
    authorizedPlanHash: r.authorized_plan_hash ?? null,
    authorizationRevokedAt: r.authorization_revoked_at ?? null,
  };
}

const leaseRow = (r) => (r ? {
  holder: r.holder, purpose: r.purpose, pid: r.pid == null ? null : Number(r.pid), acquiredAt: r.acquired_at, expiresAtMs: Number(r.expires_at_ms),
} : null);

/** Fields of a sponsor operation the signer needs, read on the shared connection (inside the claim transaction). */
const signingOperationRow = (r) => (r ? {
  operationId: r.operation_id,
  sponsorId: r.sponsor_id,
  kind: r.kind,
  txID: r.tx_id,
  broadcastState: r.broadcast_state,
  hasSignedTx: r.signed_tx != null,
  unsignedTx: parse(r.unsigned_tx),
  expirationMs: r.expiration_ms == null ? null : Number(r.expiration_ms),
} : null);

/**
 * @param {{ db: import('node:sqlite').DatabaseSync, tx: (work: () => any) => any, nowMs?: () => number }} deps
 *   `db` and `tx` come from openSponsorStore so plan rows and sponsor tasks share one write lock.
 */
export function openLocalWalletStore({ db, tx, nowMs = () => Date.now() }) {
  db.exec(SCHEMA);
  migrate(db);
  const now = () => iso(nowMs());
  const upsertFlag = (key, value, at = now()) =>
    db.prepare('INSERT INTO lw_flags (flag_key, flag_value, updated_at) VALUES (?,?,?) ON CONFLICT(flag_key) DO UPDATE SET flag_value = excluded.flag_value, updated_at = excluded.updated_at')
      .run(key, String(value), at);

  // ---------------------------------------------------------------- flags / secrets

  function getFlag(key) {
    if (!FLAG_KEYS.includes(key)) throw Error(`unknown flag ${key}`);
    return db.prepare('SELECT flag_value FROM lw_flags WHERE flag_key = ?').get(key)?.flag_value ?? null;
  }

  function setFlag(key, value) {
    if (!FLAG_KEYS.includes(key)) throw Error(`unknown flag ${key}`);
    db.prepare('INSERT INTO lw_flags (flag_key, flag_value, updated_at) VALUES (?,?,?) ON CONFLICT(flag_key) DO UPDATE SET flag_value = excluded.flag_value, updated_at = excluded.updated_at')
      .run(key, String(value), now());
  }

  function getSecret(kind) {
    if (!SECRET_KINDS.includes(kind)) throw Error(`unknown secret ${kind}`);
    const r = db.prepare('SELECT * FROM lw_secrets WHERE kind = ?').get(kind);
    if (!r) return null;
    return { kind: r.kind, valueHash: r.value_hash, valuePlain: r.value_plain, createdAt: r.created_at, consumedAt: r.consumed_at };
  }

  function putSecret(kind, { valueHash = null, valuePlain = null } = {}) {
    if (!SECRET_KINDS.includes(kind)) throw Error(`unknown secret ${kind}`);
    db.prepare('INSERT INTO lw_secrets (kind, value_hash, value_plain, created_at, consumed_at) VALUES (?,?,?,?,NULL) ON CONFLICT(kind) DO UPDATE SET value_hash = excluded.value_hash, value_plain = excluded.value_plain, created_at = excluded.created_at, consumed_at = NULL')
      .run(kind, valueHash, valuePlain, now());
  }

  /**
   * Replace the init token while no user exists: in one write, re-check "no user / init open", retire every unused
   * REGISTER_INIT challenge (a registration started with the old token cannot finish), and store the new hash.
   */
  function rotateInitToken({ valueHash }) {
    return tx(() => {
      if (Number(db.prepare('SELECT COUNT(*) AS n FROM lw_users').get().n) > 0) return { ok: false, reason: 'a user already exists' };
      if (db.prepare(`SELECT flag_value FROM lw_flags WHERE flag_key = 'INIT_CLOSED'`).get()?.flag_value === '1') {
        return { ok: false, reason: 'init closed' };
      }
      const at = now();
      const retired = Number(db.prepare(`UPDATE lw_challenges SET consumed_at = ? WHERE purpose = 'REGISTER_INIT' AND consumed_at IS NULL`).run(at).changes);
      db.prepare('INSERT INTO lw_secrets (kind, value_hash, value_plain, created_at, consumed_at) VALUES (?,?,NULL,?,NULL) ON CONFLICT(kind) DO UPDATE SET value_hash = excluded.value_hash, value_plain = NULL, created_at = excluded.created_at, consumed_at = NULL')
        .run('INIT_TOKEN', valueHash, at);
      return { ok: true, retiredChallenges: retired };
    });
  }

  /** A bound at the first registration (legacy rows: the first user's owner). */
  function getOwnerBinding() {
    const flag = getFlag('OWNER_BINDING_HEX41');
    if (flag) return flag;
    return db.prepare('SELECT owner_hex41 FROM lw_users ORDER BY created_at LIMIT 1').get()?.owner_hex41 ?? null;
  }

  function currentConfigVersion() {
    const v = Number(getFlag('OWNER_CONFIG_VERSION') ?? 1);
    return Number.isInteger(v) && v > 0 ? v : 1;
  }

  // ---------------------------------------------------------------- identity lease (setup / server / migration)

  function getLease() {
    return leaseRow(db.prepare(`SELECT * FROM lw_identity_lease WHERE lease_key = 'IDENTITY'`).get());
  }

  /** Take the lease when free, expired, or already ours. */
  function acquireLease({ holder, purpose, pid = null, ttlMs }) {
    return tx(() => {
      const t = nowMs();
      const cur = leaseRow(db.prepare(`SELECT * FROM lw_identity_lease WHERE lease_key = 'IDENTITY'`).get());
      if (cur && cur.holder !== holder && cur.expiresAtMs > t) return { ok: false, lease: cur };
      db.prepare(`INSERT INTO lw_identity_lease (lease_key, holder, purpose, pid, acquired_at, expires_at_ms) VALUES ('IDENTITY',?,?,?,?,?)
        ON CONFLICT(lease_key) DO UPDATE SET holder = excluded.holder, purpose = excluded.purpose, pid = excluded.pid,
        acquired_at = CASE WHEN lw_identity_lease.holder = excluded.holder THEN lw_identity_lease.acquired_at ELSE excluded.acquired_at END,
        expires_at_ms = excluded.expires_at_ms`)
        .run(holder, purpose, pid, now(), t + ttlMs);
      return { ok: true, lease: getLease() };
    });
  }

  /** Extend only while the row still names us and has not expired; otherwise the lease is lost for good. */
  function renewLease({ holder, ttlMs }) {
    return tx(() => {
      const cur = leaseRow(db.prepare(`SELECT * FROM lw_identity_lease WHERE lease_key = 'IDENTITY'`).get());
      if (!cur || cur.holder !== holder || cur.expiresAtMs <= nowMs()) return { ok: false, lost: true, lease: cur };
      db.prepare(`UPDATE lw_identity_lease SET expires_at_ms = ? WHERE lease_key = 'IDENTITY' AND holder = ?`).run(nowMs() + ttlMs, holder);
      return { ok: true, lease: getLease() };
    });
  }

  function releaseLease(holder) {
    db.prepare(`DELETE FROM lw_identity_lease WHERE lease_key = 'IDENTITY' AND holder = ?`).run(holder);
  }

  /** Fresh read every time: "held" means the row names us and has not expired now. */
  function leaseHeldBy(holder) {
    const cur = getLease();
    return !!cur && cur.holder === holder && cur.expiresAtMs > nowMs();
  }

  // ---------------------------------------------------------------- signing claims

  function pendingServerTransfers() {
    const ops = db.prepare(PENDING_SERVER_TRANSFERS_SQL).all().map(pendingRow);
    const plans = db.prepare(`SELECT plan_id, state, owner_hex41 FROM lw_plans WHERE state IN (${sqlList(PENDING_PLAN_STATES)})`).all()
      .map((r) => ({ planId: r.plan_id, state: r.state, ownerHex41: r.owner_hex41 }));
    return { operations: ops, plans, count: ops.length + plans.length };
  }

  function getSigningOperation(operationId) {
    return signingOperationRow(db.prepare('SELECT * FROM sponsor_operations WHERE operation_id = ?').get(operationId));
  }

  function getSigningClaim(operationId) {
    const r = db.prepare('SELECT * FROM lw_sign_claims WHERE operation_id = ?').get(operationId);
    return r ? {
      operationId: r.operation_id, planId: r.plan_id, txID: r.tx_id, holder: r.holder, configVersion: Number(r.config_version), claimedAt: r.claimed_at,
      runId: r.run_id ?? null, unlockId: r.unlock_id ?? null, keySource: r.key_source ?? null, sourceVersion: r.source_version ?? null,
    } : null;
  }

  /**
   * One write that re-reads the plan, the sponsor operation and its task, runs `verify(plan, op, task)` (synchronous:
   * approval, pause, version, lease, transaction bytes) and records the claim. An operation already claimed may be
   * claimed again only while no signed copy is stored (a crash between signing and saving; the deterministic signature
   * reproduces the same bytes) — never once a signed copy exists.
   * With `provenance` (the signer's bound context) the same write also requires a matching, still-open unlock of the
   * running service and appends a CLAIMED attempt; earlier unsaved attempts become SUPERSEDED, never overwritten.
   */
  function claimSigning({ planId, operationId, holder, verify, provenance = null }) {
    return tx(() => {
      const plan = planRow(db.prepare('SELECT * FROM lw_plans WHERE plan_id = ?').get(planId));
      if (!plan) return { ok: false, problems: ['计划不存在'] };
      const op = signingOperationRow(db.prepare('SELECT * FROM sponsor_operations WHERE operation_id = ?').get(operationId));
      if (!op) return { ok: false, problems: ['待签名交易不存在'] };
      const taskRaw = db.prepare('SELECT sponsor_id, owner_hex41, mode, current_operation_id, details FROM sponsor_tasks WHERE sponsor_id = ?').get(op.sponsorId);
      const task = taskRaw ? {
        sponsorId: taskRaw.sponsor_id, ownerHex41: taskRaw.owner_hex41, mode: taskRaw.mode,
        currentOperationId: taskRaw.current_operation_id, details: parse(taskRaw.details) ?? {},
      } : null;
      const problems = [];
      if (!task) problems.push('交易所属的任务不存在');
      else {
        if (task.sponsorId !== plan.sponsorId) problems.push('交易不属于该计划的任务');
        if (task.details.planId !== plan.planId) problems.push('任务记录的计划与该计划不一致');
        if (task.currentOperationId !== op.operationId) problems.push('交易不是任务当前的待签交易');
      }
      if (op.kind !== 'SERVER_TRANSFER') problems.push(`交易类型 ${op.kind} 不是本地签名转账`);
      if (op.broadcastState !== 'PREPARED' || op.hasSignedTx) problems.push('该交易已有签名副本；不再生成新的签名');
      const existing = getSigningClaim(operationId);
      if (existing && (existing.planId !== planId || existing.txID !== op.txID)) problems.push('该交易已被另一计划认领');
      problems.push(...verify(plan, op, task));
      if (provenance) {
        problems.push(...claimProvenanceProblems({
          provenance,
          unlock: db.prepare('SELECT * FROM lw_unlock_events WHERE unlock_id = ?').get(String(provenance.unlockId ?? '')) ?? null,
          run: db.prepare('SELECT * FROM lw_service_runs WHERE run_id = ?').get(String(provenance.runId ?? '')) ?? null,
          plan,
          task,
          currentConfigVersion: currentConfigVersion(),
          nowMs: nowMs(),
        }));
      }
      if (problems.length) return { ok: false, problems };
      const at = now();
      const p = provenance;
      const claimProvenance = [p?.runId ?? null, p?.unlockId ?? null, p?.keySource ?? null, p?.sourceVersion ?? null];
      if (existing) {
        db.prepare('UPDATE lw_sign_claims SET holder = ?, claimed_at = ?, run_id = ?, unlock_id = ?, key_source = ?, source_version = ? WHERE operation_id = ?')
          .run(holder, at, ...claimProvenance, operationId);
      } else {
        db.prepare(`INSERT INTO lw_sign_claims (operation_id, plan_id, tx_id, holder, config_version, claimed_at, run_id, unlock_id, key_source, source_version)
          VALUES (?,?,?,?,?,?,?,?,?,?)`)
          .run(operationId, planId, op.txID, holder, plan.configVersion, at, ...claimProvenance);
      }
      let attemptId = null;
      if (p) {
        db.prepare(`UPDATE lw_sign_attempts SET state = 'SUPERSEDED' WHERE operation_id = ? AND state = 'CLAIMED'`).run(operationId);
        attemptId = newId();
        db.prepare(`INSERT INTO lw_sign_attempts (attempt_id, operation_id, plan_id, tx_id, run_id, unlock_id, key_source, owner_hex41,
          config_version, source_version, holder, state, claimed_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,'CLAIMED',?)`)
          .run(attemptId, operationId, planId, op.txID, p.runId, p.unlockId, p.keySource, p.ownerHex41, p.configVersion, p.sourceVersion, holder, at);
      }
      return { ok: true, plan, op, reclaimed: !!existing, attemptId };
    });
  }

  // ---------------------------------------------------------------- key-provenance audit (ids / versions / times only)

  const runRow = (runId) => db.prepare('SELECT * FROM lw_service_runs WHERE run_id = ?').get(String(runId ?? '')) ?? null;
  const unlockRow = (unlockId) => db.prepare('SELECT * FROM lw_unlock_events WHERE unlock_id = ?').get(String(unlockId ?? '')) ?? null;
  const latestAttempt = (operationId, state) => db.prepare(`SELECT * FROM lw_sign_attempts WHERE operation_id = ? AND state = ?
    ORDER BY claimed_at DESC, rowid DESC LIMIT 1`).get(String(operationId ?? ''), state) ?? null;

  /**
   * Record this service process. Unlocks and runs left open by a process that ended without locking are closed as
   * PROCESS_INTERRUPTED with the time this start detected them; their real stop time is unknown and not invented.
   * A second process started on the same database closes a still-running one's records too: that one then refuses to
   * sign (claims need an open unlock of an open run), which errs on the side of not signing.
   */
  function beginServiceRun({ runId, instanceId, keySource, ownerHex41, configDigest = null, sourceVersion = null, broadcastEnabled, pid = null }) {
    return tx(() => {
      const at = now();
      const interruptedUnlocks = Number(db.prepare(`UPDATE lw_unlock_events SET end_state = 'PROCESS_INTERRUPTED', end_detected_at = ?
        WHERE end_state IS NULL AND run_id <> ?`).run(at, runId).changes);
      const interruptedRuns = Number(db.prepare(`UPDATE lw_service_runs SET end_state = 'PROCESS_INTERRUPTED', end_detected_at = ?
        WHERE end_state IS NULL AND run_id <> ?`).run(at, runId).changes);
      db.prepare(`INSERT INTO lw_service_runs (run_id, instance_id, key_source, owner_hex41, config_version, config_digest, source_version,
        broadcast_enabled, pid, started_at) VALUES (?,?,?,?,?,?,?,?,?,?)`)
        .run(runId, instanceId, keySource, ownerHex41, currentConfigVersion(), configDigest, sourceVersion, broadcastEnabled ? 1 : 0, pid, at);
      return { run: runRow(runId), interruptedUnlocks, interruptedRuns };
    });
  }

  function endServiceRun(runId) {
    return Number(db.prepare(`UPDATE lw_service_runs SET ended_at = ?, end_state = 'STOPPED' WHERE run_id = ? AND end_state IS NULL`)
      .run(now(), runId).changes) === 1;
  }

  /** A successful unlock of the running process; refuses a context that does not match the run's source and config. */
  function recordUnlock({ unlockId, runId, instanceId, keySource, ownerHex41, configVersion, sourceVersion, userId, sessionId = null, expiresAtMs }) {
    return tx(() => {
      const run = runRow(runId);
      if (!run || run.end_state) throw Error('服务进程记录不存在或已结束');
      if (run.key_source !== keySource || run.owner_hex41 !== ownerHex41 || run.instance_id !== instanceId) throw Error('解锁来源与服务进程记录不一致');
      if (run.source_version != null && run.source_version !== sourceVersion) throw Error('解锁的密文版本与服务进程记录不一致');
      if (configVersion !== currentConfigVersion() || Number(run.config_version) !== configVersion) throw Error('解锁的配置版本与当前实例不一致');
      if (unlockRow(unlockId)) throw Error('unlockId 已存在');
      db.prepare(`INSERT INTO lw_unlock_events (unlock_id, run_id, instance_id, key_source, owner_hex41, config_version, source_version,
        user_id, session_id, unlocked_at, expires_at_ms) VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
        .run(unlockId, runId, instanceId, keySource, ownerHex41, configVersion, sourceVersion, userId, sessionId, now(), Number(expiresAtMs));
      return unlockRow(unlockId);
    });
  }

  function closeUnlock(unlockId, reason) {
    return Number(db.prepare(`UPDATE lw_unlock_events SET locked_at = ?, lock_reason = ?, end_state = 'LOCKED' WHERE unlock_id = ? AND end_state IS NULL`)
      .run(now(), String(reason ?? 'LOCK').slice(0, 40), unlockId).changes) === 1;
  }

  function recordUnlockFailure({ runId, reasonCode }) {
    db.prepare('INSERT INTO lw_unlock_failures (event_id, run_id, reason_code, at) VALUES (?,?,?,?)')
      .run(newId(), String(runId), String(reasonCode ?? 'UNLOCK_ERROR').replace(/[^A-Z0-9_]/g, '').slice(0, 40) || 'UNLOCK_ERROR', now());
  }

  /**
   * Inside the caller's transaction that stores the signed copy: the open CLAIMED attempt of this operation and unlock
   * becomes SIGNED. Throws (rolling the signed copy back) when it is missing or does not match.
   */
  function markSignAttemptSigned({ operationId, txID, signatureCount, unlockId }) {
    const a = latestAttempt(operationId, 'CLAIMED');
    if (!a) throw Error('签名来源记录缺失（没有待确认的签名认领）；未保存、未广播');
    if (a.unlock_id !== unlockId || a.tx_id !== txID) throw Error('签名来源记录与本次签名不一致；未保存、未广播');
    if (signatureCount !== 1) throw Error('签名数量不是 1；未保存、未广播');
    db.prepare(`UPDATE lw_sign_attempts SET state = 'SIGNED', signed_at = ?, signature_count = ? WHERE attempt_id = ? AND state = 'CLAIMED'`)
      .run(now(), signatureCount, a.attempt_id);
    return a.attempt_id;
  }

  /** A claimed attempt that never got a stored signature. Only a controlled reason code is kept. */
  function markSignAttemptFailed({ operationId, unlockId, reasonCode }) {
    const code = SIGN_FAILURE_CODES.includes(reasonCode) ? reasonCode : 'SIGN_ERROR';
    return Number(db.prepare(`UPDATE lw_sign_attempts SET state = 'SIGN_FAILED', reason_code = ?, failed_at = ?
      WHERE operation_id = ? AND unlock_id = ? AND state = 'CLAIMED'`).run(code, now(), operationId, unlockId).changes);
  }

  /** First broadcast of a stored signature: its own provenance must be complete and its unlock still open in this run. */
  function broadcastProvenanceProblems({ operationId, runId }) {
    const a = latestAttempt(operationId, 'SIGNED');
    if (!a) return ['已签交易没有签名来源记录；不首次广播'];
    const unlock = unlockRow(a.unlock_id);
    const run = runRow(a.run_id);
    const problems = [...provenanceConsistency({ attempt: a, unlock, run }).problems];
    if (a.run_id !== runId) problems.push('原签名不属于当前服务进程；不首次广播');
    if (unlock && (unlock.locked_at || unlock.end_state)) problems.push('原签名所属的解锁已结束（锁定或进程中断）；不首次广播');
    if (unlock && !(Number(unlock.expires_at_ms) > nowMs())) problems.push('原签名所属的解锁已到期；不首次广播');
    return problems;
  }

  /** Mark the stored signature as released for its first broadcast (keeps the first time and process). */
  function releaseBroadcast({ operationId, runId }) {
    const a = latestAttempt(operationId, 'SIGNED');
    if (!a) return false;
    db.prepare(`UPDATE lw_sign_attempts SET broadcast_released_at = COALESCE(broadcast_released_at, ?), broadcast_run_id = COALESCE(broadcast_run_id, ?)
      WHERE attempt_id = ?`).run(now(), runId, a.attempt_id);
    return true;
  }

  function listSignAttempts({ operationId = null, planId = null } = {}) {
    const rows = operationId
      ? db.prepare('SELECT * FROM lw_sign_attempts WHERE operation_id = ? ORDER BY claimed_at, rowid').all(operationId)
      : db.prepare('SELECT * FROM lw_sign_attempts WHERE plan_id = ? ORDER BY claimed_at, rowid').all(String(planId ?? ''));
    return rows.map((a) => ({
      attemptId: a.attempt_id, operationId: a.operation_id, planId: a.plan_id, txID: a.tx_id, runId: a.run_id, unlockId: a.unlock_id,
      keySource: a.key_source, ownerHex41: a.owner_hex41, configVersion: Number(a.config_version), sourceVersion: a.source_version,
      state: a.state, reasonCode: a.reason_code ?? null, signatureCount: a.signature_count ?? null, claimedAt: a.claimed_at,
      signedAt: a.signed_at ?? null, failedAt: a.failed_at ?? null, broadcastReleasedAt: a.broadcast_released_at ?? null, broadcastRunId: a.broadcast_run_id ?? null,
    }));
  }

  const getUnlockEvent = (unlockId) => unlockRow(unlockId);
  const getServiceRun = (runId) => runRow(runId);

  /** Status view for one plan: its signed attempt (else the latest one) and whether the records behind it agree. */
  function planProvenance(planId) {
    const a = db.prepare(`SELECT * FROM lw_sign_attempts WHERE plan_id = ? ORDER BY CASE state WHEN 'SIGNED' THEN 0 ELSE 1 END, claimed_at DESC, rowid DESC LIMIT 1`)
      .get(String(planId ?? ''));
    if (!a) return null;
    const unlock = unlockRow(a.unlock_id);
    const run = runRow(a.run_id);
    const plan = db.prepare('SELECT * FROM lw_plans WHERE plan_id = ?').get(a.plan_id) ?? null;
    const c = provenanceConsistency({ attempt: a, unlock, run, plan });
    return {
      keySource: a.key_source,
      runId: a.run_id,
      unlockId: a.unlock_id,
      ownerHex41: a.owner_hex41,
      sourceVersion: a.source_version,
      configVersion: Number(a.config_version),
      unlockedAt: unlock?.unlocked_at ?? null,
      signedAt: a.signed_at ?? null,
      status: a.state,
      complete: c.complete,
      problems: c.problems,
    };
  }

  function consumeSecret(kind, expectedHash) {
    return tx(() => {
      const r = db.prepare('SELECT * FROM lw_secrets WHERE kind = ?').get(kind);
      if (!r || r.consumed_at) return { ok: false, reason: 'already consumed or missing' };
      if (r.value_hash !== expectedHash) return { ok: false, reason: 'token mismatch' };
      db.prepare('UPDATE lw_secrets SET consumed_at = ? WHERE kind = ? AND consumed_at IS NULL').run(now(), kind);
      return { ok: true };
    });
  }

  // ---------------------------------------------------------------- users / credentials

  function countUsers() {
    return Number(db.prepare('SELECT COUNT(*) AS n FROM lw_users').get().n);
  }

  function getUser(userId) {
    return userRow(db.prepare('SELECT * FROM lw_users WHERE user_id = ?').get(userId));
  }

  function getUserByUsername(username) {
    return userRow(db.prepare('SELECT * FROM lw_users WHERE username = ?').get(String(username ?? '')));
  }

  function listUsers() {
    return db.prepare('SELECT * FROM lw_users ORDER BY created_at').all().map(userRow);
  }

  /**
   * First admin: consume the init token AND the REGISTER_INIT challenge, insert the user and the first credential,
   * close the init flag — all in one write. A concurrent second attempt finds the token / challenge already used.
   */
  function createInitialUserWithCredential({
    initTokenHash, challengeB64, username, displayName, ownerHex41, credential, nowMs: t = nowMs(),
  }) {
    return tx(() => {
      if (Number(db.prepare('SELECT COUNT(*) AS n FROM lw_users').get().n) > 0) {
        return { ok: false, reason: 'a user already exists' };
      }
      const secret = db.prepare('SELECT * FROM lw_secrets WHERE kind = ?').get('INIT_TOKEN');
      if (!secret || secret.consumed_at) return { ok: false, reason: 'init token already consumed or missing' };
      if (secret.value_hash !== initTokenHash) return { ok: false, reason: 'init token mismatch' };
      const ch = db.prepare('SELECT * FROM lw_challenges WHERE challenge_b64 = ?').get(challengeB64);
      if (!ch || ch.consumed_at) return { ok: false, reason: 'registration challenge missing or already used' };
      if (ch.purpose !== 'REGISTER_INIT') return { ok: false, reason: 'challenge purpose mismatch' };
      if (Number(ch.expires_at_ms) < t) return { ok: false, reason: 'registration challenge expired' };
      const userId = newId();
      const at = now();
      db.prepare('UPDATE lw_secrets SET consumed_at = ? WHERE kind = ? AND consumed_at IS NULL').run(at, 'INIT_TOKEN');
      db.prepare('UPDATE lw_challenges SET consumed_at = ? WHERE challenge_id = ? AND consumed_at IS NULL').run(at, ch.challenge_id);
      const bound = db.prepare(`SELECT flag_value FROM lw_flags WHERE flag_key = 'OWNER_BINDING_HEX41'`).get()?.flag_value ?? null;
      if (bound && bound !== ownerHex41) return { ok: false, reason: 'configured A differs from the recorded binding' };
      db.prepare('INSERT INTO lw_users (user_id, username, display_name, owner_hex41, created_at, disabled) VALUES (?,?,?,?,?,0)')
        .run(userId, username, displayName, ownerHex41, at);
      upsertFlag('INIT_CLOSED', '1', at);
      upsertFlag('OWNER_BINDING_HEX41', ownerHex41, at);
      if (!db.prepare(`SELECT 1 FROM lw_flags WHERE flag_key = 'OWNER_CONFIG_VERSION'`).get()) upsertFlag('OWNER_CONFIG_VERSION', '1', at);
      db.prepare(`INSERT INTO lw_credentials (credential_id, user_id, public_key, counter, transports, device_type, backed_up, label, created_at, revoked_at)
        VALUES (?,?,?,?,?,?,?,?,?,NULL)`)
        .run(credential.credentialId, userId, credential.publicKey, Number(credential.counter ?? 0), json(credential.transports ?? null),
          credential.deviceType ?? null, credential.backedUp ? 1 : 0, credential.label ?? null, at);
      return { ok: true, user: getUser(userId), credential: getCredential(credential.credentialId) };
    });
  }

  /**
   * Vault setup: record the first admin user with the credential the setup window already verified (registration and
   * a PRF assertion), bind A and close init — one write. Any unused init token / REGISTER_INIT challenge is retired so
   * the old first-registration path cannot add a second, vault-less admin. Re-running with the same user name,
   * credential and A (a resumed setup) is a no-op; anything else that already exists is refused.
   */
  function createVaultAdminUser({ username, displayName, ownerHex41, credential }) {
    return tx(() => {
      const existing = db.prepare('SELECT * FROM lw_credentials WHERE credential_id = ?').get(credential.credentialId);
      if (existing) {
        const user = getUser(existing.user_id);
        const same = user && !user.disabled && !existing.revoked_at && user.ownerHex41 === ownerHex41 && user.username === username
          && Buffer.from(existing.public_key).equals(Buffer.from(credential.publicKey));
        return same ? { ok: true, resumed: true, user, credential: getCredential(credential.credentialId) }
          : { ok: false, reason: 'credential already recorded with different data' };
      }
      if (Number(db.prepare('SELECT COUNT(*) AS n FROM lw_users').get().n) > 0) return { ok: false, reason: 'a user already exists' };
      if (db.prepare(`SELECT flag_value FROM lw_flags WHERE flag_key = 'INIT_CLOSED'`).get()?.flag_value === '1') {
        return { ok: false, reason: 'init closed' };
      }
      const bound = db.prepare(`SELECT flag_value FROM lw_flags WHERE flag_key = 'OWNER_BINDING_HEX41'`).get()?.flag_value ?? null;
      if (bound && bound !== ownerHex41) return { ok: false, reason: 'configured A differs from the recorded binding' };
      const userId = newId();
      const at = now();
      db.prepare(`UPDATE lw_secrets SET consumed_at = ? WHERE kind = 'INIT_TOKEN' AND consumed_at IS NULL`).run(at);
      db.prepare(`UPDATE lw_challenges SET consumed_at = ? WHERE purpose = 'REGISTER_INIT' AND consumed_at IS NULL`).run(at);
      db.prepare('INSERT INTO lw_users (user_id, username, display_name, owner_hex41, created_at, disabled) VALUES (?,?,?,?,?,0)')
        .run(userId, username, displayName, ownerHex41, at);
      upsertFlag('INIT_CLOSED', '1', at);
      upsertFlag('OWNER_BINDING_HEX41', ownerHex41, at);
      if (!db.prepare(`SELECT 1 FROM lw_flags WHERE flag_key = 'OWNER_CONFIG_VERSION'`).get()) upsertFlag('OWNER_CONFIG_VERSION', '1', at);
      db.prepare(`INSERT INTO lw_credentials (credential_id, user_id, public_key, counter, transports, device_type, backed_up, label, created_at, revoked_at)
        VALUES (?,?,?,?,?,?,?,?,?,NULL)`)
        .run(credential.credentialId, userId, credential.publicKey, Number(credential.counter ?? 0), json(credential.transports ?? null),
          credential.deviceType ?? null, credential.backedUp ? 1 : 0, credential.label ?? null, at);
      return { ok: true, resumed: false, user: getUser(userId), credential: getCredential(credential.credentialId) };
    });
  }

  /**
   * TronLink password-unlock path: ensure exactly one owner user bound to A (no passkey credential). Sessions may
   * use credential_id NULL. Re-running with the same username + A is a no-op; another user or a different A is refused.
   */
  function ensureTronlinkOwnerUser({ username = 'tronlink-owner', displayName = 'TronLink Owner', ownerHex41 }) {
    return tx(() => {
      const byName = getUserByUsername(username);
      if (byName) {
        if (byName.disabled) return { ok: false, reason: 'tronlink owner user is disabled' };
        if (byName.ownerHex41 !== ownerHex41) return { ok: false, reason: 'tronlink owner user is bound to a different A' };
        const bound = db.prepare(`SELECT flag_value FROM lw_flags WHERE flag_key = 'OWNER_BINDING_HEX41'`).get()?.flag_value ?? null;
        if (bound && bound !== ownerHex41) return { ok: false, reason: 'configured A differs from the recorded binding' };
        return { ok: true, resumed: true, user: byName };
      }
      if (Number(db.prepare('SELECT COUNT(*) AS n FROM lw_users').get().n) > 0) {
        return { ok: false, reason: 'a user already exists' };
      }
      if (db.prepare(`SELECT flag_value FROM lw_flags WHERE flag_key = 'INIT_CLOSED'`).get()?.flag_value === '1') {
        return { ok: false, reason: 'init closed' };
      }
      const bound = db.prepare(`SELECT flag_value FROM lw_flags WHERE flag_key = 'OWNER_BINDING_HEX41'`).get()?.flag_value ?? null;
      if (bound && bound !== ownerHex41) return { ok: false, reason: 'configured A differs from the recorded binding' };
      const userId = newId();
      const at = now();
      db.prepare(`UPDATE lw_secrets SET consumed_at = ? WHERE kind = 'INIT_TOKEN' AND consumed_at IS NULL`).run(at);
      db.prepare(`UPDATE lw_challenges SET consumed_at = ? WHERE purpose = 'REGISTER_INIT' AND consumed_at IS NULL`).run(at);
      db.prepare('INSERT INTO lw_users (user_id, username, display_name, owner_hex41, created_at, disabled) VALUES (?,?,?,?,?,0)')
        .run(userId, username, displayName, ownerHex41, at);
      upsertFlag('INIT_CLOSED', '1', at);
      upsertFlag('OWNER_BINDING_HEX41', ownerHex41, at);
      if (!db.prepare(`SELECT 1 FROM lw_flags WHERE flag_key = 'OWNER_CONFIG_VERSION'`).get()) upsertFlag('OWNER_CONFIG_VERSION', '1', at);
      return { ok: true, resumed: false, user: getUser(userId) };
    });
  }

  function insertCredential(c) {
    db.prepare(`INSERT INTO lw_credentials (credential_id, user_id, public_key, counter, transports, device_type, backed_up, label, created_at, revoked_at)
      VALUES (?,?,?,?,?,?,?,?,?,NULL)`)
      .run(c.credentialId, c.userId, c.publicKey, Number(c.counter ?? 0), json(c.transports ?? null), c.deviceType ?? null,
        c.backedUp ? 1 : 0, c.label ?? null, now());
    return getCredential(c.credentialId);
  }

  function getCredential(credentialId) {
    return credentialRow(db.prepare('SELECT * FROM lw_credentials WHERE credential_id = ?').get(credentialId));
  }

  function listCredentials(userId, { includeRevoked = false } = {}) {
    const rows = includeRevoked
      ? db.prepare('SELECT * FROM lw_credentials WHERE user_id = ? ORDER BY created_at').all(userId)
      : db.prepare('SELECT * FROM lw_credentials WHERE user_id = ? AND revoked_at IS NULL ORDER BY created_at').all(userId);
    return rows.map(credentialRow);
  }

  function updateCredentialCounter(credentialId, nextCounter) {
    const r = db.prepare('UPDATE lw_credentials SET counter = ? WHERE credential_id = ? AND revoked_at IS NULL AND counter <= ?')
      .run(Number(nextCounter), credentialId, Number(nextCounter));
    return Number(r.changes) === 1;
  }

  function revokeCredential(credentialId) {
    const r = db.prepare('UPDATE lw_credentials SET revoked_at = ? WHERE credential_id = ? AND revoked_at IS NULL').run(now(), credentialId);
    return Number(r.changes) === 1;
  }

  function revokeAllCredentials(userId) {
    db.prepare('UPDATE lw_credentials SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').run(now(), userId);
  }

  // ---------------------------------------------------------------- challenges

  function insertChallenge(c) {
    const challengeId = newId();
    db.prepare(`INSERT INTO lw_challenges (challenge_id, purpose, challenge_b64, user_id, plan_id, plan_digest, payload, expires_at_ms, created_at)
      VALUES (?,?,?,?,?,?,?,?,?)`)
      .run(challengeId, c.purpose, c.challengeB64, c.userId ?? null, c.planId ?? null, c.planDigest ?? null, json(c.payload ?? null),
        Number(c.expiresAtMs), now());
    return getChallenge(challengeId);
  }

  function getChallenge(challengeId) {
    return challengeRow(db.prepare('SELECT * FROM lw_challenges WHERE challenge_id = ?').get(challengeId));
  }

  function getChallengeByB64(challengeB64) {
    return challengeRow(db.prepare('SELECT * FROM lw_challenges WHERE challenge_b64 = ?').get(challengeB64));
  }

  /** Atomically mark a challenge consumed when it still matches purpose / planDigest / user and is unexpired. */
  function consumeChallenge({ challengeB64, purpose, planDigest = null, userId = null, nowMs: t = nowMs() }) {
    return tx(() => {
      const r = db.prepare('SELECT * FROM lw_challenges WHERE challenge_b64 = ?').get(challengeB64);
      if (!r) return { ok: false, reason: 'challenge not found' };
      if (r.consumed_at) return { ok: false, reason: 'challenge already used' };
      if (r.purpose !== purpose) return { ok: false, reason: 'challenge purpose mismatch' };
      if (Number(r.expires_at_ms) < t) return { ok: false, reason: 'challenge expired' };
      if (planDigest != null && r.plan_digest !== planDigest) return { ok: false, reason: 'challenge planDigest mismatch' };
      if (userId != null && r.user_id !== userId) return { ok: false, reason: 'challenge user mismatch' };
      db.prepare('UPDATE lw_challenges SET consumed_at = ? WHERE challenge_id = ? AND consumed_at IS NULL').run(now(), r.challenge_id);
      return { ok: true, challenge: challengeRow({ ...r, consumed_at: now() }) };
    });
  }

  // ---------------------------------------------------------------- sessions

  function createSession({ userId, credentialId, token, csrfToken, expiresAtMs }) {
    const sessionId = newId();
    db.prepare(`INSERT INTO lw_sessions (session_id, token_hash, user_id, credential_id, csrf_token, expires_at_ms, created_at)
      VALUES (?,?,?,?,?,?,?)`)
      .run(sessionId, tokenHash(token), userId, credentialId ?? null, csrfToken, Number(expiresAtMs), now());
    return { ...getSession(sessionId), token };
  }

  function getSession(sessionId) {
    return sessionRow(db.prepare('SELECT * FROM lw_sessions WHERE session_id = ?').get(sessionId));
  }

  function getSessionByToken(token) {
    return sessionRow(db.prepare('SELECT * FROM lw_sessions WHERE token_hash = ?').get(tokenHash(token)));
  }

  function revokeSession(sessionId) {
    db.prepare('UPDATE lw_sessions SET revoked_at = ? WHERE session_id = ? AND revoked_at IS NULL').run(now(), sessionId);
  }

  function revokeSessionsForUser(userId) {
    db.prepare('UPDATE lw_sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').run(now(), userId);
  }

  // ---------------------------------------------------------------- plans

  function insertPlan(p) {
    if (!PLAN_STATES.includes(p.state ?? 'PREPARED')) throw Error(`unknown plan state ${p.state}`);
    db.prepare(`INSERT INTO lw_plans (plan_id, request_id, user_id, version, network, chain_id, owner_hex41, token_hex41,
      recipient_hex41, recipient_base58, virtual_recipient_base58, amount, amount_text, digest_hex, state, approval_expires_at_ms, expires_at_ms, created_at, updated_at,
      config_version)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(p.planId, p.requestId, p.userId, Number(p.version ?? 1), p.network, Number(p.chainId), p.ownerHex41, p.tokenHex41,
        p.recipientHex41, p.recipientBase58, p.virtualRecipientBase58 ?? null, String(p.amount), p.amountText, p.digestHex, p.state ?? 'PREPARED',
        p.approvalExpiresAtMs ?? null, Number(p.expiresAtMs), now(), now(), Number(p.configVersion ?? currentConfigVersion()));
    return getPlan(p.planId);
  }

  function getPlan(planId) {
    return planRow(db.prepare('SELECT * FROM lw_plans WHERE plan_id = ?').get(planId));
  }

  function getPlanByRequest(requestId) {
    return planRow(db.prepare('SELECT * FROM lw_plans WHERE request_id = ?').get(requestId));
  }

  function listOpenPlansForOwner(ownerHex41) {
    return db.prepare(`SELECT * FROM lw_plans WHERE owner_hex41 = ? AND state NOT IN (${sqlList(PLAN_FINAL)}) ORDER BY created_at`)
      .all(ownerHex41).map(planRow);
  }

  function updatePlan(planId, patch, { fromStates = null } = {}) {
    const cols = {
      state: 'state', approvedAt: 'approved_at', approvedByCredential: 'approved_by_credential',
      approvalExpiresAtMs: 'approval_expires_at_ms', sponsorId: 'sponsor_id', currentOperationId: 'current_operation_id', error: 'error',
    };
    const sets = [];
    const args = [];
    for (const [key, col] of Object.entries(cols)) {
      if (!(key in patch)) continue;
      sets.push(`${col} = ?`);
      args.push(patch[key] ?? null);
    }
    if (!sets.length) return false;
    let sql = `UPDATE lw_plans SET ${sets.join(', ')}, updated_at = ? WHERE plan_id = ?`;
    args.push(now(), planId);
    if (fromStates) {
      sql += ` AND state IN (${Array(fromStates.length).fill('?').join(',')})`;
      args.push(...fromStates);
    }
    return Number(db.prepare(sql).run(...args).changes) === 1;
  }

  /**
   * One write for a "确认转账" click: the requestId is still free, A has no open plan and no open resource task, the
   * session is still live, then the immutable plan is inserted already carrying its SESSION authorization.
   * Returns { existing } / { conflict } / { conflictTask } / { refused } without writing anything otherwise.
   */
  function createSessionAuthorizedPlan(p, { userId, sessionId, expiresAtMs }) {
    return tx(() => {
      const existing = planRow(db.prepare('SELECT * FROM lw_plans WHERE request_id = ?').get(p.requestId));
      if (existing) return { existing };
      const open = db.prepare(`SELECT * FROM lw_plans WHERE owner_hex41 = ? AND state NOT IN (${sqlList(PLAN_FINAL)}) ORDER BY created_at LIMIT 1`)
        .get(p.ownerHex41);
      if (open) return { conflict: planRow(open) };
      const task = db.prepare('SELECT sponsor_id, mode, approval_state FROM sponsor_tasks WHERE owner_hex41 = ? AND open_slot IS NOT NULL LIMIT 1')
        .get(p.ownerHex41);
      if (task) return { conflictTask: { sponsorId: task.sponsor_id, mode: task.mode, approvalState: task.approval_state } };
      const s = sessionRow(db.prepare('SELECT * FROM lw_sessions WHERE session_id = ?').get(sessionId));
      if (!s || s.revokedAt || s.userId !== userId || s.expiresAtMs < nowMs()) return { refused: '登录会话已失效，请重新用通行密钥登录' };
      if (p.userId !== userId) return { refused: '计划用户与授权用户不一致' };
      const at = now();
      db.prepare(`INSERT INTO lw_plans (plan_id, request_id, user_id, version, network, chain_id, owner_hex41, token_hex41,
        recipient_hex41, recipient_base58, virtual_recipient_base58, amount, amount_text, digest_hex, state, expires_at_ms, created_at, updated_at, config_version,
        authorization_method, authorized_user_id, authorized_session_id, authorized_at, authorization_expires_at_ms, authorized_plan_hash)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,'APPROVED',?,?,?,?,'SESSION',?,?,?,?,?)`)
        .run(p.planId, p.requestId, p.userId, Number(p.version ?? 1), p.network, Number(p.chainId), p.ownerHex41, p.tokenHex41,
          p.recipientHex41, p.recipientBase58, p.virtualRecipientBase58 ?? null, String(p.amount), p.amountText, p.digestHex, Number(p.expiresAtMs), at, at,
          currentConfigVersion(), userId, sessionId, at, Number(expiresAtMs), p.digestHex);
      return { plan: getPlan(p.planId) };
    });
  }

  /** Stop any further signing / first broadcast under this plan's authorization (cancel, logout follow-up). */
  function revokePlanAuthorization(planId) {
    return Number(db.prepare('UPDATE lw_plans SET authorization_revoked_at = ?, updated_at = ? WHERE plan_id = ? AND authorization_revoked_at IS NULL')
      .run(now(), now(), planId).changes) === 1;
  }

  return {
    tx,
    getFlag,
    setFlag,
    getSecret,
    putSecret,
    consumeSecret,
    rotateInitToken,
    getOwnerBinding,
    currentConfigVersion,
    getLease,
    acquireLease,
    renewLease,
    releaseLease,
    leaseHeldBy,
    pendingServerTransfers,
    getSigningOperation,
    getSigningClaim,
    claimSigning,
    beginServiceRun,
    endServiceRun,
    recordUnlock,
    closeUnlock,
    recordUnlockFailure,
    markSignAttemptSigned,
    markSignAttemptFailed,
    broadcastProvenanceProblems,
    releaseBroadcast,
    listSignAttempts,
    getUnlockEvent,
    getServiceRun,
    planProvenance,
    countUsers,
    getUser,
    getUserByUsername,
    listUsers,
    createInitialUserWithCredential,
    createVaultAdminUser,
    ensureTronlinkOwnerUser,
    insertCredential,
    getCredential,
    listCredentials,
    updateCredentialCounter,
    revokeCredential,
    revokeAllCredentials,
    insertChallenge,
    getChallenge,
    getChallengeByB64,
    consumeChallenge,
    createSession,
    getSession,
    getSessionByToken,
    revokeSession,
    revokeSessionsForUser,
    insertPlan,
    getPlan,
    getPlanByRequest,
    listOpenPlansForOwner,
    updatePlan,
    createSessionAuthorizedPlan,
    revokePlanAuthorization,
  };
}

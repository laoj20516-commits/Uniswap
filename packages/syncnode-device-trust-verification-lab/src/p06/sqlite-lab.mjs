/**
 * U06 / P06 — Device Trust Lab SQLite persistence via node:sqlite.
 * File DB under evidence tmp; account isolation; no formal flag flip.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';

export function sqliteDoesNotFlipFormal({persisted}) {
  return {
    persisted: persisted === true,
    DEVICE_TRUST_VERIFIED: false,
    note: 'DB persistence ≠ formal device trust / approval',
  };
}

function openLabDb(dbPath) {
  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY NOT NULL
    );
    CREATE TABLE IF NOT EXISTS credentials (
      id TEXT PRIMARY KEY NOT NULL,
      account_id TEXT NOT NULL REFERENCES accounts(id),
      status TEXT NOT NULL,
      revoked INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS evidence (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account_id TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      redacted INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS trust_state (
      account_id TEXT PRIMARY KEY NOT NULL,
      status TEXT NOT NULL,
      DEVICE_TRUST_VERIFIED INTEGER NOT NULL DEFAULT 0
    );
  `);
  return db;
}

export function runSqliteLabCases(baseDir = os.tmpdir()) {
  const cases = [];
  const dir = fs.mkdtempSync(path.join(baseDir, 'dtlab-sqlite-'));
  const dbPath = path.join(dir, 'device-trust-lab.sqlite');

  function push(name, pass, detail = {}) {
    cases.push({name, pass, ...detail});
  }

  try {
    let db = openLabDb(dbPath);

    // Persistence + account seed
    db.prepare('INSERT INTO accounts (id) VALUES (?)').run('AccountA');
    db.prepare('INSERT INTO accounts (id) VALUES (?)').run('AccountB');
    db.prepare(
      'INSERT INTO trust_state (account_id, status, DEVICE_TRUST_VERIFIED) VALUES (?, ?, 0)',
    ).run('AccountA', 'BOUND');
    push('persistence_insert_ok', true);

    // Transaction commit
    db.exec('BEGIN');
    db.prepare(
      'INSERT INTO credentials (id, account_id, status, revoked) VALUES (?, ?, ?, 0)',
    ).run('cred-A1', 'AccountA', 'VALID');
    db.exec('COMMIT');
    const cred = db.prepare('SELECT status FROM credentials WHERE id = ?').get('cred-A1');
    push('transaction_commit_ok', cred?.status === 'VALID');

    // Atomic rollback
    db.exec('BEGIN');
    db.prepare(
      'INSERT INTO credentials (id, account_id, status, revoked) VALUES (?, ?, ?, 0)',
    ).run('cred-rollback', 'AccountA', 'VALID');
    db.exec('ROLLBACK');
    const rolled = db.prepare('SELECT id FROM credentials WHERE id = ?').get('cred-rollback');
    push('atomicity_rollback_ok', rolled == null);

    // Crash recovery simulation: begin then close without commit
    db.exec('BEGIN');
    db.prepare(
      'INSERT INTO credentials (id, account_id, status, revoked) VALUES (?, ?, ?, 0)',
    ).run('cred-crash', 'AccountA', 'VALID');
    db.close();
    db = openLabDb(dbPath);
    const crashed = db.prepare('SELECT id FROM credentials WHERE id = ?').get('cred-crash');
    push('crash_recovery_uncommitted_absent', crashed == null);

    // Integrity check
    const integrity = db.prepare('PRAGMA integrity_check').get();
    const integrityOk =
      integrity &&
      (integrity.integrity_check === 'ok' || Object.values(integrity)[0] === 'ok');
    push('integrity_check_ok', integrityOk === true, {integrity});

    // Account isolation: B cannot see A's credential via scoped query
    db.prepare(
      'INSERT INTO credentials (id, account_id, status, revoked) VALUES (?, ?, ?, 0)',
    ).run('cred-B1', 'AccountB', 'VALID');
    const leak = db
      .prepare('SELECT id FROM credentials WHERE account_id = ? AND id = ?')
      .get('AccountB', 'cred-A1');
    const own = db
      .prepare('SELECT id FROM credentials WHERE account_id = ? AND id = ?')
      .get('AccountA', 'cred-A1');
    push('account_isolation_ok', leak == null && own?.id === 'cred-A1');

    // Credential lifecycle revoke
    db.prepare('UPDATE credentials SET status = ?, revoked = 1 WHERE id = ?').run(
      'REVOKED',
      'cred-A1',
    );
    const rev = db.prepare('SELECT status, revoked FROM credentials WHERE id = ?').get('cred-A1');
    push('credential_lifecycle_revoke_ok', rev?.status === 'REVOKED' && rev?.revoked === 1);

    // Evidence storage redacted
    const evidencePayload = {
      DEVICE_TRUST_VERIFIED: false,
      secrets: '[REDACTED]',
      wallet: '[REDACTED]',
    };
    db.prepare(
      'INSERT INTO evidence (account_id, payload_json, redacted) VALUES (?, ?, 1)',
    ).run('AccountA', JSON.stringify(evidencePayload));
    const ev = db.prepare('SELECT payload_json, redacted FROM evidence WHERE account_id = ?').get(
      'AccountA',
    );
    const parsed = JSON.parse(ev.payload_json);
    push(
      'evidence_storage_redacted_ok',
      ev.redacted === 1 &&
        parsed.DEVICE_TRUST_VERIFIED === false &&
        parsed.secrets === '[REDACTED]',
    );

    // Restart recovery consistency
    db.close();
    db = openLabDb(dbPath);
    const state = db
      .prepare('SELECT status, DEVICE_TRUST_VERIFIED FROM trust_state WHERE account_id = ?')
      .get('AccountA');
    push(
      'restart_recovery_ok',
      state?.status === 'BOUND' && state?.DEVICE_TRUST_VERIFIED === 0,
    );

    const gate = sqliteDoesNotFlipFormal({persisted: true});
    push('sqlite_ok_does_not_flip_formal_verified', gate.DEVICE_TRUST_VERIFIED === false);

    db.close();
  } finally {
    try {
      fs.rmSync(dir, {recursive: true, force: true});
    } catch {
      /* ignore */
    }
  }

  const ok = cases.every((c) => c.pass);
  return {
    ok,
    engine: 'node:sqlite DatabaseSync',
    cases,
    formalPassAdded: false,
    REPLACE_R5591: false,
  };
}

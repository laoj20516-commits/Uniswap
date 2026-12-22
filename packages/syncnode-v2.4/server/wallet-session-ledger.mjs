import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { resolveNetwork } from './network-registry.mjs';
import { defaultAcl, ensurePrivateDir } from '../../sync-node-tron/scripts/local-wallet-keyfile.mjs';

export function openWalletSessionLedger(file, { writer = false } = {}) {
  if (!file) return null;
  if (!path.isAbsolute(file)) throw Error('SYNCNODE_WALLET_SESSION_DB must be an absolute path');
  ensurePrivateDir(path.dirname(file), { acl: defaultAcl(), repoRoot: path.resolve(import.meta.dirname, '../../..') });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS verified_wallet_sessions (
      id TEXT PRIMARY KEY, owner TEXT NOT NULL, expires_at INTEGER NOT NULL,
      revoked_at INTEGER, evidence TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS observed_wallet_networks (
      network TEXT NOT NULL, pair_id TEXT NOT NULL, address TEXT NOT NULL,
      expires_at INTEGER NOT NULL, approval TEXT NOT NULL,
      PRIMARY KEY (network, pair_id)
    );
    CREATE INDEX IF NOT EXISTS observed_wallet_networks_expiry ON observed_wallet_networks(expires_at);
    CREATE INDEX IF NOT EXISTS verified_wallet_sessions_owner ON verified_wallet_sessions(owner, expires_at);
  `);
  if (writer) {
    db.prepare('UPDATE verified_wallet_sessions SET revoked_at = ? WHERE revoked_at IS NULL').run(Date.now());
    db.exec('DELETE FROM observed_wallet_networks');
  }
  const putNetwork = db.prepare(`
    INSERT INTO observed_wallet_networks VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(network, pair_id) DO UPDATE SET address=excluded.address,
      expires_at=excluded.expires_at, approval=excluded.approval
  `);
  const removeNetwork = db.prepare('DELETE FROM observed_wallet_networks WHERE network = ? AND pair_id = ?');
  const purgeNetworks = db.prepare('DELETE FROM observed_wallet_networks WHERE expires_at <= ?');
  const networks = db.prepare('SELECT address, expires_at, approval FROM observed_wallet_networks WHERE network = ? AND expires_at > ? ORDER BY expires_at DESC LIMIT 20');
  const insert = db.prepare('INSERT INTO verified_wallet_sessions (id, owner, expires_at, evidence) VALUES (?, ?, ?, ?)');
  const get = db.prepare('SELECT evidence FROM verified_wallet_sessions WHERE id = ? AND revoked_at IS NULL AND expires_at > ?');
  const list = db.prepare('SELECT evidence FROM verified_wallet_sessions WHERE owner = ? AND revoked_at IS NULL AND expires_at > ? ORDER BY rowid DESC LIMIT 20');
  const revoke = db.prepare('UPDATE verified_wallet_sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL');
  return {
    observeNetwork(network, id, scope, now) {
      if (!writer) throw Error('Wallet observation writer required');
      resolveNetwork(network);
      if (!scope || scope.chain !== network || scope.expiresAt <= now) {
        removeNetwork.run(network, id);
        return;
      }
      const { methods, events } = scope;
      purgeNetworks.run(now);
      putNetwork.run(network, id, scope.address, scope.expiresAt, JSON.stringify({ methods, events }));
    },
    networkSessions(network, now) {
      resolveNetwork(network);
      return networks.all(network, now).map(row => ({
        network, address: row.address, expiresAt: row.expires_at, ...JSON.parse(row.approval),
      }));
    },
    record(evidence) {
      insert.run(evidence.sessionId, evidence.owner, evidence.expiresAt, JSON.stringify(evidence));
    },
    get(id, now) {
      const row = get.get(id, now);
      return row ? JSON.parse(row.evidence) : null;
    },
    forOwner(owner, now) {
      return list.all(owner, now).map(row => JSON.parse(row.evidence));
    },
    revoke(id, now) { revoke.run(now, id); },
    close() { db.close(); },
  };
}

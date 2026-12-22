import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { openSponsorStore } from '../scripts/resource-sponsor-store.mjs';
import { missingProvenanceSchema } from '../scripts/local-wallet-store.mjs';
import {
  DEFAULT_PORT, INSTANCE_OWNER_ENV, instanceOwnerConfigProblems, migrateInstanceProvenanceSchema, parseAdminArgs,
  parseServerArgs, resolveInstancePaths,
} from '../scripts/local-wallet-instance.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILE_KEYS = ['ownerEnvFile', 'dbFile', 'stateFile', 'logFile', 'initTokenFile', 'progressFile', 'keyDir'];

const tmpDir = (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lw-inst-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};
const inside = (child, parent) => {
  const rel = path.relative(parent, child);
  return rel === '' || (!!rel && !rel.startsWith('..') && !path.isAbsolute(rel));
};

test('should keep the historical paths for the default instance', (t) => {
  const env = { LOCALAPPDATA: tmpDir(t) };
  const p = resolveInstancePaths({ root, env });
  const cache = path.join(root, 'cache');
  assert.equal(p.instance, null);
  assert.equal(p.sharedEnvFile, path.resolve(root, '..', 'tron-policy', '.env'));
  assert.equal(p.ownerEnvFile, p.sharedEnvFile);
  assert.equal(p.dbFile, path.join(cache, 'nile-resource-sponsor.sqlite'));
  assert.equal(p.stateFile, path.join(cache, 'nile-passkey-state.json'));
  assert.equal(p.logFile, path.join(cache, 'nile-passkey-log.jsonl'));
  assert.equal(p.initTokenFile, path.join(cache, 'local-wallet-init-token.txt'));
  assert.equal(p.progressFile, path.join(cache, 'local-wallet-setup.json'));
  assert.equal(p.keyDir, path.join(env.LOCALAPPDATA, 'SyncNodeTron', 'local-wallet'));
  assert.equal(p.sessionCookie, 'lw_session');
});

test('should keep every file of a test instance in its own directory, apart from the default instance', (t) => {
  const env = { LOCALAPPDATA: tmpDir(t) };
  const legacy = resolveInstancePaths({ root, env });
  const p = resolveInstancePaths({ root, instance: 'wallet5', env });
  assert.equal(p.dir, path.join(env.LOCALAPPDATA, 'SyncNodeTron', 'instances', 'wallet5'));
  assert.equal(p.ownerEnvFile, path.join(p.dir, INSTANCE_OWNER_ENV));
  assert.equal(p.sharedEnvFile, legacy.sharedEnvFile, 'Nile / R settings stay shared and read-only');
  assert.notEqual(p.ownerEnvFile, p.sharedEnvFile, "A's config is never written to the shared .env");
  for (const k of FILE_KEYS) {
    assert.ok(inside(p[k], p.dir), `${k} is inside the instance directory`);
    assert.notEqual(p[k].toLowerCase(), legacy[k].toLowerCase(), `${k} differs from the default instance`);
  }
  assert.ok(!inside(p.keyDir, legacy.keyDir) && !inside(legacy.keyDir, p.keyDir), 'key directories do not nest');
  assert.ok(!inside(p.dir, p.repoRoot), 'the instance directory is outside the repository');
  assert.notEqual(p.sessionCookie, legacy.sessionCookie, 'localhost cookies are not port-scoped');
});

test('should refuse malformed instance names deterministically', (t) => {
  const env = { LOCALAPPDATA: tmpDir(t) };
  for (const bad of ['', 'Wallet5', '../x', 'a/b', 'a_b', 'default', '-a', 'a'.repeat(33), 5]) {
    assert.throws(() => resolveInstancePaths({ root, instance: bad, env }), { code: 'INSTANCE_NAME' }, String(bad));
  }
});

test('should refuse an instance directory that overlaps the repository or its cache', () => {
  const env = { LOCALAPPDATA: path.join(root, 'cache', 'fake-localappdata') };
  assert.throws(() => resolveInstancePaths({ root, instance: 'wallet5', env }), { code: 'INSTANCE_PATH' });
});

test('should refuse to guess a private directory when LOCALAPPDATA and HOME are unset', () => {
  assert.throws(() => resolveInstancePaths({ root, instance: 'wallet5', env: {} }), { code: 'KEY_DIR_UNKNOWN' });
});

test("should accept only a key file inside the instance's own key directory", (t) => {
  const env = { LOCALAPPDATA: tmpDir(t) };
  const legacy = resolveInstancePaths({ root, env });
  const p = resolveInstancePaths({ root, instance: 'wallet5', env });
  const fwd = (f) => f.replace(/\\/g, '/');
  const own = `NILE_LOCAL_WALLET_OWNER=TXV32sBLxTsVAyAcsJrpdFdrFxGvonZiW9\nNILE_LOCAL_WALLET_OWNER_KEY_FILE="${fwd(path.join(p.keyDir, 'local-wallet-owner.key'))}"\n`;
  assert.deepEqual(instanceOwnerConfigProblems(p, own), []);
  assert.deepEqual(instanceOwnerConfigProblems(p, ''), [], 'unconfigured is not a problem');

  const defaultKey = `NILE_LOCAL_WALLET_OWNER=TXV32sBLxTsVAyAcsJrpdFdrFxGvonZiW9\nNILE_LOCAL_WALLET_OWNER_KEY_FILE="${fwd(path.join(legacy.keyDir, 'local-wallet-owner.key'))}"\n`;
  assert.equal(instanceOwnerConfigProblems(p, defaultKey).length, 1, "the default instance's key directory is refused");
  const elsewhere = `NILE_LOCAL_WALLET_OWNER_KEY_FILE="${fwd(path.join(p.dir, 'other.key'))}"\n`;
  assert.equal(instanceOwnerConfigProblems(p, elsewhere).length, 1, 'outside keys/ is refused');
  const inline = `NILE_LOCAL_WALLET_OWNER=TXV32sBLxTsVAyAcsJrpdFdrFxGvonZiW9\nNILE_LOCAL_WALLET_OWNER_KEY=${'11'.repeat(32)}\n`;
  assert.equal(instanceOwnerConfigProblems(p, inline).length, 1, 'an inline key is refused');
  const emptyInline = `NILE_LOCAL_WALLET_OWNER=TXV32sBLxTsVAyAcsJrpdFdrFxGvonZiW9\nNILE_LOCAL_WALLET_OWNER_KEY=\n`;
  assert.equal(instanceOwnerConfigProblems(p, emptyInline).length, 1, 'an empty inline key line is refused too');

  assert.deepEqual(instanceOwnerConfigProblems(legacy, defaultKey), [], 'the default instance is not restricted here');
});

test("should accept a vault only inside the instance's own directory", (t) => {
  const env = { LOCALAPPDATA: tmpDir(t) };
  const legacy = resolveInstancePaths({ root, env });
  const p = resolveInstancePaths({ root, instance: 'wallet5', env });
  const fwd = (f) => f.replace(/\\/g, '/');
  const vault = (file) => `NILE_LOCAL_WALLET_OWNER=TXV32sBLxTsVAyAcsJrpdFdrFxGvonZiW9\nNILE_LOCAL_WALLET_VAULT_FILE="${fwd(file)}"\nNILE_LOCAL_WALLET_VAULT_ID=vault-1\n`;
  assert.deepEqual(instanceOwnerConfigProblems(p, vault(path.join(p.dir, 'local-wallet.vault.json'))), []);
  assert.equal(instanceOwnerConfigProblems(p, vault(path.join(legacy.dir, 'local-wallet.vault.json'))).length, 1, "the default instance's vault is refused");
});

test('should parse server arguments and require a separate port for a test instance', () => {
  assert.deepEqual(parseServerArgs([]), { port: DEFAULT_PORT, broadcastEnabled: false, instance: null });
  assert.deepEqual(parseServerArgs(['--enable-broadcast']), { port: DEFAULT_PORT, broadcastEnabled: true, instance: null });
  assert.deepEqual(parseServerArgs(['--instance', 'wallet5', '--port', '8793']), { port: 8793, broadcastEnabled: false, instance: 'wallet5' });
  assert.throws(() => parseServerArgs(['--instance', 'wallet5']), /needs its own --port/);
  assert.throws(() => parseServerArgs(['--instance', 'wallet5', '--port', String(DEFAULT_PORT)]), /cannot use port 8792/);
  assert.throws(() => parseServerArgs(['--port', '80']), /1024-65535/);
  assert.throws(() => parseServerArgs(['--port', 'abc']), /1024-65535/);
  assert.throws(() => parseServerArgs(['--instance']), /Unknown argument/);
  assert.throws(() => parseServerArgs(['--broadcast']), /Unknown argument/);
});

test('should parse admin arguments with --instance anywhere after the command', () => {
  assert.deepEqual(parseAdminArgs([]), { cmd: 'status', instance: null, flags: new Set(), options: {} });
  const a = parseAdminArgs(['setup-web', '--no-browser', '--instance', 'wallet5']);
  assert.equal(a.cmd, 'setup-web');
  assert.equal(a.instance, 'wallet5');
  assert.deepEqual([...a.flags], ['--no-browser']);
  assert.throws(() => parseAdminArgs(['check', '--instance']), { code: 'INSTANCE_NAME' });
  const v = parseAdminArgs(['tronlink-verify', '--profile', 'Profile 29', '--owner', 'Tabc']);
  assert.deepEqual(v.options, { profile: 'Profile 29', owner: 'Tabc' });
  assert.throws(() => parseAdminArgs(['tronlink-verify', '--profile']), { code: 'OPTION_VALUE' });
  assert.throws(() => parseAdminArgs(['tronlink-verify', '--profile', '--owner', 'T']), { code: 'OPTION_VALUE' });
});

test('should read only the instance database when admin status runs with --instance', (t) => {
  const localAppData = tmpDir(t);
  const run = (...args) => JSON.parse(execFileSync(process.execPath, ['--no-warnings', 'scripts/local-wallet-admin.mjs', 'status', ...args], {
    cwd: root, env: { ...process.env, LOCALAPPDATA: localAppData }, encoding: 'utf8', windowsHide: true,
  }));
  const inst = run('--instance', 'wallet5');
  const expected = resolveInstancePaths({ root, instance: 'wallet5', env: { LOCALAPPDATA: localAppData } });
  assert.equal(inst.instance, 'wallet5');
  assert.equal(inst.databaseFile, expected.dbFile);
  assert.equal(inst.databaseFound, false);
  assert.deepEqual(inst.users, []);
  assert.equal(fs.existsSync(expected.dir), false, 'status creates nothing');
});

test('should refuse to migrate the default instance and leave its database untouched', (t) => {
  // A stand-in for the default database: the real one lives in cache/ and must never be opened by a test.
  const dbFile = path.join(tmpDir(t), 'nile-resource-sponsor.sqlite');
  openSponsorStore({ file: dbFile }).close();
  const bytes = fs.readFileSync(dbFile);
  for (const instance of [null, undefined, '']) {
    assert.throws(() => migrateInstanceProvenanceSchema({ instance, dbFile }), (e) => e.code === 'USAGE');
  }
  assert.deepEqual(fs.readFileSync(dbFile), bytes);
});

test('should add only the provenance audit schema to an existing test-instance database with admin migrate', (t) => {
  const localAppData = tmpDir(t);
  const env = { ...process.env, LOCALAPPDATA: localAppData };
  const migrate = (...args) => spawnSync(process.execPath, ['--no-warnings', 'scripts/local-wallet-admin.mjs', 'migrate', ...args], {
    cwd: root, env, encoding: 'utf8', windowsHide: true,
  });
  const paths = resolveInstancePaths({ root, instance: 'wallet5', env: { LOCALAPPDATA: localAppData } });

  const noDb = migrate('--instance', 'wallet5');
  assert.equal(noDb.status, 1);
  assert.match(noDb.stderr, /NO_DATABASE/);
  assert.equal(fs.existsSync(paths.dbFile), false, 'migrate never creates a database');

  // A database from before the audit feature: sponsor ledger plus an old-style claim row.
  fs.mkdirSync(paths.dir, { recursive: true });
  openSponsorStore({ file: paths.dbFile }).close();
  const old = new DatabaseSync(paths.dbFile);
  old.exec('CREATE TABLE lw_sign_claims (operation_id TEXT PRIMARY KEY, plan_id TEXT NOT NULL, tx_id TEXT NOT NULL, holder TEXT NOT NULL, config_version INTEGER NOT NULL, claimed_at TEXT NOT NULL)');
  old.prepare('INSERT INTO lw_sign_claims VALUES (?,?,?,?,?,?)').run('op-old', 'plan-old', 'ab'.repeat(32), 'holder', 1, '2026-10-28T00:00:00.000Z');
  assert.deepEqual(missingProvenanceSchema(old), [
    'lw_service_runs', 'lw_unlock_events', 'lw_unlock_failures', 'lw_sign_attempts',
    'lw_sign_claims.run_id', 'lw_sign_claims.unlock_id', 'lw_sign_claims.key_source', 'lw_sign_claims.source_version',
  ]);
  old.close();

  const first = migrate('--instance', 'wallet5');
  assert.equal(first.status, 0, first.stderr);
  assert.match(first.stdout, /缺少 lw_service_runs/);
  assert.match(first.stdout, /迁移完成/);

  const db = new DatabaseSync(paths.dbFile, { readOnly: true });
  try {
    assert.deepEqual(missingProvenanceSchema(db), []);
    const claim = db.prepare('SELECT * FROM lw_sign_claims').all();
    assert.equal(claim.length, 1, 'existing rows are kept');
    assert.equal(claim[0].tx_id, 'ab'.repeat(32));
    assert.equal(claim[0].run_id, null, 'old claims are not given a provenance after the fact');
    for (const table of ['lw_service_runs', 'lw_unlock_events', 'lw_unlock_failures', 'lw_sign_attempts']) {
      assert.equal(db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n, 0, `${table} starts empty`);
    }
  } finally {
    db.close();
  }

  const again = migrate('--instance', 'wallet5');
  assert.equal(again.status, 0);
  assert.match(again.stdout, /已齐全，未改动数据库/);
});

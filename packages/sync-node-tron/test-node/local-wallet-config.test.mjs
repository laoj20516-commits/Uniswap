import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readEnvValue } from '../scripts/chain.mjs';
import {
  ENV_KEY, ENV_KEY_FILE, ENV_OWNER, ENV_TRONLINK_KEYRING_FILE, ENV_VAULT_FILE, ENV_VAULT_ID, LocalWalletConfigError, formatEnvPathValue, parseEnvDocument, planEnvUpdate,
  readEnvText, removeStaleEnvTemps, renderEnvDocument, resolveLocalWalletConfig, sha256Hex, verifyEnvUpdate, writeEnvAtomically,
} from '../scripts/local-wallet-config.mjs';

const TEST_KEY = 'ab'.repeat(32);
const A = 'TXX5AmtQzq8BAo9yny31hAWXmgoHK5CUyx';

const tmpDir = (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lw-config-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};
const tempsIn = (dir) => fs.readdirSync(dir).filter((n) => n.includes('.lw-tmp-'));

test('should keep BOM, CRLF, comments and missing final newline byte for byte when re-rendered', () => {
  for (const text of ['\uFEFF# c\r\nA=1\r\n\r\nB="x y"\r\n', 'A=1\nB=2', '', '# only\n']) {
    assert.equal(renderEnvDocument(parseEnvDocument(text)), text);
  }
});

test('should report duplicates, export syntax, key-source conflict, missing owner and relative key file', () => {
  const codes = (text) => resolveLocalWalletConfig(text).problems.map((p) => p.code).sort();
  assert.deepEqual(codes(`${ENV_OWNER}=${A}\n${ENV_OWNER}=${A}\n${ENV_KEY_FILE}=C:/k/key\n`), ['ENV_DUPLICATE']);
  assert.deepEqual(codes(`export ${ENV_OWNER}=${A}\n${ENV_KEY_FILE}=C:/k/key\n`), ['ENV_EXPORT_SYNTAX']);
  assert.deepEqual(codes(`${ENV_OWNER}=${A}\n${ENV_KEY}=${TEST_KEY}\n${ENV_KEY_FILE}=C:/k/key\n`), ['KEY_SOURCE_CONFLICT']);
  assert.deepEqual(codes(`${ENV_KEY_FILE}=C:/k/key\n`), ['OWNER_MISSING']);
  assert.deepEqual(codes(`${ENV_OWNER}=${A}\n${ENV_KEY_FILE}=key.txt\n`), ['KEY_FILE_NOT_ABSOLUTE']);
});

test('should never expose the env key value in the resolved config or its problems', () => {
  const cfg = resolveLocalWalletConfig(`${ENV_OWNER}=${A}\n${ENV_KEY}=${TEST_KEY}\n${ENV_KEY_FILE}=C:/k/key\n`);
  assert.equal(cfg.envKeyPresent, true);
  assert.equal(JSON.stringify(cfg).includes(TEST_KEY), false);
});

test('should report a complete FILE config and nothing configured for an unrelated .env', () => {
  const cfg = resolveLocalWalletConfig(`TRONGRID_API_KEY=x\n${ENV_OWNER}=${A}\n${ENV_KEY_FILE}="C:/Users/me/key"\n`);
  assert.equal(cfg.complete, true);
  assert.equal(cfg.keySource, 'FILE');
  assert.equal(cfg.keyFile, 'C:/Users/me/key');
  const none = resolveLocalWalletConfig('TRONGRID_API_KEY=x\n');
  assert.equal(none.anyConfigured, false);
  assert.equal(none.complete, false);
});

const VAULT_LINES = `${ENV_VAULT_FILE}="C:/Users/me/vault/local-wallet.vault.json"\n${ENV_VAULT_ID}=vault-1\n`;
const TRONLINK_LINE = `${ENV_TRONLINK_KEYRING_FILE}="C:/Users/me/keys/local-wallet-tronlink-keyring.json"\n`;
const SOURCE_LINES = {
  ENV: `${ENV_KEY}=${TEST_KEY}\n`,
  FILE: `${ENV_KEY_FILE}="C:/Users/me/key"\n`,
  VAULT: `${ENV_VAULT_FILE}="C:/Users/me/vault/local-wallet.vault.json"\n`,
  TRONLINK: TRONLINK_LINE,
};

test('should report a complete VAULT config with its trusted vault id', () => {
  const cfg = resolveLocalWalletConfig(`${ENV_OWNER}=${A}\n${VAULT_LINES}`);
  assert.deepEqual(cfg.problems, []);
  assert.equal(cfg.complete, true);
  assert.equal(cfg.keySource, 'VAULT');
  assert.equal(cfg.vaultFile, 'C:/Users/me/vault/local-wallet.vault.json');
  assert.equal(cfg.vaultId, 'vault-1');
  assert.equal(cfg.keyFile, null);
  assert.equal(cfg.envKeyPresent, false);
});

test('should report a complete TRONLINK config', () => {
  const cfg = resolveLocalWalletConfig(`${ENV_OWNER}=${A}\n${TRONLINK_LINE}`);
  assert.deepEqual(cfg.problems, []);
  assert.equal(cfg.complete, true);
  assert.equal(cfg.keySource, 'TRONLINK');
  assert.equal(cfg.tronlinkKeyringFile, 'C:/Users/me/keys/local-wallet-tronlink-keyring.json');
  assert.equal(cfg.vaultFile, null);
  assert.equal(cfg.keyFile, null);
  assert.equal(cfg.envKeyPresent, false);
});

test('should refuse every combination of ENV, FILE, VAULT and TRONLINK and choose no key source', () => {
  const combos = [
    ['ENV', 'FILE'], ['ENV', 'VAULT'], ['FILE', 'VAULT'], ['ENV', 'FILE', 'VAULT'],
    ['ENV', 'TRONLINK'], ['FILE', 'TRONLINK'], ['VAULT', 'TRONLINK'], ['ENV', 'FILE', 'TRONLINK'],
  ];
  for (const combo of combos) {
    const text = `${ENV_OWNER}=${A}\n${combo.map((s) => SOURCE_LINES[s]).join('')}${combo.includes('VAULT') ? `${ENV_VAULT_ID}=vault-1\n` : ''}`;
    const cfg = resolveLocalWalletConfig(text);
    assert.deepEqual(cfg.problems.map((p) => p.code), ['KEY_SOURCE_CONFLICT'], combo.join('+'));
    assert.equal(cfg.keySource, null, `${combo.join('+')} must not pick a source`);
    assert.equal(cfg.complete, false);
    assert.deepEqual(cfg.definedKeySources.sort(), [...combo].sort());
  }
});

test('should treat an empty key-source definition as defined: reported, conflicting, never a silent fallback', () => {
  const codes = (text) => resolveLocalWalletConfig(text).problems.map((p) => p.code).sort();
  for (const name of [ENV_KEY, ENV_KEY_FILE, ENV_VAULT_FILE, ENV_TRONLINK_KEYRING_FILE]) {
    const alone = resolveLocalWalletConfig(`${ENV_OWNER}=${A}\n${name}=\n`);
    assert.ok(alone.problems.some((p) => p.code === 'ENV_EMPTY' && p.name === name), name);
    assert.equal(alone.keySource, null, name);
    assert.equal(alone.anyConfigured, true, `${name}= alone still counts as configured`);
  }
  const emptyKeyBesideVault = resolveLocalWalletConfig(`${ENV_OWNER}=${A}\n${ENV_KEY}=\n${VAULT_LINES}`);
  assert.deepEqual(emptyKeyBesideVault.problems.map((p) => p.code).sort(), ['ENV_EMPTY', 'KEY_SOURCE_CONFLICT']);
  assert.equal(emptyKeyBesideVault.keySource, null, 'an empty ENV line next to VAULT does not let VAULT win');

  const emptyFileBesideEnv = resolveLocalWalletConfig(`${ENV_OWNER}=${A}\n${ENV_KEY}=${TEST_KEY}\n${ENV_KEY_FILE}=""\n`);
  assert.equal(emptyFileBesideEnv.keySource, null, 'an empty FILE line next to ENV does not let ENV win');
  assert.deepEqual(codes(`${ENV_OWNER}=${A}\n${ENV_VAULT_FILE}="C:/v.json"\n${ENV_VAULT_ID}=\n`), ['ENV_EMPTY']);
});

test('should refuse duplicated vault lines and incomplete or malformed vault settings', () => {
  const codes = (text) => resolveLocalWalletConfig(text).problems.map((p) => p.code).sort();
  const dup = resolveLocalWalletConfig(`${ENV_OWNER}=${A}\n${VAULT_LINES}${ENV_VAULT_FILE}="C:/other.json"\n`);
  assert.deepEqual(dup.problems.map((p) => p.code), ['ENV_DUPLICATE']);
  assert.equal(dup.keySource, null);
  assert.deepEqual(codes(`${ENV_OWNER}=${A}\n${SOURCE_LINES.VAULT}`), ['VAULT_ID_MISSING']);
  assert.deepEqual(codes(`${ENV_OWNER}=${A}\n${SOURCE_LINES.FILE}${ENV_VAULT_ID}=vault-1\n`), ['VAULT_ID_WITHOUT_VAULT']);
  assert.deepEqual(codes(`${ENV_OWNER}=${A}\n${SOURCE_LINES.VAULT}${ENV_VAULT_ID}=bad id!\n`), ['VAULT_ID_FORMAT']);
  assert.deepEqual(codes(`${ENV_OWNER}=${A}\n${ENV_VAULT_FILE}=vault.json\n${ENV_VAULT_ID}=vault-1\n`), ['VAULT_FILE_NOT_ABSOLUTE']);
  assert.deepEqual(codes(VAULT_LINES), ['OWNER_MISSING']);
  assert.deepEqual(codes(TRONLINK_LINE), ['OWNER_MISSING']);
  assert.deepEqual(codes(`${ENV_OWNER}=${A}\n${ENV_TRONLINK_KEYRING_FILE}=relative.json\n`), ['TRONLINK_FILE_NOT_ABSOLUTE']);
  for (const text of [`${ENV_OWNER}=${A}\n${SOURCE_LINES.VAULT}`, VAULT_LINES, TRONLINK_LINE]) {
    assert.equal(resolveLocalWalletConfig(text).complete, false);
  }
});

test('should quote paths with spaces and Chinese so readEnvValue reads back the same path', (t) => {
  const dir = tmpDir(t);
  const keyPath = path.join(dir, '本地 钱包', 'local-wallet-owner.key');
  const value = formatEnvPathValue(keyPath);
  assert.match(value, /^".*"$/);
  assert.equal(value.includes('\\'), false);
  const envFile = path.join(dir, '.env');
  fs.writeFileSync(envFile, `${ENV_KEY_FILE}=${value}\n`);
  assert.equal(path.resolve(readEnvValue(envFile, ENV_KEY_FILE)), path.resolve(keyPath));
  assert.equal(readEnvText(fs.readFileSync(envFile, 'utf8'), ENV_KEY_FILE), keyPath.replace(/\\/g, '/'));
});

test('should refuse paths that .env cannot represent safely', () => {
  for (const bad of ['relative/key', 'C:/a"b/key', "C:/a'b/key", 'C:/a$b/key', 'C:/a#b/key', 'C:/a\nb/key']) {
    assert.throws(() => formatEnvPathValue(bad), (e) => e instanceof LocalWalletConfigError && e.code === 'ENV_PATH_INVALID');
  }
});

test('should append missing names, leave equal values alone and refuse different or duplicate values', () => {
  const base = '# keep\r\nTRONGRID_API_KEY=x\r\n';
  const plan = planEnvUpdate(base, { set: { [ENV_OWNER]: A } });
  assert.equal(plan.text, `${base}${ENV_OWNER}=${A}\r\n`);
  assert.equal(planEnvUpdate(plan.text, { set: { [ENV_OWNER]: A } }).changed, false);
  assert.throws(() => planEnvUpdate(plan.text, { set: { [ENV_OWNER]: 'TOther' } }), { code: 'ENV_VALUE_DIFFERS' });
  assert.throws(() => planEnvUpdate(`${ENV_OWNER}=${A}\n${ENV_OWNER}=${A}\n`, { set: { [ENV_OWNER]: A } }), { code: 'ENV_DUPLICATE' });
  assert.throws(() => planEnvUpdate(`export ${ENV_OWNER}=${A}\n`, { set: { [ENV_OWNER]: A } }), { code: 'ENV_EXPORT_SYNTAX' });
});

test('should add a final newline before appending to a file that lacked one', () => {
  const plan = planEnvUpdate('A=1', { set: { [ENV_OWNER]: A } });
  assert.equal(plan.text, `A=1\n${ENV_OWNER}=${A}\n`);
});

test('should reject an update that changes an untouched line', () => {
  const before = 'A=1\nB=2\n';
  assert.throws(() => verifyEnvUpdate(before, `A=1\nB=3\n${ENV_OWNER}=${A}\n`, { [ENV_OWNER]: A }, readEnvText), { code: 'ENV_VERIFY_FAILED' });
  verifyEnvUpdate(before, `A=1\nB=2\n${ENV_OWNER}=${A}\n`, { [ENV_OWNER]: A }, readEnvText);
});

test('should replace .env atomically and restrict the temp before any content is written', (t) => {
  const dir = tmpDir(t);
  const file = path.join(dir, '.env');
  fs.writeFileSync(file, 'SECRET_OTHER=1\n');
  const before = fs.readFileSync(file);
  const sizesAtRestrict = [];
  writeEnvAtomically({
    file,
    expectedSha256: sha256Hex(before),
    nextText: `SECRET_OTHER=1\n${ENV_OWNER}=${A}\n`,
    restrict: (tmp) => sizesAtRestrict.push(fs.statSync(tmp).size),
    verify: (text) => verifyEnvUpdate(before.toString('utf8'), text, { [ENV_OWNER]: A }, readEnvText),
  });
  assert.deepEqual(sizesAtRestrict, [0]);
  assert.equal(fs.readFileSync(file, 'utf8'), `SECRET_OTHER=1\n${ENV_OWNER}=${A}\n`);
  assert.deepEqual(tempsIn(dir), []);
});

test('should refuse and keep the file when .env changed after it was read', (t) => {
  const dir = tmpDir(t);
  const file = path.join(dir, '.env');
  fs.writeFileSync(file, 'A=1\n');
  const digest = sha256Hex(fs.readFileSync(file));
  fs.writeFileSync(file, 'A=1\nEDITED=1\n');
  assert.throws(() => writeEnvAtomically({ file, expectedSha256: digest, nextText: 'A=1\nX=1\n' }), { code: 'ENV_CHANGED' });
  assert.equal(fs.readFileSync(file, 'utf8'), 'A=1\nEDITED=1\n');
  assert.deepEqual(tempsIn(dir), []);
});

test('should refuse when .env changes while the temp is being prepared, and remove the temp', (t) => {
  const dir = tmpDir(t);
  const file = path.join(dir, '.env');
  fs.writeFileSync(file, 'A=1\n');
  const digest = sha256Hex(fs.readFileSync(file));
  assert.throws(() => writeEnvAtomically({
    file, expectedSha256: digest, nextText: 'A=1\nX=1\n',
    verify: () => fs.appendFileSync(file, 'RACE=1\n'),
  }), { code: 'ENV_CHANGED' });
  assert.equal(fs.readFileSync(file, 'utf8'), 'A=1\nRACE=1\n');
  assert.deepEqual(tempsIn(dir), []);
});

test('should stop retrying a locked rename when .env is edited between attempts, keeping the edit', (t) => {
  const dir = tmpDir(t);
  const file = path.join(dir, '.env');
  fs.writeFileSync(file, 'A=1\n');
  const digest = sha256Hex(fs.readFileSync(file));
  const rename = t.mock.method(fs, 'renameSync', (from, to) => {
    fs.writeFileSync(file, 'A=1\nEDITED_WHILE_LOCKED=1\n');
    throw Object.assign(Error('resource busy'), { code: 'EBUSY' });
  });
  assert.throws(() => writeEnvAtomically({ file, expectedSha256: digest, nextText: 'A=1\nX=1\n' }), { code: 'ENV_CHANGED' });
  assert.equal(rename.mock.callCount(), 1, 'the second attempt stops before renaming');
  rename.mock.restore();
  assert.equal(fs.readFileSync(file, 'utf8'), 'A=1\nEDITED_WHILE_LOCKED=1\n');
  assert.deepEqual(tempsIn(dir), []);
});

test('should replace .env after a transient lock when nothing else changed it', (t) => {
  const dir = tmpDir(t);
  const file = path.join(dir, '.env');
  fs.writeFileSync(file, 'A=1\n');
  const digest = sha256Hex(fs.readFileSync(file));
  const realRename = fs.renameSync;
  let calls = 0;
  t.mock.method(fs, 'renameSync', (from, to) => {
    calls += 1;
    if (calls === 1) throw Object.assign(Error('resource busy'), { code: 'EBUSY' });
    return realRename(from, to);
  });
  writeEnvAtomically({ file, expectedSha256: digest, nextText: 'A=1\nX=1\n' });
  assert.equal(calls, 2);
  assert.equal(fs.readFileSync(file, 'utf8'), 'A=1\nX=1\n');
  assert.deepEqual(tempsIn(dir), []);
});

test('should remove the restricted temp when restriction or verification fails', (t) => {
  const dir = tmpDir(t);
  const file = path.join(dir, '.env');
  fs.writeFileSync(file, 'A=1\n');
  const digest = sha256Hex(fs.readFileSync(file));
  assert.throws(() => writeEnvAtomically({ file, expectedSha256: digest, nextText: 'B=1\n', restrict: () => { throw Error('acl failed'); } }), /acl failed/);
  assert.throws(() => writeEnvAtomically({
    file, expectedSha256: digest, nextText: 'B=1\n',
    verify: () => { throw new LocalWalletConfigError('ENV_VERIFY_FAILED', 'bad'); },
  }), { code: 'ENV_VERIFY_FAILED' });
  assert.equal(fs.readFileSync(file, 'utf8'), 'A=1\n');
  assert.deepEqual(tempsIn(dir), []);
});

test('should clean temps left by an interrupted replace without touching .env', (t) => {
  const dir = tmpDir(t);
  const file = path.join(dir, '.env');
  fs.writeFileSync(file, 'A=1\n');
  fs.writeFileSync(path.join(dir, '..env.lw-tmp-deadbeef0001'), 'A=1\nPARTIAL');
  fs.writeFileSync(path.join(dir, 'unrelated.txt'), 'x');
  assert.equal(removeStaleEnvTemps(file), 1);
  assert.deepEqual(tempsIn(dir), []);
  assert.equal(fs.existsSync(path.join(dir, 'unrelated.txt')), true);
  assert.equal(fs.readFileSync(file, 'utf8'), 'A=1\n');
});

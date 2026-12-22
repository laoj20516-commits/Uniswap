import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  KEY_FILE_NAME, SECP256K1_N, addressBytes, base58FromHex41, createWindowsAcl, deriveOwnerHex41, ensurePrivateDir,
  maskAddress, normalizePrivateKeyInput, pathSafetyProblems, removeStaleKeyTemps, staleKeyTemps, writeKeyFileExclusive,
} from '../scripts/local-wallet-keyfile.mjs';
import { A, KEY_A, B } from './helpers/native-harness.mjs';
import { fakeAcl } from './helpers/fake-acl.mjs';

/** Dedicated test key (harness key A = 0x11…11); never a real wallet. */
const TEST_KEY = KEY_A.privateKey.slice(2);

const tmpDir = (t, prefix = 'lw-key-') => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};

test('should normalise trimmed / 0x / uppercase input and reject bad format or out-of-range keys', () => {
  assert.equal(normalizePrivateKeyInput(`  0x${TEST_KEY.toUpperCase()}\r\n`), TEST_KEY);
  for (const bad of ['', 'ab'.repeat(31), 'zz'.repeat(32), `${TEST_KEY}00`, '0x']) {
    assert.throws(() => normalizePrivateKeyInput(bad), { code: 'KEY_FORMAT' });
  }
  assert.throws(() => normalizePrivateKeyInput('00'.repeat(32)), { code: 'KEY_RANGE' });
  assert.throws(() => normalizePrivateKeyInput(SECP256K1_N.toString(16)), { code: 'KEY_RANGE' });
});

test('should never include the typed input in a validation error', () => {
  const typed = TEST_KEY.slice(0, 63) + 'g';
  try {
    normalizePrivateKeyInput(typed);
    assert.fail('expected KEY_FORMAT');
  } catch (e) {
    assert.equal(String(e.message).includes(typed), false);
    assert.equal(String(e.stack).includes(typed), false);
  }
});

test('should derive A from the key and compare 21 address bytes for base58 and hex forms', () => {
  assert.equal(deriveOwnerHex41(TEST_KEY), A);
  const base58 = base58FromHex41(A);
  assert.deepEqual(addressBytes(base58), Buffer.from(A, 'hex'));
  assert.deepEqual(addressBytes(A), Buffer.from(A, 'hex'));
  const flipped = base58.slice(0, -1) + (base58.endsWith('A') ? 'B' : 'A');
  assert.throws(() => addressBytes(flipped), { code: 'ADDRESS_FORMAT' });
  assert.throws(() => addressBytes('not-an-address'), { code: 'ADDRESS_FORMAT' });
  assert.equal(maskAddress('TXX5AmtQzq8BAo9yny31hAWXmgoHK5CUyx'), 'TXX5Amt…CUyx');
});

test('should write the key exclusively, restrict the empty temp first and leave no temp behind', (t) => {
  const dir = path.join(tmpDir(t), 'private');
  const acl = fakeAcl();
  const finalPath = writeKeyFileExclusive({ dir, privateKeyHex: TEST_KEY, expectedHex41: A, acl });
  assert.equal(finalPath, path.join(dir, KEY_FILE_NAME));
  assert.equal(fs.readFileSync(finalPath, 'utf8').trim(), TEST_KEY);
  const tempCall = acl.calls.find((c) => path.basename(c.target).startsWith(`${KEY_FILE_NAME}.tmp-`));
  assert.equal(tempCall.size, 0);
  assert.equal(acl.calls[0].target, path.resolve(dir));
  assert.deepEqual(staleKeyTemps(dir), []);
  assert.deepEqual(acl.inspect(finalPath).problems, []);
  assert.deepEqual(acl.inspect(dir).problems, []);
});

test('should write nothing when the key does not derive the expected A', (t) => {
  const dir = path.join(tmpDir(t), 'private');
  assert.throws(() => writeKeyFileExclusive({ dir, privateKeyHex: TEST_KEY, expectedHex41: B, acl: fakeAcl() }), { code: 'KEY_READBACK' });
  assert.equal(fs.existsSync(path.join(dir, KEY_FILE_NAME)), false);
  assert.deepEqual(staleKeyTemps(dir), []);
});

test('should refuse to overwrite an existing key file and keep its bytes', (t) => {
  const dir = path.join(tmpDir(t), 'private');
  const acl = fakeAcl();
  writeKeyFileExclusive({ dir, privateKeyHex: TEST_KEY, expectedHex41: A, acl });
  const otherKey = KEY_A.privateKey.slice(2).replace(/1/g, '2');
  assert.throws(() => writeKeyFileExclusive({ dir, privateKeyHex: otherKey, expectedHex41: deriveOwnerHex41(otherKey), acl }), { code: 'KEY_FILE_EXISTS' });
  assert.equal(fs.readFileSync(path.join(dir, KEY_FILE_NAME), 'utf8').trim(), TEST_KEY);
  assert.deepEqual(staleKeyTemps(dir), []);
});

test('should lose the race cleanly when another writer creates the key file first', (t) => {
  const dir = path.join(tmpDir(t), 'private');
  const finalPath = path.join(dir, KEY_FILE_NAME);
  const acl = fakeAcl({
    onRestrict: (target) => {
      if (path.basename(target).startsWith(`${KEY_FILE_NAME}.tmp-`)) fs.writeFileSync(finalPath, 'winner\n', { flag: 'wx' });
    },
  });
  assert.throws(() => writeKeyFileExclusive({ dir, privateKeyHex: TEST_KEY, expectedHex41: A, acl }), { code: 'KEY_FILE_EXISTS' });
  assert.equal(fs.readFileSync(finalPath, 'utf8'), 'winner\n');
  assert.deepEqual(staleKeyTemps(dir), []);
});

test('should remove the temp and write no key file when restricting the temp fails', (t) => {
  const dir = path.join(tmpDir(t), 'private');
  const acl = fakeAcl({ failOn: (target) => path.basename(target).startsWith(`${KEY_FILE_NAME}.tmp-`) });
  assert.throws(() => writeKeyFileExclusive({ dir, privateKeyHex: TEST_KEY, expectedHex41: A, acl }), /ACL restrict failed/);
  assert.equal(fs.existsSync(path.join(dir, KEY_FILE_NAME)), false);
  assert.deepEqual(staleKeyTemps(dir), []);
});

test('should scrub a stale unlinked temp but only unlink a temp that is a second name of the key file', (t) => {
  const dir = path.join(tmpDir(t), 'private');
  fs.mkdirSync(dir, { recursive: true });
  const finalPath = path.join(dir, KEY_FILE_NAME);
  fs.writeFileSync(finalPath, `${TEST_KEY}\n`);
  fs.linkSync(finalPath, path.join(dir, `${KEY_FILE_NAME}.tmp-linked000001`));
  fs.writeFileSync(path.join(dir, `${KEY_FILE_NAME}.tmp-orphan0000001`), `${TEST_KEY}\n`);
  assert.equal(removeStaleKeyTemps(dir), 2);
  assert.deepEqual(staleKeyTemps(dir), []);
  assert.equal(fs.readFileSync(finalPath, 'utf8').trim(), TEST_KEY);
});

test('should refuse key locations inside a git working tree or the repository', (t) => {
  const root = tmpDir(t);
  const repo = path.join(root, 'repo');
  fs.mkdirSync(path.join(repo, '.git'), { recursive: true });
  const codes = (target, opts) => pathSafetyProblems(target, opts).map((p) => p.code);
  assert.ok(codes(path.join(repo, 'keys', 'k')).includes('INSIDE_GIT_REPO'));
  assert.ok(codes(path.join(repo, 'keys', 'k'), { repoRoot: repo }).includes('INSIDE_REPO'));
  assert.deepEqual(codes(path.join(root, 'outside', 'k'), { repoRoot: repo }), []);
  assert.throws(() => ensurePrivateDir(path.join(repo, 'keys'), { acl: fakeAcl(), repoRoot: repo }), { code: 'INSIDE_GIT_REPO' });
});

test('should refuse a key directory reached through a junction or symlink, by real path', { skip: process.platform !== 'win32' && 'junctions are Windows-only' }, (t) => {
  const root = tmpDir(t);
  const repo = path.join(root, 'repo');
  fs.mkdirSync(repo, { recursive: true });
  const link = path.join(root, 'looks-outside');
  fs.symlinkSync(repo, link, 'junction');
  t.after(() => fs.rmSync(link, { force: true, recursive: false }));
  const problems = pathSafetyProblems(path.join(link, 'keys', 'k'), { repoRoot: repo });
  assert.ok(problems.some((p) => p.code === 'REPARSE_POINT'));
  assert.ok(problems.some((p) => p.code === 'INSIDE_REPO'));
  assert.throws(() => writeKeyFileExclusive({ dir: path.join(link, 'keys'), privateKeyHex: TEST_KEY, expectedHex41: A, acl: fakeAcl(), repoRoot: repo }), { code: 'REPARSE_POINT' });
  assert.equal(fs.existsSync(path.join(repo, 'keys')), false);
});

test('should leave only the current user on the real Windows ACL of the key directory and file', { skip: process.platform !== 'win32' && 'Windows ACL' }, (t) => {
  const dir = path.join(tmpDir(t, 'lw-acl-'), 'private');
  const acl = createWindowsAcl();
  const finalPath = writeKeyFileExclusive({ dir, privateKeyHex: TEST_KEY, expectedHex41: A, acl });
  for (const target of [dir, finalPath]) {
    const { info, problems } = acl.inspect(target);
    assert.deepEqual(problems, [], `${target}: ${problems.join('; ')}`);
    assert.equal(info.protected, true);
    assert.equal(info.owner, info.me);
    assert.deepEqual(info.rules.map((r) => r.sid), [info.me]);
  }
  const loose = path.join(path.dirname(dir), 'inherited.txt');
  fs.writeFileSync(loose, 'x');
  assert.ok(acl.inspect(loose).problems.length > 0);
});

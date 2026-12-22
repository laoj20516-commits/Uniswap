import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { EXT, scanProfile, scanAllProfiles } = require('../scripts/tl-find-addr.cjs');

function writeStorage(root, profile, fileName, content) {
  const dir = path.join(root, profile, 'Local Extension Settings', EXT);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, fileName), content, 'latin1');
}

const B58 = 'TXV32sBLxTsVAyAcsJrpdFdrFxGvonZiW9';
const HEX = 'ebfecc7a3722195f5ddb90dee755c90bc6041711';

test('scanProfile counts needle and keyring occurrences; null when storage is absent', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tl-fa-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  writeStorage(root, 'Profile 29', '000001.ldb', `${B58} ${B58} keyring ${HEX} keyring`);

  const r = scanProfile(path.join(root, 'Profile 29'), B58, HEX);
  assert.equal(r.b58, 2);
  assert.equal(r.hex, 1);
  assert.equal(r.keyring, 2);
  assert.ok(r.bytes > 0);

  assert.equal(scanProfile(path.join(root, 'Profile 6'), B58, HEX), null);
});

test('scanAllProfiles locates the profile containing the address', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tl-fa-all-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  writeStorage(root, 'Profile 29', '000001.ldb', `${B58} keyring`);
  writeStorage(root, 'Profile 6', '000001.ldb', 'unrelated keyring data');

  const results = scanAllProfiles(root, B58, HEX);
  const byProfile = Object.fromEntries(results.map((r) => [r.profile, r]));
  assert.ok(byProfile['Profile 29']);
  assert.equal(byProfile['Profile 29'].b58, 1);
  assert.ok(byProfile['Profile 6']);
  assert.equal(byProfile['Profile 6'].b58, 0);
  assert.equal(byProfile['Profile 6'].keyring, 1);
});

test('scanProfile ignores non-ldb/log files', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tl-fa-ignore-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, 'Profile 1', 'Local Extension Settings', EXT);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'CURRENT'), `${B58} ${B58}`, 'latin1');
  fs.writeFileSync(path.join(dir, '000001.ldb'), `${B58}`, 'latin1');

  const r = scanProfile(path.join(root, 'Profile 1'), B58, HEX);
  assert.equal(r.b58, 1); // only the .ldb counts, CURRENT ignored
});

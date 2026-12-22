import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { bpDecrypt, bpEncrypt, deriveK, redact, extractKeyring, extractAllKeyringBlobs } = require('../scripts/tl-keyring-roundtrip.cjs');

test('deriveK is sha256hex(password + "<trlk>")', () => {
  const pw = 'correct horse';
  const expected = crypto.createHash('sha256').update(pw + '<trlk>').digest('hex');
  assert.equal(deriveK(pw), expected);
  assert.notEqual(deriveK('a'), deriveK('b'));
});

test('bpEncrypt/bpDecrypt round-trips and rejects the wrong password', async () => {
  const sample = { version: 1, accounts: [{ address: 'Txxx', privateKey: 'ab'.repeat(32) }] };
  const K = deriveK('unit-test-pw');
  const blob = await bpEncrypt(sample, K);
  assert.ok(blob.data && blob.iv && blob.salt);
  assert.equal(Buffer.from(blob.iv, 'base64').length, 16);
  assert.equal(Buffer.from(blob.salt, 'base64').length, 32);

  assert.equal(await bpDecrypt(blob, K), JSON.stringify(sample));
  await assert.rejects(() => bpDecrypt(blob, deriveK('wrong')));
});

test('redact hides string values and keeps types/keys', () => {
  assert.equal(redact('secret'), '<redacted str len=6>');
  assert.equal(redact(42), 'number');
  assert.equal(redact(true), 'boolean');
  assert.deepEqual(redact({ a: 'xy', b: [1, 'z'], c: { d: 'qrst' } }), {
    a: '<redacted str len=2>',
    b: ['number', '<redacted str len=1>'],
    c: { d: '<redacted str len=4>' },
  });
});

test('extractKeyring / extractAllKeyringBlobs recover browser-passworder blobs from raw .ldb bytes', async (t) => {
  const K = deriveK('scan-pw');
  const keyringBlob = await bpEncrypt({ mnemonicPhase: 'a b c' }, K);
  const vaultBlob = await bpEncrypt({ w: 'xyz' }, K);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tl-rt-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const content = `junk\x00keyring\x00${JSON.stringify(keyringBlob)}\x00more\x00passkey_vault\x00${JSON.stringify(vaultBlob)}\x00end`;
  fs.writeFileSync(path.join(dir, '000005.ldb'), content, 'latin1');

  const best = extractKeyring(dir);
  assert.ok(best, 'extractKeyring found a blob');
  assert.equal(best.data, keyringBlob.data);
  assert.equal(await bpDecrypt(best, K), JSON.stringify({ mnemonicPhase: 'a b c' }));

  const all = extractAllKeyringBlobs(dir);
  const toks = all.map((b) => b.tok).sort();
  assert.deepEqual(toks, ['keyring', 'passkey_vault']);
});

test('extractKeyring returns null when no keyring blob is present', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tl-rt-empty-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, '000006.ldb'), 'nothing relevant here', 'latin1');
  assert.equal(extractKeyring(dir), null);
});

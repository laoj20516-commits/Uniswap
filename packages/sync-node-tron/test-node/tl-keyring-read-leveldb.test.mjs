import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { bpDecrypt, deriveK, redact, dims, parseBlob, copyDbToTemp } = require('../scripts/tl-keyring-read-leveldb.cjs');
const { bpEncrypt } = require('../scripts/tl-keyring-roundtrip.cjs');
const { ClassicLevel } = require('classic-level');

const scriptsDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'scripts');
const scriptPath = path.join(scriptsDir, 'tl-keyring-read-leveldb.cjs');

test('parseBlob accepts direct JSON, double-encoded JSON, embedded JSON and rejects junk', () => {
  const blob = { data: 'ZA==', iv: 'aXY=', salt: 'c2E=' };
  assert.deepEqual(parseBlob(JSON.stringify(blob)), blob);
  assert.deepEqual(parseBlob(JSON.stringify(JSON.stringify(blob))), blob);
  assert.deepEqual(parseBlob(`prefix${JSON.stringify(blob)}suffix`), blob);
  assert.equal(parseBlob('not json'), null);
  assert.equal(parseBlob('{"data":"x"}'), null);
});

test('dims reports data/iv/salt byte lengths', async () => {
  const blob = await bpEncrypt({ a: 1 }, deriveK('p'));
  assert.match(dims(blob), /^data=\d+B iv=16B salt=32B$/);
  assert.equal(dims({ data: '!', iv: '!', salt: '!' }).startsWith('data='), true);
});

test('redact hides string values but keeps structure', () => {
  assert.equal(redact('abcd'), '<redacted str len=4>');
  assert.deepEqual(redact({ k: 'vv', n: [1, 2] }), { k: '<redacted str len=2>', n: ['number', 'number'] });
});

test('copyDbToTemp copies all files into a fresh temp dir', (t) => {
  const src = fs.mkdtempSync(path.join(os.tmpdir(), 'tl-rl-src-'));
  t.after(() => fs.rmSync(src, { recursive: true, force: true }));
  fs.writeFileSync(path.join(src, 'CURRENT'), 'MANIFEST-000001\n');
  fs.writeFileSync(path.join(src, '000003.log'), 'x');
  const copy = copyDbToTemp(src);
  t.after(() => fs.rmSync(copy, { recursive: true, force: true }));
  assert.notEqual(copy, src);
  assert.deepEqual(fs.readdirSync(copy).sort(), ['000003.log', 'CURRENT']);
});

test('bpDecrypt round-trips with K (same crypto as production)', async () => {
  const K = deriveK('rl-pw');
  const blob = await bpEncrypt({ hello: 'world' }, K);
  assert.equal(await bpDecrypt(blob, K), JSON.stringify({ hello: 'world' }));
});

test('CLI reads a real ClassicLevel DB (Snappy-aware) and decrypts the keyring via piped password', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tl-rl-db-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const K = deriveK('leveldb-pw');
  const keyring = { 'uuid-1': { type: 'mnemonic', mnemonicPhase: 'a b c d', addressDetails: { Tabc: { privateKey: 'ab'.repeat(32) } } } };
  const blob = await bpEncrypt(keyring, K);

  const db = new ClassicLevel(dir, { valueEncoding: 'utf8' });
  await db.open();
  await db.put('keyring', JSON.stringify(blob));
  await db.put('account_info', '{"selected":"Tabc"}');
  await db.close();

  const res = spawnSync(process.execPath, [scriptPath, dir, '--in-place'], { input: 'leveldb-pw\n', encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr);
  assert.match(res.stdout, /keyring key found: true/);
  assert.match(res.stdout, /decrypt SUCCEEDED/);
  assert.match(res.stdout, /<redacted str len=/);
  assert.ok(!res.stdout.includes('ab'.repeat(32)), 'no plaintext private key is printed');
  assert.ok(!res.stdout.includes('a b c d'), 'no plaintext mnemonic is printed');
});

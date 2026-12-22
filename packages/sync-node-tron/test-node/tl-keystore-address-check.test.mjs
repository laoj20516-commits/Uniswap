import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { hexToTronBase58, bpDecrypt, deriveK, parseBlob, extractKeyring } = require('../scripts/tl-keystore-address-check.cjs');
const { bpEncrypt } = require('../scripts/tl-keyring-roundtrip.cjs');
const { ClassicLevel } = require('classic-level');

test('hexToTronBase58 converts 0x41-prefixed hex to base58check (public vectors)', () => {
  // Well-known USDT-TRC20 contract address, and a public account address.
  assert.equal(hexToTronBase58('41a614f803b6fd780986a42c78ec9c7f77e6ded13c'), 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t');
  assert.equal(hexToTronBase58('41ebfecc7a3722195f5ddb90dee755c90bc6041711'), 'TXV32sBLxTsVAyAcsJrpdFdrFxGvonZiW9');
  assert.equal(hexToTronBase58('0x41a614f803b6fd780986a42c78ec9c7f77e6ded13c'), 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t');
});

test('parseBlob + bpDecrypt interoperate with production crypto', async () => {
  const K = deriveK('ac-pw');
  const blob = await bpEncrypt({ y: 2 }, K);
  assert.deepEqual(parseBlob(JSON.stringify(blob)), blob);
  assert.equal(await bpDecrypt(parseBlob(JSON.stringify(blob)), K), JSON.stringify({ y: 2 }));
});

test('extractKeyring reads the current keyring from a real ClassicLevel DB', async (t) => {
  const K = deriveK('ac-db-pw');
  const keyring = { 'uuid-1': { addressDetails: { TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t: { privateKey: 'cd'.repeat(32) } } } };
  const blob = await bpEncrypt(keyring, K);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tl-ac-db-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const db = new ClassicLevel(dir, { valueEncoding: 'utf8' });
  await db.open();
  await db.put('keyring', JSON.stringify(blob));
  await db.close();

  const got = await extractKeyring(dir);
  assert.deepEqual(got, blob);
  const decoded = JSON.parse(await bpDecrypt(got, K));
  const addrs = Object.keys(decoded['uuid-1'].addressDetails);
  assert.ok(addrs.includes('TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t'));
});

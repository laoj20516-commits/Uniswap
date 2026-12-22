import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {backupFormat,declaredOwner} from '../scripts/unified-workflow/owner-backup-source.mjs';
import {decrypt,inspect,SCRYPT_MAXMEM_BYTES,TRONLINK_SCRYPT_N} from '../scripts/unified-workflow/migration-v3.mjs';
import {hexAddress} from '../scripts/unified-workflow/policy.mjs';
import {KEY_A,A} from './helpers/unified-workflow-harness.mjs';
import {
  tronlinkV3Keystore,
  tronlinkV3ShellForWalletA,
  WALLET_A_BASE58,
  WALLET_A_HEX41,
} from './helpers/tronlink-v3-fixture.mjs';

test('wallet A Base58 decodes to the TronLink hex41 declared in the real export', () => {
  assert.equal(hexAddress(WALLET_A_BASE58), WALLET_A_HEX41);
  assert.equal(declaredOwner(WALLET_A_HEX41), WALLET_A_HEX41);
  assert.equal(declaredOwner(WALLET_A_BASE58), WALLET_A_HEX41);
});

test('TronLink-shaped shell (hex41 + scrypt N=65536) passes backupFormat and inspect', () => {
  const text = tronlinkV3ShellForWalletA();
  assert.ok(Buffer.byteLength(text) >= 200);
  const fmt = backupFormat(text);
  assert.equal(fmt.problem, undefined);
  assert.equal(fmt.kdf, 'scrypt');
  assert.equal(fmt.kdfWork, TRONLINK_SCRYPT_N);
  assert.equal(fmt.address, WALLET_A_HEX41);
  const k = inspect(text);
  assert.equal(k.version, 3);
  assert.equal(k.crypto.kdfparams.n, 65536);
  assert.equal(k.crypto.kdfparams.r, 8);
  assert.equal(k.crypto.kdfparams.p, 1);
  assert.ok(128 * 65536 * 8 <= SCRYPT_MAXMEM_BYTES);
});

test('migration-v3 decrypts TronLink-parameter scrypt (N=65536) and derives address from P', () => {
  const password = 'tronlink-format-compat-secret';
  const text = tronlinkV3Keystore(KEY_A, password, {n: TRONLINK_SCRYPT_N, r: 8, p: 1});
  const parsed = JSON.parse(text);
  assert.equal(parsed.address, A);
  assert.equal(parsed.crypto.kdfparams.n, 65536);
  assert.equal(parsed.crypto.cipher, 'aes-128-ctr');
  const out = decrypt(text, password);
  assert.equal(out.address, A);
  assert.equal(out.addressDeclared, A);
  assert.equal(out.key.toString('hex'), KEY_A);
  out.key.fill(0);
});

test('iOS intake shows paste + camera QR + photo QR; uses the server-bound Owner', () => {
  const staging = readFileSync(new URL('../../syncnode-v2.4/ios/Sources/BackupStaging.swift', import.meta.url), 'utf8');
  const app = readFileSync(new URL('../../syncnode-v2.4/ios/Sources/WalletBindAndDepositView.swift', import.meta.url), 'utf8');
  const clip = readFileSync(new URL('../../syncnode-v2.4/ios/Sources/KeystoreClipboardImport.swift', import.meta.url), 'utf8');
  const photo = readFileSync(new URL('../../syncnode-v2.4/ios/Sources/KeystoreQRPhotoImport.swift', import.meta.url), 'utf8');
  assert.match(staging, /static func matchesExpectedOwner\(/);
  assert.match(app, /matchesExpectedOwner\([^\r\n]*model\.expectedOwner\)/);
  assert.match(staging, /isPairingQRPayload/);
  assert.match(app, /粘贴 Keystore/);
  assert.match(app, /扫描 Keystore/);
  assert.match(app, /KeystoreQRPhotoImport/);
  assert.match(clip, /changeCount/);
  assert.match(photo, /PhotosPicker/);
});

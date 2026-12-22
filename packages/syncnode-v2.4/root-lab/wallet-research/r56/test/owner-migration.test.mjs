import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deriveVaultOwner } from '../../../../../sync-node-tron/scripts/unified-workflow/owner-vault-signer.mjs';
import { ethers } from '../../../../../sync-node-tron/scripts/unified-workflow/tron-adapters.mjs';
import { fakeAcl } from '../../../../../sync-node-tron/test-node/helpers/fake-acl.mjs';
import { WALLET_A, assessAuthorizedOwner } from '../src/owner-migration.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../../../');
const password = 'r56-authorized-backup-password';

async function writeBackup(dir, { stripAddress = false } = {}) {
  const wallet = ethers.Wallet.createRandom();
  const owner = deriveVaultOwner(wallet.privateKey.slice(2));
  let json = await ethers.encryptKeystoreJson(
    { address: wallet.address, privateKey: wallet.privateKey },
    password,
    { scrypt: { N: 1024, r: 8, p: 1 } },
  );
  if (stripAddress) {
    const body = JSON.parse(json);
    delete body.address;
    json = JSON.stringify(body);
  }
  const file = path.join(dir, 'authorized-backup.json');
  const passwordFile = path.join(dir, 'authorized-backup.password');
  fs.writeFileSync(file, json);
  fs.writeFileSync(passwordFile, `${password}\n`);
  return { file, passwordFile, owner };
}

function protect(acl, file, passwordFile) {
  acl.restrict(file);
  acl.restrict(passwordFile);
}

test('should leave wallet A unverified when no authorized backup is present', () => {
  const missing = path.join(os.tmpdir(), 'syncnode-r56-missing', 'authorized-backup.json');
  const report = assessAuthorizedOwner({
    file: missing,
    passwordFile: `${missing}.password`,
    acl: fakeAcl(),
    repoRoot,
  });
  assert.equal(report.stage, 'AWAITING_AUTHORIZED_V3');
  assert.equal(report.code, 'KEY_SOURCE_NOT_CONFIGURED');
  assert.equal(report.decrypted, false);
  assert.equal(report.addressVerified, false);
  assert.equal(report.ownerKeyVaultInitialized, false);
  assert.equal(report.nileBroadcast, false);
});

test('should refuse a V3 backup whose declared address is not wallet A before decryption succeeds as A', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'syncnode-r56-target-'));
  try {
    const backup = await writeBackup(dir);
    const acl = fakeAcl();
    protect(acl, backup.file, backup.passwordFile);
    const report = assessAuthorizedOwner({ file: backup.file, passwordFile: backup.passwordFile, acl, repoRoot });
    assert.equal(report.code, 'BACKUP_TARGET_MISMATCH');
    assert.equal(report.decrypted, false);
    assert.equal(report.addressVerified, false);
    assert.equal(report.ownerKeyVaultInitialized, false);
    assert.notEqual(backup.owner.base58, WALLET_A);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('should reject a decrypted key that does not derive wallet A', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'syncnode-r56-mismatch-'));
  try {
    const backup = await writeBackup(dir, { stripAddress: true });
    const acl = fakeAcl();
    protect(acl, backup.file, backup.passwordFile);
    const report = assessAuthorizedOwner({ file: backup.file, passwordFile: backup.passwordFile, acl, repoRoot });
    assert.equal(report.code, 'KEY_IMPORT_OWNER_MISMATCH');
    assert.equal(report.decrypted, true);
    assert.equal(report.derivedAddress, backup.owner.base58);
    assert.equal(report.addressVerified, false);
    assert.equal(report.ownerKeyVaultInitialized, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('should reject a wrong backup password', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'syncnode-r56-password-'));
  try {
    const backup = await writeBackup(dir, { stripAddress: true });
    fs.writeFileSync(backup.passwordFile, 'wrong-password\n');
    const acl = fakeAcl();
    protect(acl, backup.file, backup.passwordFile);
    const report = assessAuthorizedOwner({ file: backup.file, passwordFile: backup.passwordFile, acl, repoRoot });
    assert.equal(report.code, 'BACKUP_PASSWORD_REJECTED');
    assert.equal(report.decrypted, false);
    assert.equal(report.addressVerified, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('should verify a matching owner challenge without initializing a vault or calling the result wallet A', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'syncnode-r56-match-'));
  try {
    const backup = await writeBackup(dir);
    const acl = fakeAcl();
    protect(acl, backup.file, backup.passwordFile);
    const report = assessAuthorizedOwner({
      file: backup.file,
      passwordFile: backup.passwordFile,
      acl,
      repoRoot,
      walletA: backup.owner.base58,
    });
    assert.equal(report.ownerChallengeVerified, true);
    assert.equal(report.derivedAddress, backup.owner.base58);
    assert.equal(report.helperAgrees, true);
    assert.equal(report.addressVerified, false);
    assert.equal(report.ownerKeyVaultInitialized, false);
    assert.equal(report.vaultInitialization, 'REQUIRES_EXISTING_EXPLICIT_MIGRATION');
    assert.equal(fs.existsSync(path.join(dir, 'owner-key-vault.json')), false);
    const text = JSON.stringify(report);
    assert.equal(text.includes('privateKey'), false);
    assert.equal(text.includes(password), false);
    assert.equal(text.includes(WALLET_A) === false || report.walletA === WALLET_A, true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('should keep the R5.3, R5.4, and R5.5 reports unchanged', () => {
  const root = path.resolve(repoRoot, 'packages/syncnode-v2.4/root-lab/wallet-research');
  const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  const r53 = read(path.join(root, 'r53/out/r53-compatibility-report.json'));
  const r54 = read(path.join(root, 'r53/out/r54-compatibility-report.json'));
  const r55 = read(path.join(root, 'r55/out/migration-report.json'));
  assert.equal(r53.addressVerified, false);
  assert.equal(r53.testAddressVerified, undefined);
  assert.equal(r54.testAddress, 'TVFaezxZfa6pCvTvQUGUG43JKLvhoVTSGo');
  assert.equal(r54.addressVerified, false);
  assert.equal(r55.mode, 'R55_REAL_WALLET_AUTHORIZED_MIGRATION');
  assert.equal(r55.addressVerified, false);
});

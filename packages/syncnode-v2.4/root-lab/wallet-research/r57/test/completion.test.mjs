import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ethers } from '../../../../../sync-node-tron/scripts/unified-workflow/tron-adapters.mjs';
import { fakeAcl } from '../../../../../sync-node-tron/test-node/helpers/fake-acl.mjs';
import { WALLET_A, assessAuthorizedOwner } from '../../r56/src/owner-migration.mjs';
import { buildCompletion } from '../src/completion.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../../../');
const passedNames = (report) => report.stages.filter((stage) => stage.passed).map((stage) => stage.name);

test('should block every later stage when the authorized backup is absent', () => {
  const identity = assessAuthorizedOwner({
    file: path.join(os.tmpdir(), 'syncnode-r57-missing', 'authorized-backup.json'),
    passwordFile: path.join(os.tmpdir(), 'syncnode-r57-missing', 'authorized-backup.password'),
    acl: fakeAcl(),
    repoRoot,
  });
  const report = buildCompletion(identity, {
    migrationApproval: { phone: true, owner: WALLET_A, planBound: true },
    prfVerified: true,
    vaultInitialized: true,
    vaultEncrypted: true,
    ownerSignatureRecovered: WALLET_A,
    nile: { approved: true, result: 'SUCCESS', permissionReadback: true },
  });
  assert.equal(report.code, 'KEY_SOURCE_NOT_CONFIGURED');
  assert.equal(report.blockedAt, 'BACKUP');
  assert.deepEqual(passedNames(report), []);
  assert.equal(report.addressVerified, false);
  assert.equal(report.ownerKeyVaultInitialized, false);
  assert.equal(report.nileBroadcasts, 0);
  assert.equal(report.nileAccepted, false);
  assert.equal(report.nileClaimIgnored, true);
  assert.equal(report.statesUnchanged, true);
});

test('should refuse a declared address that is not wallet A before later stages', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'syncnode-r57-target-'));
  try {
    const wallet = ethers.Wallet.createRandom();
    const json = await ethers.encryptKeystoreJson(
      { address: wallet.address, privateKey: wallet.privateKey },
      'r57-password',
      { scrypt: { N: 1024, r: 8, p: 1 } },
    );
    const file = path.join(dir, 'authorized-backup.json');
    const passwordFile = path.join(dir, 'authorized-backup.password');
    fs.writeFileSync(file, json);
    fs.writeFileSync(passwordFile, 'r57-password\n');
    const acl = fakeAcl();
    acl.restrict(file);
    acl.restrict(passwordFile);
    const identity = assessAuthorizedOwner({ file, passwordFile, acl, repoRoot });
    const report = buildCompletion(identity, { vaultInitialized: true, vaultEncrypted: true, nile: { approved: true, result: 'SUCCESS', permissionReadback: true } });
    assert.equal(identity.code, 'BACKUP_TARGET_MISMATCH');
    assert.equal(report.blockedAt, 'BACKUP');
    assert.equal(report.decrypted, false);
    assert.equal(report.ownerKeyVaultInitialized, false);
    assert.equal(report.nileAccepted, false);
    assert.equal(JSON.stringify(report).includes('r57-password'), false);
    assert.equal(JSON.stringify(report).includes('privateKey'), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('should stop after decryption when the derived address is not wallet A', () => {
  const report = buildCompletion({
    backupPresent: true,
    decrypted: true,
    code: 'KEY_IMPORT_OWNER_MISMATCH',
    derivedAddress: 'TBZ32yAVqaYcgRG3jXHF5rHDFveqs6NV9M',
    addressVerified: false,
    ownerChallengeVerified: false,
  }, { prfVerified: true, vaultInitialized: true, vaultEncrypted: true });
  assert.deepEqual(passedNames(report), ['BACKUP']);
  assert.equal(report.blockedAt, 'IDENTITY');
  assert.equal(report.addressVerified, false);
  assert.equal(report.ownerKeyVaultInitialized, false);
});

test('should keep a test-owner challenge from counting as wallet A', () => {
  const report = buildCompletion({
    backupPresent: true,
    decrypted: true,
    code: null,
    derivedAddress: 'TVFaezxZfa6pCvTvQUGUG43JKLvhoVTSGo',
    addressVerified: false,
    ownerChallengeVerified: true,
  });
  assert.deepEqual(passedNames(report), ['BACKUP']);
  assert.equal(report.blockedAt, 'IDENTITY');
  assert.equal(report.ownerChallengeVerified, false);
});

test('should leave KeyVault and Nile closed when phone approval and PRF are absent', () => {
  const report = buildCompletion({
    backupPresent: true,
    decrypted: true,
    code: null,
    derivedAddress: WALLET_A,
    addressVerified: true,
    ownerChallengeVerified: true,
  });
  assert.deepEqual(passedNames(report), ['BACKUP', 'IDENTITY', 'OWNER_CHALLENGE']);
  assert.equal(report.blockedAt, 'DEVICE_APPROVAL');
  assert.equal(report.ownerKeyVaultInitialized, false);
  assert.equal(report.nileBroadcasts, 0);
  assert.equal(report.nileAccepted, false);
});

test('should keep the earlier research reports unchanged', () => {
  const root = path.resolve(repoRoot, 'packages/syncnode-v2.4/root-lab/wallet-research');
  const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  assert.equal(read(path.join(root, 'r53/out/r53-compatibility-report.json')).testAddressVerified, undefined);
  assert.equal(read(path.join(root, 'r53/out/r54-compatibility-report.json')).testAddress, 'TVFaezxZfa6pCvTvQUGUG43JKLvhoVTSGo');
  assert.equal(read(path.join(root, 'r55/out/migration-report.json')).mode, 'R55_REAL_WALLET_AUTHORIZED_MIGRATION');
  const r56 = read(path.join(root, 'r56/out/owner-migration-report.json'));
  assert.equal(r56.mode, 'R56_REAL_OWNER_A_MIGRATION');
  assert.equal(r56.addressVerified, false);
  assert.equal(r56.identity.code, 'KEY_SOURCE_NOT_CONFIGURED');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {randomBytes,randomUUID} from 'node:crypto';
import {
  probeOwnerKeyVaultIntegrity,
  verifyOwnerKeyVaultCryptographic,
} from '../server/vault-integrity.mjs';
import {createOwnerKeyVault} from '../../sync-node-tron/scripts/unified-workflow/owner-key-vault.mjs';
import {deriveVaultOwner} from '../../sync-node-tron/scripts/unified-workflow/owner-vault-signer.mjs';
import {createVault} from '../../sync-node-tron/scripts/local-wallet-vault.mjs';
import {fakeAcl} from '../../sync-node-tron/test-node/helpers/fake-acl.mjs';
import {KEY_A,A} from '../../sync-node-tron/test-node/helpers/unified-workflow-harness.mjs';

const OWNER = '41' + '11'.repeat(20);

test('probeOwnerKeyVaultIntegrity passes structural checks without claiming crypto', () => {
  const vault = {
    status: () => ({
      configured: true,
      owner: OWNER,
      authMode: 'PASSWORD_V1',
      vaultId: 'v1',
    }),
  };
  const out = probeOwnerKeyVaultIntegrity(vault, OWNER);
  assert.equal(out.structuralOk, true);
  assert.equal(out.vaultIntegrityVerified, true);
  assert.equal(out.cryptographicVerified, false);
  assert.equal(out.reason, 'STRUCTURAL_OK_CRYPTO_PENDING');
});

test('probeOwnerKeyVaultIntegrity rejects owner mismatch and missing fields', () => {
  assert.equal(
    probeOwnerKeyVaultIntegrity({
      status: () => ({ configured: true, owner: OWNER, authMode: 'PASSWORD_V1', vaultId: 'v1' }),
    }, '41' + '22'.repeat(20)).reason,
    'OWNER_MISMATCH',
  );
  assert.equal(
    probeOwnerKeyVaultIntegrity({
      status: () => ({ configured: true, owner: OWNER, authMode: 'PASSWORD_V1' }),
    }, OWNER).reason,
    'VAULT_ID_MISSING',
  );
  assert.equal(probeOwnerKeyVaultIntegrity({ status: () => ({ configured: false }) }, OWNER).reason, 'NOT_CONFIGURED');
});

test('verifyOwnerKeyVaultCryptographic rejects wrong token and vaultId tamper', async () => {
  const structuralVault = {
    status: () => ({ configured: true, owner: OWNER, authMode: 'PASSWORD_V1', vaultId: 'v1' }),
    requireUnlock: () => { throw new Error('bad token'); },
  };
  const badToken = await verifyOwnerKeyVaultCryptographic(structuralVault, OWNER, {
    unlockToken: 'nope',
    origin: 'https://localhost:8785',
  });
  assert.equal(badToken.cryptographicVerified, false);
  assert.equal(badToken.reason, 'UNLOCK_TOKEN_REJECTED');

  const tampered = {
    status: () => ({ configured: true, owner: OWNER, authMode: 'PASSWORD_V1', vaultId: 'v1' }),
    requireUnlock: () => ({ owner: OWNER, vaultId: 'other-vault' }),
  };
  const out = await verifyOwnerKeyVaultCryptographic(tampered, OWNER, {
    unlockToken: 'tok',
    origin: 'https://localhost:8785',
  });
  assert.equal(out.reason, 'VAULT_ID_TAMPER');
  assert.equal(out.cryptographicVerified, false);
});

test('verifyOwnerKeyVaultCryptographic signs and verifies under real PASSWORD_V1 vault', {timeout: 60_000}, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'r557-05b-'));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  const origin = 'https://localhost:8785';
  const password = 'r557-crypto-lab-' + randomBytes(8).toString('hex');
  const vault = createOwnerKeyVault({
    dir, serverKey: randomBytes(32), origin, rpId: 'localhost',
    acl: fakeAcl(), repoRoot: null, explicitMigration: true,
  });
  t.after(() => vault.unlockSessions?.close());
  const owner = deriveVaultOwner(KEY_A).hex41;
  assert.equal(owner, A);
  const context = {
    id: 'migration-' + randomUUID(),
    expiresAt: Date.now() + 60_000,
    ownerAddress: owner,
    authorizationPlanHash: 'ab'.repeat(32),
    backupHash: 'cd'.repeat(32),
  };
  const challenge = {
    purpose: 'SyncNode.V25.OwnerKeyMigration.InitializeOnly',
    ownerAddress: owner,
    migrationId: context.id,
    origin,
    expiresAt: context.expiresAt,
  };
  await vault.initializeMigrationWithPassword(password, context, challenge, async () => {}, async (p) =>
    createVault({
      privateKeyHex: KEY_A,
      prfInput: Buffer.from(p.prfInput, 'base64url'),
      prfOutput: Buffer.from(p.prfKey, 'base64url'),
      recoveryKey: Buffer.from(p.recoveryKey, 'base64url'),
      vaultId: p.vaultId,
      rpId: p.rpId,
      credentialId: p.credentialId,
      deriveOwner: deriveVaultOwner,
      expectedOwner: {hex41: owner},
    }),
  );

  const wrongPw = await verifyOwnerKeyVaultCryptographic(vault, owner, {
    unlockToken: 'not-a-token',
    origin,
  });
  assert.equal(wrongPw.cryptographicVerified, false);
  assert.equal(wrongPw.reason, 'UNLOCK_TOKEN_REJECTED');

  await assert.rejects(() => vault.unlockPassword('wrong-password'));
  const unlocked = await vault.unlockPassword(password);
  const ok = await verifyOwnerKeyVaultCryptographic(vault, owner, {
    unlockToken: unlocked.unlockToken,
    origin,
  });
  assert.equal(ok.cryptographicVerified, true);
  assert.equal(ok.reason, 'CRYPTO_OK');
  assert.equal(ok.structuralOk, true);
  // Production gate remains caller-side false; probe itself only reports per-call success.
});

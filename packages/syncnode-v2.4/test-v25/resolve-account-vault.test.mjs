import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveAccountVaultForPlan} from '../server/resolve-account-vault.mjs';
import {A,B,KEY_A} from '../../sync-node-tron/test-node/helpers/unified-workflow-harness.mjs';
import {deriveOwnerHex41} from '../../sync-node-tron/scripts/local-wallet-keyfile.mjs';

const C = deriveOwnerHex41('44'.repeat(32));

function vaultStub({configured, owner, explicitMigration = false}) {
  return {
    status: () => ({configured, owner, explicitMigration, authMode: configured ? 'PASSWORD_V1' : undefined}),
  };
}

test('resolveAccountVaultForPlan returns account vault when configured for plan Owner', () => {
  const vaultB = vaultStub({configured: true, owner: B});
  const vaultA = vaultStub({configured: true, owner: A});
  const accountVaults = {
    get: (owner) => {
      if (owner === B) return {vault: vaultB, legacy: false};
      if (owner === A) return {vault: vaultA, legacy: true};
      return {vault: vaultStub({configured: false}), legacy: false};
    },
  };
  assert.equal(resolveAccountVaultForPlan({walletAddress: B}, accountVaults, vaultA), vaultB);
  assert.equal(resolveAccountVaultForPlan({walletAddress: A}, accountVaults, vaultA), vaultA);
});

test('resolveAccountVaultForPlan rejects foreign global vault when no account vaults', () => {
  const vaultA = vaultStub({configured: true, owner: A});
  assert.throws(
    () => resolveAccountVaultForPlan({walletAddress: B}, null, vaultA),
    (e) => e.code === 'OWNER_VAULT_OWNER_MISMATCH',
  );
});

test('resolveAccountVaultForPlan rejects account vault whose owner does not match plan', () => {
  const wrong = vaultStub({configured: true, owner: A});
  const accountVaults = {get: () => ({vault: wrong, legacy: false})};
  assert.throws(
    () => resolveAccountVaultForPlan({walletAddress: B}, accountVaults, null),
    (e) => e.code === 'OWNER_VAULT_OWNER_MISMATCH',
  );
});

test('resolveAccountVaultForPlan returns empty account vault instance for that Owner (not another Owner)', () => {
  const emptyB = vaultStub({configured: false, explicitMigration: true});
  const vaultA = vaultStub({configured: true, owner: A});
  const accountVaults = {
    get: (owner) => {
      assert.equal(owner, C);
      return {vault: emptyB, legacy: false};
    },
  };
  assert.equal(resolveAccountVaultForPlan({walletAddress: C}, accountVaults, vaultA), emptyB);
});

test('resolveAccountVaultForPlan rejects invalid plan walletAddress', () => {
  assert.throws(
    () => resolveAccountVaultForPlan({walletAddress: 'not-an-address'}, null, null),
    (e) => e.code === 'ACCOUNT_VAULT_REQUIRED',
  );
  void KEY_A;
});

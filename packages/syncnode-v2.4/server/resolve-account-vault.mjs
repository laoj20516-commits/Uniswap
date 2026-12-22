import {hexAddress} from '../../sync-node-tron/scripts/unified-workflow/policy.mjs';

/**
 * R557-08: pick the KeyVault that may authorize plan.walletAddress.
 * Prefer a configured independent account vault; fall back to legacy global only when it owns the same Owner.
 * Never returns another account's vault.
 *
 * @param {{ walletAddress: string }} plan
 * @param {{ get: Function }|null} accountVaults
 * @param {{ status: Function }|null} legacyVault
 */
export function resolveAccountVaultForPlan(plan, accountVaults, legacyVault) {
  let planOwner;
  try {
    planOwner = hexAddress(plan?.walletAddress);
  } catch {
    throw Object.assign(new Error('Invalid plan walletAddress'), { code: 'ACCOUNT_VAULT_REQUIRED' });
  }
  if (accountVaults && typeof accountVaults.get === 'function') {
    const bundle = accountVaults.get(planOwner);
    const status = bundle?.vault?.status?.();
    if (bundle?.legacy === true && status?.configured === true) {
      return bundle.vault;
    }
    if (status?.configured === true) {
      let owner = null;
      try { owner = status.owner ? hexAddress(status.owner) : null; } catch { owner = null; }
      if (owner === planOwner) return bundle.vault;
      throw Object.assign(new Error('Account KeyVault owner mismatch'), { code: 'OWNER_VAULT_OWNER_MISMATCH' });
    }
    // Empty account vault (explicit migration path) — still this Owner's instance.
    if (bundle?.vault) return bundle.vault;
  }
  if (legacyVault && typeof legacyVault.status === 'function') {
    const held = legacyVault.status();
    if (held?.configured === true) {
      let owner = null;
      try { owner = held.owner ? hexAddress(held.owner) : null; } catch { owner = null; }
      if (owner === planOwner) return legacyVault;
      throw Object.assign(new Error('Global KeyVault belongs to another Owner'), { code: 'OWNER_VAULT_OWNER_MISMATCH' });
    }
    // Empty legacy vault with explicitMigration for this Owner only when expected.
    if (held?.configured === false) return legacyVault;
  }
  throw Object.assign(new Error('No KeyVault for this plan Owner'), { code: 'ACCOUNT_VAULT_REQUIRED' });
}

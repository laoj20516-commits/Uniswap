import { vaultStatus } from './keyvault.mjs';

/**
 * Unified G3/G4/G5 view. All three gates derive from ONE snapshot of the approval service in a
 * single pass, so they cannot disagree the way independently fetched gates can.
 *   G3 device binding   : the account has at least one approved bound device
 *   G4 lab KeyVault      : a lab vault envelope is configured
 *   G5 device trust      : G3 and G4 hold and the latest request for the account is approved
 * PRODUCTION_E2E_SUCCESS is fixed false: lab state is never production evidence.
 */
export function deriveGates(snapshot, accountId) {
  const bound = (snapshot?.bindings?.[accountId] || []).length;
  const vault = vaultStatus(snapshot?.vault ?? null);
  const latest = Object.values(snapshot?.requests || {})
    .filter((r) => r.accountId === accountId)
    .sort((a, b) => b.createdAt - a.createdAt)[0] || null;

  const g3 = bound > 0;
  const g4 = vault.vaultConfigured === true;
  const g5 = g3 && g4 && latest?.status === 'approved';

  return {
    source: 'approval-service-snapshot',
    accountId: accountId ?? null,
    boundDeviceCount: bound,
    vaultConfigured: g4,
    latestRequestStatus: latest?.status ?? null,
    G3: { pass: g3, reason: g3 ? 'BOUND' : 'DEVICE_BINDING_REQUIRED' },
    G4: { pass: g4, reason: g4 ? 'VAULT_CONFIGURED' : 'VAULT_NOT_CONFIGURED' },
    G5: { pass: g5, reason: g5 ? 'DEVICE_TRUST_VERIFIED' : !g3 ? 'BLOCKED_BY_G3' : !g4 ? 'BLOCKED_BY_G4' : 'APPROVAL_NOT_CURRENT' },
    DEVICE_TRUST_VERIFIED: g5,
    PRODUCTION_E2E_SUCCESS: false,
  };
}

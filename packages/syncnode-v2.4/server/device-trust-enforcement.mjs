/**
 * R5.59 — server-side Device Trust enforcement.
 * Same judgment model as web/pwa/device-trust-validator.js (fail-closed).
 * Frontend UI is not the sole gate: binding / preflight / diagnostics must expose
 * and honor DEVICE_TRUST_STATUS independently.
 */
import {
  validateDeviceTrust,
  DEVICE_TRUST_STATUS,
  ACCOUNT_BINDING_STATUS,
} from '../web/pwa/device-trust-validator.js';

export {DEVICE_TRUST_STATUS, ACCOUNT_BINDING_STATUS, validateDeviceTrust};

const TRUST_VERSION = 'r559-device-trust';

/**
 * Build a server verdict from diagnostics-shaped facts.
 * @param {{
 *   ownerAddress: string,
 *   deviceId?: string|null,
 *   pairedDeviceCount: number,
 *   boundDeviceCount: number,
 *   candidatePairedOnRelay?: boolean|null,
 *   candidateBoundToThisOwner?: boolean|null,
 *   hasPublicKeyCount?: number|null,
 *   depositReadyClaim?: boolean,
 *   vaultIntegrityVerified?: boolean,
 *   vaultConfigured?: boolean|null,
 *   hasHolderApprovalEvidence?: boolean,
 *   revoked?: boolean,
 *   version?: string|null,
 * }} input
 */
export function evaluateServerDeviceTrust(input) {
  const version = input.version || TRUST_VERSION;
  const candidatePaired = input.candidatePairedOnRelay;
  const candidateBound = input.candidateBoundToThisOwner;
  // Orphan binding: owners say bound, relay has no credential → hard inconsistency (K01/K02).
  const orphanBound = candidateBound === true && candidatePaired === false;

  const verdict = validateDeviceTrust({
    ownerAddress: input.ownerAddress,
    deviceId: input.deviceId || null,
    relay: {
      ownerAddress: input.ownerAddress,
      pairedDeviceCount: input.pairedDeviceCount,
      candidatePairedOnRelay: candidatePaired ?? null,
      hasPublicKey: typeof input.hasPublicKeyCount === 'number'
        ? input.hasPublicKeyCount > 0
        : null,
      revoked: input.revoked === true,
      version,
    },
    binding: {
      ownerAddress: input.ownerAddress,
      boundDeviceCount: input.boundDeviceCount,
      deviceBindingStatus: input.boundDeviceCount > 0 ? 'BOUND' : 'DEVICE_BINDING_REQUIRED',
      hasHolderApprovalEvidence: input.hasHolderApprovalEvidence === true,
      version,
    },
    g4: {
      ownerAddress: input.ownerAddress,
      pairedDeviceCount: input.pairedDeviceCount,
      boundDeviceCount: input.boundDeviceCount,
      candidatePairedOnRelay: candidatePaired ?? null,
      version,
    },
    g5: {
      ownerAddress: input.ownerAddress,
      pairedDeviceCount: input.pairedDeviceCount,
      boundDeviceCount: input.boundDeviceCount,
      hasPublicKeyCount: input.hasPublicKeyCount ?? null,
      version,
    },
    deposit: {
      ownerAddress: input.ownerAddress,
      deviceBoundClaim: input.boundDeviceCount > 0 || candidateBound === true,
      depositReadyClaim: input.depositReadyClaim === true,
      vaultIntegrityVerified: input.vaultIntegrityVerified === true,
      vaultConfigured: typeof input.vaultConfigured === 'boolean' ? input.vaultConfigured : null,
      version,
    },
  });

  if (orphanBound) {
    const code = 'BOUND_BUT_CANDIDATE_UNPAIRED';
    if (!verdict.contradictions.some((c) => c.code === code)) {
      verdict.contradictions.push({
        id: 'K01',
        code,
        detail: '候选在账户绑定表中，但 Relay 无配对凭证（orphan binding）',
      });
    }
    verdict.DEVICE_TRUST_STATUS = DEVICE_TRUST_STATUS.INCONSISTENT;
    verdict.DEVICE_TRUST_VERIFIED = false;
    verdict.DEPOSIT_READY = false;
    verdict.DEVICE_APPROVAL_REQUIRED = true;
    verdict.summaryZh = [
      `ACCOUNT_BINDING_STATUS=${verdict.ACCOUNT_BINDING_STATUS}`,
      `DEVICE_TRUST_STATUS=${DEVICE_TRUST_STATUS.INCONSISTENT}`,
      '矛盾=BOUND_BUT_CANDIDATE_UNPAIRED',
    ].join(' · ');
  }

  return {
    ...verdict,
    SERVER_ENFORCEMENT: true,
    trustVersion: version,
    orphanBound,
    PRODUCTION_E2E_SUCCESS: false,
  };
}

/**
 * Sensitive bind start / vault ops: reject when trust is inconsistent or revoked.
 * Unpaired-only remains DEVICE_NOT_PAIRED (existing gate).
 *
 * @returns {{ ok: true } | { ok: false, status: number, code: string, error: string, deviceTrust: object }}
 */
export function gateSensitiveDeviceAction({
  pairedOnRelay,
  boundToThisOwner = false,
  deviceTrust = null,
} = {}) {
  if (deviceTrust?.DEVICE_TRUST_STATUS === DEVICE_TRUST_STATUS.REVOKED) {
    return {
      ok: false,
      status: 403,
      code: 'DEVICE_TRUST_REVOKED',
      error: 'Device trust revoked; action blocked',
      deviceTrust,
    };
  }
  if (deviceTrust?.DEVICE_TRUST_STATUS === DEVICE_TRUST_STATUS.INCONSISTENT) {
    return {
      ok: false,
      status: 409,
      code: 'DEVICE_TRUST_INCONSISTENT',
      error: 'Device trust state is inconsistent across modules; refuse rather than auto-repair',
      deviceTrust,
    };
  }
  if (boundToThisOwner && pairedOnRelay === false) {
    return {
      ok: false,
      status: 409,
      code: 'DEVICE_TRUST_INCONSISTENT',
      error: 'Device is bound in account ledger but not paired on relay',
      deviceTrust,
    };
  }
  if (pairedOnRelay === false) {
    return {
      ok: false,
      status: 404,
      code: 'DEVICE_NOT_PAIRED',
      error: 'Device is not paired with the V2.4 relay',
      deviceTrust,
    };
  }
  return {ok: true};
}

/**
 * Whether Deposit / InitializeOnly may treat a browser device as trust-ready.
 * BOUND alone is insufficient when candidate is unpaired or trust is INCONSISTENT.
 */
export function isDepositDeviceTrustReady(deviceTrust) {
  if (!deviceTrust) return false;
  if (deviceTrust.DEVICE_TRUST_STATUS === DEVICE_TRUST_STATUS.INCONSISTENT) return false;
  if (deviceTrust.DEVICE_TRUST_STATUS === DEVICE_TRUST_STATUS.REVOKED) return false;
  if (deviceTrust.orphanBound === true) return false;
  // Deposit path needs a paired+bound consistent device; TRUST_VERIFIED still required for DEPOSIT_READY.
  return deviceTrust.DEVICE_TRUST_STATUS === DEVICE_TRUST_STATUS.BOUND
    || deviceTrust.DEVICE_TRUST_STATUS === DEVICE_TRUST_STATUS.TRUST_VERIFIED;
}

/**
 * R5.59.1 — unified device trust snapshot (single data source).
 *
 * Root cause of A01–A03: modules read different sets —
 * - handoff: registry.listDevices ∩ deviceOwners (ignores orphan ledger rows)
 * - diagnostics inventory: registry ∪ deviceOwners keys
 * - paired(): publicKey/webauthn presence (not the same as “listed”)
 * - Deposit client: boundToThisOwner only
 *
 * This module builds one classified snapshot for handoff, diagnostics, and gates.
 */
import {hexAddress} from '../../sync-node-tron/scripts/unified-workflow/policy.mjs';
import {base58FromHex41} from '../../sync-node-tron/scripts/local-wallet-keyfile.mjs';
import {hasApprovalProvenance} from './v24-device-owner-autobind.mjs';
import {
  evaluateServerDeviceTrust,
  DEVICE_TRUST_STATUS,
  ACCOUNT_BINDING_STATUS,
} from './device-trust-enforcement.mjs';

const DEVICE_ID = /^[0-9a-f]{64}$/;

export function previewDeviceId(id) {
  return `${String(id).slice(0, 8)}…${String(id).slice(-6)}`;
}

/**
 * @param {{
 *   owner: string,
 *   deviceRegistry?: object|null,
 *   deviceOwners?: Record<string, string[]>|null,
 *   unboundDevices?: string[],
 *   candidateDeviceId?: string|null,
 *   depositReadyClaim?: boolean,
 *   vaultIntegrityVerified?: boolean,
 *   deviceOwnerProvenance?: Record<string, Record<string, {source: string}>>|null,
 *   strictProvenance?: boolean,
 * }} input
 */
export function buildDeviceTrustSnapshot(input) {
  const owner = input.owner;
  let ownerAddress = null;
  try {
    ownerAddress = base58FromHex41(hexAddress(owner));
  } catch {
    ownerAddress = null;
  }

  const deviceOwners = input.deviceOwners || {};
  const provenance = input.deviceOwnerProvenance && typeof input.deviceOwnerProvenance === 'object'
    ? input.deviceOwnerProvenance
    : {};
  const strictProvenance = input.strictProvenance === true;
  const unboundDevices = Array.isArray(input.unboundDevices) ? input.unboundDevices : [];
  const registry = input.deviceRegistry || null;
  const listed = typeof registry?.listDevices === 'function' ? registry.listDevices() : [];
  const byId = new Map(listed.map((d) => [String(d.deviceId || '').toLowerCase(), d]));

  // Include ledger-only ids so orphan bindings are visible (F01/F02).
  for (const id of Object.keys(deviceOwners)) {
    const key = String(id).toLowerCase();
    if (DEVICE_ID.test(key) && !byId.has(key)) byId.set(key, {deviceId: key});
  }

  const isPaired = (deviceId) => Boolean(
    registry?.publicKeyOf?.(deviceId) || registry?.webauthnRecordOf?.(deviceId),
  );
  const isBoundToOwner = (deviceId) => {
    const owners = deviceOwners[deviceId] ?? deviceOwners[deviceId?.toLowerCase?.()] ?? [];
    if (!Array.isArray(owners)) return false;
    return owners.some((o) => {
      try {
        return hexAddress(o) === hexAddress(owner);
      } catch {
        return false;
      }
    });
  };
  const hasAnyOwnerBinding = (deviceId) => {
    const owners = deviceOwners[deviceId] ?? [];
    return Array.isArray(owners) && owners.length > 0;
  };

  const inventory = [...byId.values()].map((d) => {
    const deviceId = String(d.deviceId || '').toLowerCase();
    const pairedOnRelay = isPaired(deviceId);
    const boundToThisOwner = isBoundToOwner(deviceId);
    const unboundTombstone = unboundDevices.includes(deviceId);
    const hasPublicKey = d.hasPublicKey === true || pairedOnRelay;
    let classification = 'UNBOUND_PAIRED';
    if (unboundTombstone && !boundToThisOwner) classification = 'REVOKED';
    else if (boundToThisOwner && pairedOnRelay) classification = 'VALID_BOUND';
    else if (boundToThisOwner && !pairedOnRelay) classification = 'ORPHAN_BOUND';
    else if (!boundToThisOwner && pairedOnRelay) classification = 'PAIRED_UNBOUND';
    else classification = 'LEDGER_ONLY';
    const bindingSource = boundToThisOwner && ownerAddress
      ? (provenance?.[deviceId]?.[ownerAddress]?.source ?? 'legacy')
      : null;
    return {
      deviceId,
      deviceIdPreview: previewDeviceId(deviceId),
      deviceType: d.deviceType ?? null,
      lastSeenAt: Number.isSafeInteger(d.lastSeen) ? d.lastSeen : null,
      hasPublicKey,
      pairedOnRelay,
      boundToThisOwner,
      hasAnyOwnerBinding: hasAnyOwnerBinding(deviceId),
      unboundTombstone,
      classification,
      bindingSource,
    };
  });

  const validBound = inventory.filter((d) => d.classification === 'VALID_BOUND');
  // Strict provenance: a VALID_BOUND row is holder-approval evidence only when its binding source is `approval`.
  // Default (off) keeps legacy behavior where any VALID_BOUND row counts, so nothing regresses until a
  // deployment opts in after independent review.
  const approvalBound = validBound.filter((d) => d.bindingSource === 'approval');
  const validBoundWithoutApproval = strictProvenance
    ? validBound.filter((d) => d.bindingSource !== 'approval')
    : [];
  const orphanBound = inventory.filter((d) => d.classification === 'ORPHAN_BOUND');
  const revoked = inventory.filter((d) => d.classification === 'REVOKED');
  const pairedDeviceCount = inventory.filter((d) => d.pairedOnRelay).length;
  const boundDeviceCountLedger = inventory.filter((d) => d.boundToThisOwner).length;
  const boundDeviceCountValid = validBound.length;

  const rawCandidate = typeof input.candidateDeviceId === 'string'
    ? input.candidateDeviceId.trim().toLowerCase()
    : '';
  let candidate = null;
  if (rawCandidate && DEVICE_ID.test(rawCandidate)) {
    const row = inventory.find((d) => d.deviceId === rawCandidate) || {
      deviceId: rawCandidate,
      deviceIdPreview: previewDeviceId(rawCandidate),
      deviceType: null,
      hasPublicKey: isPaired(rawCandidate),
      pairedOnRelay: isPaired(rawCandidate),
      boundToThisOwner: isBoundToOwner(rawCandidate),
      hasAnyOwnerBinding: hasAnyOwnerBinding(rawCandidate),
      unboundTombstone: unboundDevices.includes(rawCandidate),
      classification: isBoundToOwner(rawCandidate) && !isPaired(rawCandidate)
        ? 'ORPHAN_BOUND'
        : isBoundToOwner(rawCandidate) && isPaired(rawCandidate)
          ? 'VALID_BOUND'
          : 'UNKNOWN',
    };
    candidate = {
      deviceId: row.deviceId,
      deviceIdPreview: row.deviceIdPreview,
      pairedOnRelay: row.pairedOnRelay,
      boundToThisOwner: row.boundToThisOwner,
      hasAnyOwnerBinding: row.hasAnyOwnerBinding,
      unboundTombstone: row.unboundTombstone,
      classification: row.classification,
      bindingSource: row.bindingSource ?? null,
      credential: row.pairedOnRelay
        ? {deviceType: row.deviceType, hasPublicKey: row.hasPublicKey}
        : null,
    };
  }

  // Prefer a valid paired+bound p256 with pubkey for Deposit / DeviceApproval.
  const suggested = validBound.find((d) => d.deviceType === 'p256' && d.hasPublicKey)
    || validBound.find((d) => d.hasPublicKey)
    || validBound[0]
    || null;

  const deviceTrust = evaluateServerDeviceTrust({
    ownerAddress,
    deviceId: candidate?.deviceId || suggested?.deviceId || null,
    pairedDeviceCount,
    // Ledger count preserves “BOUND records exist”; trust uses orphan detection on candidate.
    boundDeviceCount: boundDeviceCountLedger,
    candidatePairedOnRelay: candidate ? candidate.pairedOnRelay : (suggested ? true : null),
    candidateBoundToThisOwner: candidate
      ? candidate.boundToThisOwner
      : (suggested ? true : null),
    hasPublicKeyCount: inventory.filter((d) => d.hasPublicKey).length,
    depositReadyClaim: input.depositReadyClaim === true,
    vaultIntegrityVerified: input.vaultIntegrityVerified === true,
    vaultConfigured: typeof input.vaultConfigured === 'boolean' ? input.vaultConfigured : null,
    // Strict: only `approval`-sourced bindings are holder-approval evidence (persistence ≠ approval).
    // Legacy default: any VALID_BOUND row counts (pre-provenance behavior).
    hasHolderApprovalEvidence: strictProvenance
      ? (ownerAddress ? hasApprovalProvenance(provenance, ownerAddress, approvalBound.map((d) => d.deviceId)) : false)
      : boundDeviceCountValid > 0,
  });

  // If any orphan binding exists for this owner, surface inconsistency even when other devices are valid.
  if (orphanBound.length > 0 && deviceTrust.DEVICE_TRUST_STATUS !== DEVICE_TRUST_STATUS.REVOKED) {
    if (!deviceTrust.contradictions.some((c) => c.code === 'ORPHAN_BINDING_PRESENT')) {
      deviceTrust.contradictions.push({
        id: 'K01',
        code: 'ORPHAN_BINDING_PRESENT',
        detail: `本账户存在 ${orphanBound.length} 条孤立绑定（ledger bound、Relay 无凭证）`,
      });
    }
    deviceTrust.DEVICE_TRUST_STATUS = DEVICE_TRUST_STATUS.INCONSISTENT;
    deviceTrust.DEVICE_TRUST_VERIFIED = false;
    deviceTrust.DEPOSIT_READY = false;
    deviceTrust.orphanBound = true;
  }

  // Strict provenance: any bound device lacking an `approval` source makes the account inconsistent,
  // even if another device is properly approved — persistence is never upgraded to approval.
  if (strictProvenance && validBoundWithoutApproval.length > 0
      && deviceTrust.DEVICE_TRUST_STATUS !== DEVICE_TRUST_STATUS.REVOKED) {
    if (!deviceTrust.contradictions.some((c) => c.code === 'BINDING_WITHOUT_HOLDER_APPROVAL')) {
      deviceTrust.contradictions.push({
        id: 'K03',
        code: 'BINDING_WITHOUT_HOLDER_APPROVAL',
        detail: `本账户存在 ${validBoundWithoutApproval.length} 条无持有人批准证据的绑定（来源：${[...new Set(validBoundWithoutApproval.map((d) => d.bindingSource))].join('/')}）`,
      });
    }
    deviceTrust.DEVICE_TRUST_STATUS = DEVICE_TRUST_STATUS.INCONSISTENT;
    deviceTrust.DEVICE_TRUST_VERIFIED = false;
    deviceTrust.DEPOSIT_READY = false;
  }

  return {
    ownerAddress,
    trustVersion: deviceTrust.trustVersion || 'r559-device-trust',
    inventory,
    classification: {
      validBoundCount: boundDeviceCountValid,
      approvalBoundCount: approvalBound.length,
      nonApprovalBoundCount: validBoundWithoutApproval.length,
      orphanBoundCount: orphanBound.length,
      revokedCount: revoked.length,
      pairedDeviceCount,
      boundDeviceCountLedger,
      orphanDeviceIdsPreview: orphanBound.map((d) => d.deviceIdPreview),
      nonApprovalDeviceIdsPreview: validBoundWithoutApproval.map((d) => d.deviceIdPreview),
    },
    strictProvenance,
    candidate,
    suggestedDeviceId: suggested?.deviceId || null,
    // Readiness for Deposit / DA: only valid paired+bound count.
    boundDeviceCount: boundDeviceCountValid,
    boundDeviceCountLedger,
    pairedDeviceCount,
    deviceBindingStatus: boundDeviceCountValid > 0 ? 'BOUND' : 'DEVICE_BINDING_REQUIRED',
    serverPairedButNotBoundToSession: pairedDeviceCount > 0 && boundDeviceCountValid === 0,
    deviceTrust,
    ACCOUNT_BINDING_STATUS: boundDeviceCountValid > 0
      ? ACCOUNT_BINDING_STATUS.BOUND
      : (boundDeviceCountLedger > 0 ? ACCOUNT_BINDING_STATUS.BOUND : ACCOUNT_BINDING_STATUS.UNBOUND),
    DEVICE_TRUST_STATUS: deviceTrust.DEVICE_TRUST_STATUS,
    DEVICE_TRUST_VERIFIED: false,
    DEPOSIT_DEVICE_READY: boundDeviceCountValid > 0
      && orphanBound.length === 0
      && deviceTrust.DEVICE_TRUST_STATUS !== DEVICE_TRUST_STATUS.REVOKED,
    PRODUCTION_E2E_SUCCESS: false,
  };
}

/**
 * Sensitive API: device must be VALID_BOUND (paired + bound). Orphans / revoked rejected.
 * Does not imply DeviceApproval — callers must still require explicit approval where applicable.
 */
export function assertValidBoundDevice({snapshot, deviceId}) {
  const id = typeof deviceId === 'string' ? deviceId.toLowerCase() : '';
  if (!DEVICE_ID.test(id)) {
    return {ok: false, status: 400, code: 'DEVICE_ID_INVALID', error: 'deviceId must be a 64-hex paired device id'};
  }
  const row = snapshot.inventory.find((d) => d.deviceId === id);
  if (row?.classification === 'REVOKED' || (row?.unboundTombstone && !row?.boundToThisOwner)) {
    return {
      ok: false,
      status: 403,
      code: 'DEVICE_TRUST_REVOKED',
      error: 'Device binding was revoked; refuse rather than treat ledger history as approval',
      deviceTrust: snapshot.deviceTrust,
    };
  }
  if (row?.classification === 'ORPHAN_BOUND' || (row?.boundToThisOwner && !row?.pairedOnRelay)) {
    return {
      ok: false,
      status: 409,
      code: 'DEVICE_TRUST_INCONSISTENT',
      error: 'Device binding exists without Relay credential (orphan); refuse rather than auto-repair',
      deviceTrust: snapshot.deviceTrust,
    };
  }
  if (!row?.pairedOnRelay) {
    return {
      ok: false,
      status: 404,
      code: 'DEVICE_NOT_PAIRED',
      error: 'Device is not paired with the V2.4 relay',
      deviceTrust: snapshot.deviceTrust,
    };
  }
  if (!row?.boundToThisOwner) {
    return {
      ok: false,
      status: 403,
      code: 'DEVICE_NOT_BOUND',
      error: 'Device is not bound to this Owner',
      deviceTrust: snapshot.deviceTrust,
    };
  }
  // Account-level orphans block Deposit / InitializeOnly until ledger matches Relay.
  if ((snapshot.classification?.orphanBoundCount || 0) > 0) {
    return {
      ok: false,
      status: 409,
      code: 'DEVICE_TRUST_INCONSISTENT',
      error: 'Account has orphan binding records (bound without Relay credential); unbind or re-pair before sensitive ops',
      deviceTrust: snapshot.deviceTrust,
      orphanDeviceIdsPreview: snapshot.classification.orphanDeviceIdsPreview,
    };
  }
  return {ok: true, row};
}

/**
 * A04 — single call site for sensitive routes: snapshot + VALID_BOUND gate.
 * Binding ledger alone is never enough; DeviceApproval remains a separate step.
 */
export function evaluateBoundDeviceGate({
  owner,
  deviceId,
  deviceRegistry = null,
  deviceOwners = null,
  unboundDevices = [],
  deviceOwnerProvenance = null,
  strictProvenance = false,
}) {
  const snapshot = buildDeviceTrustSnapshot({
    owner,
    deviceRegistry,
    deviceOwners,
    unboundDevices,
    deviceOwnerProvenance,
    strictProvenance,
    candidateDeviceId: deviceId,
  });
  const gate = assertValidBoundDevice({snapshot, deviceId});
  return {snapshot, gate};
}

/** Stable JSON body for HTTP trust refusals (no auto-repair). */
export function deviceTrustGateFailureBody(gate, snapshot) {
  return {
    error: gate.error,
    code: gate.code,
    DEVICE_TRUST_STATUS: snapshot?.DEVICE_TRUST_STATUS ?? null,
    orphanDeviceIdsPreview: gate.orphanDeviceIdsPreview || null,
    PRODUCTION_E2E_SUCCESS: false,
    SERVER_ENFORCEMENT: true,
  };
}

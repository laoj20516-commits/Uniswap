/**
 * G3 — explicit device→Owner binding UI helpers (PWA).
 * Does not auto-start binding; does not bypass DeviceApproval; does not broadcast.
 */

import {
  validateDeviceTrust,
  validateDeviceTrustFromUiSnapshots,
  DEVICE_TRUST_STATUS,
  ACCOUNT_BINDING_STATUS,
} from './device-trust-validator.js?rev=r548-v1.5.2';

export const DEVICE_ID_RE = /^[0-9a-f]{64}$/i;
export {
  validateDeviceTrust,
  validateDeviceTrustFromUiSnapshots,
  DEVICE_TRUST_STATUS,
  ACCOUNT_BINDING_STATUS,
};

/** Lower rank = more restrictive (prefer for fail-closed merge). */
const TRUST_STATUS_RANK = Object.freeze({
  [DEVICE_TRUST_STATUS.REVOKED]: 0,
  [DEVICE_TRUST_STATUS.INCONSISTENT]: 1,
  [DEVICE_TRUST_STATUS.BLOCKED]: 2,
  [DEVICE_TRUST_STATUS.UNPAIRED]: 3,
  [DEVICE_TRUST_STATUS.PAIRED]: 4,
  [DEVICE_TRUST_STATUS.BOUND]: 5,
  [DEVICE_TRUST_STATUS.TRUST_VERIFIED]: 6,
});

/**
 * Merge handoff vs local diagnosis: never let a looser TRUST_VERIFIED hide INCONSISTENT.
 * @param {string|null|undefined} a
 * @param {string|null|undefined} b
 */
export function moreRestrictiveTrustStatus(a, b) {
  const left = typeof a === 'string' ? a : null;
  const right = typeof b === 'string' ? b : null;
  if (!left) return right;
  if (!right) return left;
  const lr = TRUST_STATUS_RANK[left];
  const rr = TRUST_STATUS_RANK[right];
  if (lr == null) return right;
  if (rr == null) return left;
  return lr <= rr ? left : right;
}

/**
 * FIX02 — display/hygiene only: a pubkey or pair flag was recorded somewhere.
 * Must NOT authorize Deposit / DeviceApproval / bind. Public key ≠ valid pairing credential.
 * @param {object|null|undefined} row
 */
export function isRelayCredentialRecorded(row) {
  if (!row || typeof row !== 'object') return false;
  if (row.pairedOnRelay === true || row.hasPublicKey === true) return true;
  const cred = row.credential;
  if (cred && typeof cred === 'object' && cred.hasPublicKey === true) return true;
  return false;
}

/**
 * FIX02 security — authorization predicate shared by G4-05 + deposit-device.
 * Requires explicit pairedOnRelay===true; rejects revoked/expired/other-owner/pubkey-mismatch.
 * hasPublicKey alone → false.
 * @param {object|null|undefined} row
 * @param {{ expectedPublicKey?: string|null, requireThisOwner?: boolean, nowMs?: number }} [opts]
 */
export function isRelayPairingAuthoritative(row, opts = {}) {
  return evaluateRelayPairingAuth({ row, ...opts }).ok === true;
}

/**
 * @deprecated Use isRelayPairingAuthoritative for auth. Kept as alias so callers do not treat pubkey as pair.
 * @param {object|null|undefined} row
 * @param {object} [opts]
 */
export function isRelayPairedCredential(row, opts) {
  return isRelayPairingAuthoritative(row, opts);
}

/**
 * Structured Relay pairing auth decision (F02 security regression surface).
 * @param {{
 *   row?: object|null,
 *   serverCandidate?: object|null,
 *   serverCandidateMatches?: boolean,
 *   expectedPublicKey?: string|null,
 *   requireThisOwner?: boolean,
 *   sessionOwnerBoundRequired?: boolean,
 *   nowMs?: number,
 * }} input
 */
export function evaluateRelayPairingAuth(input = {}) {
  const row = input.row && typeof input.row === 'object' ? input.row : null;
  const serverCandidate = input.serverCandidate && typeof input.serverCandidate === 'object'
    ? input.serverCandidate
    : null;
  const matches = input.serverCandidateMatches === true;
  const nowMs = typeof input.nowMs === 'number' ? input.nowMs : Date.now();
  const recorded = isRelayCredentialRecorded(row) || (matches && isRelayCredentialRecorded(serverCandidate));

  const invPaired = row?.pairedOnRelay === true;
  const srvPaired = matches ? serverCandidate?.pairedOnRelay === true : null;
  const invUnpaired = row?.pairedOnRelay === false;
  const srvUnpaired = matches && serverCandidate?.pairedOnRelay === false;

  if (invPaired && srvUnpaired) {
    return {
      ok: false,
      code: 'INVENTORY_RELAY_PAIR_CONFLICT',
      detail: 'inventory.pairedOnRelay=true 与匹配的 server.candidate.pairedOnRelay=false 冲突；阻断授权并记录',
      recorded,
      authoritative: false,
      pubkeyOnly: recorded && !invPaired && srvPaired !== true,
    };
  }

  // P01 R05 / FIELD 07:25 — inventory present + not authoritative pair must fail-closed;
  // never upgrade to ok solely from matched candidate.pairedOnRelay.
  if (row && !invPaired && srvPaired === true) {
    return {
      ok: false,
      code: 'INVENTORY_UNPAIRED_OVERRIDES_CANDIDATE',
      detail: 'inventory 未权威配对；不得仅凭 candidate.pairedOnRelay 宣称 Relay 有效',
      recorded,
      authoritative: false,
      pubkeyOnly: recorded && !invPaired,
    };
  }

  const pairSource = invPaired
    ? row
    : (srvPaired === true ? serverCandidate : null);

  if (!pairSource) {
    const pubkeyOnly = recorded && !invPaired && srvPaired !== true;
    return {
      ok: false,
      code: pubkeyOnly ? 'PUBLIC_KEY_NOT_PAIRING_CREDENTIAL' : 'NOT_PAIRED_ON_RELAY',
      detail: pubkeyOnly
        ? '存在公钥记录 ≠ 有效 Relay 配对凭证；不得授权 Deposit/绑定'
        : '无 pairedOnRelay===true 的权威配对证据',
      recorded,
      authoritative: false,
      pubkeyOnly,
    };
  }

  if (pairSource.revoked === true || pairSource.pairingRevoked === true
    || pairSource.credential?.revoked === true) {
    return {
      ok: false,
      code: 'PAIRING_REVOKED',
      detail: '配对已撤销；公钥残留不得授权',
      recorded,
      authoritative: false,
      pubkeyOnly: false,
    };
  }

  const expiresAt = pairSource.expiresAt ?? pairSource.credential?.expiresAt ?? null;
  if (expiresAt != null) {
    const exp = typeof expiresAt === 'number' ? expiresAt : Date.parse(String(expiresAt));
    if (Number.isFinite(exp) && exp <= nowMs) {
      return {
        ok: false,
        code: 'PAIRING_EXPIRED',
        detail: '配对凭证已过期；不得授权',
        recorded,
        authoritative: false,
        pubkeyOnly: false,
      };
    }
  }
  if (pairSource.expired === true || pairSource.credentialExpired === true
    || pairSource.credential?.expired === true) {
    return {
      ok: false,
      code: 'PAIRING_EXPIRED',
      detail: '配对凭证已过期；不得授权',
      recorded,
      authoritative: false,
      pubkeyOnly: false,
    };
  }

  if (input.requireThisOwner === true || input.sessionOwnerBoundRequired === true) {
    const boundHere = pairSource.boundToThisOwner === true || row?.boundToThisOwner === true;
    const otherOwner = pairSource.hasAnyOwnerBinding === true || row?.hasAnyOwnerBinding === true;
    if (!boundHere && otherOwner) {
      return {
        ok: false,
        code: 'DEVICE_BOUND_OTHER_ACCOUNT',
        detail: '设备已归属其他账户；跨账户拒绝',
        recorded,
        authoritative: false,
        pubkeyOnly: false,
      };
    }
  }

  const expected = typeof input.expectedPublicKey === 'string' && input.expectedPublicKey.length > 0
    ? input.expectedPublicKey
    : null;
  if (expected) {
    const actual = pairSource.publicKey
      || pairSource.credential?.publicKey
      || row?.publicKey
      || row?.credential?.publicKey
      || null;
    if (typeof actual === 'string' && actual.length > 0 && actual !== expected) {
      return {
        ok: false,
        code: 'PUBLIC_KEY_MISMATCH',
        detail: 'deviceId 相同但公钥不匹配；REJECT',
        recorded,
        authoritative: false,
        pubkeyOnly: false,
      };
    }
    if (actual == null && pairSource.hasPublicKey !== true && row?.hasPublicKey !== true) {
      return {
        ok: false,
        code: 'PUBLIC_KEY_MISSING_FOR_MATCH',
        detail: '要求校验公钥但记录中无公钥',
        recorded,
        authoritative: false,
        pubkeyOnly: false,
      };
    }
  }

  return {
    ok: true,
    code: 'PAIRING_AUTHORITATIVE',
    detail: 'pairedOnRelay===true 且未撤销/未过期',
    recorded: true,
    authoritative: true,
    pubkeyOnly: false,
  };
}

/**
 * @param {unknown[]} inventory
 * @param {string|null|undefined} deviceId
 */
export function findInventoryDeviceRow(inventory, deviceId) {
  if (!Array.isArray(inventory) || !deviceId) return null;
  const id = String(deviceId).toLowerCase();
  return inventory.find((r) => String(r?.deviceId || '').toLowerCase() === id) || null;
}

/**
 * Normalize handoff / probe payload into a stable G3 view model.
 * Device trust fields come from R5.59 Device Trust Validator (shared judgment).
 * @param {object|null} handoff
 * @param {object} [extras]
 */
export function summarizeDeviceBindingStatus(handoff, extras = {}) {
  const boundDeviceCount = Number(handoff?.boundDeviceCount) || 0;
  const turn = handoff?.turn || null;
  const bindingRequired =
    turn === 'DEVICE_BINDING_REQUIRED'
    || boundDeviceCount === 0
    || handoff?.deviceBindingStatus === 'DEVICE_BINDING_REQUIRED';
  const pairedDeviceCount = Number(handoff?.pairedDeviceCount) || 0;
  const address = extras.address || handoff?.ownerAddress || handoff?.walletAddress || null;
  // Prefer server handoff deviceTrust (R5.59.1 single source) when present.
  const deviceTrust = extras.deviceTrust
    || handoff?.deviceTrust
    || validateDeviceTrust({
      ownerAddress: address,
      deviceId: extras.deviceId || handoff?.suggestedDeviceId || null,
      relay: {
        ownerAddress: address,
        pairedDeviceCount,
        candidatePairedOnRelay: extras.candidatePairedOnRelay ?? null,
        hasPublicKey: extras.hasPublicKey ?? null,
        revoked: extras.revoked === true,
        version: extras.trustVersion || handoff?.deviceTrust?.trustVersion || null,
      },
      binding: {
        ownerAddress: address,
        boundDeviceCount,
        deviceBindingStatus: handoff?.deviceBindingStatus
          || (boundDeviceCount > 0 ? 'BOUND' : 'DEVICE_BINDING_REQUIRED'),
        hasHolderApprovalEvidence: extras.hasHolderApprovalEvidence === true,
        version: extras.trustVersion || null,
      },
      g4: {
        ownerAddress: address,
        pairedDeviceCount,
        boundDeviceCount,
        candidatePairedOnRelay: extras.candidatePairedOnRelay ?? null,
        version: extras.trustVersion || null,
      },
      g5: {
        ownerAddress: address,
        pairedDeviceCount,
        boundDeviceCount,
        hasPublicKeyCount: extras.hasPublicKeyCount ?? null,
        version: extras.trustVersion || null,
      },
      deposit: {
        ownerAddress: address,
        deviceBoundClaim: boundDeviceCount > 0,
        depositReadyClaim: handoff?.depositReadyClaim === true || handoff?.depositReady === true,
        vaultIntegrityVerified: handoff?.vaultIntegrityVerified === true,
        vaultConfigured: typeof handoff?.vaultConfigured === 'boolean' ? handoff.vaultConfigured : null,
        version: extras.trustVersion || null,
      },
    });
  // Prefer the more restrictive status when handoff (no browser candidate) disagrees with
  // local G4/G5 diagnosis (session deviceId unpaired → INCONSISTENT).
  const serverTrustStatus = moreRestrictiveTrustStatus(
    handoff?.DEVICE_TRUST_STATUS,
    deviceTrust.DEVICE_TRUST_STATUS,
  );
  // Deposit/Init readiness: device+vault path — NOT formal DEVICE_TRUST_VERIFIED.
  // DEPOSIT_DEVICE_READY ≠ depositReady; formal VERIFIED remains independent FIELD gate.
  const depositReadyEffective =
    handoff?.DEPOSIT_DEVICE_READY === true
    && handoff?.depositReady === true
    && serverTrustStatus !== DEVICE_TRUST_STATUS.INCONSISTENT
    && serverTrustStatus !== DEVICE_TRUST_STATUS.REVOKED;
  return {
    address,
    turn,
    boundDeviceCount,
    pairedDeviceCount,
    serverPairedButNotBoundToSession:
      handoff?.serverPairedButNotBoundToSession === true
      || (pairedDeviceCount > 0 && boundDeviceCount === 0),
    deviceBindingStatus: handoff?.deviceBindingStatus
      || (boundDeviceCount > 0 ? 'BOUND' : 'DEVICE_BINDING_REQUIRED'),
    suggestedDeviceId: handoff?.suggestedDeviceId || null,
    vaultOwnerMatchesSession: handoff?.vaultOwnerMatchesSession === true,
    vaultIntegrityVerified: handoff?.vaultIntegrityVerified === true,
    vaultConfigured: handoff?.vaultConfigured === true,
    depositReady: depositReadyEffective,
    depositReadyClaim: handoff?.depositReady === true,
    bindingRequired,
    readyForDeviceApproval: extras.readyForDeviceApproval === true
      && serverTrustStatus !== DEVICE_TRUST_STATUS.INCONSISTENT
      && serverTrustStatus !== DEVICE_TRUST_STATUS.REVOKED,
    r52Enabled: extras.r52Enabled !== false,
    ACCOUNT_BINDING_STATUS: handoff?.ACCOUNT_BINDING_STATUS || deviceTrust.ACCOUNT_BINDING_STATUS,
    DEVICE_TRUST_STATUS: serverTrustStatus,
    DEVICE_TRUST_VERIFIED: false,
    DEPOSIT_DEVICE_READY: handoff?.DEPOSIT_DEVICE_READY === true && serverTrustStatus !== DEVICE_TRUST_STATUS.REVOKED,
    classification: handoff?.classification || null,
    deviceTrust,
    PRODUCTION_E2E_SUCCESS: false,
    layers: {
      walletConnected: Boolean(address || handoff),
      deviceBound: boundDeviceCount > 0 && !bindingRequired && serverTrustStatus !== DEVICE_TRUST_STATUS.REVOKED
        && serverTrustStatus !== DEVICE_TRUST_STATUS.INCONSISTENT,
      tradeAuthorization: false,
    },
  };
}

export function readStoredPairedDeviceId(storage = globalThis.sessionStorage) {
  try {
    const id = storage?.getItem?.('syncnode-device-id');
    return typeof id === 'string' && DEVICE_ID_RE.test(id) ? id.toLowerCase() : null;
  } catch {
    return null;
  }
}

/**
 * R558 Device Session: remember a user-selected / registered candidate deviceId.
 * Does not invent ids, does not grant binding authority, does not imply holder approval.
 * @returns {string|null} normalized deviceId when stored
 */
export function rememberCandidateDeviceId(deviceId, storage = globalThis.sessionStorage) {
  if (typeof deviceId !== 'string' || !DEVICE_ID_RE.test(deviceId)) return null;
  const id = deviceId.toLowerCase();
  try {
    storage?.setItem?.('syncnode-device-id', id);
    storage?.setItem?.('syncnode-device-session', JSON.stringify({
      purpose: 'CANDIDATE_DEVICE_ID',
      at: Date.now(),
      deviceIdPreview: `${id.slice(0, 8)}…${id.slice(-6)}`,
    }));
  } catch {
    return null;
  }
  return id;
}

/** Clear session candidate marker only (does not unbind server state). */
export function clearCandidateDeviceId(storage = globalThis.sessionStorage) {
  try {
    storage?.removeItem?.('syncnode-device-id');
    storage?.removeItem?.('syncnode-device-session');
    return true;
  } catch {
    return false;
  }
}

/**
 * Drop a stored/filled candidate only when evidence shows it is unpaired on relay.
 * Returns only { discarded, deviceId } — never invents or returns a replacement id
 * (AUTO_REPLACE_CANDIDATE=false). Caller must NOT auto-bind another inventory device
 * in the same step; empty input + explicit user (re)selection is required.
 *
 * @param {{
 *   deviceId?: string|null,
 *   pairedOnRelay?: boolean|null,
 *   inventory?: Array<{deviceId?: string}>|null,
 *   storage?: Storage,
 * }} [opts]
 * @returns {{ discarded: boolean, deviceId: string|null }}
 */
export function discardUnpairedCandidateDeviceId({
  deviceId = null,
  pairedOnRelay = null,
  inventory = null,
  storage = globalThis.sessionStorage,
} = {}) {
  if (typeof deviceId !== 'string' || !DEVICE_ID_RE.test(deviceId)) {
    return { discarded: false, deviceId: null };
  }
  const id = deviceId.toLowerCase();
  let unpaired = pairedOnRelay === false;
  if (!unpaired && Array.isArray(inventory) && inventory.length > 0) {
    const inInventory = inventory.some((r) => String(r?.deviceId || '').toLowerCase() === id);
    if (!inInventory) unpaired = true;
  }
  if (!unpaired) return { discarded: false, deviceId: id };
  clearCandidateDeviceId(storage);
  return { discarded: true, deviceId: id };
}

/**
 * Choose a bind candidate from server inventory (already newest-first / p256 preferred).
 * Eligible: not bound to this Owner AND not bound to any other Owner (hasAnyOwnerBinding !== true).
 * Presence / pubkey alone is never authorization. Selecting a candidate ≠ holder approval.
 * @param {Array<{deviceId:string,deviceType?:string|null,hasPublicKey?:boolean,boundToThisOwner?:boolean,hasAnyOwnerBinding?:boolean}>|null|undefined} inventory
 * @returns {string|null}
 */
export function pickBindCandidateFromInventory(inventory) {
  if (!Array.isArray(inventory) || !inventory.length) return null;
  const eligible = inventory.filter(
    (r) =>
      r &&
      !r.boundToThisOwner &&
      r.hasAnyOwnerBinding !== true &&
      DEVICE_ID_RE.test(r.deviceId || ''),
  );
  if (!eligible.length) return null;
  const p256 = eligible.find((r) => r.deviceType === 'p256' && r.hasPublicKey === true);
  if (p256) return p256.deviceId.toLowerCase();
  const withKey = eligible.find((r) => r.hasPublicKey === true);
  if (withKey) return withKey.deviceId.toLowerCase();
  return eligible[0].deviceId.toLowerCase();
}

export const DEVICE_STALE_AFTER_MS = 10 * 60_000;

/**
 * Whether the approving device has polled the relay recently. Display only — never gates binding.
 * @param {{lastSeenAt?: number|null}|null|undefined} row
 * @returns {{ stale: boolean, lastSeenAt: number|null, labelZh: string }}
 */
export function describeDeviceFreshness(row, now = Date.now()) {
  const lastSeenAt = Number.isSafeInteger(row?.lastSeenAt) ? row.lastSeenAt : null;
  if (lastSeenAt === null) {
    return { stale: true, lastSeenAt, labelZh: '从未上线领取批准' };
  }
  const ageMs = Math.max(0, now - lastSeenAt);
  const stale = ageMs > DEVICE_STALE_AFTER_MS;
  const minutes = Math.floor(ageMs / 60_000);
  const age = minutes < 1 ? '刚刚'
    : minutes < 60 ? `${minutes} 分钟前`
      : minutes < 48 * 60 ? `${Math.floor(minutes / 60)} 小时前`
        : `${Math.floor(minutes / 1440)} 天前`;
  return { stale, lastSeenAt, labelZh: `最后在线 ${age}` };
}

/** Short preview for UI (never show full id unless user pasted it). */
export function previewDeviceId(deviceId) {
  if (typeof deviceId !== 'string' || !DEVICE_ID_RE.test(deviceId)) return null;
  const id = deviceId.toLowerCase();
  return `${id.slice(0, 8)}…${id.slice(-6)}`;
}

/**
 * Same-snapshot gate for G4-05 and deposit-device (P02).
 * Trust server.candidate only when its identity matches the session deviceId
 * (full 64-hex id, or preview when full id absent). Never force-match.
 * @param {string|null|undefined} deviceId
 * @param {object|null|undefined} serverCandidate
 */
export function serverCandidateMatchesSession(deviceId, serverCandidate) {
  if (!serverCandidate || typeof serverCandidate !== 'object') return false;
  const id = typeof deviceId === 'string' ? deviceId.toLowerCase() : '';
  if (!DEVICE_ID_RE.test(id)) return false;
  const candId = typeof serverCandidate.deviceId === 'string'
    ? serverCandidate.deviceId.toLowerCase()
    : '';
  if (candId && DEVICE_ID_RE.test(candId)) {
    return candId === id;
  }
  const preview = previewDeviceId(id);
  const candPreview = typeof serverCandidate.deviceIdPreview === 'string'
    ? serverCandidate.deviceIdPreview
    : null;
  return Boolean(preview && candPreview && candPreview === preview);
}

/**
 * Local pairing hint for G3 (does not invent a deviceId).
 * @returns {{ pairedLocally: boolean, deviceId: string|null, label: string }}
 */
export function describeLocalPairing(storage = globalThis.sessionStorage) {
  const deviceId = readStoredPairedDeviceId(storage);
  const deviceSession = (() => {
    try {
      return Boolean(storage?.getItem?.('syncnode-device-session'));
    } catch {
      return false;
    }
  })();
  if (deviceId) {
    return {
      pairedLocally: true,
      deviceId,
      deviceSessionPresent: deviceSession,
      label: `本机已记录配对 deviceId（${previewDeviceId(deviceId)}），已填入下方；deviceId 只是标识，发起绑定仍须该设备持有人批准。`,
    };
  }
  return {
    pairedLocally: false,
    deviceId: null,
    deviceSessionPresent: deviceSession,
    label: [
      '本机未记录配对 deviceId（sessionStorage 无 syncnode-device-id）。',
      '这只说明当前浏览器会话没有设备标识，不等于服务端没有已配对设备，也不等于该账户已绑定。',
      '请从 Windows / 已配对设备粘贴 64 位 hex；空白无法发起绑定。',
    ].join(''),
  };
}

/**
 * G4 — merge local browser state + server diagnostics into explicit checks.
 * deviceId is never treated as approval authority.
 *
 * Operator copy when auto-bind cannot start (diagnostic only — not an auth change).
 * Inventory may be non-empty while every row is ineligible (e.g. hasAnyOwnerBinding).
 */
export function describeNoEligibleBindCandidateZh({
  pairedDeviceCount = 0,
  autoCandidateCount = 0,
} = {}) {
  const paired = Number(pairedDeviceCount) || 0;
  const auto = Number(autoCandidateCount) || 0;
  if (paired > 0 && auto === 0) {
    return `服务端存在${paired}台已配对设备，但当前会话没有符合条件的设备候选，流程已安全停止。`;
  }
  if (paired === 0) {
    return '自动绑定失败：服务端尚无已配对设备（清单为空）；流程已安全停止。';
  }
  return '自动绑定失败：无可用当前会话候选 deviceId；流程已安全停止。';
}

/**
 * @param {{ local?: ReturnType<typeof describeLocalPairing>, handoff?: object|null, server?: object|null, candidateDeviceId?: string|null }} input
 */
export function buildDeviceStatusDiagnosis(input = {}) {
  const local = input.local || describeLocalPairing();
  const handoff = input.handoff || null;
  const server = input.server || null;
  const pairedCount = Number(server?.registry?.pairedDeviceCount ?? handoff?.pairedDeviceCount) || 0;
  const boundCount = Number(
    server?.session?.boundDeviceCount ?? handoff?.boundDeviceCount,
  ) || 0;
  const serverPairedNotBound =
    server?.distinctions?.serverPairedButNotBoundToSession === true
    || handoff?.serverPairedButNotBoundToSession === true
    || (pairedCount > 0 && boundCount === 0);
  const inventory = Array.isArray(server?.inventory) ? server.inventory : [];
  const autoCandidateId = pickBindCandidateFromInventory(inventory);
  const autoCandidateCount = autoCandidateId ? 1 : 0;

  const rawCurrent =
    (typeof input.candidateDeviceId === 'string' && DEVICE_ID_RE.test(input.candidateDeviceId)
      ? input.candidateDeviceId
      : null)
    || (local.pairedLocally && typeof local.deviceId === 'string' ? local.deviceId : null);
  const currentCandidateId = rawCurrent ? rawCurrent.toLowerCase() : null;

  const serverCand = server?.candidate || null;
  const serverCandPreview = serverCand?.deviceIdPreview || null;
  const currentPreview = currentCandidateId ? previewDeviceId(currentCandidateId) : null;
  const serverCandMatchesCurrent = currentCandidateId
    ? serverCandidateMatchesSession(currentCandidateId, serverCand)
    : false;
  /** Probe residue from a prior diagnostics ?deviceId= — not the live session candidate. */
  const historicalCandidate =
    serverCand && (
      !currentCandidateId
      || (
        (typeof serverCand.deviceId === 'string' && DEVICE_ID_RE.test(serverCand.deviceId)
          && serverCand.deviceId.toLowerCase() !== currentCandidateId)
        || (serverCandPreview && currentPreview && serverCandPreview !== currentPreview)
      )
    )
      ? serverCand
      : null;
  const inventoryRow = currentCandidateId ? findInventoryDeviceRow(inventory, currentCandidateId) : null;
  // FIX02 security: auth = pairedOnRelay===true (not hasPublicKey). Conflict → not paired.
  // serverCandidateMatches must use the same predicate as deposit-device (never force true).
  const candidateAuth = currentCandidateId
    ? evaluateRelayPairingAuth({
      row: inventoryRow,
      serverCandidate: serverCand,
      serverCandidateMatches: serverCandMatchesCurrent,
    })
    : null;
  const candidatePairedOnRelay = candidateAuth?.ok === true;
  const currentCandidate = currentCandidateId
    ? {
        deviceId: currentCandidateId,
        deviceIdPreview: currentPreview,
        pairedOnRelay: candidatePairedOnRelay,
        credential: serverCandMatchesCurrent
          ? (serverCand.credential || (inventoryRow
            ? { hasPublicKey: inventoryRow.hasPublicKey === true, deviceType: inventoryRow.deviceType || null }
            : null))
          : (inventoryRow
            ? { hasPublicKey: inventoryRow.hasPublicKey === true, deviceType: inventoryRow.deviceType || null }
            : null),
        inventoryBoundToThisOwner: inventoryRow?.boundToThisOwner === true,
        pairingAuthCode: candidateAuth?.code || null,
        credentialRecorded: candidateAuth?.recorded === true,
        pubkeyOnlyNotAuth: candidateAuth?.pubkeyOnly === true,
      }
    : null;
  const candidate = currentCandidate;

  const checks = [
    {
      id: 'G4-01',
      title: '本机设备配对状态',
      status: local.pairedLocally ? 'pass' : 'warn',
      detail: local.pairedLocally
        ? `浏览器记有 deviceId ${previewDeviceId(local.deviceId)}（标识 ≠ 批准权）`
        : '本机 sessionStorage 无 syncnode-device-id',
    },
    {
      id: 'G4-02',
      title: '浏览器会话状态',
      status: local.deviceSessionPresent || local.pairedLocally ? 'pass' : 'warn',
      detail: local.deviceSessionPresent
        ? '存在 syncnode-device-session（设备注册会话痕迹）'
        : '无设备注册会话痕迹；可能从未在本浏览器完成配对页注册，或会话已清空',
    },
    {
      id: 'G4-03',
      title: '服务端配对记录',
      status: !server && handoff == null
        ? 'n/a'
        : pairedCount > 0
          ? 'pass'
          : 'warn',
      detail: server || handoff
        ? `V2.4 relay 已配对设备数=${pairedCount}（配对 ≠ 对本账户的批准绑定）`
        : '尚未拉取服务端诊断',
    },
    {
      id: 'G4-04',
      title: '设备与账户归属隔离',
      status: boundCount > 0 ? 'pass' : serverPairedNotBound ? 'fail' : 'warn',
      detail: boundCount > 0
        ? `本会话账户已绑定批准设备数=${boundCount}`
        : serverPairedNotBound
          ? '服务端有配对设备，但当前会话账户 boundDeviceCount=0（需设备持有人批准绑定）'
          : '当前账户尚无绑定设备；若 relay 也无配对设备，须先完成设备配对再绑定',
    },
    {
      id: 'G4-05',
      title: '设备凭证有效性（候选）',
      status: currentCandidate
        ? currentCandidate.pairedOnRelay && currentCandidate.credential?.hasPublicKey
          ? 'pass'
          : currentCandidate.pairedOnRelay
            ? 'warn'
            : (boundCount > 0 ? 'warn' : 'fail')
        : historicalCandidate
          ? 'warn'
          : 'n/a',
      detail: currentCandidate
        ? currentCandidate.pairedOnRelay
          ? `当前候选 ${currentCandidate.deviceIdPreview}：权威 Relay 配对（pairedOnRelay=true）· type=${currentCandidate.credential?.deviceType || '—'} · hasPublicKey=${currentCandidate.credential?.hasPublicKey === true}（公钥≠单独授权依据）`
          : currentCandidate.pairingAuthCode === 'INVENTORY_RELAY_PAIR_CONFLICT'
            ? `当前候选 ${currentCandidate.deviceIdPreview}：inventory 与 Relay 配对冲突（${currentCandidate.pairingAuthCode}）；阻断授权`
            : currentCandidate.pubkeyOnlyNotAuth
              ? `当前候选 ${currentCandidate.deviceIdPreview}：仅有公钥记录（PUBLIC_KEY_NOT_PAIRING_CREDENTIAL；公钥≠有效配对）；账户 bound=${boundCount} 时作 STALE_BROWSER_CANDIDATE；不能用该会话 id 发起绑定`
              : (boundCount > 0
                ? `当前候选 ${currentCandidate.deviceIdPreview}：relay 未配对（STALE_BROWSER_CANDIDATE；账户 bound=${boundCount} / DEPOSIT_DEVICE_READY 可因其他已绑定设备成立 ≠ 本会话候选可用；不能用该会话 id 发起绑定）`
                : `当前候选 ${currentCandidate.deviceIdPreview}：relay 未配对（不能发起有效绑定）`)
        : historicalCandidate
          ? `历史候选 ${historicalCandidate.deviceIdPreview}（非当前会话；currentCandidate=null；不参与绑定）`
          : `未提供当前候选 deviceId · historicalCandidate=${historicalCandidate?.deviceIdPreview || 'null'} · paired=${pairedCount} · bound=${boundCount} · autoCandidateCount=${autoCandidateCount}`,
    },
    {
      id: 'G4-06',
      title: '未授权绑定拒绝',
      status: 'pass',
      detail: '由服务端 /api/device-binding/options 强制拒绝未配对/越权；本诊断不发起绑定、不跳过 DeviceApproval',
    },
    {
      id: 'G4-07',
      title: '浏览器刷新及重启',
      status: local.pairedLocally ? 'warn' : 'pass',
      detail: local.pairedLocally
        ? 'deviceId 存于 sessionStorage：关标签/清站点数据会丢失；刷新同标签通常保留。丢失 ≠ 服务端解绑。'
        : '当前无本地 deviceId；刷新不会凭空恢复，须重新粘贴或走配对页',
    },
    {
      id: 'G4-08',
      title: '配对状态审计',
      status: server ? 'pass' : 'n/a',
      detail: server
        ? '已请求服务端诊断；服务端写入 device_status_diagnostics（不含 token）'
        : '拉取服务端诊断后才会记审计',
    },
  ];

  const deviceTrust = validateDeviceTrustFromUiSnapshots({
    ownerAddress: handoff?.ownerAddress || server?.session?.ownerAddress || null,
    deviceId: currentCandidateId,
    handoff: {
      ...(handoff || {}),
      pairedDeviceCount: pairedCount,
      boundDeviceCount: boundCount,
      deviceBindingStatus: boundCount > 0 ? 'BOUND' : 'DEVICE_BINDING_REQUIRED',
      // Prefer same classification / trustVersion as P02 handoff when present.
      classification: handoff?.classification || server?.classification || null,
      trustVersion: handoff?.trustVersion || handoff?.deviceTrust?.trustVersion || input.trustVersion || null,
      deviceTrust: handoff?.deviceTrust || null,
      hasHolderApprovalEvidence: handoff?.deviceTrust?.hasHolderApprovalEvidence === true
        || Number(handoff?.classification?.validBoundCount) > 0
        || Number(server?.classification?.validBoundCount) > 0,
    },
    diagnosis: {
      pairedDeviceCount: pairedCount,
      boundDeviceCount: boundCount,
      currentCandidate: currentCandidate
        ? {
          ...currentCandidate,
          boundToThisOwner: inventory.some(
            (r) => String(r?.deviceId || '').toLowerCase() === currentCandidateId
              && r?.boundToThisOwner === true,
          ),
        }
        : null,
    },
    // Only attach inventory when present — empty [] would invent PAIRED_COUNT_MISMATCH vs handoff.
    trust: inventory.length ? {inventory} : null,
    deposit: {
      deviceBoundClaim: boundCount > 0,
      depositReadyClaim: handoff?.depositReady === true,
      vaultIntegrityVerified: handoff?.vaultIntegrityVerified === true,
      vaultConfigured: typeof handoff?.vaultConfigured === 'boolean' ? handoff.vaultConfigured : null,
    },
    version: input.trustVersion || handoff?.trustVersion || null,
  });

  // R02: same-time merge — never let a looser handoff hide hard INCONSISTENT;
  // soft STALE_BROWSER_CANDIDATE alone must not invent INCONSISTENT over server BOUND/TRUST_VERIFIED.
  const softOnly = (deviceTrust.softFindings || []).length > 0
    && (deviceTrust.contradictions || []).length === 0;
  const mergedStatus = softOnly && handoff?.DEVICE_TRUST_STATUS
    && handoff.DEVICE_TRUST_STATUS !== DEVICE_TRUST_STATUS.INCONSISTENT
    && handoff.DEVICE_TRUST_STATUS !== DEVICE_TRUST_STATUS.REVOKED
    ? moreRestrictiveTrustStatus(handoff.DEVICE_TRUST_STATUS, deviceTrust.DEVICE_TRUST_STATUS)
    : moreRestrictiveTrustStatus(handoff?.DEVICE_TRUST_STATUS, deviceTrust.DEVICE_TRUST_STATUS);

  return {
    deviceIdIsNotProofOfAuthority: true,
    PRODUCTION_E2E_SUCCESS: false,
    local,
    pairedDeviceCount: pairedCount,
    boundDeviceCount: boundCount,
    autoCandidateCount,
    serverPairedButNotBoundToSession: serverPairedNotBound,
    historicalCandidate,
    currentCandidate,
    candidate,
    ACCOUNT_BINDING_STATUS: deviceTrust.ACCOUNT_BINDING_STATUS,
    DEVICE_TRUST_STATUS: mergedStatus,
    DEVICE_TRUST_VERIFIED: false,
    deviceTrust: {
      ...deviceTrust,
      DEVICE_TRUST_STATUS: mergedStatus,
      DEVICE_TRUST_VERIFIED: false,
    },
    softFindings: deviceTrust.softFindings || [],
    checks,
    summaryZh: [
      local.pairedLocally ? '本机：有 deviceId 记录' : '本机：无 deviceId 记录',
      `服务端配对=${pairedCount}`,
      `本账户绑定=${boundCount}`,
      `autoCandidateCount=${autoCandidateCount}`,
      `DEVICE_TRUST_STATUS=${mergedStatus}`,
      softOnly
        ? `会话提示=${(deviceTrust.softFindings || []).map((f) => f.code).join(',')}`
        : null,
      serverPairedNotBound
        ? '结论：配对存在但未绑定本账户（P02 信任阻断；≠ P01 失效标识）'
        : mergedStatus === DEVICE_TRUST_STATUS.INCONSISTENT
          ? '结论：跨模块信任状态不一致（INCONSISTENT；≠ 自动修补）'
          : softOnly && boundCount > 0
            ? '结论：账户绑定与 P02/handoff 同源成立；浏览器会话候选过期（≠ 账户信任不一致）'
            : boundCount > 0
              ? '结论：本账户已有绑定（BOUND ≠ TRUST_VERIFIED；正式旗标仍 false）'
              : '结论：需配对设备并完成批准绑定',
    ].filter(Boolean).join(' · '),
  };
}

export async function fetchDeviceBindingDiagnostics({ fetchApi, token, deviceId }) {
  if (!token) throw Object.assign(new Error('Owner session required'), { code: 'OWNER_SESSION_REQUIRED' });
  const q = deviceId && DEVICE_ID_RE.test(deviceId)
    ? `?deviceId=${encodeURIComponent(deviceId.toLowerCase())}`
    : '';
  return fetchApi(`/api/device-binding/diagnostics${q}`, {
    method: 'GET',
    headers: { authorization: `Bearer ${token}` },
  });
}

/** Windows lab host deviceId (identifier only — selecting it still requires DeviceApproval). */
export async function fetchLabHostDevice({ fetchApi, token }) {
  if (!token) throw Object.assign(new Error('Owner session required'), { code: 'OWNER_SESSION_REQUIRED' });
  return fetchApi('/api/device-binding/lab-host', {
    method: 'GET',
    headers: { authorization: `Bearer ${token}` },
  });
}

/**
 * G5-05 dry-run — same reject gates as bind options; never creates a pending binding.
 */
export async function preflightDeviceBinding({ fetchApi, token, deviceId }) {
  if (!token) throw Object.assign(new Error('Owner session required'), { code: 'OWNER_SESSION_REQUIRED' });
  return fetchApi('/api/device-binding/preflight', {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      deviceId: typeof deviceId === 'string' ? deviceId.toLowerCase() : deviceId,
    }),
  });
}

/**
 * G5 trust checks from inventory + optional preflight + KeyVault probe.
 * Same-snapshot with optional P02 handoff (FIX01): ledger bound ⇒ holder-approval evidence;
 * soft STALE alone must not invent INCONSISTENT over handoff TRUST_VERIFIED/BOUND.
 * Does not claim DEVICE_BINDING_VERIFIED or cryptographic vault integrity.
 */
export function buildDeviceTrustChecks({
  server = null,
  preflight = null,
  preflightUnauthorized = null,
  handoff = null,
  candidateDeviceId = null,
} = {}) {
  const inventory = Array.isArray(server?.inventory) ? server.inventory : [];
  const withPubkey = inventory.filter((d) => d.hasPublicKey === true);
  const bound = inventory.filter((d) => d.boundToThisOwner === true);
  const kv = server?.keyVault || null;
  const boundCount = Math.max(
    bound.length,
    Number(server?.session?.boundDeviceCount) || 0,
    Number(handoff?.boundDeviceCount) || 0,
    Number(handoff?.classification?.validBoundCount) || 0,
    Number(server?.classification?.validBoundCount) || 0,
  );
  const pairedCount = Math.max(
    inventory.length,
    Number(handoff?.pairedDeviceCount) || 0,
    Number(server?.registry?.pairedDeviceCount) || 0,
  );
  const unauthorizedRejectCodes = new Set([
    'DEVICE_NOT_PAIRED',
    'DEVICE_ID_INVALID',
    'DEVICE_TRUST_INCONSISTENT',
    'DEVICE_OWNER_NOT_BOUND',
    'DEVICE_APPROVAL_REQUIRED',
  ]);

  const checks = [
    {
      id: 'G5-01',
      title: '已配对设备状态核验',
      status: inventory.length > 0 ? 'pass' : server ? 'fail' : 'n/a',
      detail: server
        ? `inventory=${inventory.length}（展示标识与类型；选择 ≠ 批准）`
        : '尚未拉取 inventory',
    },
    {
      id: 'G5-02',
      title: '设备公钥及凭证',
      status: !server ? 'n/a' : withPubkey.length > 0 ? 'pass' : inventory.length ? 'warn' : 'fail',
      detail: server
        ? `hasPublicKey=${withPubkey.length}/${inventory.length}`
        : '待服务端诊断',
    },
    {
      id: 'G5-03',
      title: '设备与账户归属',
      status: !server ? 'n/a' : boundCount > 0 ? 'pass' : 'fail',
      detail: server
        ? `本账户已绑定=${boundCount} / 已配对=${pairedCount}`
        : '待服务端诊断',
    },
    {
      id: 'G5-04',
      title: '设备持有人明确批准',
      status: boundCount > 0 ? 'pass' : 'fail',
      detail: boundCount > 0
        ? `本账户已有绑定批准记录（bound=${boundCount}；仍非生产 DEVICE_BINDING_VERIFIED）`
        : '须发起绑定后由配对设备批准 DEVICE_OWNER_BINDING；诊断与预检均不能代替批准',
    },
    {
      id: 'G5-05',
      title: '跨账户/未授权绑定拒绝',
      status: unauthorizedRejectCodes.has(String(preflightUnauthorized?.code || ''))
        ? 'pass'
        : preflight
          ? (preflight.canStartBinding === false && preflight.code ? 'pass' : preflight.canStartBinding ? 'pass' : 'warn')
          : 'n/a',
      detail: preflightUnauthorized
        ? `拒绝证据：code=${preflightUnauthorized.code}（未创建绑定请求）`
        : preflight
          ? `预检：canStartBinding=${preflight.canStartBinding} code=${preflight.code || 'null'}；仍须持有人批准`
          : '点「G5 信任核验」将对伪造 id 与候选 id 做 dry-run 预检',
    },
    {
      id: 'G5-06',
      title: '设备绑定持久化',
      status: boundCount > 0 ? 'pass' : 'fail',
      detail: boundCount > 0
        ? '本账户已有持久化绑定（v24DeviceOwners）'
        : '本账户尚无持久化绑定；完成批准 commit 后才写入',
    },
    {
      id: 'G5-07',
      title: 'KeyVault 账户隔离',
      status: !kv
        ? 'n/a'
        : kv.accountVaultConfigured
          ? 'pass'
          : 'warn',
      detail: !kv
        ? '待服务端 KeyVault 探针'
        : kv.accountVaultConfigured
          ? `本账户金库已配置 · 全局归属匹配=${kv.globalOwnerMatchesSession} · legacy=${kv.accountVaultIsLegacy} · 结构可读=${kv.accountVaultStructuralOk}`
          : kv.globalConfigured && !kv.globalOwnerMatchesSession
            ? '本账户金库未配置（须 V3 Deposit）；全局金库属其他账户 ≠ 本账户已配错户金库'
            : `本账户金库未配置 · 全局归属匹配=${kv.globalOwnerMatchesSession} · 结构可读=${kv.accountVaultStructuralOk}`,
    },
    {
      id: 'G5-08',
      title: 'KeyVault 完整性',
      status: !kv
        ? 'n/a'
        : kv.accountVaultConfigured
          ? (kv.vaultIntegrityVerified === true ? 'pass' : 'fail')
          : 'warn',
      detail: !kv
        ? '待服务端 KeyVault 探针'
        : !kv.accountVaultConfigured
          ? '本账户金库未配置，完整性尚未验证（≠ 已配金库验签失败）'
          : (kv.integrityNote
            || '已配置但尚未通过密码学完整性核验（vaultIntegrityVerified 保持 false）'),
    },
    {
      id: 'G5-09',
      title: '独立实验账户 E2E',
      status: 'n/a',
      detail: '真机须用独立实验账户完成：选设备→预检→持有人批准→commit→复测 bound>0；本面板不宣称 E2E',
    },
    {
      id: 'G5-10',
      title: '审计证据',
      status: server ? 'pass' : 'n/a',
      detail: server
        ? '已记 device_status_diagnostics；预检记 device_binding_preflight（无 token）'
        : '拉取服务端诊断后才有审计',
    },
  ];

  const candidateId = typeof candidateDeviceId === 'string' && DEVICE_ID_RE.test(candidateDeviceId)
    ? candidateDeviceId.toLowerCase()
    : null;
  const candidateRow = candidateId
    ? inventory.find((d) => String(d?.deviceId || '').toLowerCase() === candidateId)
    : null;
  const g5PairAuth = candidateRow
    ? evaluateRelayPairingAuth({ row: candidateRow })
    : null;
  const currentCandidate = candidateId
    ? {
      deviceId: candidateId,
      deviceIdPreview: `${candidateId.slice(0, 8)}…${candidateId.slice(-6)}`,
      // FIX02 security: G5 candidate pairing auth = pairedOnRelay only (pubkey ≠ pair).
      pairedOnRelay: g5PairAuth?.ok === true,
      boundToThisOwner: candidateRow?.boundToThisOwner === true,
      credential: candidateRow?.hasPublicKey === true ? { hasPublicKey: true } : null,
      pubkeyOnlyNotAuth: g5PairAuth?.pubkeyOnly === true,
      pairingAuthCode: g5PairAuth?.code || null,
    }
    : null;

  // Ledger-bound rows are the product of holder-approved DEVICE_OWNER_BINDING commits.
  const hasHolderApprovalEvidence = boundCount > 0
    || handoff?.deviceTrust?.hasHolderApprovalEvidence === true
    || Number(handoff?.classification?.validBoundCount) > 0
    || Number(server?.classification?.validBoundCount) > 0;

  const deviceTrust = validateDeviceTrustFromUiSnapshots({
    ownerAddress: handoff?.ownerAddress || server?.session?.ownerAddress || null,
    deviceId: candidateId,
    handoff: {
      ...(handoff || {}),
      ownerAddress: handoff?.ownerAddress || server?.session?.ownerAddress || null,
      pairedDeviceCount: pairedCount,
      boundDeviceCount: boundCount,
      deviceBindingStatus: boundCount > 0
        ? 'BOUND'
        : (handoff?.deviceBindingStatus || 'DEVICE_BINDING_REQUIRED'),
      DEVICE_TRUST_STATUS: handoff?.DEVICE_TRUST_STATUS || handoff?.deviceTrust?.DEVICE_TRUST_STATUS,
      classification: handoff?.classification || server?.classification || null,
      trustVersion: handoff?.trustVersion || handoff?.deviceTrust?.trustVersion || null,
      hasHolderApprovalEvidence,
      deviceTrust: {
        ...(handoff?.deviceTrust || {}),
        hasHolderApprovalEvidence,
      },
      depositReady: handoff?.depositReady === true,
      vaultIntegrityVerified: handoff?.vaultIntegrityVerified === true
        || kv?.vaultIntegrityVerified === true,
    },
    diagnosis: {
      pairedDeviceCount: pairedCount,
      boundDeviceCount: boundCount,
      currentCandidate,
    },
    trust: inventory.length ? { inventory } : null,
    deposit: {
      deviceBoundClaim: boundCount > 0,
      depositReadyClaim: handoff?.depositReady === true,
      vaultIntegrityVerified: handoff?.vaultIntegrityVerified === true
        || kv?.vaultIntegrityVerified === true,
      vaultConfigured: typeof handoff?.vaultConfigured === 'boolean' ? handoff.vaultConfigured : null,
    },
    version: handoff?.trustVersion || handoff?.deviceTrust?.trustVersion || null,
  });

  // Same soft-only merge as G4 / P02 (FIX01): STALE soft tip ≠ account INCONSISTENT.
  const softOnly = (deviceTrust.softFindings || []).length > 0
    && (deviceTrust.contradictions || []).length === 0;
  const handoffStatus = handoff?.DEVICE_TRUST_STATUS || handoff?.deviceTrust?.DEVICE_TRUST_STATUS;
  const mergedStatus = softOnly && handoffStatus
    && handoffStatus !== DEVICE_TRUST_STATUS.INCONSISTENT
    && handoffStatus !== DEVICE_TRUST_STATUS.REVOKED
    ? moreRestrictiveTrustStatus(handoffStatus, deviceTrust.DEVICE_TRUST_STATUS)
    : (
      // When ledger is BOUND and only K03 was historically invented by missing approval flag,
      // prefer BOUND/TRUST_VERIFIED from handoff over false INCONSISTENT.
      deviceTrust.DEVICE_TRUST_STATUS === DEVICE_TRUST_STATUS.INCONSISTENT
        && boundCount > 0
        && hasHolderApprovalEvidence
        && (deviceTrust.contradictions || []).every((c) => c.code === 'PUBKEY_WITHOUT_HOLDER_APPROVAL')
        && handoffStatus
        && handoffStatus !== DEVICE_TRUST_STATUS.INCONSISTENT
        && handoffStatus !== DEVICE_TRUST_STATUS.REVOKED
        ? handoffStatus
        : deviceTrust.DEVICE_TRUST_STATUS
    );

  return {
    deviceIdIsNotProofOfAuthority: true,
    PRODUCTION_E2E_SUCCESS: false,
    DEVICE_BINDING_VERIFIED: false,
    DEVICE_APPROVAL_VERIFIED: false,
    DEVICE_TRUST_VERIFIED: false,
    DEVICE_TRUST_STATUS: mergedStatus,
    ACCOUNT_BINDING_STATUS: deviceTrust.ACCOUNT_BINDING_STATUS,
    deviceTrust: {
      ...deviceTrust,
      DEVICE_TRUST_STATUS: mergedStatus,
      DEVICE_TRUST_VERIFIED: false,
    },
    softFindings: deviceTrust.softFindings || [],
    KEYVAULT_OWNER_MATCH: kv?.globalOwnerMatchesSession === true,
    KEYVAULT_INTEGRITY: false,
    inventory,
    currentCandidate,
    checks,
    summaryZh: [
      `配对设备=${pairedCount}`,
      `本账户绑定=${boundCount}`,
      `DEVICE_TRUST_STATUS=${mergedStatus}`,
      softOnly
        ? `会话提示=${(deviceTrust.softFindings || []).map((f) => f.code).join(',')}`
        : null,
      `KeyVault=${!kv
        ? '未知'
        : kv.accountVaultConfigured
          ? (kv.globalOwnerMatchesSession ? '本账户已配置·归属匹配' : '本账户已配置')
          : (kv.globalConfigured && !kv.globalOwnerMatchesSession
            ? '本账户未配置（全局属其他账户）'
            : '本账户未配置')}`,
      mergedStatus === DEVICE_TRUST_STATUS.INCONSISTENT
        ? '结论：跨模块状态不一致；保持安全阻断，不可自动授权'
        : softOnly && boundCount > 0
          ? '结论：账户绑定与 P02/handoff 同源成立；浏览器会话候选过期（≠ 账户信任不一致）；KeyVault 未配置 ≠ 信任矛盾'
          : boundCount > 0
            ? '结论：本账户已有绑定（BOUND ≠ TRUST_VERIFIED 正式旗标；KeyVault 未配置单独阻断 InitializeOnly）'
            : '结论：信任关系须设备持有人批准后建立；不可自动授权',
    ].filter(Boolean).join(' · '),
  };
}

/** Chinese KeyVault / deposit lines for G3 (P02/P03 still not claimed pass). */
export function formatVaultStatusZh(summary) {
  const match = summary.vaultOwnerMatchesSession === true;
  const integrity = summary.vaultIntegrityVerified === true;
  const configured = summary.vaultConfigured === true;
  const ownershipLabel = configured
    ? (match ? '匹配（会话账户 = 金库所有者）' : '不匹配（会话账户 ≠ 金库所有者）')
    : '尚无本账户金库（未配置 ≠ 错户金库）';
  return {
    vaultLine: [
      `KeyVault：${configured ? '已配置' : '未配置'}`,
      `账户归属：${ownershipLabel}`,
      `完整性：${integrity ? '已验证' : '尚未验证'}`,
    ].join(' · '),
    vaultOk: configured && match && integrity,
    depositLine: [
      `存入就绪 depositReady：${summary.depositReady
        ? '是（V3 已交接）'
        : '否（≠ 浏览器设备已绑定；须完成本账户 V3 Deposit）'}`,
      `DeviceApproval 就绪：${summary.readyForDeviceApproval ? '是（可发起批准）' : '否（尚不可发起）'}`,
      `R5.2：${summary.r52Enabled !== false ? '已启用' : '未启用'}`,
    ].join(' · '),
  };
}

const SECRET_KEY_RE = /^(token|authorization|password|secret|privateKey|mnemonic|seed)$/i;

/**
 * Deep-clone JSON-safe values and redact secret-looking keys for on-screen diagnostics.
 * Keeps presence of fields so operators can see a session exists without leaking the token.
 */
export function redactSecretsForDisplay(value, depth = 0) {
  if (depth > 12 || value == null) return value;
  if (typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((v) => redactSecretsForDisplay(v, depth + 1));
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (SECRET_KEY_RE.test(k) && typeof v === 'string' && v.length > 0) {
      out[k] = `${v.slice(0, 4)}…[REDACTED,len=${v.length}]`;
    } else {
      out[k] = redactSecretsForDisplay(v, depth + 1);
    }
  }
  return out;
}

/**
 * @param {{ fetchApi: Function, token: string, deviceId: string }} opts
 */
export async function startDeviceBinding({ fetchApi, token, deviceId }) {
  if (!token) throw Object.assign(new Error('Owner session required'), { code: 'OWNER_SESSION_REQUIRED' });
  if (typeof deviceId !== 'string' || !DEVICE_ID_RE.test(deviceId)) {
    throw Object.assign(new Error('deviceId must be a 64-hex paired device id'), { code: 'DEVICE_ID_INVALID' });
  }
  return fetchApi('/api/device-binding/options', {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ deviceId: deviceId.toLowerCase() }),
  });
}

/**
 * @param {{ fetchApi: Function, token: string, bindingId: string, deviceRequestId: string }} opts
 */
export async function commitDeviceBinding({ fetchApi, token, bindingId, deviceRequestId }) {
  if (!token) throw Object.assign(new Error('Owner session required'), { code: 'OWNER_SESSION_REQUIRED' });
  if (!bindingId || !deviceRequestId) {
    throw Object.assign(new Error('bindingId and deviceRequestId required'), { code: 'DEVICE_BINDING_INCOMPLETE' });
  }
  return fetchApi(`/api/device-binding/${encodeURIComponent(bindingId)}/commit`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ deviceRequestId }),
  });
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

/**
 * Map auto-bind failures to stage-accurate operator copy.
 * DEVICE_NOT_PAIRED ≠ holder rejection ≠ approval timeout.
 *
 * @param {unknown} error
 * @returns {{ code: string, stage: string, userMessage: string }}
 */
export function describeAutoBindFailure(error) {
  const code = String(error?.code || error?.body?.code || '').trim();
  const message = String(error?.message || error || '');
  const resolved = code || (message.includes('DEVICE_NOT_PAIRED') ? 'DEVICE_NOT_PAIRED' : '') || 'UNKNOWN';

  if (resolved === 'DEVICE_NOT_PAIRED' || message.includes('DEVICE_NOT_PAIRED')) {
    return {
      code: 'DEVICE_NOT_PAIRED',
      stage: 'PAIRING_LOOKUP',
      userMessage:
        '自动绑定失败：DEVICE_NOT_PAIRED（候选 deviceId 不在服务端当前配对清单；≠ 持有人拒绝，≠ 审批超时。未创建有效批准请求；DeviceApproval 未跳过。失效本机会话候选已可丢弃；须手动从无归属清单选择后再发起，禁止自动换绑）。',
    };
  }
  if (resolved === 'CLIENT_WAIT_ELAPSED') {
    return {
      code: 'CLIENT_WAIT_ELAPSED',
      stage: 'HOLDER_APPROVAL_WAIT',
      userMessage:
        '本机已停止等待，但服务端绑定请求仍在有效期内（持有人仍可批准；≠ 审批超时，≠ 未配对。DeviceApproval 未跳过）。保持手机在前台完成批准，或重新轮询提交即可，无需重新发起绑定。',
    };
  }
  if (resolved === 'DEVICE_APPROVAL_TIMEOUT' || /Timed out waiting for DeviceApproval/i.test(message)) {
    return {
      code: 'DEVICE_APPROVAL_TIMEOUT',
      stage: 'HOLDER_APPROVAL_WAIT',
      userMessage:
        '自动绑定失败：DEVICE_APPROVAL_TIMEOUT（已发起绑定请求，等待持有人批准超时，送达情况未知；≠ 未配对。DeviceApproval 未跳过）。',
    };
  }
  if (resolved === 'DEVICE_RELAY_UNAVAILABLE') {
    return {
      code: 'DEVICE_RELAY_UNAVAILABLE',
      stage: 'RELAY_UNAVAILABLE',
      userMessage:
        '设备中继暂不可用：批准状态未知（≠ 拒绝，≠ 超时，≠ 未配对）。恢复后可继续提交，无需重新发起绑定。',
    };
  }
  if (resolved === 'DEVICE_APPROVAL_REVOKED') {
    return {
      code: 'DEVICE_APPROVAL_REVOKED',
      stage: 'HOLDER_APPROVAL_REVOKED',
      userMessage:
        '自动绑定失败：DEVICE_APPROVAL_REVOKED（批准请求已被撤销：设备已解除配对；≠ 等待中，≠ 超时。须重新配对后再发起绑定。DeviceApproval 未跳过）。',
    };
  }
  if (resolved === 'DEVICE_APPROVAL_REJECTED' || /持有人拒绝|approval rejected/i.test(message)) {
    return {
      code: 'DEVICE_APPROVAL_REJECTED',
      stage: 'HOLDER_APPROVAL_REJECTED',
      userMessage:
        '自动绑定失败：DEVICE_APPROVAL_REJECTED（设备返回的批准未通过校验；≠ 等待中，≠ 超时。DeviceApproval 未跳过）。',
    };
  }
  if (resolved === 'DEVICE_APPROVAL_REQUIRED') {
    return {
      code: 'DEVICE_APPROVAL_REQUIRED',
      stage: 'HOLDER_APPROVAL_PENDING',
      userMessage:
        '绑定请求等待持有人批准（中继不提供送达回执：手机是否已收到请求未知；≠ 拒绝，≠ 超时。DeviceApproval 未跳过）。',
    };
  }
  if (resolved === 'DEVICE_ID_INVALID' || resolved === 'BROWSER_DEVICE_ID_INVALID') {
    return {
      code: resolved,
      stage: 'CANDIDATE_VALIDATION',
      userMessage: `自动绑定失败：${resolved}（候选标识无效；≠ 持有人拒绝或超时）。`,
    };
  }
  if (resolved === 'DEVICE_ALREADY_BOUND') {
    return {
      code: 'DEVICE_ALREADY_BOUND',
      stage: 'TRUST_ISOLATION',
      userMessage:
        '自动绑定失败：DEVICE_ALREADY_BOUND（设备已有其他账户归属或不可用于本账户；≠ 未配对，≠ 持有人超时。DeviceApproval 未跳过）。',
    };
  }
  return {
    code: resolved,
    stage: 'AUTO_BIND',
    userMessage: `自动绑定失败：${resolved || message}（DeviceApproval 未跳过）。`,
  };
}

/**
 * One-button P01: start bind → wait for DeviceApproval (lab host may auto-sign) → commit.
 * Does not skip crypto approval; does not invent deviceId.
 *
 * @param {{
 *   fetchApi: Function,
 *   token: string,
 *   deviceId: string,
 *   waitMs?: number,
 *   intervalMs?: number,
 *   onStatus?: (ev: object) => void,
 * }} opts
 */
export async function runAutoDeviceBindFlow({
  fetchApi,
  token,
  deviceId,
  waitMs = 120_000,
  intervalMs = 1500,
  onStatus = () => {},
}) {
  if (!token) throw Object.assign(new Error('Owner session required'), { code: 'OWNER_SESSION_REQUIRED' });
  if (typeof deviceId !== 'string' || !DEVICE_ID_RE.test(deviceId)) {
    throw Object.assign(new Error('deviceId must be a 64-hex paired device id'), { code: 'DEVICE_ID_INVALID' });
  }
  onStatus({ phase: 'bind-start', state: 'start', message: '自动发起设备绑定（等待配对设备持有人 DeviceApproval）…' });
  const started = await startDeviceBinding({ fetchApi, token, deviceId });
  if (!started?.bindingId || !started?.deviceRequestId) {
    throw Object.assign(new Error('binding start incomplete'), { code: 'DEVICE_BINDING_INCOMPLETE', body: started });
  }
  onStatus({
    phase: 'bind-start',
    state: 'ok',
    message: started.labHostApproval?.ok
      ? '已发起绑定，实验主机返回处理结果，等待服务端核验'
      : '已发起绑定；等待配对设备持有人批准…',
    started,
  });

  // G3-F02: the server pending binding (device-binding-routes ttlMs, ~300s) is the authoritative
  // window. The old client-only waitMs (120s) made the browser give up while the paired holder
  // could still approve, surfacing a false DEVICE_APPROVAL_TIMEOUT / HOLDER_APPROVAL_WAIT. Poll for
  // the full server window when the options response tells us when it expires.
  const MAX_CLIENT_POLL_MS = 600_000;
  const serverExpiresAt = Number(started?.expiresAt);
  const hasServerExpiry = Number.isFinite(serverExpiresAt) && serverExpiresAt > Date.now();
  const clientFloor = Date.now() + Math.max(5_000, waitMs);
  const deadline = hasServerExpiry
    ? Math.min(serverExpiresAt, Date.now() + MAX_CLIENT_POLL_MS)
    : clientFloor;
  let lastError = null;
  let serverExpired = false;
  while (Date.now() < deadline) {
    try {
      onStatus({ phase: 'bind-commit', state: 'start', message: '尝试提交绑定（须 DeviceApproval 已完成）…' });
      const committed = await commitDeviceBinding({
        fetchApi,
        token,
        bindingId: started.bindingId,
        deviceRequestId: started.deviceRequestId,
      });
      onStatus({
        phase: 'bind-commit',
        state: 'ok',
        message: `设备绑定已提交（bound=${committed?.bound === true}）`,
        committed,
      });
      return {
        ok: true,
        started,
        committed,
        deviceId: deviceId.toLowerCase(),
        PRODUCTION_E2E_SUCCESS: false,
      };
    } catch (e) {
      lastError = e;
      if (e?.code === 'DEVICE_APPROVAL_REQUIRED' || e?.body?.code === 'DEVICE_APPROVAL_REQUIRED') {
        onStatus({
          phase: 'bind-commit',
          state: 'pending',
          message: 'DeviceApproval 尚未完成 — 继续等待（不会跳过批准）…',
        });
        await sleep(intervalMs);
        continue;
      }
      // Relay blip: approval state is unknown, not refused. Keep polling inside the server window.
      if (e?.code === 'DEVICE_RELAY_UNAVAILABLE' || e?.body?.code === 'DEVICE_RELAY_UNAVAILABLE') {
        onStatus({
          phase: 'bind-commit',
          state: 'relay-unavailable',
          message: '设备中继暂不可用（批准状态未知）— 在服务端有效期内继续重试…',
        });
        await sleep(intervalMs);
        continue;
      }
      // G3-F07: the server already retired this plan — authoritative expiry, stop waiting now.
      if (e?.code === 'DEVICE_BINDING_EXPIRED' || e?.body?.code === 'DEVICE_BINDING_EXPIRED') {
        onStatus({phase:'bind-commit',state:'DEVICE_BINDING_EXPIRED',message:'服务端确认绑定已过期'});
        serverExpired = true;
        break;
      }
      throw e;
    }
  }
  // G3-F01: distinguish an authoritative server-side expiry from the client merely ending its wait.
  serverExpired = serverExpired || (hasServerExpiry && Date.now() >= serverExpiresAt);
  if (serverExpired) {
    onStatus({
      phase: 'bind-commit',
      state: 'expired',
      message: '绑定有效期已结束，未核实送达或持有人决定',
    });
    throw Object.assign(
      new Error(lastError?.message || 'Timed out waiting for DeviceApproval'),
      {
        code: 'DEVICE_APPROVAL_TIMEOUT',
        stage: 'HOLDER_APPROVAL_WAIT',
        started,
        serverExpiresAt: hasServerExpiry ? serverExpiresAt : null,
        serverRequestStillValid: false,
        cause: lastError,
      },
    );
  }
  // Client stopped before the authoritative server window expired: the binding request is still
  // live server-side and the paired holder can still approve. Not a terminal timeout.
  onStatus({
    phase: 'bind-commit',
    state: 'client-wait-elapsed',
    message: '本机已停止等待，但服务端绑定请求仍在有效期内（持有人仍可批准）',
  });
  throw Object.assign(
    new Error(lastError?.message || 'Client stopped waiting; server binding request is still valid'),
    {
      code: 'CLIENT_WAIT_ELAPSED',
      stage: 'HOLDER_APPROVAL_WAIT',
      started,
      serverExpiresAt: hasServerExpiry ? serverExpiresAt : null,
      serverRequestStillValid: true,
      bindingId: started?.bindingId || null,
      deviceRequestId: started?.deviceRequestId || null,
      cause: lastError,
    },
  );
}

/**
 * @param {{ fetchApi: Function, token: string, deviceId: string }} opts
 */
export async function startDeviceUnbind({ fetchApi, token, deviceId }) {
  if (!token) throw Object.assign(new Error('Owner session required'), { code: 'OWNER_SESSION_REQUIRED' });
  if (typeof deviceId !== 'string' || !DEVICE_ID_RE.test(deviceId)) {
    throw Object.assign(new Error('deviceId must be a 64-hex device id'), { code: 'DEVICE_ID_INVALID' });
  }
  return fetchApi('/api/device-binding/unbind/options', {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ deviceId: deviceId.toLowerCase() }),
  });
}

/**
 * Requires exact confirm payload from unbind options (deviceId + ownerAddress + confirm:true).
 */
export async function commitDeviceUnbind({ fetchApi, token, unbindId, deviceId, ownerAddress, confirm }) {
  if (!token) throw Object.assign(new Error('Owner session required'), { code: 'OWNER_SESSION_REQUIRED' });
  if (confirm !== true) {
    throw Object.assign(new Error('Explicit confirm:true required'), { code: 'UNBIND_CONFIRMATION_REQUIRED' });
  }
  return fetchApi(`/api/device-binding/unbind/${encodeURIComponent(unbindId)}/commit`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ deviceId, ownerAddress, confirm: true }),
  });
}

/**
 * P02: account KeyVault InitializeOnly when V3 deposit is ready.
 * Uses /api/account-vault/* (not global owner-migration). Lab host may auto-sign
 * DeviceApproval for the enrolled Windows device only — never skips crypto.
 *
 * @param {{
 *   fetchApi: Function,
 *   token: string,
 *   deviceId: string,
 *   waitMs?: number,
 *   intervalMs?: number,
 *   onStatus?: (ev: object) => void,
 *   sha256Hex?: (input: string) => Promise<string>,
 *   canonicalJson?: (value: unknown) => string,
 * }} opts
 */
export async function runAutoAccountVaultInitFlow({
  fetchApi,
  token,
  deviceId,
  waitMs = 120_000,
  intervalMs = 1500,
  onStatus = () => {},
  sha256Hex = null,
  canonicalJson = null,
}) {
  if (!token) throw Object.assign(new Error('Owner session required'), { code: 'OWNER_SESSION_REQUIRED' });
  if (typeof deviceId !== 'string' || !DEVICE_ID_RE.test(deviceId)) {
    throw Object.assign(new Error('deviceId must be a 64-hex paired device id'), { code: 'DEVICE_ID_INVALID' });
  }
  const auth = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };
  onStatus({ phase: 'vault-status', state: 'start', message: '检查本账户 KeyVault / V3 存入就绪…' });
  const status = await fetchApi('/api/account-vault/status', {
    method: 'GET',
    headers: { authorization: `Bearer ${token}` },
  });
  if (status?.configured === true) {
    onStatus({ phase: 'vault-status', state: 'ok', message: '本账户 KeyVault 已配置' });
    return {
      ok: true,
      alreadyConfigured: true,
      status,
      PRODUCTION_E2E_SUCCESS: false,
    };
  }
  if (status?.backupReady !== true || typeof status?.backupHash !== 'string') {
    onStatus({
      phase: 'vault-status',
      state: 'blocked',
      message: 'ACCOUNT_V3_DEPOSIT_REQUIRED：须先完成本账户 V3 ECDH Deposit，才能 InitializeOnly',
    });
    return {
      ok: false,
      code: 'ACCOUNT_V3_DEPOSIT_REQUIRED',
      status,
      PRODUCTION_E2E_SUCCESS: false,
    };
  }

  onStatus({
    phase: 'vault-init',
    state: 'start',
    message: '自动发起账户 KeyVault InitializeOnly（等待 DeviceApproval）…',
  });
  const issued = await fetchApi('/api/account-vault/migration/options', {
    method: 'POST',
    headers: auth,
    body: JSON.stringify({
      deviceId: deviceId.toLowerCase(),
      backupHash: status.backupHash,
    }),
  });
  const migrationId = issued?.migration?.id;
  const deviceRequestId = issued?.deviceRequestId;
  if (!migrationId || !deviceRequestId) {
    throw Object.assign(new Error('account vault InitializeOnly incomplete'), {
      code: 'ACCOUNT_VAULT_INIT_INCOMPLETE',
      body: issued,
    });
  }
  onStatus({
    phase: 'vault-init',
    state: 'ok',
    message: issued.labHostApproval?.ok
      ? '已发起 InitializeOnly；Windows lab host 已对本机设备明确签署 DeviceApproval'
      : '已发起 InitializeOnly；等待配对设备持有人批准…',
    issued,
  });

  const hashFn = typeof sha256Hex === 'function'
    ? sha256Hex
    : async (text) => {
      const { sha256Hex: h } = await import('./canonical.js');
      return h(text);
    };
  const canonFn = typeof canonicalJson === 'function'
    ? canonicalJson
    : async (value) => {
      const { canonical } = await import('./canonical.js');
      return canonical(value);
    };
  const intentHash = await hashFn(await Promise.resolve(canonFn(issued.migration)));
  const consent = {
    migrationId,
    intentHash,
    consentToServerCustody: true,
    scope: 'INITIALIZE_ONLY_NO_TRANSACTION',
  };

  const deadline = Date.now() + Math.max(5_000, waitMs);
  let lastError = null;
  while (Date.now() < deadline) {
    try {
      onStatus({ phase: 'vault-approve', state: 'start', message: '轮询 InitializeOnly DeviceApproval…' });
      const gate = await fetchApi(
        `/api/account-vault/migration/${encodeURIComponent(migrationId)}/device/${encodeURIComponent(deviceRequestId)}`,
        { method: 'GET', headers: { authorization: `Bearer ${token}` } },
      );
      if (gate?.approved !== true) {
        onStatus({
          phase: 'vault-approve',
          state: 'pending',
          message: 'DeviceApproval 尚未完成 — 继续等待（不会跳过批准）…',
        });
        await sleep(intervalMs);
        continue;
      }
      onStatus({ phase: 'vault-commit', state: 'start', message: '提交账户 KeyVault InitializeOnly…' });
      const committed = await fetchApi(
        `/api/account-vault/migration/${encodeURIComponent(migrationId)}/commit`,
        {
          method: 'POST',
          headers: auth,
          body: JSON.stringify({ consent, deviceRequestId }),
        },
      );
      onStatus({
        phase: 'vault-commit',
        state: 'ok',
        message: '本账户 KeyVault InitializeOnly 已提交',
        committed,
      });
      return {
        ok: true,
        issued,
        committed,
        deviceId: deviceId.toLowerCase(),
        PRODUCTION_E2E_SUCCESS: false,
      };
    } catch (e) {
      lastError = e;
      const msg = String(e?.message || e?.code || '');
      if (/DeviceApproval|mismatch|not approved/i.test(msg)) {
        onStatus({
          phase: 'vault-approve',
          state: 'pending',
          message: 'DeviceApproval 尚未完成 — 继续等待（不会跳过批准）…',
        });
        await sleep(intervalMs);
        continue;
      }
      throw e;
    }
  }
  throw Object.assign(
    new Error(lastError?.message || 'Timed out waiting for InitializeOnly DeviceApproval'),
    {
      code: 'ACCOUNT_VAULT_APPROVAL_TIMEOUT',
      issued,
      cause: lastError,
    },
  );
}

/**
 * Auto enroll this browser on V2.4 relay — same path as onboarding:
 * fetch Windows pairing-image (auto-issues code) → jsQR → enrollWithPairingCode.
 * No manual camera scan. Does not invent device keys (uses IndexedDB P-256).
 */
export async function autoEnrollBrowserDeviceFromPairingImage({
  pageOrigin = typeof location !== 'undefined' ? location.origin : '',
  onStatus = () => {},
  fetchPairingImageFn = null,
  decodeQrImageFn = null,
  acceptPairingScanFn = null,
  enrollWithPairingCodeFn = null,
} = {}) {
  onStatus({
    phase: 'deposit-enroll',
    state: 'start',
    message: '自动获取 Windows 配对二维码并注册本浏览器设备（无需手扫）…',
  });
  const fetchImage = fetchPairingImageFn
    || (async () => (await import('./pairing-image.js')).fetchPairingImage());
  const decodeQr = decodeQrImageFn
    || (async (blob) => (await import('./qr-decoder.js')).decodeQrImage(blob));
  const acceptScan = acceptPairingScanFn
    || (await import('./pairing.js')).acceptPairingScan;
  const enroll = enrollWithPairingCodeFn
    || (async (code) => (await import('./deposit-client.js')).enrollWithPairingCode(code));

  const blob = await fetchImage();
  const text = await decodeQr(blob);
  const accepted = acceptScan(text, pageOrigin);
  if (!accepted?.stop) {
    throw Object.assign(new Error('配对图无法识别为 V2.4 pairing QR'), {
      code: 'PAIRING_QR_UNRECOGNIZED',
    });
  }
  if (!accepted.pairing?.code) {
    throw Object.assign(new Error(accepted.error?.message || '配对二维码无效'), {
      code: 'PAIRING_QR_REJECTED',
    });
  }
  const device = await enroll(accepted.pairing.code);
  const deviceId = String(device.deviceId || '').toLowerCase();
  if (!DEVICE_ID_RE.test(deviceId)) {
    throw Object.assign(new Error('enroll returned invalid deviceId'), {
      code: 'BROWSER_DEVICE_ID_INVALID',
    });
  }
  rememberCandidateDeviceId(deviceId);
  onStatus({
    phase: 'deposit-enroll',
    state: 'ok',
    message: device.alreadyEnrolled
      ? `本浏览器已在 relay 注册（${deviceId.slice(0, 8)}…）`
      : `本浏览器已自动配对注册（${deviceId.slice(0, 8)}…）`,
    deviceId,
    alreadyEnrolled: device.alreadyEnrolled === true,
  });
  return {
    ok: true,
    deviceId,
    alreadyEnrolled: device.alreadyEnrolled === true,
    pairing: accepted.pairing,
    PRODUCTION_E2E_SUCCESS: false,
  };
}

/**
 * Deposit ECDH requires the *signing* browser device to be bound to this Owner.
 * Lab-host binding alone is not enough for Safari/TronLink IndexedDB keys.
 * If not enrolled: auto pairing-image → enroll (no manual QR scan).
 * If paired but unbound: start bind + self DeviceApproval + commit.
 */
export async function ensureBrowserDeviceBoundForDeposit({
  fetchApi,
  token,
  waitMs = 60_000,
  intervalMs = 1200,
  onStatus = () => {},
  loadDevice = null,
  pollApprovalFn = null,
  approvePlanFn = null,
  autoEnrollFn = null,
}) {
  if (!token) throw Object.assign(new Error('Owner session required'), { code: 'OWNER_SESSION_REQUIRED' });
  const load = loadDevice || (async () => {
    const { loadOrCreateDeviceKey } = await import('./device-p256.js');
    return loadOrCreateDeviceKey();
  });
  const poll = pollApprovalFn || (async () => {
    const { pollApproval } = await import('./deposit-client.js');
    return pollApproval();
  });
  const approve = approvePlanFn || (async (row) => {
    const { approvePlan } = await import('./deposit-client.js');
    return approvePlan(row);
  });
  const autoEnroll = autoEnrollFn || autoEnrollBrowserDeviceFromPairingImage;

  let device = await load();
  let deviceId = String(device.deviceId || '').toLowerCase();
  if (!DEVICE_ID_RE.test(deviceId)) {
    throw Object.assign(new Error('browser deviceId invalid'), { code: 'BROWSER_DEVICE_ID_INVALID' });
  }
  onStatus({ phase: 'deposit-device', state: 'start', message: `检查浏览器设备绑定 ${deviceId.slice(0, 8)}…` });

  let diag = await fetchDeviceBindingDiagnostics({ fetchApi, token, deviceId });
  let row = findInventoryDeviceRow(diag.inventory, deviceId);
  let candMatches = serverCandidateMatchesSession(deviceId, diag.candidate);
  // bound: inventory ledger, or matching candidate only — never trust unbound foreign candidate.
  let bound = row?.boundToThisOwner === true
    || (candMatches && diag.candidate?.boundToThisOwner === true);
  let pairAuth = evaluateRelayPairingAuth({
    row,
    serverCandidate: diag.candidate,
    serverCandidateMatches: candMatches,
  });
  let paired = pairAuth.ok === true;
  const accountDepositDeviceReady = diag.DEPOSIT_DEVICE_READY === true
    || diag.deviceTrust?.DEPOSIT_DEVICE_READY === true;
  const orphanSelf = (bound && !paired) || row?.classification === 'ORPHAN_BOUND'
    || pairAuth.code === 'INVENTORY_RELAY_PAIR_CONFLICT';
  const orphanAccount = (Number(diag.classification?.orphanBoundCount) || 0) > 0
    || diag.DEVICE_TRUST_STATUS === 'INCONSISTENT'
    || diag.deviceTrust?.DEVICE_TRUST_STATUS === 'INCONSISTENT';
  // R5.59.1 F06: bound ledger without Relay credential must not report Deposit-ready.
  // FIX02 security: pubkey-only / revoked / expired / conflict never count as paired.
  // Account DEPOSIT_DEVICE_READY (other devices) ≠ this browser session candidate.
  if (bound && (orphanSelf || orphanAccount)) {
    const staleSession = !paired && accountDepositDeviceReady;
    throw Object.assign(
      new Error(orphanSelf
        ? (pairAuth.code === 'PUBLIC_KEY_NOT_PAIRING_CREDENTIAL'
          ? '浏览器设备仅有公钥记录、无权威 Relay 配对；不会宣称 Deposit 就绪'
          : pairAuth.code === 'INVENTORY_RELAY_PAIR_CONFLICT'
            ? 'inventory 与 Relay 配对状态冲突；阻断 Deposit 并记录'
            : staleSession
              ? 'STALE_BROWSER_CANDIDATE：账户 DEPOSIT_DEVICE_READY 可因其他已绑定设备成立 ≠ 本会话候选可用；不会宣称本机 Relay 配对有效'
              : '浏览器设备绑定与 Relay 配对不一致（孤立绑定）；不会宣称 Deposit 就绪')
        : '账户存在孤立绑定记录；须先解绑/重配对后再宣称 Deposit 设备就绪'),
      {
        code: pairAuth.code === 'INVENTORY_RELAY_PAIR_CONFLICT'
          || pairAuth.code === 'INVENTORY_UNPAIRED_OVERRIDES_CANDIDATE'
          || pairAuth.code === 'PUBLIC_KEY_NOT_PAIRING_CREDENTIAL'
          || pairAuth.code === 'PAIRING_REVOKED'
          || pairAuth.code === 'PAIRING_EXPIRED'
          ? pairAuth.code
          : (staleSession ? 'STALE_BROWSER_CANDIDATE' : 'DEVICE_TRUST_INCONSISTENT'),
        deviceId,
        DEVICE_TRUST_STATUS: 'INCONSISTENT',
        classification: row?.classification || null,
        DEPOSIT_DEVICE_READY: accountDepositDeviceReady,
        sessionCandidatePaired: false,
        PRODUCTION_E2E_SUCCESS: false,
      },
    );
  }
  // P01 R05: "Relay 配对有效" requires inventory.pairedOnRelay===true (not candidate-only).
  if (bound && paired && row?.pairedOnRelay === true) {
    const sameSnapG4 = buildDeviceStatusDiagnosis({
      local: { pairedLocally: true, deviceId, deviceSessionPresent: true, label: 'deposit-same-snap' },
      candidateDeviceId: deviceId,
      handoff: {
        boundDeviceCount: Number(diag.session?.boundDeviceCount) || Number(diag.classification?.validBoundCount) || 0,
        pairedDeviceCount: Number(diag.registry?.pairedDeviceCount) || 0,
        DEPOSIT_DEVICE_READY: accountDepositDeviceReady,
        DEVICE_TRUST_STATUS: diag.DEVICE_TRUST_STATUS,
        ACCOUNT_BINDING_STATUS: diag.ACCOUNT_BINDING_STATUS,
        deviceTrust: diag.deviceTrust,
      },
      server: diag,
    });
    if (sameSnapG4.currentCandidate && sameSnapG4.currentCandidate.pairedOnRelay !== true) {
      onStatus({
        phase: 'deposit-device',
        state: 'blocked',
        message: `同快照 G4 未确认 Relay 配对（${sameSnapG4.currentCandidate.pairingAuthCode || 'STALE'}）；不会宣称配对有效`,
      });
      throw Object.assign(
        new Error('G4/P02 same-snapshot divergence: deposit would claim Relay ok while G4 candidate unpaired'),
        {
          code: 'G4_P02_SAME_SNAPSHOT_DIVERGENCE',
          deviceId,
          inventoryPaired: row?.pairedOnRelay === true,
          candidatePaired: diag.candidate?.pairedOnRelay === true,
          candMatches,
          pairAuthCode: pairAuth.code,
          g4PairingAuthCode: sameSnapG4.currentCandidate.pairingAuthCode,
          PRODUCTION_E2E_SUCCESS: false,
        },
      );
    }
    onStatus({
      phase: 'deposit-device',
      state: 'ok',
      message: `浏览器设备已绑定本账户且 Relay 配对有效（inventory.pairedOnRelay=true；可用于 V3 Deposit）`,
    });
    return {
      ok: true,
      deviceId,
      alreadyBound: true,
      inventoryPaired: true,
      pairAuthCode: pairAuth.code,
      PRODUCTION_E2E_SUCCESS: false,
    };
  }
  if (bound && paired && row?.pairedOnRelay !== true) {
    throw Object.assign(
      new Error('候选声称配对但 inventory 未权威配对；不会宣称 Relay 有效'),
      {
        code: pairAuth.code || 'INVENTORY_UNPAIRED_OVERRIDES_CANDIDATE',
        deviceId,
        PRODUCTION_E2E_SUCCESS: false,
      },
    );
  }

  let enrolledJustNow = false;
  if (!row) {
    // Missing from inventory ⇒ not on relay — auto enroll (pairing-image), no manual scan.
    const enrolled = await autoEnroll({ onStatus });
    enrolledJustNow = true;
    deviceId = enrolled.deviceId;
    device = await load();
    diag = await fetchDeviceBindingDiagnostics({ fetchApi, token, deviceId });
    row = findInventoryDeviceRow(diag.inventory, deviceId);
    candMatches = serverCandidateMatchesSession(deviceId, diag.candidate);
    bound = row?.boundToThisOwner === true
      || (candMatches && diag.candidate?.boundToThisOwner === true);
    pairAuth = evaluateRelayPairingAuth({
      row,
      serverCandidate: diag.candidate,
      serverCandidateMatches: candMatches,
    });
    paired = pairAuth.ok === true;
    if (bound && !paired) {
      throw Object.assign(
        new Error('自动配对后仍为孤立绑定（bound 但 Relay 无权威配对凭证）'),
        {
          code: pairAuth.code || 'DEVICE_TRUST_INCONSISTENT',
          deviceId,
          PRODUCTION_E2E_SUCCESS: false,
        },
      );
    }
    if (bound && paired) {
      onStatus({ phase: 'deposit-device', state: 'ok', message: '自动配对后浏览器设备已绑定本账户' });
      return {
        ok: true,
        deviceId,
        alreadyBound: true,
        enrolledJustNow: true,
        PRODUCTION_E2E_SUCCESS: false,
      };
    }
    if (!row) {
      throw Object.assign(
        new Error('自动配对后仍未出现在 relay inventory — 请 stack:restart 后重试'),
        { code: 'BROWSER_DEVICE_ENROLL_NOT_VISIBLE', deviceId },
      );
    }
  }

  onStatus({
    phase: 'deposit-device-bind',
    state: 'start',
    message: '浏览器设备未绑定本账户 — 自动发起绑定并由本机设备明确签署 DeviceApproval…',
  });
  // Relay envelope auth is ±60s; phone clocks often drift — sync before poll/approve.
  try {
    const { syncRelayClock } = await import('./relay-clock.js');
    await syncRelayClock({ force: true });
  } catch (e) {
    onStatus({
      phase: 'deposit-device-bind',
      state: 'muted',
      message: `relay 时钟同步失败（${e.message || e}）；仍尝试签署（若失败请校准手机时间）`,
    });
  }
  const started = await startDeviceBinding({ fetchApi, token, deviceId });
  const deadline = Date.now() + Math.max(5_000, waitMs);
  let approved = false;
  while (Date.now() < deadline) {
    const pending = await poll();
    if (pending?.id === started.deviceRequestId || pending?.id) {
      // Only approve plans for this device (holder we control on this browser).
      if (pending.deviceId && pending.deviceId.toLowerCase() !== deviceId) {
        await sleep(intervalMs);
        continue;
      }
      await approve(pending);
      approved = true;
      onStatus({
        phase: 'deposit-device-bind',
        state: 'ok',
        message: '本机浏览器设备已签署 DEVICE_OWNER_BINDING',
      });
      break;
    }
    await sleep(intervalMs);
  }
  if (!approved && !started.labHostApproval?.ok) {
    throw Object.assign(new Error('Timed out waiting for browser-device DeviceApproval'), {
      code: 'BROWSER_DEVICE_APPROVAL_TIMEOUT',
      started,
    });
  }
  const committed = await commitDeviceBinding({
    fetchApi,
    token,
    bindingId: started.bindingId,
    deviceRequestId: started.deviceRequestId,
  });
  onStatus({
    phase: 'deposit-device-bind',
    state: 'ok',
    message: '浏览器设备已绑定本账户（Deposit 签名设备就绪）',
  });
  return {
    ok: true,
    deviceId,
    alreadyBound: false,
    enrolledJustNow,
    started,
    committed,
    PRODUCTION_E2E_SUCCESS: false,
  };
}

/**
 * P02 Deposit: validate V3 belongs to session Owner → ECDH account-vault handoff → ready for InitializeOnly.
 * Does not use global OWNER_A_DROP. Does not invent keys.
 */
export async function runAccountV3DepositFlow({
  fetchApi,
  token,
  workflowOrigin,
  keystoreText,
  password,
  expectedOwnerBase58,
  consent = false,
  initDeviceId = null,
  onStatus = () => {},
  depositKeystoreFn = null,
  validateV3Fn = null,
  matchesOwnerFn = null,
  sha256HexOfTextFn = null,
  ensureBoundFn = null,
  runInitFn = null,
}) {
  if (!token) throw Object.assign(new Error('Owner session required'), { code: 'OWNER_SESSION_REQUIRED' });
  if (consent !== true) {
    throw Object.assign(new Error('Explicit deposit consent required'), { code: 'DEPOSIT_CONSENT_REQUIRED' });
  }
  if (typeof keystoreText !== 'string' || !keystoreText.trim()) {
    throw Object.assign(new Error('V3 keystore required'), { code: 'V3_KEYSTORE_REQUIRED' });
  }
  if (typeof password !== 'string' || !password) {
    throw Object.assign(new Error('V3 password required'), { code: 'V3_PASSWORD_REQUIRED' });
  }
  const origin = typeof workflowOrigin === 'string' && workflowOrigin.startsWith('https://')
    ? workflowOrigin.replace(/\/$/, '')
    : null;
  if (!origin) {
    throw Object.assign(new Error('workflowOrigin https required'), { code: 'WORKFLOW_ORIGIN_REQUIRED' });
  }

  const validate = validateV3Fn || (await import('./keystore-v3.js')).validateV3;
  const matches = matchesOwnerFn || (await import('./keystore-v3.js')).matchesExpectedOwner;
  const hashText = sha256HexOfTextFn || (await import('./keystore-v3.js')).sha256HexOfText;
  const deposit = depositKeystoreFn || (await import('./deposit-client.js')).depositKeystore;
  const ensureBound = ensureBoundFn || ensureBrowserDeviceBoundForDeposit;
  const runInit = runInitFn || runAutoAccountVaultInitFlow;

  onStatus({ phase: 'deposit-validate', state: 'start', message: '校验本账户 V3（地址须匹配当前 Owner）…' });
  const meta = validate(keystoreText);
  if (expectedOwnerBase58 && meta.address && !matches(meta.address, { base58: expectedOwnerBase58 })) {
    throw Object.assign(
      new Error('V3 声明地址不属于当前会话 Owner（拒绝用其他账户金库冒充）'),
      { code: 'V3_OWNER_MISMATCH', declared: meta.address, expected: expectedOwnerBase58 },
    );
  }
  const backupHash = await hashText(keystoreText);

  const bound = await ensureBound({ fetchApi, token, onStatus });
  onStatus({ phase: 'deposit-ecdh', state: 'start', message: 'ECDH 加密交接本账户 V3…' });
  let deposited;
  try {
    deposited = await deposit({
      workflowOrigin: origin,
      keystore: keystoreText,
      password,
      backupHash,
      accountToken: token,
    });
  } finally {
    password = '';
  }
  onStatus({
    phase: 'deposit-ecdh',
    state: 'ok',
    message: `本账户 V3 已存入（backupHash=${backupHash.slice(0, 12)}…）`,
    deposited,
  });

  const deviceId = (initDeviceId && DEVICE_ID_RE.test(initDeviceId) ? initDeviceId : bound.deviceId).toLowerCase();
  onStatus({ phase: 'vault-init', state: 'start', message: '存入完成 — 自动 InitializeOnly…' });
  const initOut = await runInit({
    fetchApi,
    token,
    deviceId,
    onStatus,
  });
  return {
    ok: initOut?.ok === true,
    deposit: { ok: true, backupHash, deposited, depositDeviceId: bound.deviceId },
    init: initOut,
    code: initOut?.ok ? null : (initOut?.code || 'ACCOUNT_VAULT_INIT_INCOMPLETE'),
    PRODUCTION_E2E_SUCCESS: false,
  };
}

export async function refreshHandoffStatus({ fetchApi, token }) {
  if (!token) throw Object.assign(new Error('Owner session required'), { code: 'OWNER_SESSION_REQUIRED' });
  return fetchApi('/api/owner-migration/handoff-status', {
    method: 'GET',
    headers: { authorization: `Bearer ${token}` },
  });
}

/**
 * Default fetchApi for browser pages (JSON in/out, throws on !ok with code).
 */
export function createBrowserFetchApi(base = '') {
  return async function fetchApi(url, init = {}) {
    const response = await fetch(`${base}${url}`, {
      ...init,
      cache: 'no-store',
      headers: {
        accept: 'application/json',
        ...(init.headers || {}),
      },
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      const err = new Error(body.error || body.code || response.statusText || 'request failed');
      err.code = body.code || `HTTP_${response.status}`;
      err.status = response.status;
      err.body = body;
      throw err;
    }
    return body;
  };
}

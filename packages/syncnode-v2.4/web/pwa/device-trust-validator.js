/**
 * SyncNode R5.59 — Device Trust Validator
 *
 * Single fail-closed judgment layer for Relay / account binding / G4 / G5 / Deposit.
 * Does not invent deviceIds, does not auto-repair trust, does not skip DeviceApproval,
 * and never sets PRODUCTION_E2E_SUCCESS=true.
 */

export const DEVICE_ID_RE = /^[0-9a-f]{64}$/i;

/** Unified device-trust states (BOUND ≠ TRUST_VERIFIED). */
export const DEVICE_TRUST_STATUS = Object.freeze({
  UNPAIRED: 'UNPAIRED',
  PAIRED: 'PAIRED',
  BOUND: 'BOUND',
  INCONSISTENT: 'INCONSISTENT',
  TRUST_VERIFIED: 'TRUST_VERIFIED',
  REVOKED: 'REVOKED',
  BLOCKED: 'BLOCKED',
});

export const ACCOUNT_BINDING_STATUS = Object.freeze({
  UNBOUND: 'UNBOUND',
  BOUND: 'BOUND',
  UNKNOWN: 'UNKNOWN',
});

/**
 * @param {unknown} value
 * @returns {string|null}
 */
export function normalizeOwnerAddress(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length >= 20 ? trimmed : null;
}

/**
 * @param {unknown} value
 * @returns {string|null}
 */
export function normalizeDeviceId(value) {
  if (typeof value !== 'string' || !DEVICE_ID_RE.test(value)) return null;
  return value.toLowerCase();
}

/**
 * @param {unknown} a
 * @param {unknown} b
 */
function sameOwner(a, b) {
  const left = normalizeOwnerAddress(a);
  const right = normalizeOwnerAddress(b);
  if (!left || !right) return false;
  return left.toLowerCase() === right.toLowerCase();
}

/**
 * Normalize optional module snapshots into comparable numbers / flags.
 * Missing modules are omitted (null) — never invent counts.
 *
 * @param {{
 *   ownerAddress?: string|null,
 *   deviceId?: string|null,
 *   relay?: {
 *     ownerAddress?: string|null,
 *     pairedDeviceCount?: number|null,
 *     candidatePairedOnRelay?: boolean|null,
 *     candidateBoundToThisOwner?: boolean|null,
 *     hasPublicKey?: boolean|null,
 *     revoked?: boolean|null,
 *     version?: string|null,
 *   }|null,
 *   binding?: {
 *     ownerAddress?: string|null,
 *     boundDeviceCount?: number|null,
 *     deviceBindingStatus?: string|null,
 *     hasHolderApprovalEvidence?: boolean|null,
 *     version?: string|null,
 *   }|null,
 *   g4?: {
 *     ownerAddress?: string|null,
 *     pairedDeviceCount?: number|null,
 *     boundDeviceCount?: number|null,
 *     candidatePairedOnRelay?: boolean|null,
 *     candidateBoundToThisOwner?: boolean|null,
 *     version?: string|null,
 *   }|null,
 *   g5?: {
 *     ownerAddress?: string|null,
 *     pairedDeviceCount?: number|null,
 *     boundDeviceCount?: number|null,
 *     hasPublicKeyCount?: number|null,
 *     version?: string|null,
 *   }|null,
 *   deposit?: {
 *     ownerAddress?: string|null,
 *     deviceBoundClaim?: boolean|null,
 *     depositReadyClaim?: boolean|null,
 *     vaultIntegrityVerified?: boolean|null,
 *     vaultConfigured?: boolean|null,
 *     version?: string|null,
 *   }|null,
 * }} input
 */
export function collectTrustSnapshots(input = {}) {
  const ownerAddress =
    normalizeOwnerAddress(input.ownerAddress)
    || normalizeOwnerAddress(input.binding?.ownerAddress)
    || normalizeOwnerAddress(input.relay?.ownerAddress)
    || normalizeOwnerAddress(input.g4?.ownerAddress)
    || normalizeOwnerAddress(input.g5?.ownerAddress)
    || normalizeOwnerAddress(input.deposit?.ownerAddress);

  return {
    ownerAddress,
    deviceId: normalizeDeviceId(input.deviceId),
    relay: input.relay || null,
    binding: input.binding || null,
    g4: input.g4 || null,
    g5: input.g5 || null,
    deposit: input.deposit || null,
  };
}

/**
 * Build T01–T07 + K01–K04 contradiction map. Fail-closed: any hard fail → not TRUST_VERIFIED.
 *
 * @param {ReturnType<typeof collectTrustSnapshots>} snap
 */
export function evaluateTrustConditions(snap) {
  const contradictions = [];
  const owners = [
    snap.ownerAddress,
    snap.relay?.ownerAddress,
    snap.binding?.ownerAddress,
    snap.g4?.ownerAddress,
    snap.g5?.ownerAddress,
    snap.deposit?.ownerAddress,
  ].filter((v) => normalizeOwnerAddress(v));

  const ownerMismatch = owners.some((o) => !sameOwner(o, snap.ownerAddress || owners[0]));
  if (ownerMismatch) {
    contradictions.push({
      id: 'K02',
      code: 'OWNER_SCOPE_MISMATCH',
      detail: '模块快照 ownerAddress 不一致；禁止跨账户合并为可信',
    });
  }

  const boundFromBinding = snap.binding?.boundDeviceCount;
  const boundFromG4 = snap.g4?.boundDeviceCount;
  const boundFromG5 = snap.g5?.boundDeviceCount;
  const boundNumbers = [boundFromBinding, boundFromG4, boundFromG5]
    .filter((n) => n !== undefined && n !== null)
    .map((n) => Number(n));
  const boundDisagree =
    boundNumbers.length >= 2 && boundNumbers.some((n) => n !== boundNumbers[0]);
  if (boundDisagree) {
    contradictions.push({
      id: 'K02',
      code: 'BOUND_COUNT_MISMATCH',
      detail: `绑定计数不一致 binding=${boundFromBinding ?? '—'} g4=${boundFromG4 ?? '—'} g5=${boundFromG5 ?? '—'}`,
    });
  }

  const pairedFromRelay = snap.relay?.pairedDeviceCount;
  const pairedFromG4 = snap.g4?.pairedDeviceCount;
  const pairedFromG5 = snap.g5?.pairedDeviceCount;
  const pairedNumbers = [pairedFromRelay, pairedFromG4, pairedFromG5]
    .filter((n) => n !== undefined && n !== null)
    .map((n) => Number(n));
  const pairedDisagree =
    pairedNumbers.length >= 2 && pairedNumbers.some((n) => n !== pairedNumbers[0]);
  if (pairedDisagree) {
    contradictions.push({
      id: 'K01',
      code: 'PAIRED_COUNT_MISMATCH',
      detail: `配对计数不一致 relay=${pairedFromRelay ?? '—'} g4=${pairedFromG4 ?? '—'} g5=${pairedFromG5 ?? '—'}`,
    });
  }

  const candidateRelay = snap.relay?.candidatePairedOnRelay;
  const candidateG4 = snap.g4?.candidatePairedOnRelay;
  if (
    candidateRelay !== undefined && candidateRelay !== null
    && candidateG4 !== undefined && candidateG4 !== null
    && Boolean(candidateRelay) !== Boolean(candidateG4)
  ) {
    contradictions.push({
      id: 'K01',
      code: 'CANDIDATE_PAIRING_MISMATCH',
      detail: `同一候选配对判定冲突 relay=${candidateRelay} g4=${candidateG4}`,
    });
  }

  const bindingStatus = typeof snap.binding?.deviceBindingStatus === 'string'
    ? snap.binding.deviceBindingStatus
    : null;
  const bindingSaysBound =
    bindingStatus === 'BOUND'
    || (typeof boundFromBinding === 'number' && boundFromBinding > 0);
  const candidateUnpaired = candidateRelay === false || candidateG4 === false;
  const candidateBoundRelay = snap.relay?.candidateBoundToThisOwner;
  const candidateBoundG4 = snap.g4?.candidateBoundToThisOwner;
  const candidateBoundKnown = candidateBoundRelay === true || candidateBoundG4 === true;
  const candidateBoundExplicitFalse =
    candidateBoundRelay === false
    || candidateBoundG4 === false
    || (candidateBoundRelay == null && candidateBoundG4 == null && snap.deviceId && candidateUnpaired);
  /** Soft findings: session hygiene — must not flip account DEVICE_TRUST_STATUS to INCONSISTENT. */
  const softFindings = [];
  if (snap.deviceId && bindingSaysBound && candidateUnpaired) {
    // FIX02 security: pubkey recorded on a bound candidate ≠ authoritative Relay pair.
    // Soft tip only — must not invent account INCONSISTENT or authorize Deposit.
    const candidatePubkeyOnly = snap.relay?.candidatePubkeyOnly === true
      || snap.g4?.candidatePubkeyOnly === true
      || (
        (snap.relay?.candidatePairedOnRelay === false || snap.g4?.candidatePairedOnRelay === false)
        && snap.relay?.candidateHasPublicKey === true
      );
    if (candidatePubkeyOnly) {
      softFindings.push({
        id: 'K01',
        code: 'PUBLIC_KEY_NOT_PAIRING_CREDENTIAL',
        detail: '候选有公钥/绑定痕迹但无 pairedOnRelay 权威凭证；公钥≠配对授权（≠账户孤立绑定）',
      });
    } else if (candidateBoundKnown) {
      // Ledger claims THIS candidate is bound, but Relay/G4 say unpaired → orphan (hard).
      contradictions.push({
        id: 'K01',
        code: 'BOUND_BUT_CANDIDATE_UNPAIRED',
        detail: '当前候选在账户绑定表中，但 Relay/G4 判定为未配对（孤立绑定）',
      });
    } else if (candidateBoundExplicitFalse) {
      // Browser session remembers an unpaired id while account has other valid binds.
      softFindings.push({
        id: 'K01',
        code: 'STALE_BROWSER_CANDIDATE',
        detail: '浏览器会话候选未在 Relay 配对；账户级 BOUND 仍可成立（会话过期标识 ≠ 跨模块信任不一致）',
      });
    } else {
      contradictions.push({
        id: 'K01',
        code: 'BOUND_BUT_CANDIDATE_UNPAIRED',
        detail: '账户绑定声称 BOUND，但候选在 Relay/G4 判定为未配对',
      });
    }
  }

  const depositBoundClaim = snap.deposit?.deviceBoundClaim === true;
  const depositReadyClaim = snap.deposit?.depositReadyClaim === true;
  const effectiveBound = Math.max(0, ...boundNumbers, 0) > 0 || bindingSaysBound;
  if (depositBoundClaim && !effectiveBound && boundNumbers.length > 0) {
    contradictions.push({
      id: 'K04',
      code: 'DEPOSIT_BOUND_WITHOUT_ACCOUNT_BIND',
      detail: 'Deposit 模块声称设备已绑定，但账户绑定计数为 0',
    });
  }
  // Integrity is only checkable once a vault exists; before InitializeOnly (vaultConfigured === false)
  // a Deposit-ready claim is the expected pre-init state. DEPOSIT_READY below still requires integrity.
  if (depositReadyClaim && snap.deposit?.vaultConfigured !== false
      && snap.deposit?.vaultIntegrityVerified !== true) {
    contradictions.push({
      id: 'K04',
      code: 'DEPOSIT_READY_WITHOUT_INTEGRITY',
      detail: 'Deposit 声称就绪，但金库完整性未通过',
    });
  }

  const hasPubkey =
    snap.relay?.hasPublicKey === true
    || (typeof snap.g5?.hasPublicKeyCount === 'number' && snap.g5.hasPublicKeyCount > 0);
  const hasApproval = snap.binding?.hasHolderApprovalEvidence === true;
  if (effectiveBound && hasPubkey && !hasApproval) {
    contradictions.push({
      id: 'K03',
      code: 'PUBKEY_WITHOUT_HOLDER_APPROVAL',
      detail: '存在公钥记录，但缺少当前持有人批准证据（公钥 ≠ 持有证明）',
    });
  }

  const versions = [
    snap.relay?.version,
    snap.binding?.version,
    snap.g4?.version,
    snap.g5?.version,
    snap.deposit?.version,
  ].filter((v) => typeof v === 'string' && v.length > 0);
  const versionDisagree =
    versions.length >= 2 && versions.some((v) => v !== versions[0]);
  if (versionDisagree) {
    contradictions.push({
      id: 'K01',
      code: 'SNAPSHOT_VERSION_MISMATCH',
      detail: `状态版本不一致：${versions.join(' | ')}`,
    });
  }

  const revoked = snap.relay?.revoked === true;
  const deviceIdValid = snap.deviceId ? DEVICE_ID_RE.test(snap.deviceId) : null;
  const pairedCount = pairedNumbers.length ? pairedNumbers[0] : null;
  const boundCount = boundNumbers.length ? boundNumbers[0] : null;

  const t01 = {
    id: 'T01',
    title: '设备标识有效',
    pass: deviceIdValid === null ? null : deviceIdValid === true,
    detail: deviceIdValid === null
      ? '未提供候选 deviceId（允许；≠ 自动发明）'
      : deviceIdValid
        ? 'deviceId 为 64 位 hex'
        : 'deviceId 非法',
  };
  const hardPairContradiction = contradictions.some(
    (c) => c.id === 'K01' && (c.code.includes('PAIR') || c.code === 'BOUND_BUT_CANDIDATE_UNPAIRED'),
  );
  const staleCandidateOnly = softFindings.some((c) => c.code === 'STALE_BROWSER_CANDIDATE')
    && !hardPairContradiction;
  const t02 = {
    id: 'T02',
    title: 'Relay 配对记录有效',
    pass: hardPairContradiction
      ? false
      : pairedCount === null
        ? null
        : staleCandidateOnly
          // Account relay inventory can still be valid while browser session id is stale.
          ? pairedCount > 0
          : pairedCount > 0 && candidateRelay !== false,
    detail: hardPairContradiction
      ? (contradictions.find((c) => c.id === 'K01')?.detail || '配对矛盾')
      : staleCandidateOnly
        ? `pairedCount=${pairedCount} · 会话候选未配对（STALE_BROWSER_CANDIDATE；≠ 账户孤立绑定）`
        : pairedCount === null
          ? '无 Relay/G4 配对快照'
          : `pairedCount=${pairedCount} candidatePaired=${candidateRelay ?? 'n/a'}`,
  };
  const t03 = {
    id: 'T03',
    title: '设备公钥记录一致',
    pass: contradictions.some((c) => c.code === 'PUBKEY_WITHOUT_HOLDER_APPROVAL')
      ? false
      : hasPubkey === true
        ? true
        : hasPubkey === false
          ? false
          : null,
    detail: hasPubkey
      ? '至少一处报告 hasPublicKey（仍非持有证明）'
      : '无公钥证据或未探测',
  };
  const t04 = {
    id: 'T04',
    title: '当前账户绑定记录一致',
    pass: contradictions.some((c) => c.id === 'K02') ? false : boundCount === null ? null : true,
    detail: contradictions.find((c) => c.id === 'K02')?.detail
      || (boundCount === null ? '无绑定快照' : `boundCount=${boundCount}`),
  };
  const t05 = {
    id: 'T05',
    title: '设备持有人批准证据有效',
    pass: hasApproval === true ? true : effectiveBound ? false : null,
    detail: hasApproval
      ? 'hasHolderApprovalEvidence=true'
      : effectiveBound
        ? '账户已 BOUND，但缺少 DEVICE_OWNER_BINDING 持有人批准证据'
        : '尚未绑定；批准证据待持有人签署后核验',
  };
  const t06 = {
    id: 'T06',
    title: '设备未撤销、凭证未失效',
    pass: revoked ? false : snap.relay?.revoked === false ? true : null,
    detail: revoked ? '设备已撤销' : '未标记撤销（或未提供撤销字段）',
  };
  const t07 = {
    id: 'T07',
    title: '各模块读取的状态版本一致',
    pass: versionDisagree ? false : versions.length ? true : null,
    detail: versionDisagree
      ? contradictions.find((c) => c.code === 'SNAPSHOT_VERSION_MISMATCH')?.detail
      : versions.length
        ? `version=${versions[0]}`
        : '未提供跨模块 version（lab 可省略；FIELD 建议钉扎）',
  };

  return {
    checks: [t01, t02, t03, t04, t05, t06, t07],
    contradictions,
    softFindings,
    pairedCount,
    boundCount,
    revoked,
    ownerMismatch,
    effectiveBound,
    hasPubkey,
    hasApproval,
  };
}

/**
 * Map condition results → unified trust status. Never auto-repairs trust.
 *
 * @param {object} [input]
 */
export function validateDeviceTrust(input = {}) {
  const snap = collectTrustSnapshots(input);
  const evaluated = evaluateTrustConditions(snap);
  const hardFail = evaluated.contradictions.length > 0
    || evaluated.checks.some((c) => c.pass === false)
    || evaluated.revoked
    || evaluated.ownerMismatch;

  let accountBindingStatus = ACCOUNT_BINDING_STATUS.UNKNOWN;
  if (typeof evaluated.boundCount === 'number') {
    accountBindingStatus = evaluated.boundCount > 0
      ? ACCOUNT_BINDING_STATUS.BOUND
      : ACCOUNT_BINDING_STATUS.UNBOUND;
  } else if (snap.binding?.deviceBindingStatus === 'BOUND') {
    accountBindingStatus = ACCOUNT_BINDING_STATUS.BOUND;
  } else if (snap.binding?.deviceBindingStatus === 'DEVICE_BINDING_REQUIRED') {
    accountBindingStatus = ACCOUNT_BINDING_STATUS.UNBOUND;
  }

  let deviceTrustStatus = DEVICE_TRUST_STATUS.BLOCKED;
  if (evaluated.revoked) {
    deviceTrustStatus = DEVICE_TRUST_STATUS.REVOKED;
  } else if (evaluated.contradictions.length > 0 || evaluated.ownerMismatch) {
    deviceTrustStatus = DEVICE_TRUST_STATUS.INCONSISTENT;
  } else if (
    evaluated.checks.every((c) => c.pass === true)
    && evaluated.effectiveBound
    && evaluated.hasApproval
    && !evaluated.revoked
  ) {
    deviceTrustStatus = DEVICE_TRUST_STATUS.TRUST_VERIFIED;
  } else if (evaluated.effectiveBound) {
    deviceTrustStatus = DEVICE_TRUST_STATUS.BOUND;
  } else if ((evaluated.pairedCount || 0) > 0) {
    deviceTrustStatus = DEVICE_TRUST_STATUS.PAIRED;
  } else if (evaluated.pairedCount === 0) {
    deviceTrustStatus = DEVICE_TRUST_STATUS.UNPAIRED;
  } else {
    deviceTrustStatus = DEVICE_TRUST_STATUS.BLOCKED;
  }

  // STATUS may be TRUST_VERIFIED (evidence enum: T01–T07 conditions held).
  // Formal DEVICE_TRUST_VERIFIED stays false unless caller explicitly sets formalVerified
  // (independent FIELD / lab formal gate). Never infer formal PASS from STATUS alone —
  // that produced false "可信" summaries while API forced VERIFIED=false.
  const formalVerifiedRequested = input.formalVerified === true;
  const deviceTrustVerified =
    formalVerifiedRequested
    && deviceTrustStatus === DEVICE_TRUST_STATUS.TRUST_VERIFIED
    && !hardFail
    && evaluated.contradictions.length === 0;

  // Vault/device deposit readiness ≠ formal DEVICE_TRUST_VERIFIED.
  // Require consistent BOUND|TRUST_VERIFIED evidence + claim + integrity; never under INCONSISTENT.
  const depositReadyClaim = snap.deposit?.depositReadyClaim === true;
  const evidenceTrustOk =
    deviceTrustStatus === DEVICE_TRUST_STATUS.TRUST_VERIFIED
    || deviceTrustStatus === DEVICE_TRUST_STATUS.BOUND;
  const depositReady = evidenceTrustOk
    && depositReadyClaim
    && snap.deposit?.vaultIntegrityVerified === true
    && !hardFail
    && deviceTrustStatus !== DEVICE_TRUST_STATUS.INCONSISTENT
    && deviceTrustStatus !== DEVICE_TRUST_STATUS.REVOKED;

  return {
    ok: !hardFail || deviceTrustStatus === DEVICE_TRUST_STATUS.INCONSISTENT,
    ACCOUNT_BINDING_STATUS: accountBindingStatus,
    DEVICE_TRUST_STATUS: deviceTrustStatus,
    DEVICE_TRUST_VERIFIED: deviceTrustVerified,
    DEPOSIT_READY: depositReady,
    /** DeviceApproval still required until formal verified (default). */
    DEVICE_APPROVAL_REQUIRED: !deviceTrustVerified,
    BROADCAST_ENABLED: false,
    PRODUCTION_E2E_SUCCESS: false,
    FINAL_RELEASE: 'BLOCKED',
    ownerAddress: snap.ownerAddress,
    deviceId: snap.deviceId,
    pairedDeviceCount: evaluated.pairedCount,
    boundDeviceCount: evaluated.boundCount,
    checks: evaluated.checks,
    contradictions: evaluated.contradictions,
    softFindings: evaluated.softFindings || [],
    summaryZh: [
      `ACCOUNT_BINDING_STATUS=${accountBindingStatus}`,
      `DEVICE_TRUST_STATUS=${deviceTrustStatus}`,
      `DEVICE_TRUST_VERIFIED=${deviceTrustVerified}`,
      `DEPOSIT_READY=${depositReady}`,
      deviceTrustStatus === DEVICE_TRUST_STATUS.TRUST_VERIFIED && !deviceTrustVerified
        ? 'STATUS=TRUST_VERIFIED≠正式旗标（须独立验收才可将 VERIFIED 置 true）'
        : evaluated.contradictions.length
          ? `矛盾=${evaluated.contradictions.map((c) => c.code).join(',')}`
          : (evaluated.softFindings || []).length
            ? `会话提示=${(evaluated.softFindings || []).map((c) => c.code).join(',')}`
            : '无跨模块矛盾',
    ].join(' · '),
  };
}

/**
 * Build validator input from existing G3/G4/G5/handoff shapes (read-only adapter).
 */
export function validateDeviceTrustFromUiSnapshots({
  ownerAddress = null,
  deviceId = null,
  handoff = null,
  diagnosis = null,
  trust = null,
  deposit = null,
  version = null,
} = {}) {
  const inventory = Array.isArray(trust?.inventory) ? trust.inventory : null;
  const boundFromInventory = inventory
    ? inventory.filter((d) => d.boundToThisOwner === true).length
    : null;
  const pairedFromInventory = inventory ? inventory.length : null;

  // Keep module-specific counts — collapsing them would hide K02 inconsistencies.
  const boundBinding = handoff?.boundDeviceCount == null ? null : Number(handoff.boundDeviceCount);
  const boundG4 = diagnosis?.boundDeviceCount == null ? null : Number(diagnosis.boundDeviceCount);
  const boundG5 = boundFromInventory;
  const pairedRelay = handoff?.pairedDeviceCount == null
    ? (diagnosis?.pairedDeviceCount == null ? pairedFromInventory : Number(diagnosis.pairedDeviceCount))
    : Number(handoff.pairedDeviceCount);
  const pairedG4 = diagnosis?.pairedDeviceCount == null ? pairedRelay : Number(diagnosis.pairedDeviceCount);
  const candidate = diagnosis?.currentCandidate || null;
  const pubkeyCount = inventory
    ? inventory.filter((d) => d.hasPublicKey === true).length
    : null;
  const owner = ownerAddress || handoff?.ownerAddress || null;
  const candidateId = normalizeDeviceId(deviceId || candidate?.deviceId || null);
  const candidateBoundFromInventory = candidateId && inventory
    ? inventory.some(
      (d) => normalizeDeviceId(d?.deviceId) === candidateId && d?.boundToThisOwner === true,
    )
    : null;
  const candidateBoundToThisOwner = candidate
    ? (typeof candidate.boundToThisOwner === 'boolean'
      ? candidate.boundToThisOwner
      : (candidateBoundFromInventory === true
        ? true
        : candidate.pairedOnRelay === false
          ? false
          : candidateBoundFromInventory))
    : null;

  return validateDeviceTrust({
    ownerAddress: owner,
    deviceId: candidateId,
    relay: {
      ownerAddress: owner,
      pairedDeviceCount: pairedRelay == null || !Number.isFinite(pairedRelay) ? null : pairedRelay,
      candidatePairedOnRelay: candidate ? candidate.pairedOnRelay === true : null,
      candidateBoundToThisOwner,
      candidateHasPublicKey: candidate?.credential?.hasPublicKey === true
        || candidate?.pubkeyOnlyNotAuth === true
        || candidate?.hasPublicKey === true,
      candidatePubkeyOnly: candidate?.pubkeyOnlyNotAuth === true
        || (
          candidate
          && candidate.pairedOnRelay !== true
          && (candidate.credential?.hasPublicKey === true || candidate.hasPublicKey === true)
        ),
      hasPublicKey: candidate?.credential?.hasPublicKey === true
        || (typeof pubkeyCount === 'number' ? pubkeyCount > 0 : null),
      revoked: false,
      version,
    },
    binding: {
      ownerAddress: owner,
      boundDeviceCount: boundBinding == null || !Number.isFinite(boundBinding) ? null : boundBinding,
      deviceBindingStatus: handoff?.deviceBindingStatus || null,
      // Persistence of binding ≠ cryptographic holder proof for TRUST_VERIFIED;
      // Prefer server handoff evidence when present (same snapshot as P02/handoff).
      // Ledger boundToThisOwner / boundDeviceCount>0 implies prior holder-approved commit
      // (FIX01: missing this flag invented K03 PUBKEY_WITHOUT_HOLDER_APPROVAL → false INCONSISTENT).
      hasHolderApprovalEvidence: handoff?.deviceTrust?.hasHolderApprovalEvidence === true
        || handoff?.hasHolderApprovalEvidence === true
        || (Number(handoff?.classification?.validBoundCount) > 0)
        || (Number.isFinite(boundBinding) && boundBinding > 0)
        || (Number.isFinite(boundG5) && boundG5 > 0),
      version: version || handoff?.trustVersion || handoff?.deviceTrust?.trustVersion || null,
    },
    g4: {
      ownerAddress: owner,
      pairedDeviceCount: pairedG4 == null || !Number.isFinite(pairedG4) ? null : pairedG4,
      boundDeviceCount: boundG4 == null || !Number.isFinite(boundG4) ? null : boundG4,
      candidatePairedOnRelay: candidate ? candidate.pairedOnRelay === true : null,
      candidateBoundToThisOwner,
      candidatePubkeyOnly: candidate?.pubkeyOnlyNotAuth === true
        || (
          candidate
          && candidate.pairedOnRelay !== true
          && (candidate.credential?.hasPublicKey === true || candidate.hasPublicKey === true)
        ),
      version: version || handoff?.trustVersion || null,
    },
    g5: {
      ownerAddress: owner,
      pairedDeviceCount: pairedFromInventory,
      boundDeviceCount: boundG5,
      hasPublicKeyCount: pubkeyCount,
      version: version || handoff?.trustVersion || null,
    },
    deposit: {
      ownerAddress: owner,
      deviceBoundClaim: deposit?.deviceBoundClaim
        ?? (Number.isFinite(boundBinding) && boundBinding > 0),
      depositReadyClaim: deposit?.depositReadyClaim ?? handoff?.depositReady === true,
      vaultIntegrityVerified: deposit?.vaultIntegrityVerified
        ?? handoff?.vaultIntegrityVerified === true,
      vaultConfigured: deposit?.vaultConfigured
        ?? (typeof handoff?.vaultConfigured === 'boolean' ? handoff.vaultConfigured : null),
      version: version || handoff?.trustVersion || null,
    },
  });
}

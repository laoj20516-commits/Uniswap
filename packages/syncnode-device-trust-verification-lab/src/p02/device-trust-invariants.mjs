/**
 * P02/U10 — INV01—INV10 checkers (Node cross-check of formal/DeviceTrust.tla).
 * Lab-only; does not mutate R5.59.1 or flip DEVICE_TRUST_VERIFIED.
 */

export const INV_IDS = Object.freeze([
  'INV01_StatusFormalSplit',
  'INV02_NoCrossAccountShare',
  'INV03_DeviceApprovalRequired',
  'INV04_InvalidCredentialReject',
  'INV05_AccountBound',
  'INV06_NoImplicitEscalate',
  'INV07_RevokedUnusable',
  'INV08_AbnormalExitNoExtra',
  'INV09_LabNotProduction',
  'INV10_EvidenceRequired',
]);

/**
 * @typedef {object} TrustWorld
 * @property {string} status
 * @property {boolean} formalVerified
 * @property {boolean} credentialValid
 * @property {string|null} accountId
 * @property {boolean} crossAccountShare
 * @property {boolean} revoked
 * @property {boolean} deviceApproval
 * @property {boolean} abnormalExit
 * @property {boolean} privilegeExtra
 * @property {boolean} evidencePresent
 * @property {boolean} labOnly
 */

/** @param {TrustWorld} w */
export function checkInvariants(w) {
  const fails = [];

  if (w.formalVerified && w.status !== 'TRUST_VERIFIED') {
    fails.push('INV01_StatusFormalSplit');
  }
  if (w.crossAccountShare && w.formalVerified) {
    fails.push('INV02_NoCrossAccountShare');
  }
  if (w.formalVerified && !w.deviceApproval) {
    fails.push('INV03_DeviceApprovalRequired');
  }
  if (!w.credentialValid && w.formalVerified) {
    fails.push('INV04_InvalidCredentialReject');
  }
  if (w.formalVerified && (w.accountId == null || w.accountId === 'NONE')) {
    fails.push('INV05_AccountBound');
  }
  if (
    w.formalVerified &&
    !(
      w.credentialValid &&
      w.deviceApproval &&
      !w.crossAccountShare &&
      !w.revoked &&
      w.evidencePresent &&
      w.labOnly
    )
  ) {
    fails.push('INV06_NoImplicitEscalate');
  }
  if (w.revoked && (w.formalVerified || w.credentialValid)) {
    fails.push('INV07_RevokedUnusable');
  }
  if (w.abnormalExit && w.privilegeExtra) {
    fails.push('INV08_AbnormalExitNoExtra');
  }
  if (w.labOnly !== true) {
    fails.push('INV09_LabNotProduction');
  }
  if (w.formalVerified && !w.evidencePresent) {
    fails.push('INV10_EvidenceRequired');
  }

  return {
    ok: fails.length === 0,
    fails,
    INV_COUNT: INV_IDS.length,
  };
}

/** Worlds that must be REJECTED by invariants. */
export function rejectedWorlds() {
  return [
    {
      name: 'formal without TRUST_VERIFIED status',
      world: base({formalVerified: true, status: 'BOUND'}),
      expectFail: ['INV01_StatusFormalSplit', 'INV06_NoImplicitEscalate'],
    },
    {
      name: 'cross-account share with formal',
      world: base({
        status: 'TRUST_VERIFIED',
        formalVerified: true,
        crossAccountShare: true,
        credentialValid: true,
        deviceApproval: true,
        accountId: 'A',
        evidencePresent: true,
      }),
      expectFail: ['INV02_NoCrossAccountShare', 'INV06_NoImplicitEscalate'],
    },
    {
      name: 'missing DeviceApproval',
      world: base({
        status: 'TRUST_VERIFIED',
        formalVerified: true,
        credentialValid: true,
        deviceApproval: false,
        accountId: 'A',
        evidencePresent: true,
      }),
      expectFail: ['INV03_DeviceApprovalRequired', 'INV06_NoImplicitEscalate'],
    },
    {
      name: 'invalid credential',
      world: base({
        status: 'TRUST_VERIFIED',
        formalVerified: true,
        credentialValid: false,
        deviceApproval: true,
        accountId: 'A',
        evidencePresent: true,
      }),
      expectFail: ['INV04_InvalidCredentialReject', 'INV06_NoImplicitEscalate'],
    },
    {
      name: 'revoked still credentialValid',
      world: base({revoked: true, credentialValid: true}),
      expectFail: ['INV07_RevokedUnusable'],
    },
    {
      name: 'abnormal exit with extra privilege',
      world: base({abnormalExit: true, privilegeExtra: true}),
      expectFail: ['INV08_AbnormalExitNoExtra'],
    },
    {
      name: 'labOnly false (production path)',
      world: base({labOnly: false}),
      expectFail: ['INV09_LabNotProduction'],
    },
    {
      name: 'formal without evidence',
      world: base({
        status: 'TRUST_VERIFIED',
        formalVerified: true,
        credentialValid: true,
        deviceApproval: true,
        accountId: 'A',
        evidencePresent: false,
      }),
      expectFail: ['INV10_EvidenceRequired', 'INV06_NoImplicitEscalate'],
    },
  ];
}

/** Legal observe-split and formal-pass worlds. */
export function acceptedWorlds() {
  return [
    {
      name: 'STATUS_SUMMARY_FORMAL_SPLIT observe',
      world: base({
        status: 'TRUST_VERIFIED',
        formalVerified: false,
        credentialValid: true,
        deviceApproval: true,
        accountId: 'A',
        evidencePresent: true,
      }),
    },
    {
      name: 'full formal gate',
      world: base({
        status: 'TRUST_VERIFIED',
        formalVerified: true,
        credentialValid: true,
        deviceApproval: true,
        accountId: 'A',
        evidencePresent: true,
        labOnly: true,
      }),
    },
  ];
}

function base(overrides = {}) {
  return {
    status: 'UNKNOWN',
    formalVerified: false,
    credentialValid: false,
    accountId: null,
    crossAccountShare: false,
    revoked: false,
    deviceApproval: false,
    abnormalExit: false,
    privilegeExtra: false,
    evidencePresent: false,
    labOnly: true,
    ...overrides,
  };
}

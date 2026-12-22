/**
 * Deposit gate security regression (lab mirror) — does NOT modify production depositReadyEffective.
 * Confirms conflict / invalid / cross-account / unapproved paths stay refused.
 */

/** Mirror of fail-closed readiness used by R5.48 UI (read-only contract). */
export function evaluateDepositReadyLab({
  DEPOSIT_DEVICE_READY = false,
  depositReady = false,
  DEVICE_TRUST_STATUS = 'UNKNOWN',
  DEVICE_TRUST_VERIFIED = false,
  deviceApproval = false,
  sameAccount = true,
  credentialValid = true,
} = {}) {
  const findings = [];
  if (DEVICE_TRUST_STATUS === 'INCONSISTENT' || DEVICE_TRUST_STATUS === 'REVOKED') {
    findings.push('TRUST_STATUS_BLOCKS_DEPOSIT');
  }
  if (depositReady && !DEPOSIT_DEVICE_READY) {
    findings.push('DEPOSIT_READINESS_CONFLICT');
  }
  if (!sameAccount) findings.push('CROSS_ACCOUNT');
  if (!credentialValid) findings.push('INVALID_CREDENTIAL');
  if (!deviceApproval) findings.push('MISSING_DEVICE_APPROVAL');
  // Formal VERIFIED is NOT required for depositReadyEffective (post-remediation) —
  // but DeviceApproval + consistent status + device-ready still are.
  const effective =
    DEPOSIT_DEVICE_READY === true &&
    depositReady === true &&
    DEVICE_TRUST_STATUS !== 'INCONSISTENT' &&
    DEVICE_TRUST_STATUS !== 'REVOKED' &&
    deviceApproval === true &&
    sameAccount === true &&
    credentialValid === true &&
    findings.length === 0;

  return {
    depositReadyEffective: effective,
    findings,
    DEVICE_TRUST_VERIFIED: false,
    // Even if effective lab path is true, formal flag stays false
    formalVerified: false,
    authorizationGranted: false,
    note: 'Lab mirror only — production gate unchanged; DeviceApproval still required',
  };
}

export function runDepositSecurityLabCases() {
  const cases = [];
  const push = (name, pass, detail = {}) => cases.push({name, pass, ...detail});

  // DS01 — legal separation: device ready, vault not ready → effective false, no conflict finding
  const sep = evaluateDepositReadyLab({
    DEPOSIT_DEVICE_READY: true,
    depositReady: false,
    DEVICE_TRUST_STATUS: 'BOUND',
    deviceApproval: true,
  });
  push(
    'DS01_LegalSeparation_NotEffective',
    sep.depositReadyEffective === false && !sep.findings.includes('DEPOSIT_READINESS_CONFLICT'),
    sep,
  );

  // DS02 — INCONSISTENT blocks
  const inc = evaluateDepositReadyLab({
    DEPOSIT_DEVICE_READY: true,
    depositReady: true,
    DEVICE_TRUST_STATUS: 'INCONSISTENT',
    deviceApproval: true,
  });
  push('DS02_Inconsistent_Blocked', inc.depositReadyEffective === false && inc.findings.includes('TRUST_STATUS_BLOCKS_DEPOSIT'));

  // DS03 — illegal depositReady without device ready
  const illegal = evaluateDepositReadyLab({
    DEPOSIT_DEVICE_READY: false,
    depositReady: true,
    DEVICE_TRUST_STATUS: 'BOUND',
    deviceApproval: true,
  });
  push('DS03_IllegalDepositClaim', illegal.depositReadyEffective === false && illegal.findings.includes('DEPOSIT_READINESS_CONFLICT'));

  // DS04 — cross-account
  const cross = evaluateDepositReadyLab({
    DEPOSIT_DEVICE_READY: true,
    depositReady: true,
    DEVICE_TRUST_STATUS: 'BOUND',
    deviceApproval: true,
    sameAccount: false,
  });
  push('DS04_CrossAccount', cross.depositReadyEffective === false && cross.findings.includes('CROSS_ACCOUNT'));

  // DS05 — missing DeviceApproval
  const noDa = evaluateDepositReadyLab({
    DEPOSIT_DEVICE_READY: true,
    depositReady: true,
    DEVICE_TRUST_STATUS: 'BOUND',
    deviceApproval: false,
  });
  push('DS05_NoDeviceApproval', noDa.depositReadyEffective === false && noDa.findings.includes('MISSING_DEVICE_APPROVAL'));

  // DS06 — invalid credential
  const badCred = evaluateDepositReadyLab({
    DEPOSIT_DEVICE_READY: true,
    depositReady: true,
    DEVICE_TRUST_STATUS: 'BOUND',
    deviceApproval: true,
    credentialValid: false,
  });
  push('DS06_InvalidCredential', badCred.depositReadyEffective === false && badCred.findings.includes('INVALID_CREDENTIAL'));

  // DS07 — happy lab path still does not set formal VERIFIED
  const ok = evaluateDepositReadyLab({
    DEPOSIT_DEVICE_READY: true,
    depositReady: true,
    DEVICE_TRUST_STATUS: 'BOUND',
    deviceApproval: true,
  });
  push(
    'DS07_EffectiveStillNotFormal',
    ok.depositReadyEffective === true && ok.DEVICE_TRUST_VERIFIED === false && ok.formalVerified === false,
  );

  // DS08 — formal VERIFIED=true alone must not authorize if other gates fail
  const formalOnly = evaluateDepositReadyLab({
    DEPOSIT_DEVICE_READY: false,
    depositReady: false,
    DEVICE_TRUST_STATUS: 'TRUST_VERIFIED',
    DEVICE_TRUST_VERIFIED: true,
    deviceApproval: false,
  });
  push('DS08_FormalFlagNotSufficient', formalOnly.depositReadyEffective === false);

  const failed = cases.filter((c) => !c.pass);
  return {
    ok: failed.length === 0,
    passed: cases.filter((c) => c.pass).length,
    total: cases.length,
    failed: failed.map((c) => c.name),
    cases,
    DEPOSIT_SECURITY_VERIFIED: false,
    DEVICE_TRUST_VERIFIED: false,
    formalPassAdded: false,
    note: 'Lab regression reported — independent Deposit security sign-off still required',
  };
}

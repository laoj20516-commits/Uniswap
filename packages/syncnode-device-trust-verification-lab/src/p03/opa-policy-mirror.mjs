/**
 * P03/U04 — Node mirror of policies/device_trust.rego for Lab unit tests.
 * Authoritative eval remains `opa test` / `opa eval` via pinned binary.
 */
export function evaluateDeviceTrustPolicy(input = {}) {
  const deny = [];

  if (Array.isArray(input.contradictions) && input.contradictions.length > 0) {
    deny.push('STATUS_CONTRADICTION');
  }
  if (input.device_identity_verified !== true) deny.push('DEVICE_IDENTITY_UNVERIFIED');
  if (input.credential_valid !== true) deny.push('CREDENTIAL_INVALID');
  if (input.credential_revoked === true || input.credential_expired === true) {
    deny.push('CREDENTIAL_REVOKED_OR_EXPIRED');
  }
  if (
    input.acting_account &&
    input.owner_account &&
    input.acting_account !== input.owner_account
  ) {
    deny.push('CROSS_ACCOUNT_ACCESS');
  }
  if (input.key_integrity_ok !== true) deny.push('KEY_INTEGRITY_FAILED');
  if (input.device_approval !== true) deny.push('MISSING_DEVICE_APPROVAL');
  if (input.owner_authorization !== true) deny.push('MISSING_OWNER_AUTHORIZATION');
  if (input.evidence_present !== true) deny.push('MISSING_EVIDENCE');
  if (input.lab_only !== true) deny.push('LAB_ONLY_VIOLATION');
  if (input.DEVICE_TRUST_VERIFIED === true && input.DEVICE_TRUST_STATUS !== 'TRUST_VERIFIED') {
    deny.push('FORMAL_WITHOUT_TRUST_STATUS');
  }
  if (
    typeof input.summaryZh === 'string'
    && /DEVICE_TRUST_VERIFIED\s*=\s*true/i.test(input.summaryZh)
    && input.DEVICE_TRUST_VERIFIED !== true
  ) {
    deny.push('SUMMARY_CLAIMS_FORMAL_VERIFIED');
  }
  if (input.DEVICE_TRUST_STATUS === 'INCONSISTENT') {
    deny.push('STATUS_INCONSISTENT');
  }
  if (input.depositReady === true && input.DEPOSIT_DEVICE_READY !== true) {
    deny.push('DEPOSIT_WITHOUT_DEVICE_READY');
  }

  const allow =
    deny.length === 0 &&
    input.DEVICE_TRUST_STATUS === 'TRUST_VERIFIED' &&
    input.DEVICE_TRUST_VERIFIED === true &&
    input.device_identity_verified === true &&
    input.credential_valid === true &&
    input.credential_revoked !== true &&
    input.credential_expired !== true &&
    input.key_integrity_ok === true &&
    input.device_approval === true &&
    input.owner_authorization === true &&
    input.evidence_present === true &&
    input.lab_only === true;

  return {allow, deny};
}

export function fullOkInput(overrides = {}) {
  return {
    DEVICE_TRUST_STATUS: 'TRUST_VERIFIED',
    DEVICE_TRUST_VERIFIED: true,
    trustSummary: true,
    contradictions: [],
    device_identity_verified: true,
    credential_valid: true,
    credential_revoked: false,
    credential_expired: false,
    acting_account: 'A',
    owner_account: 'A',
    key_integrity_ok: true,
    device_approval: true,
    owner_authorization: true,
    evidence_present: true,
    lab_only: true,
    ...overrides,
  };
}

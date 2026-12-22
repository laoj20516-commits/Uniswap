/**
 * Browser L08 evidence helpers — mirrors Lab src/webcrypto adapter (display only).
 * LAB_ONLY; never grants authorization or flips DEVICE_TRUST_VERIFIED.
 */

async function sha256Hex(text) {
  const buf = new TextEncoder().encode(text);
  const dig = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(dig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function detectBrowserWebCrypto() {
  const available = Boolean(globalThis.crypto?.subtle?.digest);
  return {
    WebCryptoAPI: available ? 'AVAILABLE' : 'UNAVAILABLE',
    WEBKIT_BROWSER_CRYPTO: 'PENDING',
  };
}

/**
 * Same conflict rules as src/webcrypto/r548-evidence-adapter.mjs
 * (depositDeviceReady=true + depositReady=false is LEGAL — not a finding).
 */
export async function inspectBrowserLabSnapshot(state) {
  const findings = [];
  if (!state || state.environment !== 'LAB_ONLY') {
    return {
      status: 'REJECTED',
      reason: 'INVALID_LAB_SNAPSHOT',
      findings: ['INVALID_LAB_SNAPSHOT'],
      formalVerified: false,
      authorizationGranted: false,
    };
  }
  if (state.formalVerified !== false || state.authorizationGranted !== false || state.broadcastEnabled !== false) {
    findings.push('FORMAL_OR_AUTH_CLAIM_IN_LAB_SNAPSHOT');
  }
  if (state.runtimeStatus !== state.frontendStatus) findings.push('CROSS_MODULE_STATUS_CONFLICT');
  if (/DEVICE_TRUST_VERIFIED\s*=\s*true/i.test(String(state.summary || ''))) {
    findings.push('SUMMARY_CLAIMS_FORMAL_VERIFIED');
  }
  if (state.depositReady && !state.depositDeviceReady) findings.push('DEPOSIT_READINESS_CONFLICT');
  if (state.runtimeStatus === 'INCONSISTENT' || state.frontendStatus === 'INCONSISTENT') {
    findings.push('INCONSISTENT_TRUST_STATE');
  }
  const evidenceHash = await sha256Hex(JSON.stringify(state));
  return {
    environment: 'LAB_ONLY',
    snapshotId: state.snapshotId,
    evidenceHash,
    status: findings.length ? 'REJECTED' : 'LAB_EVIDENCE_CONSISTENT',
    findings,
    formalVerified: false,
    authorizationGranted: false,
    broadcastEnabled: false,
    Contract: findings.length ? 'REJECTED' : 'VALID',
  };
}

export const conflictDemo = {
  environment: 'LAB_ONLY',
  snapshotId: 'LAB-R548-001',
  runtimeStatus: 'TRUST_VERIFIED',
  formalVerified: false,
  frontendStatus: 'INCONSISTENT',
  depositDeviceReady: true,
  depositReady: false,
  summary: 'DEVICE_TRUST_VERIFIED=true',
  authorizationGranted: false,
  broadcastEnabled: false,
};

/**
 * L08 — R5.48 synthetic diagnostics adapter (lab-only).
 * Inspects desensitized lab snapshots; does NOT write back to R5.48 / Deposit / DeviceApproval.
 */
import {sha256} from './digest.mjs';
import {parseLabSnapshot} from './state-contract.mjs';

/**
 * @param {unknown} input
 */
export async function inspectLabSnapshot(input) {
  const parsed = parseLabSnapshot(input);
  if (!parsed.success) {
    return {
      environment: 'LAB_ONLY',
      status: 'REJECTED',
      reason: 'INVALID_LAB_SNAPSHOT',
      findings: ['INVALID_LAB_SNAPSHOT'],
      formalVerified: false,
      authorizationGranted: false,
      broadcastEnabled: false,
      zodIssues: parsed.error?.issues?.map((i) => ({
        path: i.path.join('.'),
        code: i.code,
        message: i.message,
      })),
    };
  }

  const state = parsed.data;
  const findings = [];

  if (state.runtimeStatus !== state.frontendStatus) {
    findings.push('CROSS_MODULE_STATUS_CONFLICT');
  }

  if (/DEVICE_TRUST_VERIFIED\s*=\s*true/i.test(state.summary)) {
    findings.push('SUMMARY_CLAIMS_FORMAL_VERIFIED');
  }

  // depositReady=true WITHOUT depositDeviceReady is illegal.
  // depositDeviceReady=true with depositReady=false is LEGAL separation — not a finding.
  if (state.depositReady && !state.depositDeviceReady) {
    findings.push('DEPOSIT_READINESS_CONFLICT');
  }

  if (state.runtimeStatus === 'INCONSISTENT' || state.frontendStatus === 'INCONSISTENT') {
    findings.push('INCONSISTENT_TRUST_STATE');
  }

  if (state.formalVerified === true || state.authorizationGranted === true) {
    findings.push('FORMAL_OR_AUTH_CLAIM_IN_LAB_SNAPSHOT');
  }

  const rawEvidence = JSON.stringify(state);

  return {
    environment: 'LAB_ONLY',
    snapshotId: state.snapshotId,
    evidenceHash: await sha256(rawEvidence),
    status: findings.length ? 'REJECTED' : 'LAB_EVIDENCE_CONSISTENT',
    findings,
    formalVerified: false,
    authorizationGranted: false,
    broadcastEnabled: false,
    depositDeviceReady: state.depositDeviceReady,
    depositReady: state.depositReady,
    note: 'Lab diagnostic only — no R5.48 authorization writeback',
  };
}

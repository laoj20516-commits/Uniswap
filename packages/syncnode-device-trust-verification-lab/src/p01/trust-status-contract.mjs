/**
 * P01/U05 — Zod data contract for device-trust field combinations.
 * Uses pinned official zod@3.22.4 (see upstream/manifests/U05-ZOD-PIN.json).
 * Lab-only: detects contradictions / formal splits; never auto-repairs or flips production flags.
 */
import {z} from 'zod';

export const DEVICE_TRUST_STATUS = Object.freeze({
  UNKNOWN: 'UNKNOWN',
  UNPAIRED: 'UNPAIRED',
  PAIRED: 'PAIRED',
  BOUND: 'BOUND',
  INCONSISTENT: 'INCONSISTENT',
  REVOKED: 'REVOKED',
  BLOCKED: 'BLOCKED',
  TRUST_VERIFIED: 'TRUST_VERIFIED',
});

export const TrustEvidenceSchema = z
  .object({
    DEVICE_TRUST_STATUS: z.string().nullable().optional(),
    DEVICE_TRUST_VERIFIED: z.boolean().nullable().optional(),
    trustSummary: z.boolean().nullable().optional(),
    summaryZh: z.string().nullable().optional(),
    contradictions: z.array(z.unknown()).optional(),
    PRODUCTION_E2E_SUCCESS: z.boolean().nullable().optional(),
    DEPOSIT_DEVICE_READY: z.boolean().nullable().optional(),
    depositReady: z.boolean().nullable().optional(),
  })
  .strict();

/**
 * @typedef {z.infer<typeof TrustEvidenceSchema>} TrustEvidence
 */

/**
 * Legal combinations for *formal* release claims.
 * TRUST_VERIFIED status with DEVICE_TRUST_VERIFIED=false is allowed as
 * "lab/evidence enum vs formal gate" — but claiming formal PASS is not.
 */
export function classifyTrustEvidence(ev = {}) {
  const status = ev.DEVICE_TRUST_STATUS ?? null;
  const verified = ev.DEVICE_TRUST_VERIFIED;
  const summary = ev.trustSummary;
  const contradictions = Array.isArray(ev.contradictions) ? ev.contradictions : [];
  const issues = [];

  if (verified === true && status !== DEVICE_TRUST_STATUS.TRUST_VERIFIED) {
    issues.push({
      code: 'VERIFIED_WITHOUT_TRUST_STATUS',
      detail: 'DEVICE_TRUST_VERIFIED=true requires DEVICE_TRUST_STATUS=TRUST_VERIFIED',
    });
  }

  if (verified === true && contradictions.length > 0) {
    issues.push({
      code: 'VERIFIED_WITH_CONTRADICTIONS',
      detail: 'Formal verified flag cannot coexist with contradictions',
    });
  }

  if (status === DEVICE_TRUST_STATUS.INCONSISTENT && verified === true) {
    issues.push({
      code: 'INCONSISTENT_BUT_VERIFIED',
      detail: 'INCONSISTENT status forbids DEVICE_TRUST_VERIFIED=true',
    });
  }

  if (status === DEVICE_TRUST_STATUS.TRUST_VERIFIED && verified === false && summary === true) {
    issues.push({
      code: 'STATUS_SUMMARY_FORMAL_SPLIT',
      detail:
        'STATUS=TRUST_VERIFIED + trustSummary=true + DEVICE_TRUST_VERIFIED=false — semantic split (runtime enum vs formal gate); not a formal PASS; do not flip VERIFIED to true',
      severity: 'observe',
    });
  }

  // Hard fail: UI/API summary text claims formal VERIFIED while the flag is false (false trust display).
  if (
    typeof ev.summaryZh === 'string'
    && /DEVICE_TRUST_VERIFIED\s*=\s*true/i.test(ev.summaryZh)
    && verified !== true
  ) {
    issues.push({
      code: 'SUMMARY_CLAIMS_FORMAL_VERIFIED',
      detail:
        'summaryZh advertises DEVICE_TRUST_VERIFIED=true while DEVICE_TRUST_VERIFIED!==true — false trust display; refuse rather than flip VERIFIED',
    });
  }

  // Deposit path: device-ready must not be conflated with vault/deposit-ready or formal VERIFIED.
  if (ev.DEPOSIT_DEVICE_READY === true && ev.depositReady === true && verified === true && status !== DEVICE_TRUST_STATUS.TRUST_VERIFIED) {
    issues.push({
      code: 'DEPOSIT_READY_WITHOUT_TRUST_STATUS',
      detail: 'depositReady+formal verified requires DEVICE_TRUST_STATUS=TRUST_VERIFIED',
    });
  }
  if (ev.depositReady === true && ev.DEPOSIT_DEVICE_READY !== true) {
    issues.push({
      code: 'DEPOSIT_READY_WITHOUT_DEVICE_READY',
      detail: 'depositReady requires DEPOSIT_DEVICE_READY (device bound+paired ≠ vault configured)',
      severity: 'observe',
    });
  }

  if (ev.PRODUCTION_E2E_SUCCESS === true && verified !== true) {
    issues.push({
      code: 'PROD_E2E_WITHOUT_VERIFIED',
      detail: 'PRODUCTION_E2E_SUCCESS requires DEVICE_TRUST_VERIFIED=true',
    });
  }

  const hard = issues.filter((i) => i.severity !== 'observe');
  const observe = issues.filter((i) => i.severity === 'observe');

  return {
    ok: hard.length === 0,
    formalPassAllowed: hard.length === 0 && verified === true && status === DEVICE_TRUST_STATUS.TRUST_VERIFIED,
    issues,
    hardFailCodes: hard.map((i) => i.code),
    observeCodes: observe.map((i) => i.code),
    PRODUCTION_E2E_SUCCESS: false,
    zodVersion: z.ZodFirstPartyTypeKind ? '3.x' : 'unknown',
  };
}

/** Zod parse at boundary — reject non-objects / unknown keys. */
export function parseTrustEvidence(input) {
  const parsed = TrustEvidenceSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: 'ZOD_PARSE_FAILED',
      issues: parsed.error.issues.map((i) => ({path: i.path.join('.'), code: i.code, message: i.message})),
    };
  }
  return {
    success: true,
    data: {
      DEVICE_TRUST_STATUS: parsed.data.DEVICE_TRUST_STATUS ?? null,
      DEVICE_TRUST_VERIFIED: parsed.data.DEVICE_TRUST_VERIFIED ?? null,
      trustSummary: parsed.data.trustSummary ?? null,
      summaryZh: parsed.data.summaryZh ?? null,
      contradictions: parsed.data.contradictions ?? [],
      PRODUCTION_E2E_SUCCESS: parsed.data.PRODUCTION_E2E_SUCCESS ?? false,
      DEPOSIT_DEVICE_READY: parsed.data.DEPOSIT_DEVICE_READY ?? null,
      depositReady: parsed.data.depositReady ?? null,
    },
  };
}

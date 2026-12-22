/**
 * U12 — Vitest unified runner over existing Lab modules (does not redefine engines).
 */
import {describe, expect, it} from 'vitest';
import * as fc from 'fast-check';
import {classifyTrustEvidence, parseTrustEvidence} from '../src/p01/trust-status-contract.mjs';
import {STATES, canTransition, transition} from '../src/p01/trust-status-machine.mjs';
import {checkInvariants} from '../src/p02/device-trust-invariants.mjs';
import {evaluateDeviceTrustPolicy, fullOkInput} from '../src/p03/opa-policy-mirror.mjs';
import {runWebAuthnLabCases} from '../src/p04/webauthn-lab.mjs';
import {joseDoesNotFlipFormal, runJoseLabCases} from '../src/p05/jose-lab.mjs';
import {runSqliteLabCases, sqliteDoesNotFlipFormal} from '../src/p06/sqlite-lab.mjs';
import {otelDoesNotFlipFormal, runOtelLabCases} from '../src/p08/otel-lab.mjs';
import {openbaoDoesNotFlipFormal, runOpenBaoLabCases} from '../src/p09/openbao-lab.mjs';
import {opensslDoesNotFlipFormal, runOpenSslLabCases} from '../src/p10/openssl-lab.mjs';
import {runWebCryptoLabCases, webcryptoDoesNotFlipFormal} from '../src/p11/webcrypto-lab.mjs';

describe('U12 schema (Zod)', () => {
  it('rejects unknown keys', () => {
    const r = parseTrustEvidence({DEVICE_TRUST_STATUS: 'BOUND', extra: true});
    expect(r.success).toBe(false);
  });

  it('observe-split is not formal PASS', () => {
    const c = classifyTrustEvidence({
      DEVICE_TRUST_STATUS: 'TRUST_VERIFIED',
      DEVICE_TRUST_VERIFIED: false,
      trustSummary: true,
    });
    expect(c.formalPassAllowed).toBe(false);
    expect(c.observeCodes).toContain('STATUS_SUMMARY_FORMAL_SPLIT');
  });
});

describe('U12 state (XState)', () => {
  it('refuses illegal UNPAIRED → TRUST_VERIFIED', () => {
    expect(canTransition(STATES.UNPAIRED, STATES.TRUST_VERIFIED)).toBe(false);
    expect(transition(STATES.UNPAIRED, STATES.TRUST_VERIFIED).ok).toBe(false);
  });

  it('BOUND → TRUST_VERIFIED without formal keeps DEVICE_TRUST_VERIFIED false', () => {
    const r = transition(STATES.BOUND, STATES.TRUST_VERIFIED, {formalVerified: false});
    expect(r.ok).toBe(true);
    expect(r.DEVICE_TRUST_VERIFIED).toBe(false);
  });
});

describe('U12 property (fast-check + INV)', () => {
  it('formalVerified without TRUST_VERIFIED status fails INV01', () => {
    fc.assert(
      fc.property(fc.constantFrom('BOUND', 'PAIRED', 'UNKNOWN'), (status) => {
        const r = checkInvariants({
          status,
          formalVerified: true,
          credentialValid: true,
          accountId: 'A',
          crossAccountShare: false,
          revoked: false,
          deviceApproval: true,
          abnormalExit: false,
          privilegeExtra: false,
          evidencePresent: true,
          labOnly: true,
        });
        expect(r.ok).toBe(false);
        expect(r.fails).toContain('INV01_StatusFormalSplit');
      }),
      {numRuns: 20},
    );
  });
});

describe('U12 policy (OPA mirror)', () => {
  it('ALLOW when full gates met', () => {
    expect(evaluateDeviceTrustPolicy(fullOkInput()).allow).toBe(true);
  });

  it('DENY missing DeviceApproval', () => {
    const r = evaluateDeviceTrustPolicy(fullOkInput({device_approval: false}));
    expect(r.allow).toBe(false);
    expect(r.deny).toContain('MISSING_DEVICE_APPROVAL');
  });
});

describe('U12 webauthn', () => {
  it('lab cases pass and do not flip formal', async () => {
    const r = await runWebAuthnLabCases();
    expect(r.ok).toBe(true);
    expect(r.formalPassAdded).toBe(false);
  });
});

describe('U12 jose', () => {
  it('lab cases pass', async () => {
    const r = await runJoseLabCases();
    expect(r.ok).toBe(true);
  });

  it('jose alone keeps DEVICE_TRUST_VERIFIED false', () => {
    expect(joseDoesNotFlipFormal({joseVerified: true}).DEVICE_TRUST_VERIFIED).toBe(false);
  });
});

describe('U12 sqlite', () => {
  it('lab cases pass', () => {
    const r = runSqliteLabCases();
    expect(r.ok).toBe(true);
  });

  it('persistence alone keeps DEVICE_TRUST_VERIFIED false', () => {
    expect(sqliteDoesNotFlipFormal({persisted: true}).DEVICE_TRUST_VERIFIED).toBe(false);
  });
});

describe('U12 otel', () => {
  it('lab cases pass', async () => {
    const r = await runOtelLabCases();
    expect(r.ok).toBe(true);
  });

  it('tracing alone keeps DEVICE_TRUST_VERIFIED false', () => {
    expect(otelDoesNotFlipFormal({traced: true}).DEVICE_TRUST_VERIFIED).toBe(false);
  });
});

describe('U12 openbao', () => {
  it('lab cases pass', async () => {
    const r = await runOpenBaoLabCases();
    expect(r.ok).toBe(true);
  }, 120_000);

  it('vault alone keeps DEVICE_TRUST_VERIFIED false', () => {
    expect(openbaoDoesNotFlipFormal({vaultOk: true}).DEVICE_TRUST_VERIFIED).toBe(false);
  });
});

describe('U12 openssl', () => {
  it('lab cases pass', () => {
    expect(runOpenSslLabCases().ok).toBe(true);
  });

  it('crypto alone keeps DEVICE_TRUST_VERIFIED false', () => {
    expect(opensslDoesNotFlipFormal({cryptoOk: true}).DEVICE_TRUST_VERIFIED).toBe(false);
  });
});

describe('U12 webcrypto', () => {
  it('lab cases pass', async () => {
    const r = await runWebCryptoLabCases();
    expect(r.ok).toBe(true);
    expect(r.WEBKIT_BROWSER_CRYPTO).toBe('PENDING');
  });

  it('webcrypto alone keeps DEVICE_TRUST_VERIFIED false', () => {
    expect(webcryptoDoesNotFlipFormal({webCryptoOk: true}).DEVICE_TRUST_VERIFIED).toBe(false);
  });
});

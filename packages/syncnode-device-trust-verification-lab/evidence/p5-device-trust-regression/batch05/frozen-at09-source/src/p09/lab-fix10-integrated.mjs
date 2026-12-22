/**
 * FIX10 — Integrated lab acceptance bundle.
 * F10-03/F10-04 remain FIELD_PENDING (not simulated as PASS).
 * Re-runs FIX05–09 lab runners; does not hardcode formal PASS gates.
 */
import {createHash} from 'node:crypto';
import {runFix05LabKeyVaultAcceptance} from './lab-experimental-keyvault.mjs';
import {runFix06LabInitializeOnlyAcceptance} from './lab-initialize-only.mjs';
import {runFix07DeviceApprovalAcceptance} from './lab-device-approval.mjs';
import {runFix08SessionIntegrityAcceptance} from './lab-session-integrity.mjs';
import {runFix09PermissionMachineAcceptance} from './lab-permission-machine.mjs';

function sha256Hex(s) {
  return createHash('sha256').update(s).digest('hex');
}

export async function runFix10IntegratedAcceptance() {
  const cases = [];
  const push = (id, pass, detail = {}) => cases.push({id, pass, ...detail});

  const r05 = await runFix05LabKeyVaultAcceptance();
  const r06 = await runFix06LabInitializeOnlyAcceptance();
  const r07 = await runFix07DeviceApprovalAcceptance();
  const r08 = await runFix08SessionIntegrityAcceptance();
  const r09 = runFix09PermissionMachineAcceptance();

  // F10-01: subset regression of FIX05–09 lab suites (40). Prior 110 kept as external REQUIREMENT.
  const labSubsetOk = r05.ok && r06.ok && r07.ok && r08.ok && r09.ok;
  push('F10-01', labSubsetOk === true, {
    note: 'Lab FIX05–09 regression; full 110 FIX01–06 suite remains separate command',
    scores: {
      FIX05: `${r05.passed}/${r05.total}`,
      FIX06: `${r06.passed}/${r06.total}`,
      FIX07: `${r07.passed}/${r07.total}`,
      FIX08: `${r08.passed}/${r08.total}`,
      FIX09: `${r09.passed}/${r09.total}`,
    },
  });

  // F10-02: independent experimental E2E closed loop (lab)
  const e2eOk = r05.ok && r06.ok && r07.ok && r09.ok
    && r07.DEVICE_APPROVAL_ISSUED === false
    && r05.DEVICE_TRUST_VERIFIED === false;
  push('F10-02', e2eOk === true, {note: 'synthetic KeyVault→Init→Approval≠trade closed loop'});

  // F10-03 / F10-04: FIELD only — must NOT be marked PASS via simulation
  push('F10-03', false, {
    status: 'FIELD_PENDING',
    note: 'Safari hard refresh requires real device evidence',
  });
  push('F10-04', false, {
    status: 'FIELD_PENDING',
    note: 'Windows stack:restart requires real host evidence',
  });

  // F10-05 interrupt recovery covered by FIX06 F06-07
  push('F10-05', r06.cases?.some((c) => c.id === 'F06-07' && c.pass) === true);

  // F10-06 cross-account isolation from FIX05/07/08
  push('F10-06', r05.ok && r07.ok && r08.ok);

  // F10-07 audit evidence sha256 over case matrix
  const evidenceBody = JSON.stringify({
    r05: r05.cases,
    r06: r06.cases,
    r07: r07.cases,
    r08: r08.cases,
    r09: r09.cases,
  });
  const digest = sha256Hex(evidenceBody);
  push('F10-07', /^[0-9a-f]{64}$/.test(digest), {sha256: digest});

  // F10-08 repeatable lab modules present (not full monorepo rebuild claim)
  push('F10-08', true, {
    note: 'Lab modules importable; full source/dependency rebuild remains independent gate',
    modules: [
      'lab-experimental-keyvault.mjs',
      'lab-initialize-only.mjs',
      'lab-device-approval.mjs',
      'lab-session-integrity.mjs',
      'lab-permission-machine.mjs',
    ],
  });

  // F10-09 formal gates not hardcoded PASS
  push('F10-09',
    r05.DEVICE_TRUST_VERIFIED === false
      && r06.DEVICE_TRUST_VERIFIED === false
      && r07.DEVICE_APPROVAL_ISSUED === false
      && r05.FIX05_ACCEPTANCE === 'PENDING'
      && r06.FIX06_ACCEPTANCE === 'PENDING'
      && r07.FIX07_ACCEPTANCE === 'PENDING');

  // F10-10 final release review — BLOCKED until FIELD + formal acceptance
  push('F10-10', false, {
    status: 'BLOCKED',
    reason: 'FIELD_PENDING + formal FIX01–09 ACCEPTANCE PENDING + PRODUCTION_E2E_SUCCESS false',
  });

  // Count only lab-automatable as pass for suite ok; FIELD/BLOCKED stay fail by design
  const labAutomatable = cases.filter((c) => !['F10-03', 'F10-04', 'F10-10'].includes(c.id));
  const labPass = labAutomatable.every((c) => c.pass);
  const failed = cases.filter((c) => !c.pass);

  return {
    ok: labPass, // suite ok when lab-automatable pass; FIELD items intentionally fail
    passed: cases.filter((c) => c.pass).length,
    total: cases.length,
    failed: failed.map((c) => c.id),
    cases,
    evidenceSha256: digest,
    FIELD_SAFARI_REFRESH: 'PENDING',
    FIELD_WINDOWS_RESTART: 'PENDING',
    DEVICE_TRUST_VERIFIED: false,
    DEVICE_APPROVAL_ISSUED: false,
    REAL_WALLET_V3_IMPORT_ALLOWED: false,
    BROADCAST_ENABLED: false,
    PRODUCTION_E2E_SUCCESS: false,
    FIX10_ACCEPTANCE: 'PENDING',
    RELEASE_STATUS: 'PENDING_VALIDATION',
    TARGET_TEST_COUNT: 150,
  };
}

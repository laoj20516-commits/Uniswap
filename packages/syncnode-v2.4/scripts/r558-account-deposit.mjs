#!/usr/bin/env node
/**
 * R558 P02 Account V3 Deposit — operator pointer.
 *
 * Field status (2026-12-13): P01 + Deposit browser device READY (TZGYY bound=2).
 * Remaining field step: G3 select Owner-matching V3 + password + consent → Deposit.
 *
 * Lab (no real assets): npm run r558:p02-lab
 *   experimental Owner B · ECDH handoff · wrong-owner reject · InitializeOnly · integrity
 *   PRODUCTION_E2E_SUCCESS stays false
 *
 * Env (documentation only — do not point at global OWNER_A_DROP):
 *   R558_TARGET_OWNER / R558_V3_PATH / R558_V3_PASSWORD
 */
const target = (process.env.R558_TARGET_OWNER || process.env.R558_OWNER_ADDRESS || '').trim() || null;
const v3Path = (process.env.R558_V3_PATH || '').trim() || null;

console.log(JSON.stringify({
  ok: true,
  path: 'PWA_ACCOUNT_V3_DEPOSIT',
  target,
  v3PathConfigured: Boolean(v3Path),
  field: {
    P01_DEVICE_BINDING: 'REPORTED_PASS',
    HANDOFF_STATE_SYNC: 'PASS',
    BOUND_DEVICE_COUNT: 2,
    P02_DEVICE_READINESS: 'REPORTED_PASS',
    P02_V3_DEPOSIT: 'NOT_COMPLETED',
    PRODUCTION_E2E_SUCCESS: false,
  },
  note: 'Use executor G3 deposit (rev=r558-deposit-ready). Lab: npm run r558:p02-lab.',
  steps: [
    'Phone hard-refresh: rev=r558-deposit-ready',
    'Confirm bound=2 and Deposit device ready',
    'Select Owner-matching experimental V3 + password + consent',
    'Deposit → auto InitializeOnly (lab host DeviceApproval)',
  ],
  refuse: [
    'Do not copy TCbZ6a OWNER_A_DROP into TZGYY account vault',
    'Do not use main-asset Keystore for lab acceptance',
    'Do not claim PRODUCTION_E2E_SUCCESS',
  ],
  PRODUCTION_E2E_SUCCESS: false,
}, null, 2));

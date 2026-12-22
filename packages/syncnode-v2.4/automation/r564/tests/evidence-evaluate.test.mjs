import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluate,
  evaluateBundle,
  planHash,
  verifyEvidence,
  adaptProductionEvidence,
} from '../evidence-evaluate.mjs';
import {
  assertNoAutoAdvance,
  planNext,
  NAV_AWAIT_HOLDER,
  PROVIDER_UI_TAPS_UNVERIFIED,
} from '../orchestration.mjs';

const plan = {
  ownerAddress: 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd',
  usdtContract: 'TXYZopYRdj2D9XRtbG411XZZ3kM5VkAeBf',
  maxAmount: 100,
};

test('rejects robot-sourced OFFICIAL_V3_EXPORTED', () => {
  const ph = planHash(plan);
  assert.throws(
    () => verifyEvidence('OFFICIAL_V3_EXPORTED', {
      stage: 'OFFICIAL_V3_EXPORTED',
      verified: true,
      evidenceId: 'nav',
      verifiedAt: new Date().toISOString(),
      planHash: ph,
      source: 'R564_PHYSICAL',
    }, plan),
    /ROBOT/,
  );
});

test('accepts R537 holder export shape via adapter then blocks incomplete chain', () => {
  const out = evaluateBundle({
    plan,
    r537: {
      ok: true,
      source: 'HOLDER_CONFIRMED_OFFICIAL_EXPORT',
      evidenceId: 'v3-1',
      verifiedAt: '2026-11-22T00:00:00.000Z',
      handoffVerified: true,
    },
    keyVault: { status: 'READY', readyAt: '2026-11-22T00:01:00.000Z' },
  });
  assert.equal(out.production_e2e_success, false);
  assert.equal(out.results[0].status, 'BLOCKED'); // DEVICE_APPROVED missing
  assert.equal(out.results[0].stage, 'DEVICE_APPROVED');
});

test('accepts R548 ACTIVE3_ALREADY and R549 step6 shapes when prior stages present', () => {
  const ph = planHash(plan);
  const evidence = adaptProductionEvidence({
    planHash: ph,
    evidence: {
      DEVICE_APPROVED: {
        stage: 'DEVICE_APPROVED', verified: true, evidenceId: 'd1', verifiedAt: '2026-11-22T00:00:00.000Z', planHash: ph, source: 'OPERATOR',
      },
      OWNER_ADDRESS_VERIFIED: {
        stage: 'OWNER_ADDRESS_VERIFIED', verified: true, evidenceId: 'o1', verifiedAt: '2026-11-22T00:00:00.000Z',
        planHash: ph, source: 'R537', address: plan.ownerAddress,
      },
    },
    r537: {
      planHash: ph, v3ExportSuccess: true, source: 'R537_PASSWORD_ONLY', evidenceId: 'v3', handoffId: 'handoff', verifiedAt: '2026-11-22T00:00:00.000Z', handoffVerified: true,
    },
    keyVault: { planHash: ph, evidenceId: 'vault', signEvidenceId: 'sign', status: 'READY', ownerSignVerified: true, readyAt: '2026-11-22T00:00:00.000Z', signedAt: '2026-11-22T00:00:00.000Z' },
    r548: { planHash: ph, evidenceId: 'readback', permissionId: 3, status: 'ACTIVE3_ALREADY', active3: true, reuse: true, verifiedAt: '2026-11-22T00:00:00.000Z' },
    r549: {
      planHash: ph, evidenceId: 'policy',
      policyApproved: true,
      PRODUCTION_E2E_SUCCESS: true,
      phase: 'R5.49_STEP_6', chainStatus: { status: 'SUCCESS' },
      receipt: { contractRet: 'SUCCESS', receiptResult: 'SUCCESS' },
      checks: { transferVerified: true, evidenceOnDisk: true },
      expected: { ownerHex41: plan.ownerAddress, toHex41: plan.ownerAddress, amount: '1' },
      transferEvents: [{ fromHex41: plan.ownerAddress, toHex41: plan.ownerAddress, amount: '1' }],
      txid: 'b'.repeat(64),
      contract: plan.usdtContract,
      amount: 1,
      verifiedAt: '2026-11-22T00:00:00.000Z',
    },
  });
  for (const stage of Object.keys(evidence)) {
    if (stage.startsWith('_')) continue;
    if (!evidence[stage].planHash) evidence[stage].planHash = ph;
  }
  // Fill PERMISSION from active3 reuse path for sequential evaluate — inject confirmed with reuse id
  evidence.PERMISSION_TX_CONFIRMED = {
    stage: 'PERMISSION_TX_CONFIRMED',
    verified: true,
    evidenceId: 'ACTIVE3_ALREADY',
    verifiedAt: '2026-11-22T00:00:00.000Z',
    planHash: ph,
    source: 'R548',
    txid: 'ACTIVE3_ALREADY',
  };
  const out = evaluate(plan, evidence);
  assert.equal(out.complete, true);
  assert.equal(out.production_e2e_success, false); // evaluator never sets global E2E
});

test('bundle cannot attach unbound or foreign-plan evidence to the current plan', () => {
  const evidence = { DEVICE_APPROVED: { stage: 'DEVICE_APPROVED', verified: true,
    evidenceId: 'approval', verifiedAt: '2026-11-22T00:00:00.000Z', source: 'DEVICE' } };
  assert.equal(evaluateBundle({ plan, evidence }).complete, false);
  assert.equal(evidence.DEVICE_APPROVED.planHash, undefined);
  const adapted = adaptProductionEvidence({ planHash: planHash(plan),
    keyVault: { planHash: 'foreign', status: 'READY', evidenceId: 'vault', readyAt: '2026-11-22T00:00:00.000Z' } });
  assert.equal(adapted.KEYVAULT_READY.planHash, 'foreign');
  assert.throws(() => verifyEvidence('KEYVAULT_READY', adapted.KEYVAULT_READY, plan), /INVALID_EVIDENCE/);
});

test('generic ok response cannot become an official V3 export', () => {
  const adapted = adaptProductionEvidence({ r537: { ok: true } });
  assert.equal(adapted.OFFICIAL_V3_EXPORTED, undefined);
});

test('USDT broadcast flag or SUCCESS string without step6 receipt and Transfer is insufficient', () => {
  const evidence = adaptProductionEvidence({ r549: { planHash: planHash(plan), PRODUCTION_E2E_SUCCESS: true,
    chainStatus: 'SUCCESS', txID: 'a'.repeat(64), contract: plan.usdtContract, amount: '1' } });
  assert.equal(evidence.USDT_TX_CONFIRMED, undefined);
});

test('adapter does not manufacture missing evidence identifiers or timestamps', () => {
  const adapted = adaptProductionEvidence({ keyVault: { planHash: planHash(plan), status: 'READY' } });
  assert.equal(adapted.KEYVAULT_READY.evidenceId, undefined);
  assert.equal(adapted.KEYVAULT_READY.verifiedAt, undefined);
});

test('official-looking source strings outside the exact allowlist are rejected', () => {
  assert.throws(() => verifyEvidence('OFFICIAL_V3_EXPORTED', {
    stage: 'OFFICIAL_V3_EXPORTED', verified: true, evidenceId: 'export', verifiedAt: '2026-11-22T00:00:00.000Z',
    planHash: planHash(plan), source: 'NOT_AN_OFFICIAL_EXPORT',
  }, plan), /OFFICIAL_EXPORT_REQUIRED/);
});

test('USDT proof requires exact positive integer base units, including above safe-number range', () => {
  const e = { stage: 'USDT_TX_CONFIRMED', verified: true, evidenceId: 'tx', verifiedAt: '2026-11-22T00:00:00.000Z',
    planHash: planHash(plan), txid: 'a'.repeat(64), contract: plan.usdtContract };
  for (const amount of [undefined, 'NaN', -1, 0, '0', '1.5', '101', Infinity, 9007199254740992]) {
    assert.throws(() => verifyEvidence('USDT_TX_CONFIRMED', { ...e, amount }, plan), /TRANSFER_PROOF_REQUIRED/);
  }
  const largePlan = { ...plan, maxAmount: '9007199254740992' };
  assert.throws(() => verifyEvidence('USDT_TX_CONFIRMED', { ...e, planHash: planHash(largePlan), amount: '9007199254740993' }, largePlan), /TRANSFER_PROOF_REQUIRED/);
  assert.equal(verifyEvidence('USDT_TX_CONFIRMED', { ...e, amount: '1' }, plan), true);
});

test('orchestration never auto-advances on nav await holder', () => {
  const next = planNext({ navigationStatus: NAV_AWAIT_HOLDER, holderConfirmed: false });
  assert.equal(next.autoAdvance, false);
  assert.equal(next.next, 'AWAIT_HOLDER');
  assert.equal(next.allowedApis.length, 0);
  assert.throws(
    () => assertNoAutoAdvance({ status: NAV_AWAIT_HOLDER, autoAdvance: true }),
    { code: 'AUTO_ADVANCE_FORBIDDEN' },
  );
  assert.throws(
    () => assertNoAutoAdvance({ status: NAV_AWAIT_HOLDER, production_e2e_success: true }),
    { code: 'NAV_CANNOT_SET_E2E' },
  );
});

test('provider UI taps stay AWAIT_HOLDER and cannot set E2E', () => {
  const next = planNext({ navigationStatus: PROVIDER_UI_TAPS_UNVERIFIED, holderConfirmed: false });
  assert.equal(next.autoAdvance, false);
  assert.equal(next.next, 'AWAIT_HOLDER');
  assert.match(next.message, /validateOwnerTransaction/);
  assert.throws(
    () => assertNoAutoAdvance({ status: PROVIDER_UI_TAPS_UNVERIFIED, autoAdvance: true }),
    { code: 'AUTO_ADVANCE_FORBIDDEN' },
  );
  assert.throws(
    () => assertNoAutoAdvance({ status: PROVIDER_UI_TAPS_UNVERIFIED, production_e2e_success: true }),
    { code: 'NAV_CANNOT_SET_E2E' },
  );
});

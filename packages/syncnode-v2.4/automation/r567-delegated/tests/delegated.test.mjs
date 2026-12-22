import test from 'node:test';
import assert from 'node:assert/strict';
import { canIndependentlySpend, HARD_LIMITS, OWNER_MIGRATION_REQUIRED, SPEND_LAYERS } from '../authority.mjs';
import { createDelegatedPlan, confirmDelegatedPlan, DelegatedPlanError } from '../plan.mjs';
import { assembleDelegatedPhases } from '../phases.mjs';
import { createDelegatedExecutionService } from '../service.mjs';

const OWNER = 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd';
const SIGNER = 'TR1AvmM1APDtN5TA4FegpbUp657QUVWVwi';
const RECIPIENT = 'TXYZopYRdj2D9XRtbG411XZZ3kM5VkAeBf';

function validInput(overrides = {}) {
  return {
    owner: OWNER,
    spender: SIGNER,
    recipient: RECIPIENT,
    approveAmountBaseUnits: '1000000',
    maxPerTransactionBaseUnits: '100',
    maxTotalBaseUnits: '500',
    maxExecutions: 3,
    expiresAt: Date.now() + 60_000,
    ...overrides,
  };
}

test('should keep spend layers distinct', () => {
  assert.equal(SPEND_LAYERS.Passkey.canSpendToken, false);
  assert.equal(SPEND_LAYERS.DeviceApproval.canSpendToken, false);
  assert.equal(SPEND_LAYERS.WalletConnect.canSpendToken, false);
  assert.equal(SPEND_LAYERS.Trc20Approve.canSpendToken, true);
  assert.equal(canIndependentlySpend({ trc20Approve: true, independentSigner: false }), false);
  assert.equal(canIndependentlySpend({ trc20Approve: true, independentSigner: true }), true);
  assert.equal(OWNER_MIGRATION_REQUIRED.exportV3Keystore, false);
  assert.equal(HARD_LIMITS.firstOnChainApproveWithoutHolder, false);
  assert.equal(HARD_LIMITS.PRODUCTION_E2E_SUCCESS, false);
});

test('should reject skipped holder confirmation and owner-migration flags', () => {
  assert.throws(() => createDelegatedPlan(validInput({ skipHolderConfirm: true })), (e) => e instanceof DelegatedPlanError && e.code === 'HOLDER_CONFIRM_REQUIRED');
  const svc = createDelegatedExecutionService({ signerAddress: SIGNER });
  assert.throws(
    () => svc.createPlan(validInput({ exportV3Keystore: true }), OWNER),
    (e) => e.code === 'DELEGATED_PATH_REJECTS_OWNER_MIGRATION',
  );
});

test('should require confirm + approve txid before dry-run execute', () => {
  const svc = createDelegatedExecutionService({ signerAddress: SIGNER });
  const plan = svc.createPlan(validInput(), OWNER);
  assert.equal(plan.holderConfirmed, false);
  assert.throws(() => svc.previewExecute(plan.id, { recipient: RECIPIENT, amountBaseUnits: '1' }, OWNER), /HOLDER_CONFIRM_REQUIRED|FIRST_APPROVE/);
  const confirmed = svc.confirmPlan(plan.id, OWNER);
  assert.equal(confirmed.holderConfirmed, true);
  assert.throws(() => svc.previewExecute(plan.id, { recipient: RECIPIENT, amountBaseUnits: '1' }, OWNER), /FIRST_APPROVE_REQUIRED/);
  const txid = 'ab'.repeat(32);
  svc.recordApprove(plan.id, { txid, allowanceBaseUnits: '1000000', sessionOwner: OWNER });
  const preview = svc.previewExecute(plan.id, { recipient: RECIPIENT, amountBaseUnits: '1' }, OWNER);
  assert.equal(preview.dryRun, true);
  assert.equal(preview.broadcast, false);
  assert.equal(preview.PRODUCTION_E2E_SUCCESS, false);
});

test('should block policy recipient mismatch', () => {
  const plan = confirmDelegatedPlan(createDelegatedPlan(validInput()), { owner: OWNER });
  const svc = createDelegatedExecutionService({ signerAddress: SIGNER });
  const row = svc.createPlan(validInput(), OWNER);
  svc.confirmPlan(row.id, OWNER);
  svc.recordApprove(row.id, { txid: 'cd'.repeat(32), allowanceBaseUnits: '1000000', sessionOwner: OWNER });
  assert.throws(
    () => svc.previewExecute(row.id, { recipient: SIGNER, amountBaseUnits: '1' }, OWNER),
    /RECIPIENT_NOT_ALLOWED/,
  );
  assert.ok(plan);
});

test('should treat DeviceApproval as non-blocking after wallet session', () => {
  const out = assembleDelegatedPhases({
    walletSession: true,
    sessionSync: true,
    walletConnectCapable: true,
  });
  assert.equal(out.phases.find((p) => p.id === 'P03').state, 'complete');
  assert.equal(out.currentPhase, 'P05');
  assert.equal(out.PRODUCTION_E2E_SUCCESS, false);
});

test('should advance phases without claiming production E2E', () => {
  const idle = assembleDelegatedPhases({});
  assert.equal(idle.currentPhase, 'P02');
  assert.equal(idle.PRODUCTION_E2E_SUCCESS, false);
  const ready = assembleDelegatedPhases({
    walletSession: true,
    deviceBound: true,
    walletConnectCapable: true,
    planConfirmed: true,
    allowanceVerified: true,
    signerReady: true,
    policyReady: true,
  });
  assert.equal(ready.currentPhase, 'P08');
  assert.equal(ready.phases.find((p) => p.id === 'P10').state, 'blocked');
});

test('delegated submission reserves the execution budget on an unknown broadcast result', async () => {
  const svc = createDelegatedExecutionService({ signerAddress: SIGNER });
  const plan = svc.createPlan(validInput({ maxExecutions: 1 }), OWNER);
  svc.confirmPlan(plan.id, OWNER);
  svc.recordApprove(plan.id, { txid: 'ab'.repeat(32), allowanceBaseUnits: '1000000', sessionOwner: OWNER });
  const transfer = { recipient: RECIPIENT, amountBaseUnits: '20' };
  const txid = 'cd'.repeat(32);
  const handlers = {
    prepare: async () => ({ txID: txid }),
    broadcast: async () => ({ result: null }),
  };
  assert.deepEqual(await svc.execute(plan.id, transfer, OWNER, handlers), { txid, broadcast: { result: null } });
  assert.equal(svc.getPlan(plan.id).spentBaseUnits, '20');
  await assert.rejects(svc.execute(plan.id, transfer, OWNER, handlers), { code: 'EXECUTION_LIMIT' });
});

test('synthetic grant evidence, disconnected phone and revoked allowance stay distinct', async () => {
  let allowance = '1000000';
  const svc = createDelegatedExecutionService({signerAddress:SIGNER, readAllowance:async () => allowance});
  const plan = svc.createPlan(validInput(), OWNER);
  assert.equal(svc.desktopGrantStatus(OWNER).stage, 'AWAITING_CONFIRMATION');
  svc.confirmPlan(plan.id, OWNER);
  assert.equal(svc.desktopGrantStatus(OWNER).stage, 'AWAITING_CHAIN_EVIDENCE');
  svc.recordApprove(plan.id, {txid:'bf'.repeat(32),allowanceBaseUnits:allowance,sessionOwner:OWNER});
  assert.equal(svc.desktopGrantStatus(OWNER).stage, 'EVIDENCE_RECORDED');
  assert.equal(svc.desktopGrantStatus(RECIPIENT).stage, 'NO_PLAN');
  // The isolated fixture retains an Owner context without a phone transport.
  const request = {recipient:RECIPIENT, amountBaseUnits:'1'};
  assert.equal(svc.previewExecute(plan.id, request, OWNER).broadcast, false);
  allowance = '0';
  await svc.refreshAllowance(plan.id, OWNER);
  assert.throws(() => svc.previewExecute(plan.id, request, OWNER));
  svc.stopPlan(plan.id, OWNER);
  assert.equal(svc.desktopGrantStatus(OWNER).stage, 'STOPPED');
  assert.throws(() => svc.previewExecute(plan.id, request, OWNER), /PLAN_STOPPED/);
});

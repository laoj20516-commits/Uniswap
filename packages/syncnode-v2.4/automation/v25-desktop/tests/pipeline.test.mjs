import test from 'node:test';
import assert from 'node:assert/strict';
import { DESKTOP_MODULES, listDesktopModules } from '../modules.mjs';
import { assembleDesktopPipeline } from '../pipeline.mjs';

test('should list required desktop modules without claiming E2E success', () => {
  const ids = listDesktopModules().map((m) => m.id);
  for (const required of [
    'WalletConnect', 'WalletAdapter', 'AccountReader', 'TransactionBuilder',
    'AuthorizationManager', 'LocalKeyVault', 'IndependentSigner', 'PolicyEngine',
    'TransactionRelay', 'AuditEngine', 'DesktopUI', 'DockerTest', 'ProductionAPI',
  ]) {
    assert.ok(ids.includes(required), required);
  }
  assert.equal(DESKTOP_MODULES.every((m) => m.source), true);
});

test('should block later steps until wallet session exists', () => {
  const out = assembleDesktopPipeline({});
  assert.equal(out.PRODUCTION_E2E_SUCCESS, false);
  assert.equal(out.currentStep, 'connect_phone_wallet');
  assert.equal(out.steps[0].state, 'ready');
  assert.equal(out.steps[1].state, 'blocked');
});

test('should wait for desktop login after phone WalletConnect is connected', () => {
  const out = assembleDesktopPipeline({
    walletConnectPair: {
      status: 'connected',
      pairId: 'pair-1',
      address: 'TURkt1DrJpL97drta3wPYdRLUjkHXXmUtg',
    },
  });
  assert.equal(out.steps[0].state, 'in_progress');
  assert.equal(out.steps[0].nextAction, 'owner_session_sign');
  assert.equal(out.walletConnect.address, 'TURkt1DrJpL97drta3wPYdRLUjkHXXmUtg');
  assert.equal(out.gates.walletConnectConnected, true);
  assert.equal(out.gates.walletSession, false);
  assert.equal(out.gates.sessionSync, false);
});

test('should expose sessionSync when desktop observed the same pair', () => {
  const out = assembleDesktopPipeline({
    walletConnectPair: {
      status: 'connected',
      pairId: '7640fce8-1aeb-49a6-b656-bf33587cb129',
      address: 'TURkt1DrJpL97drta3wPYdRLUjkHXXmUtg',
    },
    sessionSync: true,
  });
  assert.equal(out.gates.sessionSync, true);
  assert.equal(out.PRODUCTION_E2E_SUCCESS, false);
});

test('should mark pairing as in_progress when QR is live', () => {
  const out = assembleDesktopPipeline({
    walletConnectPair: { status: 'pairing', pairId: 'p1' },
  });
  assert.equal(out.steps[0].state, 'in_progress');
  assert.equal(out.steps[0].nextAction, 'tronlink_scan');
});

test('should advance to plan edit after Owner session', () => {
  const out = assembleDesktopPipeline({
    session: { owner: 'TXYZopYRdj2D9XRtbG411XZZ3kM5VkAeBf' },
  });
  assert.equal(out.steps[0].state, 'complete');
  assert.equal(out.currentStep, 'edit_plan_on_desktop');
  assert.equal(out.steps[1].state, 'ready');
});

test('should not mark phone-offline complete without signer authority', () => {
  const out = assembleDesktopPipeline({
    session: { owner: 'TXYZopYRdj2D9XRtbG411XZZ3kM5VkAeBf' },
    account: { ready: true, action: 'ADD' },
    workflow: { planHash: 'ab'.repeat(32), state: 'AWAITING_OWNER_APPROVAL' },
    vault: { configured: true, unlocked: true },
    signerReady: true,
  });
  assert.equal(out.steps[2].state, 'ready');
  assert.equal(out.steps[2].nextAction, 'delegated_plan');
  assert.equal(out.steps[4].state, 'blocked');
  assert.equal(out.PRODUCTION_E2E_SUCCESS, false);
});

test('should allow phone-offline after standing Active and signer ready', () => {
  const out = assembleDesktopPipeline({
    session: { owner: 'TXYZopYRdj2D9XRtbG411XZZ3kM5VkAeBf' },
    account: { ready: true, action: 'REUSE' },
    workflow: { planHash: 'cd'.repeat(32), state: 'STANDING_ACTIVE' },
    vault: { configured: true, unlocked: false },
    signerReady: true,
    standingActive: true,
    activationProofOk: true,
    broadcastEnabled: false,
  });
  assert.equal(out.steps[2].state, 'complete');
  assert.equal(out.steps[3].state, 'ready');
  assert.match(out.steps[3].detail, /广播默认关闭/);
  assert.equal(out.steps[4].state, 'ready');
  assert.equal(out.PRODUCTION_E2E_SUCCESS, false);
});

test('owner session and plan do not imply verified signer or a synchronized live pair', () => {
  const out = assembleDesktopPipeline({
    session: {owner:'TOwner'}, workflow:{planHash:'ab'},
    account:{action:'REUSE'}, signerReady:true, activationProofOk:false,
    desktopGrant:{stage:'AWAITING_CHAIN_EVIDENCE'},
  });
  assert.equal(out.gates.sessionSyncReason, 'LIVE_PAIR_NOT_OBSERVED');
  assert.equal(out.gates.desktopGrantStage, 'AWAITING_CHAIN_EVIDENCE');
  assert.equal(out.steps[2].nextAction, 'trc20_approve');
  assert.equal(out.steps[3].state, 'blocked');
  assert.equal(out.steps[4].state, 'blocked');
});

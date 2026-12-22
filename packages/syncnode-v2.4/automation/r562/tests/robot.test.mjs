import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createApprovalRobot } from '../robot.mjs';
import { R562_STATES } from '../states.mjs';
import { buildStatusPanel } from '../status-panel.mjs';

const A = 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd';
const S = 'TKvQtJNpvf7KbwH6nBqEbQ3i5foXvpKyLD';
const planHash = 'a'.repeat(64);

describe('r562 approval robot', () => {
  const robot = createApprovalRobot();

  it('should require Owner authorization when session missing after connect', () => {
    const out = robot.evaluate({
      walletConnected: true,
      address: A,
      network: 'Nile',
      chainId: '0xcd8690dc',
      sessionVerified: false,
      signerConfigured: true,
      signerAddress: S,
    });
    assert.equal(out.state, R562_STATES.WALLET_CONNECTED);
    assert.equal(out.PRODUCTION_E2E_SUCCESS, false);
    assert.equal(out.nextAction, 'COMPLETE_OWNER_SESSION');
  });

  it('should stop at OWNER_AUTHORIZATION_REQUIRED when r52 DeviceApproval missing', () => {
    const out = robot.evaluate({
      walletConnected: true,
      address: A,
      network: 'Nile',
      chainId: '0xcd8690dc',
      sessionVerified: true,
      r52Enabled: true,
      deviceApprovalVerified: false,
      signerConfigured: true,
      signerAddress: S,
      planHash,
      planValid: true,
    });
    assert.equal(out.state, R562_STATES.OWNER_AUTHORIZATION_REQUIRED);
    const gate = robot.gateAdvance(out, { dryRun: true });
    assert.equal(gate.allow, false);
    assert.equal(gate.code, 'OWNER_AUTHORIZATION_REQUIRED');
  });

  it('should not enable USDT without activation proof', () => {
    const out = robot.evaluate({
      walletConnected: true,
      address: A,
      network: 'Nile',
      chainId: '0xcd8690dc',
      sessionVerified: true,
      r52Enabled: false,
      signerConfigured: true,
      signerAddress: S,
      planHash,
      planValid: true,
      standingActive: true,
      activationProof: null,
    });
    assert.notEqual(out.state, R562_STATES.USDT_ENABLED);
    const gate = robot.gateAdvance(
      { ...out, state: R562_STATES.SIGNER_READY },
      { target: 'execute', dryRun: true, address: A, signerAddress: S, planHash },
    );
    assert.equal(gate.allow, false);
    assert.match(String(gate.code), /ACTIVATION|PROOF|REQUIRED|INVALID|MISMATCH/i);
  });

  it('should refuse broadcast when broadcastEnabled is false', () => {
    const out = robot.evaluate({
      walletConnected: true,
      address: A,
      network: 'Nile',
      chainId: '0xcd8690dc',
      sessionVerified: true,
      r52Enabled: false,
      signerConfigured: true,
      signerAddress: S,
      planHash,
      planValid: true,
      standingActive: true,
    });
    const gate = robot.gateAdvance(out, {
      target: 'activate',
      dryRun: false,
      broadcastEnabled: false,
    });
    assert.equal(gate.allow, false);
    assert.equal(gate.code, 'BROADCAST_DISABLED');
  });
});

describe('r562 status panel', () => {
  it('should not label VERIFIED without evidence', () => {
    const panel = buildStatusPanel({});
    assert.equal(panel.WalletConnect, 'OFF');
    assert.equal(panel.OwnerAuthorization, 'OFF');
    assert.equal(panel.ActivePermission, 'OFF');
    assert.equal(panel.Trc20Usdt, 'OFF');
    assert.equal(panel.PRODUCTION_E2E_SUCCESS, false);
  });

  it('should show VERIFIED only when evidence flags are true', () => {
    const panel = buildStatusPanel({
      walletConnected: true,
      ownerAuthorizationVerified: true,
      activePermissionVerified: true,
      usdtEnabled: true,
      phoneDependencyNone: true,
    });
    assert.equal(panel.WalletConnect, 'CONNECTED');
    assert.equal(panel.OwnerAuthorization, 'VERIFIED');
    assert.equal(panel.ActivePermission, 'VERIFIED');
    assert.equal(panel.Trc20Usdt, 'ENABLED');
    assert.equal(panel.PhoneDependency, 'NONE');
    assert.equal(panel.PRODUCTION_E2E_SUCCESS, false);
  });
});

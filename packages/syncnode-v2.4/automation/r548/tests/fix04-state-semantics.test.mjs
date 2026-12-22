/**
 * FIX04 — DEVICE_TRUST_STATUS enum vs formal DEVICE_TRUST_VERIFIED semantics.
 * Lab automation only. Never promotes formal gates.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  summarizeDeviceBindingStatus,
  formatVaultStatusZh,
  evaluateRelayPairingAuth,
  moreRestrictiveTrustStatus,
  DEVICE_TRUST_STATUS,
} from '../../../web/pwa/device-binding-ui.js';

const OWNER = 'TZGYYyLtqn29dxtGqpN2xxPQRkuDJjNFrg';

function handoffBase(overrides = {}) {
  return {
    ownerAddress: OWNER,
    ACCOUNT_BINDING_STATUS: 'BOUND',
    DEVICE_TRUST_STATUS: 'TRUST_VERIFIED',
    DEVICE_TRUST_VERIFIED: false,
    boundDeviceCount: 2,
    pairedDeviceCount: 14,
    DEPOSIT_DEVICE_READY: true,
    depositReady: false,
    vaultConfigured: false,
    vaultIntegrityVerified: false,
    vaultOwnerMatchesSession: false,
    deviceTrust: {
      DEVICE_TRUST_STATUS: 'TRUST_VERIFIED',
      hasHolderApprovalEvidence: true,
      trustVersion: 'r559-device-trust',
    },
    trustVersion: 'r559-device-trust',
    classification: { validBoundCount: 2, orphanBoundCount: 0 },
    ...overrides,
  };
}

test('F04-01 BOUND ≠ formal DEVICE_TRUST_VERIFIED', () => {
  const s = summarizeDeviceBindingStatus(handoffBase(), { address: OWNER });
  assert.equal(s.ACCOUNT_BINDING_STATUS, 'BOUND');
  assert.equal(s.boundDeviceCount, 2);
  assert.equal(s.DEVICE_TRUST_VERIFIED, false);
});

test('F04-02 PAIRED / pairedOnRelay ≠ account authorization alone', () => {
  const auth = evaluateRelayPairingAuth({
    row: {
      pairedOnRelay: true,
      hasPublicKey: true,
      boundToThisOwner: false,
      hasAnyOwnerBinding: false,
    },
  });
  assert.equal(auth.ok, true);
  const s = summarizeDeviceBindingStatus(handoffBase({
    boundDeviceCount: 0,
    ACCOUNT_BINDING_STATUS: 'DEVICE_BINDING_REQUIRED',
    DEVICE_TRUST_STATUS: 'PAIRED',
  }), { address: OWNER });
  assert.equal(s.layers?.tradeAuthorization, false);
  assert.equal(s.DEVICE_TRUST_VERIFIED, false);
  assert.ok(auth.ok === true && s.boundDeviceCount === 0);
});

test('F04-03 public key recorded ≠ valid pairing credential', () => {
  const r = evaluateRelayPairingAuth({ row: { hasPublicKey: true, pairedOnRelay: false } });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'PUBLIC_KEY_NOT_PAIRING_CREDENTIAL');
});

test('F04-04 TRUST_VERIFIED summary must not imply formal acceptance', () => {
  const s = summarizeDeviceBindingStatus(handoffBase({
    DEVICE_TRUST_STATUS: 'TRUST_VERIFIED',
  }), { address: OWNER });
  assert.equal(s.DEVICE_TRUST_STATUS, 'TRUST_VERIFIED');
  assert.equal(s.DEVICE_TRUST_VERIFIED, false);
  assert.equal(s.PRODUCTION_E2E_SUCCESS, false);
});

test('F04-05 formal verified flag stays false until independent acceptance', () => {
  const s = summarizeDeviceBindingStatus(handoffBase({
    DEVICE_TRUST_VERIFIED: true, // hostile handoff claim — UI must still force false
  }), { address: OWNER });
  assert.equal(s.DEVICE_TRUST_VERIFIED, false);
});

test('F04-06 DEPOSIT_DEVICE_READY ≠ depositReady / vault deposit complete', () => {
  const s = summarizeDeviceBindingStatus(handoffBase({
    DEPOSIT_DEVICE_READY: true,
    depositReady: false,
  }), { address: OWNER });
  assert.equal(s.DEPOSIT_DEVICE_READY, true);
  assert.equal(s.depositReady, false);
  assert.equal(s.depositReadyClaim, false);
});

test('F04-07 KeyVault not-configured ≠ integrity failure wording', () => {
  const zh = formatVaultStatusZh({
    vaultConfigured: false,
    vaultOwnerMatchesSession: false,
    vaultIntegrityVerified: false,
    depositReady: false,
    readyForDeviceApproval: false,
    r52Enabled: true,
  });
  assert.match(zh.vaultLine, /未配置/);
  assert.match(zh.vaultLine, /尚无本账户金库|未配置 ≠ 错户金库|尚未验证/);
  assert.equal(zh.vaultOk, false);
  const zhIntegrity = formatVaultStatusZh({
    vaultConfigured: true,
    vaultOwnerMatchesSession: true,
    vaultIntegrityVerified: false,
    depositReady: false,
    readyForDeviceApproval: false,
  });
  assert.match(zhIntegrity.vaultLine, /已配置/);
  assert.match(zhIntegrity.vaultLine, /尚未验证/);
});

test('F04-08 DeviceApproval ready / issued / approved are distinct', () => {
  const notReady = summarizeDeviceBindingStatus(handoffBase(), {
    address: OWNER,
    readyForDeviceApproval: false,
  });
  const ready = summarizeDeviceBindingStatus(handoffBase({
    vaultConfigured: true,
    vaultIntegrityVerified: true,
    depositReady: true,
    DEPOSIT_DEVICE_READY: true,
  }), {
    address: OWNER,
    readyForDeviceApproval: true,
  });
  assert.equal(notReady.readyForDeviceApproval, false);
  assert.equal(ready.readyForDeviceApproval, true);
  assert.equal(ready.DEVICE_TRUST_VERIFIED, false);
  assert.equal(ready.layers?.tradeAuthorization, false);
  // Issued / approved are not implied by ready alone.
  assert.equal(ready.PRODUCTION_E2E_SUCCESS, false);
});

test('F04-09 Owner session / wallet connect ≠ trade authorization', () => {
  const s = summarizeDeviceBindingStatus(handoffBase(), { address: OWNER });
  assert.equal(s.layers?.walletConnected, true);
  assert.equal(s.layers?.tradeAuthorization, false);
});

test('F04-10 illegal status combinations fail-closed (INCONSISTENT / REVOKED dominate)', () => {
  assert.equal(
    moreRestrictiveTrustStatus(DEVICE_TRUST_STATUS.TRUST_VERIFIED, DEVICE_TRUST_STATUS.INCONSISTENT),
    DEVICE_TRUST_STATUS.INCONSISTENT,
  );
  assert.equal(
    moreRestrictiveTrustStatus(DEVICE_TRUST_STATUS.BOUND, DEVICE_TRUST_STATUS.REVOKED),
    DEVICE_TRUST_STATUS.REVOKED,
  );
  const s = summarizeDeviceBindingStatus(handoffBase({
    DEVICE_TRUST_STATUS: 'INCONSISTENT',
    deviceTrust: {
      DEVICE_TRUST_STATUS: 'INCONSISTENT',
      hasHolderApprovalEvidence: true,
      trustVersion: 'r559-device-trust',
    },
  }), { address: OWNER, readyForDeviceApproval: true });
  assert.equal(s.DEVICE_TRUST_STATUS, DEVICE_TRUST_STATUS.INCONSISTENT);
  assert.equal(s.readyForDeviceApproval, false);
  assert.equal(s.DEVICE_TRUST_VERIFIED, false);
});

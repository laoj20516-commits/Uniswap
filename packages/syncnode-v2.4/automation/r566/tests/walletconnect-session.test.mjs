import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  assertNileWalletConnectSession,
  isWalletConnectUri,
  normalizeNileChainId,
  resolveWalletConnectPublicConfig,
  NILE_CHAIN_ID_HEX,
  WALLETCONNECT_PROVIDER,
  WalletConnectSessionError,
} from '../walletconnect-session.mjs';

/** Nile test vector with valid Base58Check (aligned with r565 fixtures). */
const NILE_OWNER = 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd';

describe('r566 walletconnect-session', () => {
  it('should normalize Nile chain id variants', () => {
    assert.equal(normalizeNileChainId('Nile'), NILE_CHAIN_ID_HEX);
    assert.equal(normalizeNileChainId('0xcd8690dc'), NILE_CHAIN_ID_HEX);
    assert.equal(normalizeNileChainId(3448148188), NILE_CHAIN_ID_HEX);
    assert.equal(normalizeNileChainId('tron:0xcd8690dc'), NILE_CHAIN_ID_HEX);
    assert.equal(normalizeNileChainId('0x2b6653dc'), null);
    assert.equal(normalizeNileChainId('Mainnet'), null);
  });

  it('should accept WalletConnect v2 URI shape and reject junk', () => {
    assert.equal(
      isWalletConnectUri('wc:a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4@2?relay-protocol=irn&symKey=abcd'),
      true,
    );
    assert.equal(isWalletConnectUri('https://example.com'), false);
    assert.equal(isWalletConnectUri('wc:nocolon'), false);
    assert.equal(isWalletConnectUri(''), false);
  });

  it('should assert Nile session for a valid Base58Check address', () => {
    const session = assertNileWalletConnectSession({
      address: NILE_OWNER,
      chainId: '0xcd8690dc',
      network: 'Nile',
    });
    assert.equal(session.address, NILE_OWNER);
    assert.equal(session.chainId, NILE_CHAIN_ID_HEX);
    assert.equal(session.provider, WALLETCONNECT_PROVIDER);
    assert.equal(session.ownershipVerified, false);
    assert.equal(session.PRODUCTION_E2E_SUCCESS, false);
  });

  it('should reject non-Nile network and bad addresses', () => {
    assert.throws(
      () => assertNileWalletConnectSession({ address: NILE_OWNER, network: 'Mainnet' }),
      (e) => e instanceof WalletConnectSessionError && e.code === 'WC_NETWORK_NOT_NILE',
    );
    assert.throws(
      () => assertNileWalletConnectSession({ address: 'not-an-address', chainId: NILE_CHAIN_ID_HEX }),
      (e) => e instanceof WalletConnectSessionError && e.code === 'WC_ADDRESS_INVALID',
    );
    assert.throws(
      () => assertNileWalletConnectSession({ address: NILE_OWNER, chainId: '0x2b6653dc' }),
      (e) => e instanceof WalletConnectSessionError && e.code === 'WC_CHAIN_NOT_NILE',
    );
  });

  it('should use monorepo default projectId when env is empty', () => {
    const ok = resolveWalletConnectPublicConfig({ env: {}, origin: 'https://localhost:8785' });
    assert.equal(ok.enabled, true);
    assert.equal(ok.projectId, '398a2bac5ff40183817ea231d03b79ca');
    assert.equal(ok.network, 'Nile');
    assert.equal(ok.chainId, NILE_CHAIN_ID_HEX);
  });

  it('should prefer SyncNode env then fall back to WALLETCONNECT_PROJECT_ID', () => {
    assert.equal(
      resolveWalletConnectPublicConfig({
        env: { SYNCNODE_WALLETCONNECT_PROJECT_ID: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' },
        allowMonorepoDefault: false,
      }).projectId,
      'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    );
    assert.equal(
      resolveWalletConnectPublicConfig({
        env: { WALLETCONNECT_PROJECT_ID: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' },
        allowMonorepoDefault: false,
      }).projectId,
      'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
    );
    assert.equal(
      resolveWalletConnectPublicConfig({
        env: { SYNCNODE_WALLETCONNECT_PROJECT_ID: 'short' },
        allowMonorepoDefault: false,
      }).enabled,
      false,
    );
  });
});

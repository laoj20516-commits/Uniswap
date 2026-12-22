/**
 * V2.4 Relay + V2.5 Workflow shared wallet/business session.
 * Phone WC connect and Windows /workflow/ must read the same snapshot.
 */
import { randomUUID } from 'node:crypto';
import { isBase58CheckAddress } from '../r565/gate.mjs';
import { NILE_CHAIN_ID } from './authority.mjs';

export class UnifiedSessionError extends Error {
  constructor(code, message = code) {
    super(message);
    this.code = code;
  }
}

const PAIR_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DEVICE_RE = /^[0-9a-f]{64}$/i;
const PLAN_HASH_RE = /^[0-9a-f]{64}$/i;

function requireAddress(address) {
  if (!isBase58CheckAddress(address)) throw new UnifiedSessionError('WALLET_ADDRESS_INVALID');
  return address;
}

export function createUnifiedAuthHub({ now = Date.now, chainId = NILE_CHAIN_ID } = {}) {
  const ttlMs = 30 * 60 * 1000;
  let row = blank();

  function blank() {
    return {
      sessionId: randomUUID(),
      deviceId: null,
      walletAddress: null,
      chainId,
      planHash: null,
      approvalStatus: 'NONE',
      expiresAt: now() + ttlMs,
      connectionStatus: 'DISCONNECTED',
      pairId: null,
      desktopObservedPairId: null,
      v25Owner: null,
      passkeyDeclared: false,
      passkeyVerified: false,
      passkeyPlanHash: null,
      source: null,
    };
  }

  function publicSnapshot() {
    if (row.expiresAt <= now()) row = blank();
    const wcOn = row.connectionStatus === 'CONNECTED' && Boolean(row.walletAddress);
    const desktopSeesPair = Boolean(row.pairId && row.desktopObservedPairId === row.pairId);
    const ownerMatch = Boolean(row.v25Owner && row.walletAddress && row.v25Owner === row.walletAddress);
    const v24Relay = wcOn || row.deviceId ? 'CONNECTED' : (row.connectionStatus === 'PAIRING' ? 'PAIRING' : 'IDLE');
    const v25Workflow = ownerMatch ? 'CONNECTED' : (wcOn ? 'WAITING_OWNER_SESSION' : (row.v25Owner ? 'OWNER_SESSION' : 'IDLE'));
    const sessionSync = wcOn && (ownerMatch || (!row.v25Owner && desktopSeesPair));
    return {
      sessionId: row.sessionId,
      deviceId: row.deviceId,
      walletAddress: row.walletAddress,
      v25Owner: row.v25Owner,
      chainId: row.chainId,
      planHash: row.planHash,
      approvalStatus: row.approvalStatus,
      expiresAt: row.expiresAt,
      connectionStatus: row.connectionStatus,
      pairId: row.pairId,
      v24Relay,
      v25Workflow,
      sessionSync,
      passkeyDeclared: row.passkeyDeclared,
      passkeyVerified: row.passkeyVerified,
      passkeyPlanHash: row.passkeyPlanHash,
      source: row.source,
      PRODUCTION_E2E_SUCCESS: false,
    };
  }

  function applyWalletConnect({ pairId, address, status, source = 'pwa' } = {}) {
    if (pairId != null && pairId !== '' && !PAIR_RE.test(pairId)) {
      throw new UnifiedSessionError('PAIR_ID_INVALID');
    }
    if (status === 'disconnected') return disconnectPair(pairId, source);
    if (status === 'pairing') {
      if (row.connectionStatus === 'CONNECTED' && row.walletAddress) {
        row.source = source;
        return publicSnapshot();
      }
      row.connectionStatus = 'PAIRING';
      row.pairId = pairId || row.pairId;
      row.source = source;
      row.expiresAt = now() + ttlMs;
      return publicSnapshot();
    }
    if (status !== 'connected') throw new UnifiedSessionError('CONNECTION_STATUS_INVALID');
    row.walletAddress = requireAddress(address);
    row.pairId = pairId || row.pairId;
    row.connectionStatus = 'CONNECTED';
    row.chainId = NILE_CHAIN_ID;
    row.source = source;
    row.expiresAt = now() + ttlMs;
    return publicSnapshot();
  }

  function disconnectPair(pairId, source = 'server-pair') {
    if (pairId && pairId !== row.pairId) return publicSnapshot();
    row.connectionStatus = 'DISCONNECTED';
    row.walletAddress = null;
    row.pairId = null;
    row.desktopObservedPairId = null;
    row.source = source;
    return publicSnapshot();
  }


  function observeDesktop({ pairId = null, owner = null } = {}) {
    if (pairId && PAIR_RE.test(pairId)) row.desktopObservedPairId = pairId;
    if (typeof owner === 'string' && isBase58CheckAddress(owner)) row.v25Owner = owner;
    return publicSnapshot();
  }

  function applyDevice(deviceId) {
    if (!DEVICE_RE.test(deviceId)) throw new UnifiedSessionError('DEVICE_ID_INVALID');
    row.deviceId = deviceId;
    row.expiresAt = now() + ttlMs;
    return publicSnapshot();
  }

  function applyPlan({ planHash, approvalStatus = 'PENDING' } = {}) {
    if (planHash != null && planHash !== '' && !PLAN_HASH_RE.test(planHash)) {
      throw new UnifiedSessionError('PLAN_HASH_INVALID');
    }
    row.planHash = planHash || row.planHash;
    row.approvalStatus = approvalStatus;
    return publicSnapshot();
  }

  function declarePasskey({ planHash, credentialId, verified = false } = {}) {
    if (planHash && !PLAN_HASH_RE.test(planHash)) throw new UnifiedSessionError('PLAN_HASH_INVALID');
    if (typeof credentialId !== 'string' || credentialId.length < 8 || credentialId.length > 512) {
      throw new UnifiedSessionError('CREDENTIAL_ID_INVALID');
    }
    row.passkeyDeclared = true;
    row.passkeyVerified = verified === true;
    row.passkeyPlanHash = planHash || row.planHash;
    return publicSnapshot();
  }

  return {
    snapshot: publicSnapshot,
    applyWalletConnect,
    observeDesktop,
    disconnectPair,
    applyDevice,
    applyPlan,
    declarePasskey,
    reset: () => { row = blank(); return publicSnapshot(); },
  };
}

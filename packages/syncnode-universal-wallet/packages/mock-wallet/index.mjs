/**
 * M11. Lab wallet with no keys. Connect requires an explicit lab consent flag.
 */

import { sessionStatus } from '../session-status/index.mjs';

export function createMockWallet({ address = 'TLAB1111111111111111111111111111111', behavior = 'approve' } = {}) {
  let session = { connected: false, address: null, expiresAt: 0, holderApprovedConnect: false, qrShown: false };
  return {
    labOnly: true,
    showQr() {
      session = { ...session, qrShown: true, connected: false };
      return sessionStatus(session);
    },
    async connect({ consent } = {}) {
      if (consent !== true) {
        const error = new Error('HOLDER_APPROVAL_REQUIRED');
        error.code = 'HOLDER_APPROVAL_REQUIRED';
        throw error;
      }
      if (behavior === 'reject') {
        const error = new Error('USER_REJECTED');
        error.code = 'USER_REJECTED';
        throw error;
      }
      if (behavior === 'timeout') {
        const error = new Error('TIMEOUT');
        error.code = 'TIMEOUT';
        throw error;
      }
      session = {
        connected: true,
        address,
        expiresAt: Date.now() + 60_000,
        holderApprovedConnect: true,
        qrShown: session.qrShown,
      };
      return sessionStatus(session);
    },
    disconnect() {
      session = { connected: false, address: null, expiresAt: 0, holderApprovedConnect: false, qrShown: false };
      return sessionStatus(session);
    },
    status(now = Date.now()) {
      return sessionStatus(session, now);
    },
    signTransaction() {
      throw Object.assign(new Error('MOCK_ONLY'), { code: 'MOCK_ONLY' });
    },
  };
}

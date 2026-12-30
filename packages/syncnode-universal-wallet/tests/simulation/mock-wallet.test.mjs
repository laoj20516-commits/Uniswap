import test from 'node:test';
import assert from 'node:assert/strict';
import { createMockWallet } from '../../packages/mock-wallet/index.mjs';
import { createMockProvider, announceMockProvider } from '../../packages/mock-provider/index.mjs';
import { buildAuditReport } from '../../apps/web/audit-report.mjs';

test('mock wallet refuses connect without holder consent and never signs', async () => {
  const wallet = createMockWallet();
  wallet.showQr();
  assert.equal(wallet.status().connected, false);
  await assert.rejects(() => wallet.connect({ consent: false }), (error) => error.code === 'HOLDER_APPROVAL_REQUIRED');
  const connected = await wallet.connect({ consent: true });
  assert.equal(connected.connected, true);
  assert.equal(connected.transactionAuthorized, false);
  assert.throws(() => wallet.signTransaction(), (error) => error.code === 'MOCK_ONLY');
});

test('mock wallet can reject or time out without creating a session', async () => {
  await assert.rejects(() => createMockWallet({ behavior: 'reject' }).connect({ consent: true }), (error) => error.code === 'USER_REJECTED');
  await assert.rejects(() => createMockWallet({ behavior: 'timeout' }).connect({ consent: true }), (error) => error.code === 'TIMEOUT');
});

test('mock provider announces TIP-6963 and lab report cannot claim production success', async () => {
  const listeners = new Map();
  const win = {
    addEventListener(type, fn) { listeners.set(type, fn); },
    removeEventListener(type) { listeners.delete(type); },
    dispatchEvent(event) { listeners.get(event.type)?.(event); return true; },
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init.detail; } },
  };
  const seen = [];
  win.addEventListener('TIP6963:announceProvider', (event) => seen.push(event.detail.info.rdns));
  const stop = announceMockProvider(win, createMockProvider());
  win.dispatchEvent({ type: 'TIP6963:requestProvider' });
  stop();
  assert.deepEqual(seen, ['lab.syncnode.mock', 'lab.syncnode.mock']);
  const report = buildAuditReport({ lab: { passed: true } });
  assert.equal(report.PRODUCTION_E2E_SUCCESS, false);
  assert.equal(report.acceptance.independentLab, 'LAB_PASS');
  assert.equal(report.acceptance.iphoneSafari, 'PENDING');
  assert.equal(report.claims.readsPrivateKeys, false);
});

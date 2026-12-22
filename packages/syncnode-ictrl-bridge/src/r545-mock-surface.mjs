/**
 * Optional HTTP surface for R5.45 ictrl-http-controller against this Bridge in MOCK mode.
 * Labeled MOCK_ONLY — not a real iCTRL Runner / not real iPhone control.
 */
export function createR545MockSurface({
  deviceId = process.env.SYNCNODE_ICTRL_MOCK_DEVICE_ID || 'iphone-test',
  adapter = null,
} = {}) {
  const calls = [];
  return {
    mode: 'MOCK_ONLY',
    deviceId,
    calls,
    health() {
      return { ok: true, ready: true, mode: 'MOCK_ONLY', version: 'syncnode-ictrl-bridge-mock-0.1.0' };
    },
    session() {
      return {
        ok: true,
        deviceId,
        udid: deviceId,
        paired: true,
        verified: true,
        sessionId: 'mock-session',
        mode: 'MOCK_ONLY',
        note: 'Mock session — not REAL_DEVICE_VERIFIED',
      };
    },
    async activateApp({ bundleId }) {
      calls.push({ op: 'activateApp', bundleId });
      if (adapter?.navigate) {
        await adapter.navigate({ deviceId, step: 'OPEN_TRONLINK', taskId: 'r545', planHash: 'mock' });
      }
      return { ok: true, mode: 'MOCK_ONLY' };
    },
    async snapshot() {
      calls.push({ op: 'snapshot' });
      // Include common selector tokens so R5.44 find can match in mock.
      return {
        source: '<mock XCUI name="me" name="manage" name="backup" bundle="com.tronlink.hdwallet"/>',
        at: Date.now(),
        mode: 'MOCK_ONLY',
      };
    },
    async find({ selector }) {
      calls.push({ op: 'find', selector });
      if (!selector) return { ok: false, match: null };
      return { ok: true, match: { selector, id: `mock:${selector}`, via: 'MOCK_ONLY' } };
    },
    async tap({ match }) {
      calls.push({ op: 'tap', match });
      if (adapter?.navigate) {
        await adapter.navigate({
          deviceId,
          step: 'KEYSTORE_ENTRY',
          taskId: 'r545',
          planHash: 'mock',
        });
      }
      return { ok: true, mode: 'MOCK_ONLY' };
    },
  };
}

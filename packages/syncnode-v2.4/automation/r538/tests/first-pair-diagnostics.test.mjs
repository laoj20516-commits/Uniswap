import test from 'node:test';
import assert from 'node:assert/strict';
import { firstPairDiagnostics } from '../first-pair-diagnostics.mjs';
test('no connected phone reports blocker rather than inferred pairing', () => {
  const report = firstPairDiagnostics({ tool: { pairHostSupported: true }, overlay: { BackendState: 'Running', Peer: {} } });
  assert.deepEqual(report.blockers, ['NO_ONLINE_IPHONE_IN_OVERLAY']);
  assert.equal(report.firstCrossNetworkPairingVerified, false);
});
test('overlay and existing records never establish first-pair or physical-network proof', () => {
  const report = firstPairDiagnostics({ tool: { pairHostSupported: true }, records: 3,
    overlay: { BackendState: 'Running', Peer: { phone: { OS: 'iOS', Online: true, TailscaleIPs: ['100.64.1.2'], PrivateKey: 'secret' } } } });
  assert.equal(report.hostPrerequisitesReady, true);
  assert.equal(report.screenControlReady, false);
  assert.ok(Object.values(report.gates).every(v => v === 'UNVERIFIED'));
  assert.equal(JSON.stringify(report).includes('secret'), false);
});
test('offline peers and missing tools do not pass capability checks', () => {
  const report = firstPairDiagnostics({ overlay: { BackendState: 'Stopped', Peer: { phone: { OS: 'ios', Online: false } } } });
  assert.equal(report.overlay.onlinePhoneCount, 0);
  assert.equal(report.blockers.length, 3);
  assert.equal(report.broadcastAttempted, false);
});

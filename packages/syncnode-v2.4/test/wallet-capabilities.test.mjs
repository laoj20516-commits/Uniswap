/**
 * Offline wallet capability audit for V2.5 browser-wallet baseline checks.
 * Live account connect / Nile verification remain on the browser wallet entrypoints.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  loadPinnedCapabilityEvidence,
  PINNED_PROBE,
  UnifiedWalletAdapter,
} from '../../sync-node-nile-orchestrator/src/wallet/index.mjs';

test('should audit shared TronLink 4.11.2 Nile capabilities without upgrading signature verification', async () => {
  const pinned = await loadPinnedCapabilityEvidence();
  assert.equal(pinned.entryKey, PINNED_PROBE.registryKey);
  assert.equal(pinned.summary.historicalOnly, true);
  assert.equal(pinned.realSignatureVerified, false);
  assert.equal(pinned.registry.status(pinned.entryKey, 'tronWeb.trx.sign'), 'detected');
  assert.equal(pinned.registry.status(pinned.entryKey, 'adapter.signTransaction'), 'absent-layer');

  const counts = {};
  for (const { status } of Object.values(pinned.entry.capabilities)) {
    counts[status] = (counts[status] ?? 0) + 1;
  }
  assert.deepEqual(counts, { detected: 22, declared: 9, verified: 4, 'absent-layer': 14 });

  const adapter = new UnifiedWalletAdapter({
    registry: pinned.registry,
    entryKey: pinned.entryKey,
    realSignatureVerified: pinned.realSignatureVerified,
  });
  assert.equal(adapter.realSignatureVerified, false);
  assert.equal(adapter.capabilityStatus('tronWeb.trx.sign'), 'detected');
});

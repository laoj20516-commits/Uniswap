/**
 * Offline capability audit for SyncNode TRON signing/execution dependency review.
 * Live txs continue to use existing confirmation and signature validation.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import {
  loadPinnedCapabilityEvidence,
  parseCapabilityEvidence,
  PINNED_PROBE,
  UnifiedWalletAdapter,
} from '../../sync-node-nile-orchestrator/src/wallet/index.mjs';

const evidenceUrl = new URL(
  '../../sync-node-nile-orchestrator/evidence/TronLink-4.11.2-nile.capabilities.json',
  import.meta.url,
);

test('should load Orchestrator capability registry for signing-dependency review', async () => {
  const pinned = await loadPinnedCapabilityEvidence({ evidenceUrl });
  assert.equal(pinned.entryKey, PINNED_PROBE.registryKey);
  assert.equal(pinned.summary.historicalOnly, true);
  assert.equal(pinned.realSignatureVerified, false);
  assert.equal(pinned.summary.signTransaction, 'detected');
  assert.equal(pinned.summary.adapterSignTransaction, 'absent-layer');
});

test('should keep UnifiedWalletAdapter fail-closed on unverified real signatures', async () => {
  const pinned = await loadPinnedCapabilityEvidence({ evidenceUrl });
  const adapter = new UnifiedWalletAdapter({
    registry: pinned.registry,
    entryKey: pinned.entryKey,
    realSignatureVerified: false,
  });
  assert.equal(adapter.supports('tronWeb.trx.sign'), true);
  assert.throws(
    () => adapter.routeTransactionSigner(),
    /REAL_SIGNATURE_UNVERIFIED/,
  );
});

test('should reject elevating historical sign status or realSignatureVerified', async () => {
  const doc = JSON.parse(await readFile(evidenceUrl, 'utf8'));
  const upgraded = structuredClone(doc);
  upgraded.registry.entries[0].capabilities['tronWeb.trx.sign'].status = 'verified';
  assert.throws(() => parseCapabilityEvidence(upgraded));

  const flagged = structuredClone(doc);
  flagged.realSignatureVerified = true;
  assert.throws(() => parseCapabilityEvidence(flagged));
});

/**
 * Offline TronLink capability audit via shared Nile Orchestrator evidence (schema 1).
 * Does not replace live wallet connect / sign / broadcast checks in this lab.
 */
import { it, expect } from 'vitest';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const orchRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../sync-node-nile-orchestrator');
const evidencePath = path.join(orchRoot, 'evidence', 'TronLink-4.11.2-nile.capabilities.json');
const { loadPinnedCapabilityEvidence, parseCapabilityEvidence, PINNED_PROBE, UnifiedWalletAdapter } =
  await import(pathToFileURL(path.join(orchRoot, 'src', 'wallet', 'index.mjs')).href);

async function loadSource() {
  return JSON.parse(await readFile(evidencePath, 'utf8'));
}

it('should load shared Orchestrator pinned evidence for Security Lab baseline audit', async () => {
  const pinned = await loadPinnedCapabilityEvidence();
  expect(pinned.entryKey).toBe(PINNED_PROBE.registryKey);
  expect(pinned.summary.historicalOnly).toBe(true);
  expect(pinned.realSignatureVerified).toBe(false);
});

it('should report the frozen historical capability counts', async () => {
  const pinned = await loadPinnedCapabilityEvidence();
  const counts: Record<string, number> = {};
  for (const row of Object.values(pinned.entry.capabilities) as Array<{ status: string }>) {
    counts[row.status] = (counts[row.status] ?? 0) + 1;
  }
  expect(counts).toEqual({ detected: 22, declared: 9, verified: 4, 'absent-layer': 14 });
});

it('should require TIP-6963 discovery source on the pinned entry', async () => {
  const pinned = await loadPinnedCapabilityEvidence();
  expect(pinned.entry.source).toBe('tip6963');
});

it('should pin Nile genesis and chain id from historical probe', async () => {
  const pinned = await loadPinnedCapabilityEvidence();
  expect(pinned.network.network).toBe('nile');
  expect(pinned.network.source).toBe('genesis');
  expect(typeof pinned.network.genesis).toBe('string');
  expect(pinned.network.genesis).toHaveLength(64);
});

it('should keep tronWeb.trx.sign as detected and adapter.signTransaction as absent-layer', async () => {
  const pinned = await loadPinnedCapabilityEvidence();
  expect(pinned.registry.status(pinned.entryKey, 'tronWeb.trx.sign')).toBe('detected');
  expect(pinned.registry.status(pinned.entryKey, 'adapter.signTransaction')).toBe('absent-layer');
});

it('should expose UnifiedWalletAdapter statuses without claiming real signature verification', async () => {
  const pinned = await loadPinnedCapabilityEvidence();
  const adapter = new UnifiedWalletAdapter({
    registry: pinned.registry,
    entryKey: pinned.entryKey,
    realSignatureVerified: pinned.realSignatureVerified,
  });
  expect(adapter.realSignatureVerified).toBe(false);
  expect(adapter.capabilityStatus('tronWeb.trx.sign')).toBe('detected');
});

it('should reject upgrading historical tronWeb.trx.sign to verified', async () => {
  const doc = await loadSource();
  doc.registry.entries[0].capabilities['tronWeb.trx.sign'].status = 'verified';
  expect(() => parseCapabilityEvidence(doc)).toThrow();
});

it('should reject realSignatureVerified true on historical evidence', async () => {
  const doc = await loadSource();
  doc.realSignatureVerified = true;
  expect(() => parseCapabilityEvidence(doc)).toThrow();
});

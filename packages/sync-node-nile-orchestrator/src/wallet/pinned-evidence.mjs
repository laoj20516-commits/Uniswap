import { CapabilityRegistry } from './registry.mjs';
import { NILE_GENESIS, CHAIN_IDS } from '../constants.mjs';

/** Pinned historical probe — not a fresh verification. */
export const PINNED_PROBE = Object.freeze({
  id: 'tronlink-4.11.2-nile-readonly-2026-11-03',
  observedAt: '2026-11-03T05:17:00+08:00',
  kind: 'read-only',
  extensionVersion: '4.11.2',
  tronWebVersion: '6.5.1',
  network: 'nile',
  registryKey: 'TronLink@4.11.2+tronweb.6.5.1/nile',
  ownerBase58: 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd',
  evidenceRelPath: 'evidence/TronLink-4.11.2-nile.capabilities.json',
});

export const PINNED_VERIFIED_IDS = Object.freeze([
  'rpc.eth_requestAccounts',
  'event.provider.accountsChanged',
  'event.legacy.connect',
  'tronWeb.trx.getBlockByNumber',
]);

const EVIDENCE_KIND = 'syncnode-wallet-capability-evidence';

/**
 * Parse a capability-evidence document (browser-safe). Does not upgrade statuses.
 * Historical verified rows stay verified; realSignatureVerified must remain explicit.
 */
export function parseCapabilityEvidence(doc) {
  if (!doc || typeof doc !== 'object') throw Error('Capability evidence required');
  if (doc.kind !== EVIDENCE_KIND) throw Error('Unsupported evidence kind');
  if (doc.registry?.schema !== 1 || !Array.isArray(doc.registry.entries) || doc.registry.entries.length < 1) {
    throw Error('Evidence registry must contain entries');
  }
  const [raw] = doc.registry.entries;
  const network = doc.network;
  const provenance = doc.provenance;
  const probe = provenance?.probeSession;
  const verification = provenance?.verificationSource;
  if (doc.registry.entries.length !== 1 || raw?.key !== PINNED_PROBE.registryKey ||
      raw.source !== 'tip6963' || raw.wallet?.rdns !== 'org.tronlink.www' ||
      raw.wallet?.flags?.isTronLink !== true) {
    throw Error('Pinned TronLink identity or discovery source mismatch');
  }
  if (network?.network !== 'nile' || network.source !== 'genesis' ||
      network.genesis !== NILE_GENESIS || network.chainId !== CHAIN_IDS.nile) {
    throw Error('Evidence network does not match pinned Nile genesis');
  }
  if (provenance?.extensionVersion !== PINNED_PROBE.extensionVersion ||
      typeof provenance.extensionVersionSource !== 'string' || !provenance.extensionVersionSource.trim() ||
      probe?.id !== PINNED_PROBE.id || probe.kind !== PINNED_PROBE.kind ||
      probe.observedAt !== PINNED_PROBE.observedAt ||
      verification?.probeSessionId !== probe.id || verification.observedAt !== probe.observedAt ||
      !Array.isArray(verification.ids) || verification.ids.length !== PINNED_VERIFIED_IDS.length ||
      !PINNED_VERIFIED_IDS.every(id => verification.ids.includes(id)) ||
      doc.realSignatureVerified !== false) {
    throw Error('Historical read-only probe provenance mismatch');
  }
  const registry = CapabilityRegistry.fromJSON(doc.registry);
  const entry = registry.get(PINNED_PROBE.registryKey);
  for (const [id, row] of Object.entries(entry.capabilities)) {
    if (!['detected', 'declared', 'verified', 'absent-layer'].includes(row?.status) ||
        (row.status === 'verified') !== PINNED_VERIFIED_IDS.includes(id) ||
        (row.status === 'absent-layer') !== (id.startsWith('adapter.') || id.startsWith('event.adapter.')) ||
        (row.status === 'verified'
          ? typeof row.evidence !== 'string' || !row.evidence.trim() ||
            !Number.isSafeInteger(row.verifiedAt) || row.verifiedAt !== entry.recordedAt
          : Object.hasOwn(row, 'verifiedAt') || Object.hasOwn(row, 'evidence'))) {
      throw Error('Invalid historical capability status: ' + id);
    }
  }
  if (!PINNED_VERIFIED_IDS.every(id => registry.status(entry.key, id) === 'verified')) {
    throw Error('Historical verification rows missing');
  }
  const realSignatureVerified = false;
  const verified = PINNED_VERIFIED_IDS.filter(id => registry.status(entry.key, id) === 'verified');
  const signStatus = registry.status(entry.key, 'tronWeb.trx.sign');
  const adapterSign = registry.status(entry.key, 'adapter.signTransaction');

  return Object.freeze({
    kind: EVIDENCE_KIND,
    registry,
    entryKey: entry.key,
    entry,
    network: structuredClone(network),
    provenance: structuredClone(provenance),
    realSignatureVerified,
    redacted: doc.redacted === true,
    summary: Object.freeze({
      probeId: provenance?.probeSession?.id ?? null,
      observedAt: provenance?.probeSession?.observedAt ?? null,
      verifiedIds: Object.freeze(verified),
      signTransaction: signStatus,
      adapterSignTransaction: adapterSign,
      historicalOnly: true,
      note: 'Re-loading this file is not a new wallet probe. Fresh probes need a new export.',
    }),
  });
}

/** Node-only: read the committed evidence file under the package root. */
export async function loadPinnedCapabilityEvidence({
  evidenceUrl = new URL('../../evidence/TronLink-4.11.2-nile.capabilities.json', import.meta.url),
  readFile = null,
} = {}) {
  const fs = readFile ?? (await import('node:fs/promises')).readFile;
  const text = await fs(evidenceUrl, 'utf8');
  const doc = JSON.parse(String(text).replace(/^\uFEFF/, ''));
  return parseCapabilityEvidence(doc);
}

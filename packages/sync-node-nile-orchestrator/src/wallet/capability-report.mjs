import { loadPinnedCapabilityEvidence, PINNED_PROBE } from './pinned-evidence.mjs';
import { UnifiedWalletAdapter } from './unified-adapter.mjs';

export async function readWalletCapabilityReport() {
  const { registry, entryKey, summary, realSignatureVerified } = await loadPinnedCapabilityEvidence();
  const adapter = new UnifiedWalletAdapter({ registry, entryKey, realSignatureVerified });
  const { schema } = registry.toJSON();
  const { source, capabilities } = registry.get(entryKey);
  const statuses = Object.fromEntries(
    Object.keys(capabilities).map(id => [id, adapter.capabilityStatus(id)]),
  );
  const observations = Object.fromEntries(summary.verifiedIds.map(id => [id, capabilities[id]]));
  return {
    schema, entryKey, source,
    walletVersion: PINNED_PROBE.extensionVersion,
    tronWebVersion: PINNED_PROBE.tronWebVersion,
    network: PINNED_PROBE.network,
    probeAccount: PINNED_PROBE.ownerBase58,
    ...summary, realSignatureVerified, statuses, observations,
  };
}

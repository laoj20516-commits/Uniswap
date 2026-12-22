import { CapabilityRegistry, registryKey } from './registry.mjs';

// Turns a buggy inspector export into the corrected registry used for evidence.
// Does not connect a wallet, sign, or broadcast. Keeps addresses / UUID verbatim.
// Version pins and host verifications are historical attributes of one probe session;
// re-running correction is not a new wallet verification.
export function correctRawWalletExport(raw, {
  extensionVersion,
  extensionVersionSource,
  verifications = [],
  probeSession = null,
  rawExportPath = 'cache/syncnode-wallet-capabilities.json',
} = {}) {
  if (typeof extensionVersion !== 'string' || !/^\d+(\.\d+){0,3}$/.test(extensionVersion)) {
    throw Error('extensionVersion required (e.g. 4.11.2)');
  }
  if (typeof extensionVersionSource !== 'string' || !extensionVersionSource.trim()) {
    throw Error('extensionVersionSource required');
  }
  if (raw?.registry?.schema !== 1 || !Array.isArray(raw.registry.entries) || raw.registry.entries.length !== 1) {
    throw Error('Expected single-entry raw wallet export');
  }
  if (!Array.isArray(verifications)) throw Error('verifications must be an array');
  if (verifications.length && (!probeSession || typeof probeSession.id !== 'string' || !probeSession.id.trim())) {
    throw Error('probeSession.id required when applying host verifications');
  }
  if (verifications.length && (typeof probeSession.observedAt !== 'string' || !probeSession.observedAt.trim())) {
    throw Error('probeSession.observedAt required when applying host verifications');
  }

  const entry = structuredClone(raw.registry.entries[0]);
  if (!entry?.wallet || !entry.capabilities || typeof entry.capabilities !== 'object') throw Error('Corrupt registry entry');
  const corrections = [];

  // Early exports put injected tronWeb.version into wallet.version and omitted tronWebVersion.
  if (!entry.wallet.tronWebVersion && typeof entry.wallet.version === 'string' && entry.wallet.version) {
    const injected = entry.wallet.version;
    entry.wallet.tronWebVersion = injected;
    entry.wallet.version = extensionVersion;
    corrections.push(`raw export used injected TronWeb ${injected} as wallet version`);
  } else if (entry.wallet.version !== extensionVersion) {
    entry.wallet.version = extensionVersion;
    corrections.push(`raw export wallet version replaced with extension ${extensionVersion}`);
  }

  let legacyFixed = false;
  for (const id of Object.keys(entry.capabilities)) {
    if (id.startsWith('event.legacy.') && entry.capabilities[id]?.status === 'missing') {
      entry.capabilities[id] = { status: 'declared' };
      legacyFixed = true;
    }
  }
  if (legacyFixed) {
    corrections.push('raw export marked legacy postMessage events missing although legacy connect was observed');
  }

  entry.key = registryKey(entry.wallet, entry.network);
  const registry = CapabilityRegistry.fromJSON({ schema:1, entries:[entry] });
  const verifiedAt = entry.recordedAt;
  for (const item of verifications) {
    if (!item || typeof item.id !== 'string' || typeof item.evidence !== 'string') throw Error('Each verification needs id and evidence');
    registry.markVerified(entry.key, item.id, {
      passed:true,
      evidence:item.evidence,
      now: typeof verifiedAt === 'number' ? () => verifiedAt : Date.now,
    });
  }

  const provenance = {
    rawExport:rawExportPath,
    extensionVersion,
    extensionVersionSource,
    corrections,
    scope:'Historical correction of one raw export. Re-running save:wallet-evidence does not re-probe the wallet and must not be treated as a new verification.',
  };
  if (probeSession) {
    provenance.probeSession = {
      id:probeSession.id,
      observedAt:probeSession.observedAt,
      kind:probeSession.kind ?? 'read-only',
      note:probeSession.note ?? 'Host verifications and extension version pin belong only to this probe session.',
    };
    if (verifications.length) {
      provenance.verificationSource = {
        probeSessionId:probeSession.id,
        observedAt:probeSession.observedAt,
        ids:verifications.map(v => v.id),
        note:'These verified statuses were observed once during the named probe; do not reuse them as fresh results for a later export.',
      };
    }
  }
  return {
    registry:registry.toJSON(),
    network:structuredClone(raw.network),
    provenance,
  };
}

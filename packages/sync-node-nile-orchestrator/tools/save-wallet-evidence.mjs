import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { CapabilityRegistry } from '../src/wallet/registry.mjs';
import { correctRawWalletExport } from '../src/wallet/correctRawExport.mjs';

// Explicit local export only. No wallet connection, signing, RPC, redaction, git staging or publishing.
// Reads ONE historical raw inspector export, reapplies its documented corrections, and writes full-value evidence.
// This script does not perform a new probe; pinned version + verifications below are session-bound.
const root = new URL('../', import.meta.url);
const rawPath = 'evidence/syncnode-wallet-capabilities.raw.json';
const correctedPath = 'cache/TronLink-4.11.2-nile.capabilities.json';

// Source: Chrome Profile 5 extension directory for the 2026-11-03 Nile read-only probe only.
const extensionVersion = '4.11.2';
const extensionVersionSource = 'Chrome Profile 5 Extensions/ibnejdfjmmkpcnlpebklmnkoeoihofec/4.11.2_0/manifest.json';
const probeSession = {
  id:'tronlink-4.11.2-nile-readonly-2026-11-03',
  observedAt:'2026-11-03T05:17:00+08:00',
  kind:'read-only',
  note:'Extension version pin and the four host verifications below were observed in this session only. Future probes need their own export, version source, and observations.',
};

// Host-observed during probeSession only (no signing / broadcast). Not valid as new verification for later exports.
const verifications = [
  {
    id:'rpc.eth_requestAccounts',
    evidence:'eth_requestAccounts returned ["TCbZ6avoQM3isTbw1AbyU5598aze5aibwd"] on inspector page, 2026-11-03 05:17 +08',
  },
  {
    id:'event.provider.accountsChanged',
    evidence:'provider accountsChanged observed 05:17:15 +08 with TCbZ6avoQM3isTbw1AbyU5598aze5aibwd',
  },
  {
    id:'event.legacy.connect',
    evidence:'legacy window.postMessage connect observed 05:17:15 +08 on a TIP-6963 page',
  },
  {
    id:'tronWeb.trx.getBlockByNumber',
    evidence:'getBlockByNumber(0) returned Nile genesis 0000000000000000d698d4192c56cb6be724a558448e2684802de4d6cd8690dc via https://nile.trongrid.io',
  },
];

const raw = await readFile(new URL(rawPath, root));
const digest = createHash('sha256').update(raw).digest('hex');
if (digest !== 'b42ae4154510dc900b3c6edd0e32cb7e47bb2c47c887dd1eaae73d6a32ae93f6') {
  throw Error('Historical raw export digest mismatch');
}
const rawJson = JSON.parse(raw.toString('utf8'));
const corrected = correctRawWalletExport(rawJson, {
  extensionVersion,
  extensionVersionSource,
  verifications,
  probeSession,
  rawExportPath:'cache/syncnode-wallet-capabilities.json',
});
CapabilityRegistry.fromJSON(corrected.registry);
const correctedText = `${JSON.stringify(corrected, null, 2)}\n`;
const correctedBytes = Buffer.from(correctedText, 'utf8');
if (/<redacted:|<placeholder|占位符/i.test(correctedText)) throw Error('Corrected export contains placeholders; original values required');
if (!corrected.registry.entries.some(e => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(e.wallet.uuid ?? ''))) {
  throw Error('Original TIP-6963 UUID missing');
}
if (!/T[1-9A-HJ-NP-Za-km-z]{33}/.test(correctedText) && !/41[0-9a-fA-F]{40}/.test(correctedText)) {
  throw Error('Original wallet address missing');
}

const sha256 = data => createHash('sha256').update(data).digest('hex');
const evidence = {
  ...corrected,
  kind:'syncnode-wallet-capability-evidence',
  redacted:false,
  realSignatureVerified:false,
  provenance:{
    ...corrected.provenance,
    correctedExport:correctedPath,
    rawSha256:sha256(raw),
    correctedSha256:sha256(correctedBytes),
    retention:'Wallet addresses and TIP-6963 UUID are preserved verbatim; evidence/ is intended for version control by user request.',
  },
};

await mkdir(new URL('cache/', root), { recursive:true });
await writeFile(new URL(correctedPath, root), correctedBytes);
await writeFile(new URL('cache/TronLink-4.11.2-nile.historical-replay.json', root), `${JSON.stringify(evidence, null, 2)}\n`);
console.log('Reapplied historical corrections for probe', probeSession.id, '; raw source unchanged. No new probe, signing, or broadcasting.');

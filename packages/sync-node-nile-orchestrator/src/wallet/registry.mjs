import { capability } from './catalog.mjs';

// Support status per wallet version + network:
//   declared  — documented, not observable at runtime (RPC/events)
//   detected  — function present in this wallet build
//   verified  — host-run test passed (e.g. Nile E2E), with evidence
//   failed    — host-run test failed; overrides detection
//   missing / absent-layer / accessor — not usable
const USABLE = new Set(['detected', 'verified']);
// Only these policies may back a routed signer; verify-only / unsupported-v1 / blocked never do.
const ROUTABLE_POLICIES = new Set(['read', 'build', 'user-initiated', 'flow-gated']);
const VERIFIABLE = new Set(['detected', 'declared', 'verified', 'failed']);
const NETWORKS = new Set(['mainnet', 'shasta', 'nile', 'unknown']);

export function registryKey(wallet, network) {
  if (!NETWORKS.has(network)) throw Error('Unknown network');
  const text = v => typeof v === 'string' && v ? v : null;
  const tronWeb = text(wallet?.tronWebVersion);
  return `${text(wallet?.name) ?? 'unknown'}@${text(wallet?.version) ?? 'unversioned'}${tronWeb ? `+tronweb.${tronWeb}` : ''}/${network}`;
}

export class CapabilityRegistry {
  #entries = new Map();
  record(report, { network, now = Date.now } = {}) {
    if (report?.schema !== 1 || !Array.isArray(report.capabilities)) throw Error('Unsupported inspection report');
    const key = registryKey(report.wallet, network);
    const capabilities = {};
    for (const c of report.capabilities) {
      capability(c.id);
      // Each inspection starts a new evidence scope, even with the same version key.
      capabilities[c.id] = { status:c.detection };
    }
    this.#entries.set(key, { key, wallet:structuredClone(report.wallet), network, source:report.source, inspectedAt:report.inspectedAt, recordedAt:now(), capabilities });
    return key;
  }
  markVerified(key, id, { passed, evidence, now = Date.now }) {
    const entry = this.#entries.get(key);
    if (!entry) throw Error('Unknown registry entry');
    capability(id);
    const current = entry.capabilities[id];
    if (!current || !VERIFIABLE.has(current.status)) throw Error('Capability not present; inspect before verifying');
    if (typeof evidence !== 'string' || !evidence.trim()) throw Error('Verification evidence required');
    entry.capabilities[id] = { status:passed === true ? 'verified' : 'failed', evidence, verifiedAt:now() };
  }
  status(key, id) { capability(id); return this.#entries.get(key)?.capabilities[id]?.status ?? 'unknown'; }
  // Non-routable policies can never be usable, whatever the wallet exposes.
  supports(key, id) { return ROUTABLE_POLICIES.has(capability(id).policy) && USABLE.has(this.status(key, id)); }
  get(key) { const e = this.#entries.get(key); return e ? structuredClone(e) : null; }
  keys() { return [...this.#entries.keys()].sort(); }
  toJSON() { return { schema:1, entries:this.keys().map(k => this.get(k)) }; }
  static fromJSON(json) {
    if (json?.schema !== 1 || !Array.isArray(json.entries)) throw Error('Unsupported registry export');
    const r = new CapabilityRegistry();
    for (const e of json.entries) {
      if (e?.key !== registryKey(e?.wallet, e?.network) || !e.capabilities || typeof e.capabilities !== 'object') throw Error('Corrupt registry entry');
      for (const id of Object.keys(e.capabilities)) capability(id);
      r.#entries.set(e.key, structuredClone(e));
    }
    return r;
  }
}

// Dynamic Network Integration v1.0 — network evidence collectors (N04/N05/N06).
//
// Three independent kinds of evidence are collected and never substituted for each other:
//   WALLET_SESSION      what the wallet actually approved in this WalletConnect session
//   WALLET_NETWORK_API  what the wallet adapter's official public network() reports (TronLink/imToken)
//   NODE                whether the node we read from sits on the selected network (genesis check)
//
// Every collector is read-only, never throws, and answers "unavailable" instead of guessing.
// A node match is NOT wallet evidence: resolveNetworkStatus() only reaches VERIFIED when a wallet
// network report exists AND the node agrees. Nothing here reads keys, signatures or tokens, and
// account addresses are dropped before evidence leaves this module.

import { NETWORK_REGISTRY, parseTronChainId } from './network-identity.mjs';

export const EVIDENCE_KIND = Object.freeze({
  WALLET_SESSION: 'WALLET_SESSION',
  WALLET_NETWORK_API: 'WALLET_NETWORK_API',
  NODE: 'NODE',
});

export const EVIDENCE_SOURCE = Object.freeze({
  // Pinned official packages keep the approved session on private fields (`_wallet._session` /
  // `_wallet.provider.session`); there is no public getter. Read-only, shape-validated, and
  // absent/changed internals degrade to SESSION_UNAVAILABLE (=> UNKNOWN), never to a match.
  ADAPTER_INTERNAL_SESSION: 'ADAPTER_INTERNAL_SESSION',
  SESSION_UNAVAILABLE: 'SESSION_UNAVAILABLE',
  // Official public tronwallet-adapter `network()` (chain id = last 8 hex of the wallet node's genesis block).
  ADAPTER_NETWORK_API: 'ADAPTER_NETWORK_API',
  NOT_SUPPORTED_BY_ADAPTER: 'NOT_SUPPORTED_BY_ADAPTER',
  WALLET_NETWORK_FAILED: 'WALLET_NETWORK_FAILED',
  // Server-side genesis assertion behind GET /api/rc2/tron/health (503 unless the node's genesis matches).
  SERVER_GENESIS_ASSERTION: 'SERVER_GENESIS_ASSERTION',
  NODE_NOT_SERVED: 'NODE_NOT_SERVED',
  NODE_CHECK_FAILED: 'NODE_CHECK_FAILED',
});

const WALLET_NETWORK_TIMEOUT_MS = 8000;
const NODE_CHECK_TIMEOUT_MS = 8000;

function isObject(value) {
  return value !== null && typeof value === 'object';
}

function chainOfCaip(value) {
  if (typeof value !== 'string') return null;
  const parts = value.split(':');
  return parts.length >= 2 && parts[0] === 'tron' ? parts[0] + ':' + parts[1] : null;
}

/**
 * Chains the wallet approved for this WalletConnect session (TRON namespace only, addresses dropped).
 * `adapter` is the pinned @tronweb3/tronwallet-adapter-walletconnect instance.
 */
export function readWalletConnectSessionEvidence(adapter) {
  const unavailable = reason => ({
    kind: EVIDENCE_KIND.WALLET_SESSION, source: EVIDENCE_SOURCE.SESSION_UNAVAILABLE, reason, session: null, expiresAt: null, observedChains: [],
  });
  let raw;
  try {
    const wallet = adapter?._wallet;
    raw = wallet?._session ?? wallet?.provider?.session;
  } catch {
    return unavailable('SESSION_INTERNALS_NOT_READABLE');
  }
  if (!isObject(raw) || !isObject(raw.namespaces)) return unavailable('SESSION_STRUCT_NOT_FOUND');

  const chains = new Set();
  for (const namespace of Object.values(raw.namespaces)) {
    if (!isObject(namespace)) continue;
    for (const chain of Array.isArray(namespace.chains) ? namespace.chains : []) {
      const normalized = chainOfCaip(chain);
      if (normalized) chains.add(normalized);
    }
    for (const account of Array.isArray(namespace.accounts) ? namespace.accounts : []) {
      const normalized = chainOfCaip(account); // CAIP-10: only tron:<ref> is kept, the address is dropped
      if (normalized) chains.add(normalized);
    }
  }
  if (!chains.size) return unavailable('SESSION_HAS_NO_TRON_CHAIN');
  const observedChains = [...chains];
  const expiry = Number(raw.expiry);
  return {
    kind: EVIDENCE_KIND.WALLET_SESSION,
    source: EVIDENCE_SOURCE.ADAPTER_INTERNAL_SESSION,
    reason: null,
    session: {namespaces: {tron: {chains: observedChains}}},
    expiresAt: Number.isFinite(expiry) && expiry > 0 ? expiry * 1000 : null,
    observedChains,
  };
}

/** Official adapter `network()` → chain id the wallet itself reports; absent capability stays UNKNOWN. */
export async function readWalletNetworkApiEvidence(adapter, timeoutMs = WALLET_NETWORK_TIMEOUT_MS) {
  const base = {kind: EVIDENCE_KIND.WALLET_NETWORK_API, walletChain: null, observedChains: []};
  if (typeof adapter?.network !== 'function') {
    return {...base, source: EVIDENCE_SOURCE.NOT_SUPPORTED_BY_ADAPTER, reason: 'ADAPTER_HAS_NO_NETWORK_METHOD'};
  }
  let timer;
  try {
    const info = await Promise.race([
      Promise.resolve().then(() => adapter.network()),
      new Promise((_, reject) => { timer = setTimeout(() => reject(Error('timeout')), timeoutMs); }),
    ]);
    if (!isObject(info) || typeof info.chainId !== 'string' || !info.chainId.trim()) {
      return {...base, source: EVIDENCE_SOURCE.WALLET_NETWORK_FAILED, reason: 'NETWORK_RESPONSE_WITHOUT_CHAIN_ID'};
    }
    const parsed = parseTronChainId(info.chainId);
    // An unparseable id is passed through so the resolver reports UNKNOWN instead of ignoring it.
    return {
      ...base,
      source: EVIDENCE_SOURCE.ADAPTER_NETWORK_API,
      reason: null,
      walletChain: parsed ?? info.chainId.trim(),
      observedChains: parsed ? [parsed] : [],
    };
  } catch {
    return {...base, source: EVIDENCE_SOURCE.WALLET_NETWORK_FAILED, reason: 'NETWORK_CALL_FAILED'};
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Node genesis verification through the server's existing assertion. This is node evidence only:
 * it can confirm or contradict the node, but can never stand in for the wallet's session network.
 */
export async function readNodeGenesisEvidence(network, fetchImpl = globalThis.fetch, timeoutMs = NODE_CHECK_TIMEOUT_MS) {
  const base = {kind: EVIDENCE_KIND.NODE, nodeChainId: null, observedChains: []};
  if (typeof network !== 'string' || !Object.hasOwn(NETWORK_REGISTRY, network)) {
    return {...base, source: EVIDENCE_SOURCE.NODE_NOT_SERVED, reason: 'REQUESTED_NETWORK_NOT_IN_REGISTRY'};
  }
  if (typeof fetchImpl !== 'function') {
    return {...base, source: EVIDENCE_SOURCE.NODE_CHECK_FAILED, reason: 'FETCH_UNAVAILABLE'};
  }
  try {
    const response = await fetchImpl('/api/rc2/tron/health?network=' + encodeURIComponent(network), {
      cache: 'no-store', signal: AbortSignal.timeout(timeoutMs),
    });
    // 400 = the server does not serve this network (e.g. Shasta): unverified, not a mismatch.
    if (response.status === 400) return {...base, source: EVIDENCE_SOURCE.NODE_NOT_SERVED, reason: 'SERVER_DOES_NOT_SERVE_NETWORK'};
    if (!response.ok) return {...base, source: EVIDENCE_SOURCE.NODE_CHECK_FAILED, reason: 'NODE_HEALTH_HTTP_' + response.status};
    const body = await response.json();
    if (!isObject(body) || body.healthy !== true || typeof body.chain !== 'string') {
      return {...base, source: EVIDENCE_SOURCE.NODE_CHECK_FAILED, reason: 'NODE_HEALTH_BODY_INVALID'};
    }
    const parsed = parseTronChainId(body.chain);
    // The response is read, not assumed: a chain that differs from the request is left for the resolver to reject.
    return {
      ...base,
      source: EVIDENCE_SOURCE.SERVER_GENESIS_ASSERTION,
      reason: null,
      nodeChainId: parsed ?? body.chain,
      observedChains: parsed ? [parsed] : [],
    };
  } catch {
    return {...base, source: EVIDENCE_SOURCE.NODE_CHECK_FAILED, reason: 'NODE_CHECK_UNREACHABLE'};
  }
}

/**
 * Collect all evidence for one attempt. `input` plugs straight into resolveNetworkStatus();
 * `evidence` is the redacted per-conclusion source list for the diagnostic report (DN09).
 */
export async function collectNetworkEvidence({requested, adapter, fetchImpl} = {}) {
  const session = readWalletConnectSessionEvidence(adapter);
  const [walletApi, node] = await Promise.all([
    readWalletNetworkApiEvidence(adapter),
    readNodeGenesisEvidence(requested, fetchImpl),
  ]);
  return {
    input: {session: session.session, walletChain: walletApi.walletChain, nodeChainId: node.nodeChainId},
    expiresAt: session.expiresAt,
    evidence: [session, walletApi, node].map(item => ({
      kind: item.kind,
      source: item.source,
      reason: item.reason ?? null,
      observedChains: item.observedChains,
    })),
  };
}

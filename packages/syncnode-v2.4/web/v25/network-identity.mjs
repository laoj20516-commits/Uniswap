// Dynamic Network Integration v1.0 — connection-layer network identity (pure, no I/O).
//
// The connection layer does NOT assume a fixed network. It identifies the network the
// wallet/session actually reports, compares it with what was requested and (when a node
// genesis result is supplied) with the node, and answers what is allowed for that network.
//
// Identification is NOT authorization: it never grants Owner / DeviceApproval / signing /
// broadcast. Owner workflow stays Nile-only exactly as in walletconnect-nile.mjs and the
// server gates; this module only reports whether a network is eligible to be considered.
//
// Chain ids below are genesis-block suffixes verified against the TronGrid RPCs on 2026-12-06
// (docs/tron-walletconnect-network-compatibility.md) and agree with the vendored
// @tronweb3/walletconnect-tron 4.0.3 / AppKit chain table. The WalletConnect docs table that
// swaps Nile/Shasta is treated as an upstream documentation discrepancy, never as truth.

export const NETWORK_REGISTRY = Object.freeze({
  Mainnet: Object.freeze({
    name: 'Mainnet', chainId: '0x2b6653dc', caip2: 'tron:0x2b6653dc', rpc: 'https://api.trongrid.io',
    uses: Object.freeze(['PUBLIC_READ']), ownerWorkflowNetwork: false,
  }),
  Nile: Object.freeze({
    name: 'Nile', chainId: '0xcd8690dc', caip2: 'tron:0xcd8690dc', rpc: 'https://nile.trongrid.io',
    uses: Object.freeze(['PUBLIC_READ', 'TEST_LAB']), ownerWorkflowNetwork: true,
  }),
  Shasta: Object.freeze({
    name: 'Shasta', chainId: '0x94a9059e', caip2: 'tron:0x94a9059e', rpc: 'https://api.shasta.trongrid.io',
    uses: Object.freeze(['PUBLIC_READ', 'TEST_LAB']), ownerWorkflowNetwork: false,
  }),
});

export const NETWORK_STATUS = Object.freeze({
  VERIFIED: 'VERIFIED',
  SESSION_MATCH_NODE_UNVERIFIED: 'SESSION_MATCH_NODE_UNVERIFIED',
  UNKNOWN: 'UNKNOWN',
  NETWORK_MISMATCH: 'NETWORK_MISMATCH',
  UNSUPPORTED_NETWORK: 'UNSUPPORTED_NETWORK',
});

const byChainId = new Map(Object.values(NETWORK_REGISTRY).map(entry => [entry.chainId, entry]));

/** Canonical `0x` + 8 hex, or null. Accepts tron:0x…, 0x…, bare hex and registry names. */
export function parseTronChainId(value) {
  if (typeof value !== 'string') return null;
  const raw = value.trim().toLowerCase();
  if (!raw) return null;
  const named = Object.values(NETWORK_REGISTRY).find(entry => entry.name.toLowerCase() === raw);
  if (named) return named.chainId;
  const match = /^(?:tron:)?(0x[0-9a-f]{8})$/.exec(raw);
  return match ? match[1] : null;
}

/** Registry entry for a reported chain id, or null when it is not a network we recognise. */
export function identifyNetwork(value) {
  const chainId = parseTronChainId(value);
  return chainId ? byChainId.get(chainId) ?? null : null;
}

/** Node genesis block id → chain id (last 8 hex of the 64-hex block id), or null if malformed. */
export function chainIdFromGenesisBlockId(blockId) {
  if (typeof blockId !== 'string' || !/^[0-9a-f]{64}$/i.test(blockId)) return null;
  return '0x' + blockId.slice(-8).toLowerCase();
}

function declaredChainIds(session) {
  const found = [];
  const add = value => {
    if (typeof value !== 'string' || !value.trim()) return;
    found.push(parseTronChainId(value.trim()) ?? 'UNPARSEABLE');
  };
  add(session?.sessionApproval?.chain);
  add(session?.chainId);
  for (const namespace of Object.values(session?.namespaces ?? {})) {
    for (const chain of namespace?.chains ?? []) add(chain);
    for (const account of namespace?.accounts ?? []) {
      // CAIP-10: tron:<ref>:<address> — only the chain part is read, the address is dropped here.
      const parts = typeof account === 'string' ? account.split(':') : [];
      if (parts.length >= 3) add(parts[0] + ':' + parts[1]);
    }
  }
  return found;
}

/**
 * Network identity + consistency for one connection attempt.
 *
 * @param requested   registry name the user selected (never defaulted to Nile)
 * @param session     whatever the wallet/adapter reported (sessionApproval.chain, chainId, namespaces)
 * @param walletChain optional chain id read from the wallet adapter itself
 * @param nodeChainId optional chain id derived from the node genesis block; absent = node not verified
 *
 * Anything not positively established is UNKNOWN (never VERIFIED). Only VERIFIED returns operations.
 */
export function resolveNetworkStatus({requested, session = null, walletChain = null, nodeChainId = null} = {}) {
  const base = {requested: typeof requested === 'string' ? requested : null, observed: [], node: 'NOT_VERIFIED', allowed: []};
  const entry = typeof requested === 'string' && Object.hasOwn(NETWORK_REGISTRY, requested) ? NETWORK_REGISTRY[requested] : null;
  if (!entry) return {...base, status: NETWORK_STATUS.UNSUPPORTED_NETWORK, network: null, reasons: ['REQUESTED_NETWORK_NOT_IN_REGISTRY']};

  // Four distinct notions (never conflated): Approved = chains the session approved; Selected = the page
  // selection; Active = the chain the wallet itself reports via network() (null when unavailable);
  // Node = genesis-checked node network (below). `observed` stays the union that is judged.
  const approvedIds = [...new Set(declaredChainIds(session))];
  const activeId = walletChain != null ? parseTronChainId(String(walletChain)) ?? 'UNPARSEABLE' : null;
  const reported = [...declaredChainIds(session)];
  if (activeId != null) reported.push(activeId);
  const nameOf = id => (id === 'UNPARSEABLE' ? null : byChainId.get(id)?.name ?? null);
  const observed = reported.map(id => ({chainId: id, network: nameOf(id)}));
  const result = {
    ...base, network: entry.name, observed,
    approved: approvedIds.map(id => ({chainId: id, network: nameOf(id)})),
    selected: {chainId: entry.chainId, network: entry.name},
    active: activeId == null ? null : {chainId: activeId, network: nameOf(activeId)},
  };

  if (!reported.length) return {...result, status: NETWORK_STATUS.UNKNOWN, reasons: ['NO_NETWORK_REPORTED_BY_WALLET']};
  if (reported.includes('UNPARSEABLE')) return {...result, status: NETWORK_STATUS.UNKNOWN, reasons: ['UNPARSEABLE_NETWORK_REPORTED']};
  const foreign = reported.filter(id => id !== entry.chainId);
  if (foreign.length) {
    const known = foreign.every(id => byChainId.has(id));
    // A session that approved the selected network PLUS others is legal WalletConnect behaviour, not a
    // protocol fault. It is rejected here only by SyncNode's conservative policy: with more than one
    // approved network the signing/read target is not unambiguous, so no operation is allowed.
    if (reported.includes(entry.chainId)) {
      return {
        ...result,
        status: known ? NETWORK_STATUS.NETWORK_MISMATCH : NETWORK_STATUS.UNSUPPORTED_NETWORK,
        policy: 'CONSERVATIVE_MULTI_NETWORK_REJECT',
        reasons: ['SESSION_APPROVED_ADDITIONAL_NETWORKS_POLICY_REJECT'],
      };
    }
    return {
      ...result,
      status: known ? NETWORK_STATUS.NETWORK_MISMATCH : NETWORK_STATUS.UNSUPPORTED_NETWORK,
      reasons: [known ? 'WALLET_ON_DIFFERENT_KNOWN_NETWORK' : 'WALLET_REPORTED_UNRECOGNISED_NETWORK'],
    };
  }

  if (nodeChainId == null) {
    return {...result, status: NETWORK_STATUS.SESSION_MATCH_NODE_UNVERIFIED, reasons: ['NODE_GENESIS_NOT_CHECKED']};
  }
  const node = parseTronChainId(String(nodeChainId));
  if (!node) return {...result, status: NETWORK_STATUS.UNKNOWN, node: 'UNPARSEABLE', reasons: ['NODE_CHAIN_ID_UNPARSEABLE']};
  if (node !== entry.chainId) {
    return {...result, status: NETWORK_STATUS.NETWORK_MISMATCH, node: 'MISMATCH', reasons: ['NODE_ON_DIFFERENT_NETWORK']};
  }
  return {...result, status: NETWORK_STATUS.VERIFIED, node: 'MATCH', reasons: [], allowed: [...entry.uses]};
}

/** True only when the verified network is the Owner-workflow network. Necessary, never sufficient. */
export function isOwnerWorkflowEligible(statusResult) {
  return statusResult?.status === NETWORK_STATUS.VERIFIED &&
    NETWORK_REGISTRY[statusResult.network]?.ownerWorkflowNetwork === true;
}

/**
 * Session lifecycle (N07–N09). Pure state transition for wallet events; any event that
 * changes network, account, or session validity returns a blocked state — the caller must
 * re-verify from scratch rather than keep using the old verdict.
 */
export function applyWalletEvent(state, event, now = Date.now()) {
  const current = {status: 'ACTIVE', network: state?.network ?? null, address: state?.address ?? null, blocked: false, reason: null};
  const blocked = (status, reason) => ({...current, status, blocked: true, reason});
  const type = event?.type;
  if (state?.expiresAt != null && Number.isFinite(state.expiresAt) && state.expiresAt <= now) {
    return blocked('EXPIRED', 'SESSION_EXPIRED');
  }
  if (type === 'disconnect' || type === 'session_delete') return blocked('DISCONNECTED', 'SESSION_ENDED');
  if (type === 'session_expire') return blocked('EXPIRED', 'SESSION_EXPIRED');
  if (type === 'chainChanged') {
    const next = parseTronChainId(String(event.chainId ?? ''));
    if (!next) return blocked('NETWORK_UNKNOWN', 'CHAIN_CHANGED_UNPARSEABLE');
    const wanted = state?.network && NETWORK_REGISTRY[state.network]?.chainId;
    if (next !== wanted) return blocked('NETWORK_MISMATCH', 'CHAIN_CHANGED_AWAY_FROM_VERIFIED_NETWORK');
    return current;
  }
  if (type === 'accountsChanged') {
    const accounts = Array.isArray(event.accounts) ? event.accounts : [];
    if (!accounts.length) return blocked('DISCONNECTED', 'ACCOUNTS_EMPTY');
    if (accounts[0] !== state?.address) return blocked('ACCOUNT_CHANGED', 'ACCOUNT_CHANGED_REVERIFY_REQUIRED');
    return current;
  }
  return current;
}

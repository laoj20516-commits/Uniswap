import assert from 'node:assert/strict';
import test from 'node:test';
import {
  EVIDENCE_SOURCE,
  collectNetworkEvidence,
  readNodeGenesisEvidence,
  readWalletConnectSessionEvidence,
  readWalletNetworkApiEvidence,
} from '../web/v25/network-evidence.mjs';
import {
  NETWORK_REGISTRY,
  NETWORK_STATUS,
  applyWalletEvent,
  isOwnerWorkflowEligible,
  resolveNetworkStatus,
} from '../web/v25/network-identity.mjs';

const ADDRESS = 'TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE';

function wcAdapter({chains = ['tron:0x2b6653dc'], accounts, expiry, via = '_session', network} = {}) {
  const session = {
    topic: 'topic-not-reported',
    expiry,
    namespaces: {
      tron: {
        chains,
        accounts: accounts ?? chains.map(chain => chain + ':' + ADDRESS),
        methods: ['tron_signTransaction'],
      },
    },
  };
  const wallet = via === '_session' ? {_session: session} : {provider: {session}};
  return {_wallet: wallet, ...(network ? {network} : {})};
}

function nodeFetch(map) {
  return async url => {
    const name = new URL(url, 'https://local.test').searchParams.get('network');
    const entry = map[name];
    if (entry instanceof Error) throw entry;
    if (!entry) return new Response(JSON.stringify({error: 'unsupported'}), {status: 400});
    return new Response(JSON.stringify(entry.body ?? {}), {status: entry.status ?? 200});
  };
}

const healthy = name => ({body: {chain: NETWORK_REGISTRY[name].caip2, mode: 'READ_ONLY', healthy: true}});
const SERVED = {Mainnet: healthy('Mainnet'), Nile: healthy('Nile')};

async function judge(requested, adapter, fetchImpl = nodeFetch(SERVED)) {
  const collected = await collectNetworkEvidence({requested, adapter, fetchImpl});
  return {result: resolveNetworkStatus({requested, ...collected.input}), collected};
}

test('should read the approved TRON chains from the session and drop account addresses', () => {
  const evidence = readWalletConnectSessionEvidence(wcAdapter());
  assert.equal(evidence.source, EVIDENCE_SOURCE.ADAPTER_INTERNAL_SESSION);
  assert.deepEqual(evidence.observedChains, ['tron:0x2b6653dc']);
  assert.ok(!JSON.stringify(evidence).includes(ADDRESS));
  assert.ok(!JSON.stringify(evidence).includes('topic-not-reported'));
});

test('should find the session through provider.session when _session is absent', () => {
  const evidence = readWalletConnectSessionEvidence(wcAdapter({via: 'provider', chains: ['tron:0xcd8690dc']}));
  assert.equal(evidence.source, EVIDENCE_SOURCE.ADAPTER_INTERNAL_SESSION);
  assert.deepEqual(evidence.observedChains, ['tron:0xcd8690dc']);
});

test('should derive the chain from CAIP-10 accounts when the namespace lists no chains', () => {
  const adapter = {_wallet: {_session: {namespaces: {tron: {accounts: ['tron:0x94a9059e:' + ADDRESS]}}}}};
  const evidence = readWalletConnectSessionEvidence(adapter);
  assert.deepEqual(evidence.observedChains, ['tron:0x94a9059e']);
  assert.ok(!JSON.stringify(evidence).includes(ADDRESS));
});

test('should report the session as unavailable instead of guessing when internals are missing or malformed', () => {
  for (const adapter of [null, undefined, {}, {_wallet: null}, {_wallet: {_session: 'x'}}, {_wallet: {_session: {namespaces: null}}},
    {_wallet: {_session: {namespaces: {eip155: {chains: ['eip155:1']}}}}}]) {
    const evidence = readWalletConnectSessionEvidence(adapter);
    assert.equal(evidence.source, EVIDENCE_SOURCE.SESSION_UNAVAILABLE);
    assert.equal(evidence.session, null);
  }
  const throwing = {get _wallet() { throw Error('boom'); }};
  assert.equal(readWalletConnectSessionEvidence(throwing).reason, 'SESSION_INTERNALS_NOT_READABLE');
});

test('should convert the session expiry from seconds to milliseconds and ignore invalid expiry values', () => {
  assert.equal(readWalletConnectSessionEvidence(wcAdapter({expiry: 2000})).expiresAt, 2_000_000);
  for (const expiry of [undefined, 0, -5, 'soon', NaN]) {
    assert.equal(readWalletConnectSessionEvidence(wcAdapter({expiry})).expiresAt, null);
  }
});

test('should read the official network() chain id and keep unsupported or failing adapters unknown', async () => {
  const ok = await readWalletNetworkApiEvidence({network: async () => ({networkType: 'Nile', chainId: '0xcd8690dc'})});
  assert.equal(ok.source, EVIDENCE_SOURCE.ADAPTER_NETWORK_API);
  assert.equal(ok.walletChain, '0xcd8690dc');

  assert.equal((await readWalletNetworkApiEvidence({})).source, EVIDENCE_SOURCE.NOT_SUPPORTED_BY_ADAPTER);
  assert.equal((await readWalletNetworkApiEvidence(null)).source, EVIDENCE_SOURCE.NOT_SUPPORTED_BY_ADAPTER);
  for (const network of [async () => { throw Error('wallet disconnected'); }, async () => null, async () => ({chainId: ''}), async () => ({chainId: 5})]) {
    const evidence = await readWalletNetworkApiEvidence({network});
    assert.equal(evidence.source, EVIDENCE_SOURCE.WALLET_NETWORK_FAILED);
    assert.equal(evidence.walletChain, null);
  }
  const hung = await readWalletNetworkApiEvidence({network: () => new Promise(() => {})}, 20);
  assert.equal(hung.source, EVIDENCE_SOURCE.WALLET_NETWORK_FAILED);
});

test('should pass an unparseable wallet chain id through so it can never be read as a match', async () => {
  const evidence = await readWalletNetworkApiEvidence({network: async () => ({chainId: '0xdeadbeef00'})});
  assert.equal(evidence.walletChain, '0xdeadbeef00');
  assert.equal(resolveNetworkStatus({requested: 'Nile', walletChain: evidence.walletChain}).status, NETWORK_STATUS.UNKNOWN);
});

test('should read node evidence from the server health route and distinguish unserved from failed', async () => {
  const fetchImpl = nodeFetch(SERVED);
  const mainnet = await readNodeGenesisEvidence('Mainnet', fetchImpl);
  assert.equal(mainnet.source, EVIDENCE_SOURCE.SERVER_GENESIS_ASSERTION);
  assert.equal(mainnet.nodeChainId, '0x2b6653dc');

  // Registry network the server does not serve (400): unverified, not a mismatch.
  assert.equal((await readNodeGenesisEvidence('Shasta', fetchImpl)).source, EVIDENCE_SOURCE.NODE_NOT_SERVED);
  // Names outside the registry are rejected before any request is made.
  let requests = 0;
  const counting = async (...args) => { requests++; return fetchImpl(...args); };
  for (const name of ['Devnet', '', '__proto__', 'constructor', null, 7]) {
    assert.equal((await readNodeGenesisEvidence(name, counting)).source, EVIDENCE_SOURCE.NODE_NOT_SERVED);
  }
  assert.equal(requests, 0);

  for (const [status, body] of [[503, {}], [200, {healthy: false, chain: 'tron:0x2b6653dc'}], [200, {healthy: true}], [200, 'x']]) {
    const evidence = await readNodeGenesisEvidence('Mainnet', async () => new Response(JSON.stringify(body), {status}));
    assert.equal(evidence.source, EVIDENCE_SOURCE.NODE_CHECK_FAILED);
    assert.equal(evidence.nodeChainId, null);
  }
  assert.equal((await readNodeGenesisEvidence('Mainnet', async () => { throw Error('offline'); })).source, EVIDENCE_SOURCE.NODE_CHECK_FAILED);
  assert.equal((await readNodeGenesisEvidence('Mainnet', null)).source, EVIDENCE_SOURCE.NODE_CHECK_FAILED);
});

// ---- Final judgment table (DN08/N12) ----

test('should answer VERIFIED when session and node are both on the selected network (Mainnet, Nile, Shasta)', async () => {
  const served = {...SERVED, Shasta: healthy('Shasta')};
  for (const name of ['Mainnet', 'Nile', 'Shasta']) {
    const {result} = await judge(name, wcAdapter({chains: [NETWORK_REGISTRY[name].caip2]}), nodeFetch(served));
    assert.equal(result.status, NETWORK_STATUS.VERIFIED, name);
    assert.deepEqual(result.allowed, [...NETWORK_REGISTRY[name].uses]);
  }
});

test('should answer NETWORK_MISMATCH when the session is on Mainnet but Nile was selected, naming what was seen', async () => {
  const {result} = await judge('Nile', wcAdapter({chains: ['tron:0x2b6653dc']}));
  assert.equal(result.status, NETWORK_STATUS.NETWORK_MISMATCH);
  assert.deepEqual(result.allowed, []);
  assert.equal(result.observed[0].network, 'Mainnet');
});

test('should answer NETWORK_MISMATCH when the session matches but the node is on another network', async () => {
  const wrongNode = nodeFetch({Nile: {body: {chain: 'tron:0x2b6653dc', healthy: true}}});
  const {result} = await judge('Nile', wcAdapter({chains: ['tron:0xcd8690dc']}), wrongNode);
  assert.equal(result.status, NETWORK_STATUS.NETWORK_MISMATCH);
  assert.equal(result.node, 'MISMATCH');
  assert.deepEqual(result.allowed, []);
});

test('should answer SESSION_MATCH_NODE_UNVERIFIED when the session matches and the node check is unavailable', async () => {
  for (const fetchImpl of [nodeFetch({}), nodeFetch({Nile: {status: 503}}), async () => { throw Error('offline'); }]) {
    const {result} = await judge('Nile', wcAdapter({chains: ['tron:0xcd8690dc']}), fetchImpl);
    assert.equal(result.status, NETWORK_STATUS.SESSION_MATCH_NODE_UNVERIFIED);
    assert.deepEqual(result.allowed, []);
  }
  // Shasta is identified but the server does not serve it: session match, node unverified — not a pairing claim.
  const shasta = await judge('Shasta', wcAdapter({chains: ['tron:0x94a9059e']}));
  assert.equal(shasta.result.status, NETWORK_STATUS.SESSION_MATCH_NODE_UNVERIFIED);
});

test('should answer UNKNOWN when no session network is reported, even if the node genesis matches', async () => {
  for (const adapter of [{}, wcAdapter({chains: []}), null]) {
    for (const name of ['Mainnet', 'Nile', 'Shasta']) {
      const served = {...SERVED, Shasta: healthy('Shasta')};
      const {result} = await judge(name, adapter, nodeFetch(served));
      assert.equal(result.status, NETWORK_STATUS.UNKNOWN, name);
      assert.deepEqual(result.allowed, []);
      assert.deepEqual(result.reasons, ['NO_NETWORK_REPORTED_BY_WALLET']);
    }
  }
});

test('should answer UNSUPPORTED_NETWORK for an unrecognised session chain or an unsupported selection', async () => {
  const foreign = await judge('Nile', wcAdapter({chains: ['tron:0x11223344']}));
  assert.equal(foreign.result.status, NETWORK_STATUS.UNSUPPORTED_NETWORK);
  for (const requested of ['Devnet', '', null, undefined, '__proto__']) {
    const {result} = await judge(requested, wcAdapter({chains: ['tron:0xcd8690dc']}));
    assert.equal(result.status, NETWORK_STATUS.UNSUPPORTED_NETWORK);
  }
});

test('should reject a multi-network session by explicit policy, not as a protocol fault or a selected-network mismatch', async () => {
  const {result} = await judge('Nile', wcAdapter({chains: ['tron:0xcd8690dc', 'tron:0x2b6653dc']}));
  assert.equal(result.status, NETWORK_STATUS.NETWORK_MISMATCH);
  assert.equal(result.policy, 'CONSERVATIVE_MULTI_NETWORK_REJECT');
  assert.deepEqual(result.reasons, ['SESSION_APPROVED_ADDITIONAL_NETWORKS_POLICY_REJECT']);
  assert.deepEqual(result.allowed, []);
  // The selected network IS among the approved ones; the rejection is about ambiguity, so it is recorded as such.
  assert.deepEqual(result.approved.map(item => item.network).sort(), ['Mainnet', 'Nile']);
  assert.equal(result.selected.network, 'Nile');

  const plain = await judge('Nile', wcAdapter({chains: ['tron:0x2b6653dc']}));
  assert.equal(plain.result.policy, undefined);
  assert.deepEqual(plain.result.reasons, ['WALLET_ON_DIFFERENT_KNOWN_NETWORK']);
});

test('should keep approved, selected, active and node networks as separate facts', async () => {
  const adapter = wcAdapter({chains: ['tron:0xcd8690dc'], network: async () => ({chainId: '0xcd8690dc'})});
  const {result} = await judge('Nile', adapter);
  assert.deepEqual(result.approved, [{chainId: '0xcd8690dc', network: 'Nile'}]);
  assert.deepEqual(result.selected, {chainId: '0xcd8690dc', network: 'Nile'});
  assert.deepEqual(result.active, {chainId: '0xcd8690dc', network: 'Nile'});
  assert.equal(result.node, 'MATCH');

  // Without wallet network(): active is unknown (null), never inferred from the session or the node.
  const noActive = await judge('Nile', wcAdapter({chains: ['tron:0xcd8690dc']}));
  assert.equal(noActive.result.active, null);
  assert.equal(noActive.result.status, NETWORK_STATUS.VERIFIED);
});

test('should combine session and official network() evidence and fail closed when they disagree', async () => {
  const agree = await judge('Nile', wcAdapter({chains: ['tron:0xcd8690dc'], network: async () => ({chainId: '0xcd8690dc'})}));
  assert.equal(agree.result.status, NETWORK_STATUS.VERIFIED);
  const disagree = await judge('Nile', wcAdapter({chains: ['tron:0xcd8690dc'], network: async () => ({chainId: '0x2b6653dc'})}));
  assert.equal(disagree.result.status, NETWORK_STATUS.NETWORK_MISMATCH);
});

test('should only make Nile eligible for the Owner workflow and never from Mainnet or Shasta', async () => {
  const served = {...SERVED, Shasta: healthy('Shasta')};
  const eligible = {};
  for (const name of ['Mainnet', 'Nile', 'Shasta']) {
    const {result} = await judge(name, wcAdapter({chains: [NETWORK_REGISTRY[name].caip2]}), nodeFetch(served));
    eligible[name] = isOwnerWorkflowEligible(result);
  }
  assert.deepEqual(eligible, {Mainnet: false, Nile: true, Shasta: false});
});

// ---- Evidence report (DN09) ----

test('should list the source behind each conclusion without addresses, topics or URIs', async () => {
  const {collected} = await judge('Mainnet', wcAdapter({expiry: 4_000_000_000}));
  assert.deepEqual(collected.evidence.map(item => item.kind), ['WALLET_SESSION', 'WALLET_NETWORK_API', 'NODE']);
  assert.deepEqual(collected.evidence.map(item => item.source), [
    EVIDENCE_SOURCE.ADAPTER_INTERNAL_SESSION, EVIDENCE_SOURCE.NOT_SUPPORTED_BY_ADAPTER, EVIDENCE_SOURCE.SERVER_GENESIS_ASSERTION,
  ]);
  const text = JSON.stringify(collected);
  assert.ok(!text.includes(ADDRESS));
  assert.ok(!text.includes('topic-not-reported'));
  assert.ok(!/wc:/.test(text));
});

// ---- Re-verification (DN07) ----

test('should void a verdict after disconnect, account change, chain switch and expiry', async () => {
  const {collected} = await judge('Nile', wcAdapter({chains: ['tron:0xcd8690dc'], expiry: 2000}));
  const state = {network: 'Nile', address: ADDRESS, expiresAt: collected.expiresAt};
  assert.equal(applyWalletEvent(state, {type: 'check'}, 1_999_000).blocked, false);
  assert.equal(applyWalletEvent(state, {type: 'check'}, 2_000_000).status, 'EXPIRED');
  assert.equal(applyWalletEvent(state, {type: 'disconnect'}, 1).status, 'DISCONNECTED');
  assert.equal(applyWalletEvent(state, {type: 'accountsChanged', accounts: ['TOther']}, 1).status, 'ACCOUNT_CHANGED');
  assert.equal(applyWalletEvent(state, {type: 'chainChanged', chainId: '0x2b6653dc'}, 1).status, 'NETWORK_MISMATCH');
  assert.equal(applyWalletEvent(state, {type: 'chainChanged', chainId: 'junk'}, 1).status, 'NETWORK_UNKNOWN');
});

test('should never produce a verified verdict for an unusable session snapshot', async () => {
  const snapshots = [
    {namespaces: {}}, {namespaces: {tron: {}}}, {namespaces: {tron: {chains: [null, 5, {}], accounts: [undefined]}}},
    {namespaces: {tron: {chains: ['tron:']}}},
  ];
  for (const snapshot of snapshots) {
    const {result} = await judge('Nile', {_wallet: {_session: snapshot}});
    assert.equal(result.status, NETWORK_STATUS.UNKNOWN);
    assert.deepEqual(result.allowed, []);
  }
});

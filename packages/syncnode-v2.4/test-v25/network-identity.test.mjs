import assert from 'node:assert/strict';
import test from 'node:test';
import {
  NETWORK_REGISTRY,
  NETWORK_STATUS,
  applyWalletEvent,
  chainIdFromGenesisBlockId,
  identifyNetwork,
  isOwnerWorkflowEligible,
  parseTronChainId,
  resolveNetworkStatus,
} from '../web/v25/network-identity.mjs';
import { networks as serverNetworks } from '../server/network-registry.mjs';

const ids = {Mainnet: '0x2b6653dc', Nile: '0xcd8690dc', Shasta: '0x94a9059e'};

test('registry chain ids agree with the server registry and the verified baseline', () => {
  for (const [name, chainId] of Object.entries(ids)) {
    assert.equal(NETWORK_REGISTRY[name].chainId, chainId);
    assert.equal(NETWORK_REGISTRY[name].caip2, 'tron:' + chainId);
  }
  for (const [name, server] of Object.entries(serverNetworks)) {
    assert.equal(NETWORK_REGISTRY[name].caip2, server.caip2, `${name} must match server/network-registry.mjs`);
  }
  assert.equal(NETWORK_REGISTRY.Nile.chainId === NETWORK_REGISTRY.Shasta.chainId, false);
});

test('parses chain id variants identically and rejects malformed input deterministically', () => {
  for (const variant of ['tron:0x2b6653dc', '0x2B6653DC', ' Mainnet ', 'mainnet', 'TRON:0x2b6653dc']) {
    assert.equal(parseTronChainId(variant), '0x2b6653dc');
  }
  for (const bad of ['', '   ', 'tron:', '0x12', 'tron:0xzzzzzzzz', 'tron:0x2b6653dc:extra', 3448148188, null, undefined, {}]) {
    assert.equal(parseTronChainId(bad), null);
  }
  assert.equal(identifyNetwork('tron:0x94a9059e').name, 'Shasta');
  assert.equal(identifyNetwork('tron:0xdeadbeef'), null);
  assert.equal(identifyNetwork(''), null);
});

test('derives chain id from a genesis block id only when it is a 64-hex id', () => {
  const block = '0'.repeat(56) + 'cd8690dc';
  assert.equal(chainIdFromGenesisBlockId(block), '0xcd8690dc');
  assert.equal(chainIdFromGenesisBlockId(block.toUpperCase()), '0xcd8690dc');
  for (const bad of ['cd8690dc', '0'.repeat(63), 'g'.repeat(64), null, undefined, 42]) {
    assert.equal(chainIdFromGenesisBlockId(bad), null);
  }
});

test('is VERIFIED only when wallet/session and node agree with the requested network', () => {
  for (const [name, chainId] of Object.entries(ids)) {
    const result = resolveNetworkStatus({requested: name, session: {sessionApproval: {chain: 'tron:' + chainId}}, nodeChainId: chainId});
    assert.equal(result.status, NETWORK_STATUS.VERIFIED);
    assert.equal(result.node, 'MATCH');
    assert.deepEqual(result.allowed, [...NETWORK_REGISTRY[name].uses]);
  }
});

test('session match without a node check is not VERIFIED and allows nothing', () => {
  const result = resolveNetworkStatus({requested: 'Mainnet', session: {sessionApproval: {chain: 'tron:0x2b6653dc'}}});
  assert.equal(result.status, NETWORK_STATUS.SESSION_MATCH_NODE_UNVERIFIED);
  assert.deepEqual(result.allowed, []);
  assert.equal(result.node, 'NOT_VERIFIED');
});

test('no reported network is UNKNOWN, never assumed to be the requested one (no silent Nile)', () => {
  for (const requested of ['Mainnet', 'Nile', 'Shasta']) {
    const result = resolveNetworkStatus({requested, session: {}});
    assert.equal(result.status, NETWORK_STATUS.UNKNOWN);
    assert.deepEqual(result.allowed, []);
  }
  assert.equal(resolveNetworkStatus({requested: 'Mainnet'}).status, NETWORK_STATUS.UNKNOWN);
  assert.equal(resolveNetworkStatus({requested: 'Mainnet', session: {chainId: 'not-a-chain'}}).status, NETWORK_STATUS.UNKNOWN);
});

test('rejects a wallet on a different known network and names the actual network', () => {
  const result = resolveNetworkStatus({requested: 'Mainnet', session: {sessionApproval: {chain: 'tron:0xcd8690dc'}}, nodeChainId: '0x2b6653dc'});
  assert.equal(result.status, NETWORK_STATUS.NETWORK_MISMATCH);
  assert.deepEqual(result.allowed, []);
  assert.equal(result.observed[0].network, 'Nile');
});

test('an unrecognised wallet network is unsupported, and any extra namespace chain breaks consistency', () => {
  assert.equal(
    resolveNetworkStatus({requested: 'Nile', session: {chainId: 'tron:0xdeadbeef'}, nodeChainId: '0xcd8690dc'}).status,
    NETWORK_STATUS.UNSUPPORTED_NETWORK,
  );
  const multi = resolveNetworkStatus({
    requested: 'Nile',
    session: {namespaces: {tron: {chains: ['tron:0xcd8690dc', 'tron:0x2b6653dc'], accounts: []}}},
    nodeChainId: '0xcd8690dc',
  });
  assert.equal(multi.status, NETWORK_STATUS.NETWORK_MISMATCH);
});

test('reads chains from CAIP-10 accounts without retaining the address', () => {
  const result = resolveNetworkStatus({
    requested: 'Nile',
    session: {namespaces: {tron: {chains: [], accounts: ['tron:0xcd8690dc:TZGYYyLtqn29dxtGqpN2xxPQRkuDJjNFrg']}}},
    nodeChainId: '0xcd8690dc',
  });
  assert.equal(result.status, NETWORK_STATUS.VERIFIED);
  assert.ok(!JSON.stringify(result).includes('TZGYY'));
});

test('node genesis mismatch fails closed even when the wallet agrees', () => {
  const result = resolveNetworkStatus({requested: 'Nile', session: {chainId: '0xcd8690dc'}, nodeChainId: '0x2b6653dc'});
  assert.equal(result.status, NETWORK_STATUS.NETWORK_MISMATCH);
  assert.equal(result.node, 'MISMATCH');
  assert.equal(resolveNetworkStatus({requested: 'Nile', session: {chainId: '0xcd8690dc'}, nodeChainId: 'zzz'}).status, NETWORK_STATUS.UNKNOWN);
});

test('unsupported or malformed requested network never reaches a verdict and does not fall back', () => {
  for (const requested of ['Devnet', '', undefined, null, '__proto__', 'constructor', 7]) {
    const result = resolveNetworkStatus({requested, session: {chainId: '0xcd8690dc'}, nodeChainId: '0xcd8690dc'});
    assert.equal(result.status, NETWORK_STATUS.UNSUPPORTED_NETWORK);
    assert.equal(result.network, null);
    assert.deepEqual(result.allowed, []);
  }
});

test('Owner workflow eligibility is Nile-only and never granted by Mainnet or Shasta verification', () => {
  const verified = name => resolveNetworkStatus({requested: name, session: {chainId: ids[name]}, nodeChainId: ids[name]});
  assert.equal(isOwnerWorkflowEligible(verified('Nile')), true);
  assert.equal(isOwnerWorkflowEligible(verified('Mainnet')), false);
  assert.equal(isOwnerWorkflowEligible(verified('Shasta')), false);
  assert.equal(isOwnerWorkflowEligible(resolveNetworkStatus({requested: 'Nile', session: {chainId: ids.Nile}})), false);
  assert.equal(isOwnerWorkflowEligible(null), false);
  for (const name of Object.keys(ids)) assert.ok(!verified(name).allowed.some(use => /OWNER|SIGN|BROADCAST|APPROVAL/i.test(use)));
});

test('wallet events that change network, account or validity block the session', () => {
  const state = {network: 'Mainnet', address: 'TAddr1', expiresAt: 10_000};
  assert.equal(applyWalletEvent(state, {type: 'chainChanged', chainId: 'tron:0x2b6653dc'}, 1).blocked, false);
  const moved = applyWalletEvent(state, {type: 'chainChanged', chainId: 'tron:0xcd8690dc'}, 1);
  assert.deepEqual([moved.status, moved.blocked], ['NETWORK_MISMATCH', true]);
  assert.equal(applyWalletEvent(state, {type: 'chainChanged', chainId: 'junk'}, 1).status, 'NETWORK_UNKNOWN');
  assert.equal(applyWalletEvent(state, {type: 'accountsChanged', accounts: ['TAddr1']}, 1).blocked, false);
  assert.equal(applyWalletEvent(state, {type: 'accountsChanged', accounts: ['TAddr2']}, 1).status, 'ACCOUNT_CHANGED');
  assert.equal(applyWalletEvent(state, {type: 'accountsChanged', accounts: []}, 1).status, 'DISCONNECTED');
  assert.equal(applyWalletEvent(state, {type: 'disconnect'}, 1).status, 'DISCONNECTED');
  assert.equal(applyWalletEvent(state, {type: 'session_expire'}, 1).status, 'EXPIRED');
  assert.equal(applyWalletEvent(state, {type: 'noop'}, 10_000).status, 'EXPIRED');
  assert.equal(applyWalletEvent(null, {type: 'chainChanged', chainId: 'tron:0xcd8690dc'}, 1).blocked, true);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { createReadScheduler, createWalletChain } from '../server/tron-wallet-chain.mjs';

test('429 backs off within each network queue and stops after the third attempt', async () => {
  let clock = 0;
  const delays = [];
  const reads = createReadScheduler({now: () => clock, sleep: async ms => { delays.push(ms); clock += ms; }});
  await assert.rejects(reads.run(() => { throw Error('RPC rate limited (HTTP 429)'); }), {status: 429});
  assert.deepEqual(delays, [750, 1500]);
  assert.deepEqual(reads.snapshot().requests, 3);
  await reads.run(() => 1);
  assert.equal(delays.at(-1), 3000);
});

test('concurrent reads share a successful chain identity check until expiry', async () => {
  let clock = 1;
  let checks = 0;
  const now = () => clock;
  const reads = createReadScheduler({now, minIntervalMs: 0});
  const chain = createWalletChain('Mainnet', {now, reads, chain: {
    async assertChain() { checks++; },
    async getAccount() { return {}; },
  }});
  await Promise.all([chain.health(), chain.health(), chain.authority('41eca9bc828a3005b9a3b909f2cc5c2a54794de05f')]);
  assert.equal(checks, 1);
  clock += 300_001;
  await chain.health();
  assert.equal(checks, 2);
});

const accountAddress = '41' + '17'.repeat(20);
const keys = [{address: accountAddress, weight: 1}];
const operations = '00'.repeat(31) + '01';
const active = {id: 3, threshold: 1, keys, operations, permission_name: 'fixture'};
function authorityChain(network, account, assertChain = async () => {}) {
  return createWalletChain(network, {
    reads: createReadScheduler({minIntervalMs: 0}),
    chain: {assertChain, getAccount: async () => account},
  });
}

test('RC2 exposes Witness and Active operations on both verified networks', async () => {
  for (const network of ['Mainnet', 'Nile']) {
    const result = await authorityChain(network, {
      address: accountAddress,
      owner_permission: {threshold: '1', keys},
      witness_permission: {id: 1, type: 1, threshold: 1, keys},
      active_permission: [active],
    }).authority(accountAddress);
    assert.equal(result.activated, true);
    assert.deepEqual(result.permissions.map(({id, type}) => ({id, type})), [
      {id: 0, type: 'Owner'}, {id: 3, type: 'Active'}, {id: 1, type: 'Witness'},
    ]);
    assert.equal(result.permissions[1].operations, operations);
  }
});

test('RC2 only defaults omitted permissions and rejects malformed or partial upstream responses', async () => {
  assert.deepEqual(await authorityChain('Nile', {}).authority(accountAddress), {activated: false, permissions: []});
  const defaulted = await authorityChain('Nile', {address: accountAddress}).authority(accountAddress);
  assert.deepEqual(defaulted.permissions.map(({id}) => id), [0, 2]);

  const malformed = [
    [],
    {balance: 0},
    {address: '41' + '28'.repeat(20)},
    {address: accountAddress, owner_permission: null},
    {address: accountAddress, owner_permission: {threshold: true, keys}},
    {address: accountAddress, witness_permission: null},
    {address: accountAddress, active_permission: {}},
    {address: accountAddress, active_permission: []},
    {address: accountAddress, active_permission: [null]},
    {address: accountAddress, active_permission: [active, active]},
    {address: accountAddress, active_permission: [{...active, operations: 'ff'}]},
    {address: accountAddress, active_permission: [{...active, keys: []}]},
    {address: accountAddress, active_permission: [{...active, keys: [...keys, ...keys]}]},
    {address: accountAddress, active_permission: [{...active, threshold: 2}]},
  ];
  for (const response of malformed) {
    await assert.rejects(authorityChain('Nile', response).authority(accountAddress), {status: 502});
  }
  await assert.rejects(authorityChain('Nile', {Error: 'synthetic upstream failure'}).authority(accountAddress), {status: 502});
});

test('RC2 does not read account permissions after a network identity mismatch', async () => {
  let accountReads = 0;
  const chain = createWalletChain('Mainnet', {chain: {
    async assertChain() { throw Error('synthetic Nile response on Mainnet'); },
    async getAccount() { accountReads++; return {}; },
  }});
  await assert.rejects(chain.authority(accountAddress), /synthetic Nile response/);
  assert.equal(accountReads, 0);
});

test('RC2 account details preserve public quantities and scope reads to verified Mainnet and Nile', async () => {
  const account = {
    address: accountAddress, balance: '9007199254740993', create_time: 123,
    frozenV2: [{amount: 10}, {type: 'ENERGY', amount: '20'}, {type: 'TRON_POWER', amount: 5}],
    active_permission: [active],
  };
  for (const network of ['Mainnet', 'Nile']) {
    const calls = [];
    const chain = createWalletChain(network, {
      reads: createReadScheduler({minIntervalMs: 0}),
      chain: {
        async assertChain() { calls.push('identity'); },
        async getAccount() { calls.push('account'); return account; },
        async http(endpoint, body) {
          calls.push(endpoint);
          assert.deepEqual(body, {address: accountAddress, visible: false});
          return {NetUsed: 2, freeNetUsed: '3', NetLimit: 10, freeNetLimit: '20', EnergyUsed: 4, EnergyLimit: 40};
        },
      },
    });
    const details = await chain.accountInfo(accountAddress);
    assert.deepEqual(calls, ['identity', 'account', 'wallet/getaccountresource']);
    assert.equal(details.balanceSun, '9007199254740993');
    assert.equal(details.activated, true);
    assert.equal(details.createdAt, 123);
    assert.deepEqual(details.staked, {bandwidthSun: '10', energySun: '20', tronPowerSun: '5', totalSun: '35'});
    assert.deepEqual(details.resources, {bandwidth: {used: 5, limit: 30}, energy: {used: 4, limit: 40}});
    assert.deepEqual(details.permissions, {ownerThreshold: 1, ownerKeys: 1, activeGroups: 1});
  }
});

test('RC2 account details distinguish inactive accounts, bad permissions and invalid resource data', async () => {
  const inactive = await authorityChain('Nile', {}).accountInfo(accountAddress);
  assert.equal(inactive.activated, false);
  assert.equal(inactive.permissions, null);
  await assert.rejects(authorityChain('Nile', {address: accountAddress, active_permission: []})
    .accountInfo(accountAddress), {status: 502});
  for (const [account, resources] of [
    [{address: accountAddress, balance: Number.MAX_SAFE_INTEGER + 1}, {}],
    [{address: accountAddress, frozenV2: null}, {}],
    [{address: accountAddress}, {EnergyUsed: false}],
    [{address: accountAddress}, {Error: 'upstream rejected'}],
  ]) {
    const chain = createWalletChain('Mainnet', {reads: createReadScheduler({minIntervalMs: 0}), chain: {
      async assertChain() {},
      async getAccount() { return account; },
      async http() { return resources; },
    }});
    await assert.rejects(chain.accountInfo(accountAddress), {status: 502});
  }
});

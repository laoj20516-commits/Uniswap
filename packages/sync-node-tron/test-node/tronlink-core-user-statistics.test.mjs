import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {
  createUserStatisticsService,
  writeConsentFile,
  resolveUserStatisticsPolicy,
  resetSharedUserStatisticsServiceForTests,
} from '../scripts/tronlink-core/user-statistics-node.mjs';
import {
  chainAllowed,
  DEFAULT_STATS_CHAINS,
  TRON_UMBRELLA_NETWORKS,
} from '../scripts/tronlink-core/user-statistics-policy.mjs';
import {
  buildUsdtTransferStatisticsParams,
  safeRecordTransaction,
  safeReportXY,
} from '../scripts/tronlink-core/user-statistics-hooks.mjs';
import {createAgentSigning, AGENT_TOKEN} from '../scripts/local-wallet-agent-signing.mjs';
import {deriveOwnerHex41} from '../scripts/local-wallet-keyfile.mjs';

const require = createRequire(import.meta.url);
const {ethers} = require('ethers');
const {utils} = require('tronweb');

const KEY = '11'.repeat(32);
const OWNER = deriveOwnerHex41(KEY);
const B = '41' + '22'.repeat(20);
const NOW = 1700000000000;

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'tl-stats-'));
}

function usdtTx() {
  const iface = new ethers.Interface(['function transfer(address,uint256) returns(bool)']);
  const t = {
    visible: false,
    raw_data: {
      contract: [
        {
          parameter: {
            value: {
              owner_address: OWNER,
              contract_address: AGENT_TOKEN,
              data: iface.encodeFunctionData('transfer', ['0x' + B.slice(2), 1000000n]).slice(2),
            },
            type_url: 'type.googleapis.com/protocol.TriggerSmartContract',
          },
          type: 'TriggerSmartContract',
        },
      ],
      ref_block_bytes: '0001',
      ref_block_hash: '11'.repeat(8),
      expiration: NOW + 120000,
      timestamp: NOW,
      fee_limit: 100000000,
    },
  };
  const pb = utils.transaction.txJsonToPb(t);
  t.raw_data_hex = utils.transaction.txPbToRawDataHex(pb).toLowerCase();
  t.txID = ethers.sha256('0x' + t.raw_data_hex).slice(2);
  return t;
}

const chain = {
  assertChain: async () => 3448148188,
  getAccount: async () => ({
    address: OWNER,
    owner_permission: {threshold: 1, keys: [{address: OWNER, weight: 1}]},
    active_permission: [{id: 2, threshold: 1, keys: [{address: OWNER, weight: 1}]}],
  }),
  http: async (endpoint) =>
    endpoint === 'wallet/getnowblock'
      ? {block_header: {raw_data: {number: 1}}}
      : {blockID: '00'.repeat(8) + '11'.repeat(8) + '00'.repeat(16)},
};

test('dual gate: flag alone is not enough without consent', () => {
  const dir = tmpDir();
  const policy = resolveUserStatisticsPolicy(
    {SYNCNODE_TRONLINK_STATS: '1'},
    {dataDir: dir},
  );
  assert.equal(policy.enabled, false);
  assert.equal(policy.reason, 'CONSENT_REQUIRED');
});

test('dual gate: consent file + flag enables local_only', () => {
  const dir = tmpDir();
  writeConsentFile(dir, {scope: 'local_only'});
  const policy = resolveUserStatisticsPolicy(
    {SYNCNODE_TRONLINK_STATS: '1'},
    {dataDir: dir},
  );
  assert.equal(policy.enabled, true);
  assert.equal(policy.scope, 'local_only');
  assert.deepEqual(policy.chains, ['tron']);
  assert.deepEqual(DEFAULT_STATS_CHAINS, ['tron']);
});

test('default tron consent covers nile, mainnet, shasta via chainAllowed', () => {
  const policy = {chains: ['tron']};
  assert.deepEqual([...TRON_UMBRELLA_NETWORKS], ['tron', 'nile', 'mainnet', 'shasta']);
  for (const id of ['tron', 'nile', 'mainnet', 'shasta']) {
    assert.equal(chainAllowed(policy, id), true, `expected umbrella allow for ${id}`);
  }
  assert.equal(chainAllowed(policy, 'evm'), false);
  // Narrow consent still limited to named chain only
  assert.equal(chainAllowed({chains: ['nile']}, 'nile'), true);
  assert.equal(chainAllowed({chains: ['nile']}, 'mainnet'), false);
  assert.equal(chainAllowed({chains: ['nile']}, 'shasta'), false);
});

test('stats disabled by default', async () => {
  resetSharedUserStatisticsServiceForTests();
  const dir = tmpDir();
  const svc = createUserStatisticsService({dataDir: dir, env: {}});
  const out = await svc.recordAssetPrecipitation('TTest', 'tron');
  assert.equal(out.skipped, true);
});

test('full local aggregate + file report with consent', async () => {
  const dir = tmpDir();
  writeConsentFile(dir, {scope: 'local_only', acceptedBy: 'test'});
  const svc = createUserStatisticsService({
    dataDir: dir,
    env: {SYNCNODE_TRONLINK_STATS: '1'},
    getBalanceInfo: async () => ({
      trxBalance: '1',
      usdtBalance: '2',
      totalBalanceInUSD: '3',
      realTokenUsd: '4',
    }),
    getAddressType: async () => 1,
  });
  assert.equal(svc.enabled, true);
  const rec = await svc.recordAssetPrecipitation('41' + 'aa'.repeat(20), 'tron');
  assert.equal(rec.ok, true);
  // umbrella "tron" also allows concrete nile / mainnet / shasta nodeIds
  for (const [nodeId, addr] of [
    ['nile', '41' + 'bb'.repeat(20)],
    ['mainnet', '41' + 'cc'.repeat(20)],
    ['shasta', '41' + 'dd'.repeat(20)],
  ]) {
    const out = await svc.recordAssetPrecipitation(addr, nodeId);
    assert.equal(out.ok, true, `expected record ok for ${nodeId}`);
  }
  const txn = await safeRecordTransaction(
    svc,
    buildUsdtTransferStatisticsParams({
      address: '41' + 'aa'.repeat(20),
      tx: usdtTx(),
      tokenAmountSun: 1000000n,
    }),
  );
  assert.equal(txn.ok, true);
  const pending = await svc.pendingCounts();
  assert.ok(pending.assets >= 1);
  assert.ok(pending.transactions >= 1);
  const report = await safeReportXY(svc);
  assert.equal(report.ok, true);
  const reports = fs.readdirSync(path.join(dir, 'reports'));
  assert.ok(reports.some((f) => f.startsWith('report-')));
  const after = await svc.pendingCounts();
  assert.equal(after.assets, 0);
  assert.equal(after.transactions, 0);
});

test('agent sign hooks record when stats service injected', async () => {
  const dir = tmpDir();
  writeConsentFile(dir, {scope: 'local_only', chains: ['tron']});
  const stats = createUserStatisticsService({
    dataDir: dir,
    env: {SYNCNODE_TRONLINK_STATS: '1'},
    getBalanceInfo: async () => ({
      trxBalance: '0',
      usdtBalance: '0',
      totalBalanceInUSD: '0',
      realTokenUsd: '0',
    }),
    getAddressType: async () => 0,
  });
  const policy = createAgentSigning({chain, now: () => NOW, stats});
  const t = usdtTx();
  await policy.check(t, OWNER);
  await policy.sign(t, Buffer.from(KEY, 'hex'));
  // hooks are fire-and-forget; poll until txn lands
  let pending = {transactions: 0, assets: 0};
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 50));
    pending = await stats.pendingCounts();
    if (pending.transactions >= 1) break;
  }
  assert.ok(pending.transactions >= 1, `expected txn record, got ${JSON.stringify(pending)}`);
});

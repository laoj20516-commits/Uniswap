import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { TRC20_TRANSFER_TOPIC } from '../scripts/native-permission-core.mjs';
import {
  DEPOSIT_STATUS,
  INDEX_STATUS,
  createMemoryIndexStore,
  createSolidSource,
  decodeTransferLog,
  depositsOfReceipt,
  indexSolidBlocks,
} from '../scripts/v33-indexer.mjs';

const require = createRequire(import.meta.url);
const { ethers } = require('ethers');

const TOKEN = '41eca9bc828a3005b9a3b909f2cc5c2a54794de05f';
const OTHER_TOKEN = '41' + '0f'.repeat(20);
/** Watched targets = vault C (route B), not the virtual business id. */
const C = '41' + '77'.repeat(20);
const C2 = '41' + '78'.repeat(20);
const SENDER = '41' + '55'.repeat(20);
const STRANGER = '41' + '66'.repeat(20);
const ZERO = '41' + '00'.repeat(20);
const GENESIS = '00'.repeat(32);
const CHECKPOINT = 'cc'.repeat(32);
const watched = new Set([C, C2]);
const isWatched = (h) => watched.has(h);

const word = (hex41) => '0'.repeat(24) + hex41.slice(2);
const amountHex = (n) => BigInt(n).toString(16).padStart(64, '0');
const transferLog = ({ emitter = TOKEN, from = SENDER, to = C, amount = 1_000n } = {}) => ({
  address: emitter.slice(2),
  topics: [TRC20_TRANSFER_TOPIC, word(from), word(to)],
  data: amountHex(amount),
});
const txId = (n) => ethers.id(`tx-${n}`).slice(2);
const blockId = (h, fork = '') => ethers.id(`block-${h}${fork}`).slice(2);
const receipt = (id, height, logs, patch = {}) => ({ id, blockNumber: height, receipt: { result: 'SUCCESS' }, log: logs, ...patch });

test('should use the shared Transfer topic constant', () => {
  assert.equal(TRC20_TRANSFER_TOPIC, ethers.id('Transfer(address,address,uint256)').slice(2));
});

test('should decode only well-formed TRC20 Transfer logs', () => {
  assert.deepEqual(decodeTransferLog(transferLog()), { emitterHex41: TOKEN, fromHex41: SENDER, toHex41: C, amount: 1_000n });
  assert.deepEqual(decodeTransferLog({ ...transferLog(), address: TOKEN }).emitterHex41, TOKEN, '41-prefixed emitter');
  const l = transferLog();
  for (const bad of [
    { ...l, topics: l.topics.slice(0, 2) },
    { ...l, topics: [...l.topics, word(C)] },
    { ...l, topics: [ethers.id('Approval(address,address,uint256)').slice(2), l.topics[1], l.topics[2]] },
    { ...l, data: l.data.slice(1) },
    { ...l, data: l.data + '00' },
    { ...l, topics: [l.topics[0], 'ff' + l.topics[1].slice(2), l.topics[2]] },
    { ...l, address: 'zz' },
    null,
  ]) {
    assert.equal(decodeTransferLog(bad), null, JSON.stringify(bad));
  }
});

test('should take deposits to watched vault C by raw log position and ignore unwatched recipients', () => {
  const r = receipt(txId(1), 100, [
    transferLog({ emitter: OTHER_TOKEN }),
    transferLog({ amount: 5n }),
    transferLog({ to: STRANGER }),
    transferLog({ to: C2, amount: 7n }),
    transferLog({ amount: 0n }),
    transferLog({ from: ZERO, amount: 9n }),
  ]);
  const deposits = depositsOfReceipt(r, { tokenHex41: TOKEN, isWatched });
  assert.deepEqual(deposits.map((d) => [d.logIndex, d.toHex41, d.amount, d.status]), [
    [1, C, 5n, DEPOSIT_STATUS.CONFIRMED],
    [3, C2, 7n, DEPOSIT_STATUS.CONFIRMED],
    [5, C, 9n, DEPOSIT_STATUS.QUARANTINED],
  ]);
  assert.equal(deposits[2].quarantineReason, 'MINT');

  for (const patch of [{ result: 'FAILED' }, { receipt: { result: 'OUT_OF_ENERGY' } }, { receipt: undefined }, { id: 'nothex' }]) {
    assert.deepEqual(depositsOfReceipt({ ...r, ...patch }, { tokenHex41: TOKEN, isWatched }), [], JSON.stringify(patch));
  }
});

/** Fake solidified chain: heights 100..(100+n-1), one TRC20 tx and one plain TRX transfer per block. */
function fakeChain(n = 6, { genesis = GENESIS, checkpoint = CHECKPOINT } = {}) {
  const blocks = new Map();
  const receipts = new Map();
  for (let i = 0; i < n; i += 1) {
    const h = 100 + i;
    const id = txId(h);
    blocks.set(h, {
      height: h,
      blockId: blockId(h),
      parentId: blockId(h - 1),
      transactions: [{ txId: id, contractType: 'TriggerSmartContract' }, { txId: txId(`trx-${h}`), contractType: 'TransferContract' }],
    });
    receipts.set(h, [receipt(id, h, [transferLog({ amount: BigInt(h) })])]);
  }
  const calls = [];
  const source = {
    head: 100 + n - 1,
    failNext: null,
    fingerprint: async () => ({ genesisBlockId: genesis, checkpointBlockId: checkpoint }),
    solidHead: async () => source.head,
    solidBlock: async (h) => {
      calls.push(['block', h]);
      if (source.failNext === 'block') throw Error('HTTP 429');
      return blocks.get(h) ?? null;
    },
    solidReceipts: async (h) => {
      calls.push(['receipts', h]);
      if (source.failNext === 'receipts') throw Error('fetch failed');
      return receipts.get(h) ?? null;
    },
  };
  return { source, blocks, receipts, calls };
}

const CONFIG = { network: 'nile', genesisBlockId: GENESIS, checkpointHeight: 50, checkpointBlockId: CHECKPOINT, tokenAddress: TOKEN, startBlock: 101, isWatched };
const run = (source, store, patch = {}) => indexSolidBlocks({ source, store, config: { ...CONFIG, ...patch.config }, maxBlocks: patch.maxBlocks ?? 100 });

test('should index solidified blocks once, book each confirmed deposit once and advance the cursor', async () => {
  const { source } = fakeChain();
  const store = createMemoryIndexStore();
  const r = await run(source, store);
  assert.deepEqual(r, { status: INDEX_STATUS.CAUGHT_UP, reason: null, height: 105 });
  assert.deepEqual(store.deposits().map((d) => d.blockHeight), [101, 102, 103, 104, 105], 'starts at startBlock');
  assert.deepEqual(store.getCursor('nile'), { height: 105, blockId: blockId(105) });
  assert.equal(store.journals().length, 5);
  assert.equal(store.outbox().length, 5);

  const again = await run(source, store);
  assert.equal(again.status, INDEX_STATUS.CAUGHT_UP);
  assert.equal(store.deposits().length, 5, 're-running books nothing twice');
  assert.equal(store.journals().length, 5);
});

test('should stop at maxBlocks and resume from the stored cursor', async () => {
  const { source } = fakeChain();
  const store = createMemoryIndexStore();
  assert.deepEqual(await run(source, store, { maxBlocks: 2 }), { status: INDEX_STATUS.PARTIAL, reason: null, height: 102 });
  assert.deepEqual(await run(source, store, { maxBlocks: 2 }), { status: INDEX_STATUS.PARTIAL, reason: null, height: 104 });
  assert.deepEqual(await run(source, store), { status: INDEX_STATUS.CAUGHT_UP, reason: null, height: 105 });
  assert.equal(store.deposits().length, 5);
});

test('should not move past a block whose contract receipts are incomplete', async () => {
  const { source, receipts } = fakeChain();
  const store = createMemoryIndexStore();
  const saved = receipts.get(103);
  receipts.set(103, []);
  assert.deepEqual(await run(source, store), { status: INDEX_STATUS.STOPPED, reason: 'RECEIPTS_INCOMPLETE', height: 102 });
  receipts.set(103, null);
  assert.equal((await run(source, store)).reason, 'RECEIPTS_INCOMPLETE');
  assert.equal(store.getCursor('nile').height, 102);

  receipts.set(103, saved);
  assert.equal((await run(source, store)).status, INDEX_STATUS.CAUGHT_UP);
  assert.equal(store.deposits().length, 5, 'no block skipped');
});

test('should not require receipts for plain TRX transfers in the block', async () => {
  const { source, blocks } = fakeChain(3);
  blocks.get(101).transactions.push({ txId: txId('trx-extra'), contractType: 'TransferContract' });
  const store = createMemoryIndexStore();
  assert.equal((await run(source, store)).status, INDEX_STATUS.CAUGHT_UP);
});

test('should halt instead of overwriting when solidified history does not chain', async () => {
  const { source, blocks } = fakeChain();
  const store = createMemoryIndexStore();
  blocks.set(103, { ...blocks.get(103), parentId: blockId(102, '-fork') });
  assert.deepEqual(await run(source, store), { status: INDEX_STATUS.HALTED, reason: 'SOLID_HISTORY_CONFLICT', height: 102 });
  assert.deepEqual(store.deposits().map((d) => d.blockHeight), [101, 102]);
});

test('should halt when a receipt claims another block', async () => {
  const { source, receipts } = fakeChain(3);
  receipts.set(101, [receipt(txId(101), 999, [transferLog()])]);
  const store = createMemoryIndexStore();
  assert.deepEqual(await run(source, store), { status: INDEX_STATUS.HALTED, reason: 'RECEIPT_BLOCK_MISMATCH', height: 100 });
  assert.equal(store.deposits().length, 0);
});

test('should refuse to index a node whose network fingerprint differs', async () => {
  const { source, calls } = fakeChain(3, { genesis: 'ee'.repeat(32) });
  const store = createMemoryIndexStore();
  assert.deepEqual(await run(source, store), { status: INDEX_STATUS.HALTED, reason: 'NETWORK_MISMATCH', height: 100 });
  assert.equal(calls.length, 0, 'no block read before the fingerprint matched');

  const moved = fakeChain(3, { checkpoint: 'dd'.repeat(32) });
  assert.equal((await run(moved.source, createMemoryIndexStore())).reason, 'NETWORK_MISMATCH');
});

test('should keep the cursor when the node is unreachable or rate limited', async () => {
  const { source } = fakeChain();
  const store = createMemoryIndexStore();
  await run(source, store, { maxBlocks: 2 });
  for (const where of ['block', 'receipts']) {
    source.failNext = where;
    assert.deepEqual(await run(source, store), { status: INDEX_STATUS.STOPPED, reason: 'RPC_UNCERTAIN', height: 102 });
  }
  source.failNext = null;
  source.solidHead = async () => {
    throw Error('timeout');
  };
  assert.equal((await run(source, store)).reason, 'RPC_UNCERTAIN');
  assert.equal(store.getCursor('nile').height, 102);
});

test('should refuse a misconfigured indexer and a store gap', async () => {
  const { source } = fakeChain();
  await assert.rejects(run(source, createMemoryIndexStore(), { config: { tokenAddress: 'nope' } }), /tokenAddress/);
  await assert.rejects(run(source, createMemoryIndexStore(), { config: { startBlock: 0 } }), /startBlock/);
  const store = createMemoryIndexStore();
  await run(source, store, { maxBlocks: 1 });
  assert.throws(() => store.commitBlock({ network: 'nile', height: 103, blockId: blockId(103), parentId: blockId(102), deposits: [] }), /does not follow/);
});

test('should read only walletsolidity endpoints through the java-tron source adapter', async () => {
  const seen = [];
  const replies = {
    'walletsolidity/getnowblock': { block_header: { raw_data: { number: 101 } } },
    'walletsolidity/getblockbynum:0': { blockID: GENESIS },
    'walletsolidity/getblockbynum:50': { blockID: CHECKPOINT },
    'walletsolidity/getblockbynum:101': {
      blockID: blockId(101),
      block_header: { raw_data: { number: 101, parentHash: blockId(100) } },
      transactions: [{ txID: txId(101), raw_data: { contract: [{ type: 'TriggerSmartContract' }] } }],
    },
    'walletsolidity/getblockbynum:102': { blockID: blockId(102), block_header: { raw_data: { number: 7 } } },
    'walletsolidity/gettransactioninfobyblocknum:101': [receipt(txId(101), 101, [transferLog()])],
    'walletsolidity/gettransactioninfobyblocknum:102': {},
    'walletsolidity/gettransactioninfobyblocknum:103': 'garbage',
  };
  const http = async (endpoint, body) => {
    seen.push(endpoint);
    return replies[body?.num === undefined ? endpoint : `${endpoint}:${body.num}`];
  };
  const source = createSolidSource({ http, checkpointHeight: 50 });
  assert.deepEqual(await source.fingerprint(), { genesisBlockId: GENESIS, checkpointBlockId: CHECKPOINT });
  assert.equal(await source.solidHead(), 101);
  assert.deepEqual(await source.solidBlock(101), {
    height: 101,
    blockId: blockId(101),
    parentId: blockId(100),
    transactions: [{ txId: txId(101), contractType: 'TriggerSmartContract' }],
  });
  assert.equal(await source.solidBlock(102), null, 'a block reporting another height is unavailable');
  assert.equal((await source.solidReceipts(101)).length, 1);
  assert.deepEqual(await source.solidReceipts(102), [], 'java-tron answers {} for a block without receipts');
  assert.equal(await source.solidReceipts(103), null);
  assert.ok(seen.every((e) => e.startsWith('walletsolidity/')), seen.join(','));

  const store = createMemoryIndexStore();
  const r = await indexSolidBlocks({ source, store, config: { ...CONFIG, startBlock: 101 } });
  assert.deepEqual(r, { status: INDEX_STATUS.CAUGHT_UP, reason: null, height: 101 });
  assert.equal(store.deposits()[0].amount, 1_000n);
});

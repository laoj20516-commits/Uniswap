import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  NILE_GENESIS_BLOCK_ID,
  deploymentReceiptProblem,
  parseCheckpoint,
  parseSolidBlock,
  verifyNileNetwork,
  waitSolidDeployment,
} from '../scripts/v33-network.mjs';

const CP = { height: 1000, blockId: 'ab'.repeat(32) };
const TX = '11'.repeat(32);
const CONTRACT = '41' + 'cd'.repeat(20);

/** Fake walletsolidity: blocks by height, a head, and per-call transaction / receipt replies. */
function fakeChain({ genesis = NILE_GENESIS_BLOCK_ID, blocks = { [CP.height]: CP.blockId }, headHeight = 2000, tx = [], info = [] } = {}) {
  const calls = [];
  let txCall = 0;
  let infoCall = 0;
  return {
    calls,
    async http(endpoint, body) {
      calls.push(endpoint);
      if (endpoint === 'walletsolidity/getblockbynum') {
        if (body.num === 0) return { blockID: genesis, block_header: { raw_data: {} } };
        const id = blocks[body.num];
        return id ? { blockID: id, block_header: { raw_data: { number: body.num } } } : {};
      }
      if (endpoint === 'walletsolidity/getnowblock') return { blockID: 'ee'.repeat(32), block_header: { raw_data: { number: headHeight } } };
      if (endpoint === 'walletsolidity/gettransactionbyid') return tx[Math.min(txCall++, tx.length - 1)] ?? {};
      if (endpoint === 'walletsolidity/gettransactioninfobyid') return info[Math.min(infoCall++, info.length - 1)] ?? {};
      throw Error('unexpected endpoint ' + endpoint);
    },
  };
}

const deployTx = (over = {}) => ({ txID: TX, ret: [{ contractRet: 'SUCCESS' }], raw_data: { contract: [{ type: 'CreateSmartContract' }] }, ...over });
const deployInfo = (over = {}) => ({ id: TX, blockNumber: 1500, receipt: { result: 'SUCCESS', energy_usage_total: 9 }, fee: 5, contract_address: CONTRACT, ...over });
const noSleep = async () => {};

describe('v33-network', () => {
  it('should parse a stable checkpoint and reject string heights, height 0 and malformed block ids', () => {
    assert.deepEqual(parseCheckpoint({ height: 7, blockId: '0x' + 'AB'.repeat(32) }), { height: 7, blockId: 'ab'.repeat(32) });
    for (const bad of [undefined, null, [], { height: '7', blockId: 'ab'.repeat(32) }, { height: 0, blockId: 'ab'.repeat(32) }, { height: 7, blockId: 'ab' }, { height: 7 }]) {
      assert.throws(() => parseCheckpoint(bad), /checkpoint/, JSON.stringify(bad));
    }
  });

  it('should read the genesis block without raw_data.number but require the height everywhere else', () => {
    assert.deepEqual(parseSolidBlock({ blockID: NILE_GENESIS_BLOCK_ID, block_header: { raw_data: {} } }, 0), { height: 0, blockId: NILE_GENESIS_BLOCK_ID });
    assert.equal(parseSolidBlock({ blockID: CP.blockId, block_header: { raw_data: {} } }, 5), null);
    assert.equal(parseSolidBlock({ blockID: CP.blockId, block_header: { raw_data: { number: 6 } } }, 5), null);
    assert.equal(parseSolidBlock({}, 0), null);
  });

  it('should verify the pinned genesis and the configured checkpoint and keep the solid head as separate evidence', async () => {
    const chain = fakeChain();
    const n = await verifyNileNetwork(chain, { checkpoint: CP });
    assert.equal(n.genesisBlockId, NILE_GENESIS_BLOCK_ID);
    assert.equal(n.checkpointHeight, CP.height);
    assert.equal(n.checkpointBlockId, CP.blockId);
    assert.deepEqual(n.solidHeadEvidence, { height: 2000, blockId: 'ee'.repeat(32) });
    assert.equal(chain.calls.every((e) => e.startsWith('walletsolidity/')), true, 'only solidified data is read');
  });

  it('should refuse a different genesis, a checkpoint above the solid head, a mismatched or missing checkpoint block', async () => {
    await assert.rejects(verifyNileNetwork(fakeChain({ genesis: '00'.repeat(32) }), { checkpoint: CP }), /pinned Nile genesis/);
    await assert.rejects(verifyNileNetwork(fakeChain({ headHeight: 999 }), { checkpoint: CP }), /above the solid head/);
    await assert.rejects(verifyNileNetwork(fakeChain({ blocks: { [CP.height]: 'cd'.repeat(32) } }), { checkpoint: CP }), /not the configured/);
    await assert.rejects(verifyNileNetwork(fakeChain({ blocks: {} }), { checkpoint: CP }), /did not return a solid block/);
    await assert.rejects(verifyNileNetwork(fakeChain(), { checkpoint: { height: '1000', blockId: CP.blockId } }), /height/);
  });

  it('should accept only a solidified, successful CreateSmartContract receipt that names a contract', () => {
    assert.equal(deploymentReceiptProblem(deployTx(), deployInfo(), { txId: TX, solidHeight: 2000 }), null);
    assert.match(deploymentReceiptProblem(deployTx(), deployInfo(), { txId: TX, solidHeight: 1499 }), /not solidified/);
    assert.match(deploymentReceiptProblem(deployTx(), deployInfo({ receipt: { result: 'OUT_OF_ENERGY' } }), { txId: TX, solidHeight: 2000 }), /execution result/);
    assert.match(deploymentReceiptProblem(deployTx({ raw_data: { contract: [{ type: 'TriggerSmartContract' }] } }), deployInfo(), { txId: TX, solidHeight: 2000 }), /CreateSmartContract/);
    assert.match(deploymentReceiptProblem(deployTx(), deployInfo({ contract_address: undefined }), { txId: TX, solidHeight: 2000 }), /no created contract/);
    assert.match(deploymentReceiptProblem(deployTx({ txID: '22'.repeat(32) }), deployInfo(), { txId: TX, solidHeight: 2000 }), /not the recorded/);
  });

  it('should wait until walletsolidity has the deployment, throw on a definite failure and return null on timeout', async () => {
    const landed = await waitSolidDeployment(fakeChain({ tx: [{}, {}, deployTx()], info: [deployInfo()] }), TX, { sleep: noSleep });
    assert.deepEqual(landed, { contractHex41: CONTRACT, blockNumber: 1500, solidHeight: 2000, energy: 9, feeSun: 5 });

    await assert.rejects(
      waitSolidDeployment(fakeChain({ tx: [deployTx()], info: [deployInfo({ receipt: { result: 'REVERT' } })] }), TX, { sleep: noSleep }),
      /execution result is REVERT/,
    );
    assert.equal(await waitSolidDeployment(fakeChain({ tx: [{}] }), TX, { rounds: 3, sleep: noSleep }), null);
    assert.equal(await waitSolidDeployment(fakeChain({ tx: [deployTx()], info: [deployInfo()], headHeight: 1400 }), TX, { rounds: 3, sleep: noSleep }), null);
  });
});

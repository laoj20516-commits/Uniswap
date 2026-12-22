import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import {
  assertPendingDeployState,
  clearPendingDeploy,
  collectRebuildEvidence,
  decideDeployResume,
  persistPendingDeploy,
  rebuildVerdict,
  refBlockCandidate,
  resumePendingDeploy,
} from '../scripts/v33-deploy-resume.mjs';

const TX = 'ab'.repeat(32);
const BUILD_HEAD = 72_400_010;
const REF = 72_400_008;
const REF_ID = '00000000045' + 'f'.repeat(5) + '1122334455667788' + '9'.repeat(32);
const EXP = 1_700_000_060_000;
const BLOCK_MS = 3000;
/** ref block at EXP - 60 s; blocks every 3 s. */
const tsOf = (n) => EXP - 60_000 + (n - REF) * BLOCK_MS;

const unsignedTx = (expiration = EXP) => ({
  txID: TX,
  raw_data_hex: '0a01',
  raw_data: {
    expiration,
    ref_block_bytes: (REF & 0xffff).toString(16).padStart(4, '0'),
    ref_block_hash: REF_ID.slice(16, 32),
    contract: [{ type: 'CreateSmartContract' }],
  },
});
const pending = (over = {}) => ({ txID: TX, expiration: EXP, buildHeadBlock: BUILD_HEAD, unsignedTx: unsignedTx(), ...over });

/** First block whose parent timestamp ≥ EXP: parent ts(n-1) ≥ EXP ⇔ n-1 ≥ REF + 20. */
const END = REF + 21;

function scannedBlocks(from, to, { txIn = null } = {}) {
  const out = [];
  for (let n = from; n <= to; n += 1) out.push({ number: n, timestampMs: tsOf(n), txIDs: n === txIn ? [TX] : ['cd'.repeat(32)] });
  return out;
}
const cleanEvidence = (over = {}) => ({
  queryErrors: [],
  lookups: { fullTx: false, fullInfo: false, solidTx: false, solidInfo: false },
  solidHead: { height: END + 30, timestampMs: tsOf(END + 30) },
  refBlock: { number: REF, blockId: REF_ID, timestampMs: tsOf(REF), verified: true },
  scannedBlocks: scannedBlocks(REF + 1, END),
  ...over,
});

/** Fake node: solid blocks REF … headHeight, optional tx placement, optional failing endpoints / conflicts. */
function fakeChain({ headHeight = END + 30, txIn = null, failing = [], found = [], dropBlock = null, refId = REF_ID, status = 'NOT_FOUND' } = {}) {
  const block = (n) => ({
    blockID: n === REF ? refId : n.toString(16).padStart(16, '0') + 'aa'.repeat(24),
    block_header: { raw_data: { number: n, timestamp: tsOf(n) } },
    ...(n === txIn ? { transactions: [{ txID: TX }] } : {}),
  });
  return {
    async chainStatus() {
      if (failing.includes('chainStatus')) throw Error('chainStatus timeout');
      return { status };
    },
    async http(endpoint, body) {
      if (failing.includes(endpoint)) throw Error(`${endpoint} ETIMEDOUT`);
      if (endpoint.endsWith('gettransactionbyid')) return found.includes(endpoint) ? { txID: TX } : {};
      if (endpoint.endsWith('gettransactioninfobyid')) return found.includes(endpoint) ? { id: TX } : {};
      if (endpoint === 'walletsolidity/getnowblock') return block(headHeight);
      if (endpoint === 'walletsolidity/getblockbynum') return body.num <= headHeight ? block(body.num) : {};
      if (endpoint === 'walletsolidity/getblockbylimitnext') {
        const list = [];
        for (let n = body.startNum; n < Math.min(body.endNum, headHeight + 1); n += 1) if (n !== dropBlock) list.push(block(n));
        return { block: list };
      }
      throw Error('unexpected endpoint ' + endpoint);
    },
  };
}

describe('v33-deploy-resume', () => {
  let dir;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'v33-resume-'));
  });
  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('should refuse a pending state without the original unsigned transaction', () => {
    assert.throws(() => assertPendingDeployState({ txID: TX, expiration: 1 }), /unsignedTx missing/);
    assert.throws(
      () => assertPendingDeployState({ txID: TX, expiration: 1, unsignedTx: { txID: '00'.repeat(32), raw_data_hex: 'aa', raw_data: { expiration: 1 } } }),
      /≠ state.txID/,
    );
  });

  it('should treat query failure as wait and an expired NOT_FOUND only as verify_absence — never rebuild directly', () => {
    const dead = pending();
    const after = EXP + 120_000;
    assert.equal(decideDeployResume({ state: dead, status: null, queryError: 'ETIMEDOUT', nowMs: after }).action, 'wait');
    assert.equal(decideDeployResume({ state: dead, status: 'NOT_FOUND', queryError: 'ETIMEDOUT', nowMs: after }).action, 'wait');
    assert.equal(decideDeployResume({ state: dead, status: 'NOT_FOUND', nowMs: after }).action, 'verify_absence');
    assert.equal(decideDeployResume({ state: dead, status: 'NOT_FOUND', nowMs: EXP - 1 }).action, 'wait');
    assert.equal(decideDeployResume({ state: dead, status: 'PENDING', nowMs: after }).action, 'wait');
    assert.equal(decideDeployResume({ state: dead, status: 'SUCCESS', nowMs: after }).action, 'resolved');
    assert.equal(decideDeployResume({ state: dead, status: 'FAILED', nowMs: after }).action, 'failed');
  });

  it('should derive the ref block from ref_block_bytes and the recorded build head', () => {
    assert.equal(refBlockCandidate(pending()), REF);
    assert.equal(refBlockCandidate(pending({ buildHeadBlock: undefined })), null);
  });

  it('should allow a rebuild only when every absence condition holds', () => {
    const v = rebuildVerdict({ state: pending(), evidence: cleanEvidence() });
    assert.equal(v.action, 'rebuild', v.reason);
    assert.deepEqual(v.scannedRange, [REF + 1, END]);
  });

  it('should WAIT or MANUAL_REVIEW whenever absence evidence is incomplete or conflicting', () => {
    const cases = [
      ['query error', cleanEvidence({ queryErrors: ['walletsolidity/getnowblock: ETIMEDOUT'] }), 'wait'],
      ['solid time not past expiration', cleanEvidence({ solidHead: { height: END + 30, timestampMs: EXP } }), 'wait'],
      ['scan stops before the end block', cleanEvidence({ scannedBlocks: scannedBlocks(REF + 1, END - 1) }), 'wait'],
      ['full node sees the tx', cleanEvidence({ lookups: { fullTx: true, fullInfo: false, solidTx: false, solidInfo: false } }), 'manual_review'],
      ['solidity sees the receipt', cleanEvidence({ lookups: { fullTx: false, fullInfo: false, solidTx: false, solidInfo: true } }), 'manual_review'],
      ['lookup missing', cleanEvidence({ lookups: { fullTx: false, fullInfo: false, solidTx: false } }), 'manual_review'],
      ['ref block hash mismatch', cleanEvidence({ refBlock: { number: REF, blockId: REF_ID, timestampMs: tsOf(REF), verified: false } }), 'manual_review'],
      ['gap in scan', cleanEvidence({ scannedBlocks: scannedBlocks(REF + 1, END).filter((b) => b.number !== REF + 5) }), 'manual_review'],
      ['txID inside a scanned block', cleanEvidence({ scannedBlocks: scannedBlocks(REF + 1, END, { txIn: REF + 7 }) }), 'manual_review'],
      ['tx included in the last block before parent time ≥ expiration', cleanEvidence({ scannedBlocks: scannedBlocks(REF + 1, END, { txIn: END }) }), 'manual_review'],
      ['scan above the solid head', cleanEvidence({ solidHead: { height: END - 1, timestampMs: EXP + 1 } }), 'manual_review'],
    ];
    for (const [name, evidence, want] of cases) {
      assert.equal(rebuildVerdict({ state: pending(), evidence }).action, want, name);
    }
    assert.equal(rebuildVerdict({ state: pending({ buildHeadBlock: undefined }), evidence: cleanEvidence() }).action, 'manual_review');
  });

  it('should collect complete evidence from a healthy node and reach a rebuild verdict', async () => {
    const evidence = await collectRebuildEvidence(fakeChain(), pending());
    assert.deepEqual(evidence.queryErrors, []);
    assert.equal(evidence.refBlock.verified, true);
    assert.equal(evidence.scannedBlocks.at(-1).number, END);
    assert.equal(rebuildVerdict({ state: pending(), evidence }).action, 'rebuild');
  });

  it('should not reach a rebuild verdict from a degraded node', async () => {
    const verdictFor = async (opts) => rebuildVerdict({ state: pending(), evidence: await collectRebuildEvidence(fakeChain(opts), pending()) }).action;
    assert.equal(await verdictFor({ failing: ['walletsolidity/getblockbylimitnext'] }), 'wait');
    assert.equal(await verdictFor({ failing: ['wallet/gettransactioninfobyid'] }), 'wait');
    assert.equal(await verdictFor({ dropBlock: REF + 4 }), 'wait');
    assert.equal(await verdictFor({ headHeight: REF + 10 }), 'wait');
    assert.equal(await verdictFor({ txIn: REF + 3 }), 'manual_review');
    assert.equal(await verdictFor({ found: ['wallet/gettransactionbyid'] }), 'manual_review');
    assert.equal(await verdictFor({ refId: '00'.repeat(32) }), 'manual_review');
  });

  it('should keep the pending file and refuse to rebuild unless absence is proven', async () => {
    const file = path.join(dir, 'cache', 'deploy-state.json');
    const quiet = () => {};
    persistPendingDeploy(file, pending());
    await assert.rejects(resumePendingDeploy(fakeChain({ dropBlock: REF + 2 }), file, pending(), { log: quiet }), /WAIT/);
    assert.equal(fs.existsSync(file), true);
    assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).absenceCheck.verdict.action, 'wait');
    await assert.rejects(resumePendingDeploy(fakeChain({ found: ['walletsolidity/gettransactionbyid'] }), file, pending(), { log: quiet }), /MANUAL_REVIEW/);
    assert.equal(fs.existsSync(file), true);
    await assert.rejects(resumePendingDeploy(fakeChain({ failing: ['chainStatus'] }), file, pending(), { log: quiet }), /do not resend/);
    assert.equal(fs.existsSync(file), true);

    assert.equal(await resumePendingDeploy(fakeChain(), file, pending(), { log: quiet }), null);
    assert.equal(fs.existsSync(file), false);
    const archived = fs.readdirSync(path.dirname(file)).find((f) => f.includes('proven-absent'));
    assert.equal(JSON.parse(fs.readFileSync(path.join(path.dirname(file), archived), 'utf8')).absenceCheck.verdict.action, 'rebuild');
  });

  it('should persist unsignedTx and buildHeadBlock atomically before any caller can broadcast', () => {
    const file = path.join(dir, 'cache', 'deploy-state.json');
    assert.throws(() => persistPendingDeploy(file, pending({ buildHeadBlock: undefined })), /buildHeadBlock/);
    assert.equal(fs.existsSync(file), false);
    persistPendingDeploy(file, pending());
    const onDisk = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.equal(onDisk.unsignedTx.txID, TX);
    assert.equal(onDisk.buildHeadBlock, BUILD_HEAD);
    const archived = clearPendingDeploy(file, 'deployed');
    assert.equal(fs.existsSync(file), false);
    assert.equal(JSON.parse(fs.readFileSync(archived, 'utf8')).txID, TX);
  });
});

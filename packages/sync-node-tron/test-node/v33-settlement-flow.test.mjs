import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { TRC20_TRANSFER_TOPIC } from '../scripts/native-permission-core.mjs';
import { NILE_CHAIN_ID, NILE_VAULT_C, watchedDepositHex41s } from '../scripts/virtual-address-core.mjs';
import { batchPayloadHash, deploymentDomainOf, newBusinessId, vaultInterface } from '../scripts/v33-core.mjs';
import {
  SETTLEMENT_STATUS,
  approveBatchCalldata,
  confirmSettlementPlan,
  createPasskeyChallenge,
  createSettlementPlan,
  executeBatchCalldata,
  markExecuted,
  proposeBatchCalldata,
  recordOwnerApproval,
  settlementPlanHash,
  verifyExecutedSettlement,
} from '../scripts/v33-settlement-flow.mjs';

const require = createRequire(import.meta.url);
const { ethers } = require('ethers');

const TOKEN = '41eca9bc828a3005b9a3b909f2cc5c2a54794de05f';
const VAULT = NILE_VAULT_C.hex41;
const K1 = '41' + 'a1'.repeat(20);
const K2 = '41' + 'a2'.repeat(20);
const K3 = '41' + 'a3'.repeat(20);
const R1 = '41' + 'b1'.repeat(20);
const R2 = '41' + 'b2'.repeat(20);
const R3 = '41' + 'b3'.repeat(20);
const OWNERS = [K1, K2, K3];
const DEADLINE = 1_800_000_000;
const DOMAIN = deploymentDomainOf({
  network: 'nile',
  genesisBlockId: '00'.repeat(32),
  checkpointHeight: 1,
  checkpointBlockId: 'cc'.repeat(32),
});

function basePlan(patch = {}) {
  return createSettlementPlan({
    network: 'nile',
    vaultHex41: VAULT,
    tokenHex41: TOKEN,
    depositIds: ['deposit-001'],
    batchId: newBusinessId(() => Buffer.alloc(32, 7)),
    deadline: DEADLINE,
    maxItems: 10,
    maxTotal: 1_000_000n,
    items: [
      { payableId: 'p1', recipient: R1, amountUnits: '50' },
      { payableId: 'p2', recipient: R2, amountUnits: '30' },
      { payableId: 'p3', recipient: R3, amountUnits: '20' },
    ],
    virtualBusinessId: '411cd0003aa1d04336de69f4adbb6d25e043211dda',
    ...patch,
  });
}

function withPasskey(plan) {
  const challenge = createPasskeyChallenge(plan.planHash, () => Buffer.alloc(16, 9));
  const r = confirmSettlementPlan(plan, {
    credentialId: 'cred-1',
    challenge,
    assertionVerified: true,
    confirmedAtMs: (DEADLINE - 60) * 1000,
  });
  assert.equal(r.ok, true, r.reason);
  return r.plan;
}

function withTwoApprovals(plan) {
  let p = plan;
  for (const owner of [K1, K2]) {
    const r = recordOwnerApproval(p, { ownerHex41: owner, ownersHex41: OWNERS, approvedAtMs: (DEADLINE - 30) * 1000 });
    assert.equal(r.ok, true, r.reason);
    p = r.plan;
  }
  return p;
}

test('should pin Nile registry deposit watch targets to vault C only', () => {
  assert.deepEqual(watchedDepositHex41s({ chainId: NILE_CHAIN_ID }), [NILE_VAULT_C.hex41]);
});

test('should create a plan bound to deposits and refuse duplicate payable ids', () => {
  const plan = basePlan();
  assert.equal(plan.status, SETTLEMENT_STATUS.AWAITING_PASSKEY);
  assert.equal(plan.total, 100n);
  assert.equal(plan.recipientsHex41.length, 3);
  assert.match(plan.planHash, /^0x[0-9a-f]{64}$/);
  assert.throws(
    () =>
      basePlan({
        items: [
          { payableId: 'p1', recipient: R1, amountUnits: '1' },
          { payableId: 'p1', recipient: R2, amountUnits: '1' },
        ],
      }),
    /payableId/,
  );
});

test('should require a verified passkey confirmation before collecting owner signatures', () => {
  const plan = basePlan();
  const challenge = createPasskeyChallenge(plan.planHash, () => Buffer.alloc(16, 1));
  assert.equal(confirmSettlementPlan(plan, { credentialId: 'c', challenge, assertionVerified: false, confirmedAtMs: 1 }).ok, false);
  assert.equal(recordOwnerApproval(plan, { ownerHex41: K1, ownersHex41: OWNERS, approvedAtMs: 1 }).ok, false);

  const confirmed = withPasskey(plan);
  assert.equal(confirmed.status, SETTLEMENT_STATUS.AWAITING_SIGNATURES);
  assert.equal(confirmed.passkey.planHash, plan.planHash);
  assert.equal(confirmSettlementPlan(confirmed, { credentialId: 'c', challenge, assertionVerified: true, confirmedAtMs: 1 }).ok, false);
});

test('should reach READY only after two distinct current owners approve', () => {
  let plan = withPasskey(basePlan());
  const one = recordOwnerApproval(plan, { ownerHex41: K1, ownersHex41: OWNERS, approvedAtMs: (DEADLINE - 10) * 1000 });
  assert.equal(one.ok, true);
  assert.equal(one.plan.status, SETTLEMENT_STATUS.AWAITING_SIGNATURES);
  assert.equal(recordOwnerApproval(one.plan, { ownerHex41: K1, ownersHex41: OWNERS, approvedAtMs: (DEADLINE - 9) * 1000 }).ok, false);
  assert.equal(recordOwnerApproval(one.plan, { ownerHex41: '41' + 'ff'.repeat(20), ownersHex41: OWNERS, approvedAtMs: (DEADLINE - 9) * 1000 }).ok, false);

  const two = recordOwnerApproval(one.plan, { ownerHex41: K3, ownersHex41: OWNERS, approvedAtMs: (DEADLINE - 8) * 1000 });
  assert.equal(two.ok, true);
  assert.equal(two.plan.status, SETTLEMENT_STATUS.READY);
  assert.equal(two.plan.approvals.length, 2);
});

test('should build propose/approve/execute calldata matching the vault ABI', () => {
  const plan = withTwoApprovals(withPasskey(basePlan()));
  const { payloadHash, data: proposeData } = proposeBatchCalldata(plan, { epoch: 0n, deploymentDomain: DOMAIN, validUntil: DEADLINE });
  assert.equal(
    proposeData,
    vaultInterface.encodeFunctionData('proposeBatch', [
      plan.batchId,
      plan.recipientsHex41.map((r) => '0x' + r.slice(2)),
      plan.amounts,
      BigInt(DEADLINE),
    ]),
  );
  assert.equal(
    payloadHash,
    batchPayloadHash({
      deploymentDomain: DOMAIN,
      vault: plan.vaultHex41,
      token: plan.tokenHex41,
      epoch: 0n,
      batchId: plan.batchId,
      recipients: plan.recipientsHex41,
      amounts: plan.amounts,
      validUntil: DEADLINE,
    }),
  );
  assert.equal(approveBatchCalldata(plan.batchId), vaultInterface.encodeFunctionData('approveBatch', [plan.batchId]));
  assert.equal(executeBatchCalldata(plan.batchId), vaultInterface.encodeFunctionData('executeBatch', [plan.batchId]));
});

test('should verify a solidified executeBatch receipt end-to-end through the flow states', () => {
  const plan0 = withTwoApprovals(withPasskey(basePlan()));
  const { payloadHash } = proposeBatchCalldata(plan0, { epoch: 0n, deploymentDomain: DOMAIN, validUntil: DEADLINE });
  const data = executeBatchCalldata(plan0.batchId);
  const rawHex = '0a02abcd' + plan0.vaultHex41 + data.slice(2);
  const txID = ethers.sha256('0x' + rawHex).slice(2);
  const tx = {
    txID,
    raw_data_hex: rawHex,
    raw_data: {
      fee_limit: 100_000_000,
      contract: [
        {
          type: 'TriggerSmartContract',
          parameter: { value: { owner_address: K1, contract_address: plan0.vaultHex41, data: data.slice(2) } },
        },
      ],
    },
    ret: [{ contractRet: 'SUCCESS' }],
  };
  const word = (hex41) => '0'.repeat(24) + hex41.slice(2);
  const transfer = (to, amount) => ({
    address: plan0.tokenHex41.slice(2),
    topics: [TRC20_TRANSFER_TOPIC, word(plan0.vaultHex41), word(to)],
    data: BigInt(amount).toString(16).padStart(64, '0'),
  });
  const { data: evData, topics } = vaultInterface.encodeEventLog(vaultInterface.getEvent('BatchExecuted'), [
    plan0.batchId,
    payloadHash,
    plan0.total,
  ]);
  const info = {
    id: txID,
    blockNumber: 400,
    receipt: { result: 'SUCCESS' },
    log: [
      transfer(R1, 50n),
      transfer(R2, 30n),
      transfer(R3, 20n),
      { address: plan0.vaultHex41.slice(2), topics: topics.map((t) => t.slice(2)), data: evData.slice(2) },
    ],
  };

  const executed = markExecuted(plan0, { txId: txID });
  assert.equal(executed.ok, true);
  assert.equal(executed.plan.status, SETTLEMENT_STATUS.EXECUTED);

  const verified = verifyExecutedSettlement(executed.plan, { tx, info, solidHeight: 500, payloadHash });
  assert.equal(verified.ok, true, verified.reason);
  assert.equal(verified.plan.status, SETTLEMENT_STATUS.RECEIPT_VERIFIED);

  const bad = verifyExecutedSettlement(executed.plan, {
    tx,
    info: { ...info, log: [transfer(R1, 50n), { address: plan0.vaultHex41.slice(2), topics: topics.map((t) => t.slice(2)), data: evData.slice(2) }] },
    solidHeight: 500,
    payloadHash,
  });
  assert.equal(bad.ok, false);
  assert.equal(bad.plan.status, SETTLEMENT_STATUS.FAILED);
});

test('should keep settlementPlanHash stable for the same inputs', () => {
  const plan = basePlan();
  assert.equal(
    settlementPlanHash({
      network: plan.network,
      vaultHex41: plan.vaultHex41,
      tokenHex41: plan.tokenHex41,
      batchId: plan.batchId,
      recipientsHex41: plan.recipientsHex41,
      amounts: plan.amounts,
      total: plan.total,
      deadline: plan.deadline,
      depositIds: plan.depositIds,
    }),
    plan.planHash,
  );
});

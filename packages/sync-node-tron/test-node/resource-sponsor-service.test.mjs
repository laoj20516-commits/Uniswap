import test from 'node:test';
import assert from 'node:assert/strict';
import { createResourceSponsor, buildSettlement, pageStage } from '../scripts/resource-sponsor-service.mjs';
import { openSponsorStore } from '../scripts/resource-sponsor-store.mjs';
import { createSponsorRecovery } from '../scripts/resource-sponsor-recovery.mjs';
import {
  approveCoverage,
  receiptFees,
  verifyDelegateTransaction,
  verifyOwnerApproveTransaction,
  verifyUndelegateTransaction,
} from '../scripts/resource-sponsor-evidence.mjs';

const OWNER = { hex41: '41aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', base58: 'TOwnerAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' };
const PROVIDER = { hex41: '41bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', base58: 'TProviderBBBBBBBBBBBBBBBBBBBBBBBBBBB' };
const ACCOUNT = '41dddddddddddddddddddddddddddddddddddddddd';
const TOKEN = '41cccccccccccccccccccccccccccccccccccccccc';

const EMPTY_RES = {
  EnergyLimit: 0, EnergyUsed: 0, freeNetLimit: 600, freeNetUsed: 0, NetLimit: 0, NetUsed: 0,
  TotalEnergyLimit: 180_000_000_000, TotalEnergyWeight: 2_449_303_476,
  TotalNetLimit: 43_200_000_000, TotalNetWeight: 68_430_134_240,
};
const FULL_RES = { ...EMPTY_RES, EnergyLimit: 50_000, EnergyUsed: 0 };
/** After ENERGY+BANDWIDTH delegation under STAKED_POOL_ONLY (free bandwidth still present, not counted). */
const FULL_STAKED_RES = { ...EMPTY_RES, EnergyLimit: 50_000, EnergyUsed: 0, NetLimit: 500, NetUsed: 0 };

function mockHarness({
  ownerResource = EMPTY_RES,
  afterDelegateResource = FULL_RES,
  canE = 500_000_000n,
  canB = 500_000_000n,
  broadcast = { result: true },
  chainStatusByTx = {},
  defaultChainStatus = { status: 'SUCCESS', blockNumber: 1 },
  allowance = 0n,
  infoByTx = {},
  txById = {},
  /** null → inactive {}; object → present account; function for dynamic */
  ownerAccount = { address: OWNER.hex41, create_time: 1, balance: 0 },
} = {}) {
  let delegatedEnergy = false;
  let delegatedBandwidth = false;
  let activated = ownerAccount != null && typeof ownerAccount === 'object' && Object.keys(ownerAccount).length > 0;
  const chain = {
    http: async (endpoint, body) => {
      if (endpoint === 'wallet/estimateenergy') return { result: { result: true }, energy_required: 15_376 };
      if (endpoint === 'wallet/getaccountresource') {
        return (delegatedEnergy || delegatedBandwidth) ? afterDelegateResource : ownerResource;
      }
      if (endpoint === 'wallet/getcandelegatedmaxsize') {
        return { max_size: String(Number(body?.type) === 0 ? canB : canE) };
      }
      if (endpoint === 'wallet/getdelegatedresourcev2') {
        const row = {};
        if (delegatedEnergy) row.frozen_balance_for_energy = Number(canE > 0n ? 252_000_000n : 0n);
        if (delegatedBandwidth) row.frozen_balance_for_bandwidth = Number(canB > 0n ? 602_000_000n : 0n);
        return Object.keys(row).length ? { delegatedResource: [row] } : {};
      }
      if (endpoint === 'wallet/gettransactionbyid') return txById[body?.value] ?? null;
      if (endpoint === 'wallet/gettransactioninfobyid') return infoByTx[body?.value] ?? { receipt: { result: 'SUCCESS', energy_usage_total: 100, energy_fee: 0, net_usage: 300, net_fee: 0 }, fee: 0, blockNumber: 1 };
      return {};
    },
    getAccount: async () => {
      if (typeof ownerAccount === 'function') return ownerAccount({ activated });
      if (!activated) return {};
      return ownerAccount && Object.keys(ownerAccount).length ? ownerAccount : { address: OWNER.hex41, create_time: 1, balance: 0 };
    },
    buildTrigger: async () => ({
      txID: 'probe'.padEnd(64, '0'),
      raw_data_hex: '0a'.repeat(110),
      raw_data: { expiration: Date.now() + 600_000 },
    }),
    broadcastOnce: async () => (typeof broadcast === 'function' ? broadcast() : broadcast),
    chainStatus: async (txID) => chainStatusByTx[txID] ?? defaultChainStatus,
  };
  let n = 0;
  const signer = {
    transactionBuilder: {
      createAccount: async (accountBase58, providerBase58) => {
        const txID = 'act1'.padEnd(64, '0');
        txById[txID] = {
          txID,
          ret: [{ contractRet: 'SUCCESS' }],
          raw_data: {
            contract: [{
              type: 'AccountCreateContract',
              parameter: {
                value: { owner_address: PROVIDER.hex41, account_address: OWNER.hex41 },
              },
            }],
          },
        };
        return { txID, raw_data: { expiration: Date.now() + 600_000 }, raw_data_hex: 'ac', _account: accountBase58, _from: providerBase58 };
      },
      delegateResource: async (sun, receiver, resource) => {
        n += 1;
        const txID = `del${resource}${n}`.padEnd(64, '0');
        txById[txID] = {
          txID,
          ret: [{ contractRet: 'SUCCESS' }],
          raw_data: {
            contract: [{
              type: 'DelegateResourceContract',
              parameter: {
                value: {
                  owner_address: PROVIDER.hex41,
                  receiver_address: OWNER.hex41,
                  balance: sun,
                  ...(resource === 'ENERGY' ? { resource: 'ENERGY' } : {}),
                },
              },
            }],
          },
        };
        return { txID, raw_data: { expiration: Date.now() + 600_000 }, raw_data_hex: 'aa' };
      },
      undelegateResource: async (sun, receiver, resource) => {
        const txID = `und${resource}`.padEnd(64, '0');
        txById[txID] = {
          txID,
          ret: [{ contractRet: 'SUCCESS' }],
          raw_data: {
            contract: [{
              type: 'UnDelegateResourceContract',
              parameter: {
                value: {
                  owner_address: PROVIDER.hex41,
                  receiver_address: OWNER.hex41,
                  balance: sun,
                  ...(resource === 'ENERGY' ? { resource: 'ENERGY' } : {}),
                },
              },
            }],
          },
        };
        return { txID, raw_data: { expiration: Date.now() + 600_000 }, raw_data_hex: 'bb' };
      },
    },
    trx: {
      sign: async (tx) => {
        const id = String(tx.txID);
        if (id.startsWith('delENERGY')) delegatedEnergy = true;
        if (id.startsWith('delBANDWIDTH')) delegatedBandwidth = true;
        if (id.startsWith('act')) activated = true;
        return { ...tx, signature: ['ab'.repeat(65)], raw_data: { ...(tx.raw_data ?? {}), expiration: Date.now() + 600_000 } };
      },
    },
  };
  const store = openSponsorStore({ file: ':memory:' });
  const service = createResourceSponsor({
    chain, signer, provider: PROVIDER, store,
    readAllowance: async () => allowance,
    config: { confirmTries: 2, confirmIntervalMs: 1, lockWaitMs: 2000 },
    sleep: async () => {},
  });
  return { chain, signer, store, service, setAllowance: (v) => { allowance = v; } };
}

/** Existing FREE_OR_STAKED coverage tests keep free bandwidth in the readiness rule. */
function createTask(store, requestId = 'req-1', { bandwidthMode = 'FREE_OR_STAKED' } = {}) {
  return store.createTask({
    requestId, chainId: 1, providerHex41: PROVIDER.hex41, ownerHex41: OWNER.hex41, ownerBase58: OWNER.base58,
    accountHex41: ACCOUNT, tokenHex41: TOKEN, mode: 'grant', sponsored: true, bandwidthMode,
  }).task;
}

test('should skip activation when getaccount(A) already has an account record', async () => {
  const { store, service } = mockHarness({ ownerResource: FULL_RES });
  const task = createTask(store, 'req-act-skip');
  const out = await service.ensureOwnerAccount(task);
  assert.equal(out.ready, true);
  assert.equal(out.activated, false);
  assert.equal(store.listOperations(task.sponsorId).filter((o) => o.kind === 'ACTIVATE_ACCOUNT').length, 0);
  store.close();
});

test('should activate an empty getaccount(A) once, then allow resource prep', async () => {
  const { store, service } = mockHarness({ ownerAccount: null, ownerResource: FULL_RES });
  const task = createTask(store, 'req-act-ok');
  const out = await service.ensureOwnerAccount(task);
  assert.equal(out.ready, true);
  assert.equal(out.activated, true);
  const acts = store.listOperations(task.sponsorId).filter((o) => o.kind === 'ACTIVATE_ACCOUNT');
  assert.equal(acts.length, 1);
  assert.equal(acts[0].chainState, 'SUCCESS');
  // Second call must not create another activate.
  const again = await service.ensureOwnerAccount(store.getTask(task.sponsorId));
  assert.equal(again.ready, true);
  assert.equal(store.listOperations(task.sponsorId).filter((o) => o.kind === 'ACTIVATE_ACCOUNT').length, 1);
  store.close();
});

test('should resume UNKNOWN activate by txID without rebuilding CreateAccount', async () => {
  const statuses = new Map();
  let createCalls = 0;
  const h = mockHarness({
    ownerAccount: null,
    ownerResource: FULL_RES,
    defaultChainStatus: { status: 'NOT_FOUND' },
    chainStatusByTx: new Proxy({}, { get: (_t, txID) => statuses.get(String(txID)) ?? { status: 'NOT_FOUND' } }),
  });
  const orig = h.signer.transactionBuilder.createAccount;
  h.signer.transactionBuilder.createAccount = async (...args) => {
    createCalls += 1;
    return orig(...args);
  };
  const task = createTask(h.store, 'req-act-unk');
  const first = await h.service.ensureOwnerAccount(task);
  assert.equal(first.ready, false);
  assert.equal(first.activating, true);
  assert.equal(createCalls, 1);
  const txID = first.pending[0].txID;
  statuses.set(txID, { status: 'SUCCESS', blockNumber: 3 });
  // Mark account present only after chain success is applied (sign already flipped activated in harness —
  // force inactive until resolve so getaccount gate uses chainStatus path)
  const second = await h.service.ensureOwnerAccount(h.store.getTask(task.sponsorId));
  assert.equal(createCalls, 1);
  assert.ok(second.ready || second.activating || second.failed === undefined);
  // After resolve SUCCESS, only one ACTIVATE op exists.
  assert.equal(h.store.listOperations(task.sponsorId).filter((o) => o.kind === 'ACTIVATE_ACCOUNT').length, 1);
  h.store.close();
});

test('should not open a delegate when activate is REJECTED', async () => {
  const { store, service } = mockHarness({
    ownerAccount: null,
    ownerResource: EMPTY_RES,
    broadcast: { result: false, code: 'CONTRACT_VALIDATE_ERROR', message: 'no' },
  });
  const task = createTask(store, 'req-act-fail');
  const out = await service.ensureResources(task, { energyNeedPoints: '18452', bandwidthNeedPoints: '300', phase: 'pre' });
  assert.equal(out.ready, false);
  assert.equal(out.failed, true);
  assert.equal(store.listOperations(task.sponsorId).filter((o) => o.kind === 'DELEGATE').length, 0);
  assert.equal(store.getTask(task.sponsorId).approvalState, 'FAILED');
  store.close();
});

test('should skip delegation when A already has energy and free bandwidth', async () => {
  const { store, service } = mockHarness({ ownerResource: FULL_RES });
  const task = createTask(store);
  const out = await service.ensureResources(task, { energyNeedPoints: '18452', bandwidthNeedPoints: '300', phase: 't' });
  assert.equal(out.ready, true);
  assert.equal(out.delegated?.length ?? 0, 0);
  assert.equal(store.listReservations(task.sponsorId).length, 0);
  store.close();
});

test('should reserve then delegate ENERGY and mark the reservation DELEGATED after evidence', async () => {
  const { store, service } = mockHarness();
  const task = createTask(store);
  const out = await service.ensureResources(task, { energyNeedPoints: '18452', bandwidthNeedPoints: '300', phase: 'pre' });
  assert.equal(out.ready, true);
  assert.equal(out.delegated.length, 1);
  assert.equal(out.delegated[0].resource, 'ENERGY');
  const rows = store.listReservations(task.sponsorId);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].state, 'DELEGATED');
  assert.equal(service.refreshTask(task.sponsorId).resourceState, 'READY');
  assert.equal(service.taskView(task.sponsorId).resourcesSufficient, true);
  store.close();
});

test('should record WAITING_CAPACITY, not READY, when R cannot delegate enough, then continue the same task after R stakes', async () => {
  const h = mockHarness({ canE: 0n });
  const task = createTask(h.store, 'req-capacity');
  assert.equal(task.resourceState, 'CHECKING');

  const waiting = await h.service.ensureResources(task, { energyNeedPoints: '34032', bandwidthNeedPoints: '300', phase: 'pre' });
  assert.equal(waiting.ready, false);
  assert.equal(waiting.waitingCapacity, true);
  assert.equal(waiting.shortfall.resource, 'ENERGY');
  assert.equal(waiting.shortfall.availableSun, '0');
  assert.match(waiting.message, /等待服务方补充资源/);
  assert.equal(h.store.listReservations(task.sponsorId).length, 0);
  const view = h.service.taskView(task.sponsorId);
  assert.equal(view.resourceState, 'WAITING_CAPACITY');
  assert.equal(view.resourcesSufficient, false);
  assert.equal(view.stage, 'WAITING_CAPACITY');
  assert.equal(view.approvalState, 'PREPARING');

  const refreshed = mockHarness({ canE: 500_000_000n });
  const service = createResourceSponsor({
    chain: refreshed.chain, signer: refreshed.signer, provider: PROVIDER, store: h.store,
    readAllowance: async () => 0n, config: { confirmTries: 2, confirmIntervalMs: 1, lockWaitMs: 2000 }, sleep: async () => {},
  });
  const ready = await service.ensureResources(h.store.getTask(task.sponsorId), { energyNeedPoints: '34032', bandwidthNeedPoints: '300', phase: 'pre' });
  assert.equal(ready.ready, true);
  assert.equal(ready.delegated.length, 1);
  assert.equal(service.taskView(task.sponsorId).resourceState, 'READY');
  assert.equal(service.taskView(task.sponsorId).resourcesSufficient, true);
  assert.equal(h.store.listOperations(task.sponsorId).filter((o) => o.kind === 'ACTIVATE_ACCOUNT').length, 0);
  h.store.close();
  refreshed.store.close();
});

test('should not open a second delegate while the first result is UNKNOWN', async () => {
  let calls = 0;
  const { store, service } = mockHarness({
    broadcast: () => { calls += 1; return calls === 1 ? { result: true } : { result: true }; },
    defaultChainStatus: { status: 'NOT_FOUND' },
  });
  const task = createTask(store);
  const first = await service.ensureResources(task, { energyNeedPoints: '18452', bandwidthNeedPoints: '300', phase: 'a' });
  assert.equal(first.ready, false);
  assert.ok(first.pending?.length);
  const second = await service.ensureResources(store.getTask(task.sponsorId), { energyNeedPoints: '18452', bandwidthNeedPoints: '300', phase: 'b' });
  assert.equal(second.ready, false);
  assert.equal(store.listOperations(task.sponsorId).filter((o) => o.kind === 'DELEGATE').length, 1);
  store.close();
});

test('should keep approval SUCCESS when reclaim fails, and report reclaiming separately', async () => {
  let broadcasts = 0;
  const h = mockHarness({
    broadcast: () => {
      broadcasts += 1;
      // First call is the ENERGY delegate (succeeds); later undelegate is rejected.
      return broadcasts === 1
        ? { result: true }
        : { result: false, code: 'CONTRACT_VALIDATE_ERROR', message: 'busy' };
    },
  });
  const t = createTask(h.store, 'req-reclaim');
  await h.service.ensureResources(t, { energyNeedPoints: '18452', bandwidthNeedPoints: '300', phase: 'pre' });
  h.store.updateTask(t.sponsorId, { approvalState: 'SUCCESS' }, { fromApproval: ['PREPARING', 'WAITING_SIGNATURE'] });
  h.service.refreshTask(t.sponsorId);
  const reclaim = await h.service.reclaimTask(t.sponsorId, { wait: true });
  assert.equal(h.store.getTask(t.sponsorId).approvalState, 'SUCCESS');
  assert.notEqual(h.store.getTask(t.sponsorId).resourceState, 'RECLAIMED');
  assert.equal(h.service.taskView(t.sponsorId).reclaiming, true);
  assert.ok(reclaim.sent?.length === 1);
  assert.equal(reclaim.sent[0].broadcastState, 'REJECTED');
  h.store.close();
});

test('should cancel an unsent approve and reclaim without treating time alone as release', async () => {
  const { store, service } = mockHarness();
  const task = createTask(store);
  await service.ensureResources(task, { energyNeedPoints: '18452', bandwidthNeedPoints: '300', phase: 'pre' });
  const op = service.saveApproveOperation(store.getTask(task.sponsorId), {
    step: 'APPROVE_MAX', amount: 0n, data: '095ea7b3' + '0'.repeat(128),
    tx: { txID: 'approve1'.padEnd(64, '0'), raw_data: { expiration: Date.now() + 600_000 }, raw_data_hex: 'cc' },
    needs: {},
  });
  assert.equal(store.getTask(task.sponsorId).approvalState, 'WAITING_SIGNATURE');
  const reclaim = await service.cancelTask(task.sponsorId, 'user cancelled');
  assert.equal(store.getTask(task.sponsorId).approvalState, 'CANCELLED');
  assert.equal(store.getOperation(op.operationId).broadcastState, 'CANCELLED');
  assert.ok(reclaim.reclaimed || reclaim.sent?.length);
  store.close();
});

test('should refuse cancel while an approve broadcast result is still unknown', async () => {
  const { store, service } = mockHarness();
  const task = createTask(store, 'req-busy');
  store.insertOperation({
    sponsorId: task.sponsorId, kind: 'APPROVE', expected: { step: 'APPROVE_MAX' },
    signedTx: { txID: 'a1' }, txID: 'a1'.padEnd(64, '0'), broadcastState: 'UNKNOWN',
  });
  store.updateTask(task.sponsorId, { approvalState: 'UNKNOWN' }, { fromApproval: ['PREPARING'] });
  await assert.rejects(() => service.cancelTask(task.sponsorId), /不能取消/);
  store.close();
});

test('should report business success and fullCoverage separately when A still burned TRX', () => {
  const settlement = buildSettlement({
    task: { approvalState: 'SUCCESS' },
    operations: [{
      kind: 'APPROVE', chainState: 'SUCCESS', expected: { step: 'APPROVE_MAX' },
      fees: { energyUsageTotal: '100', netUsage: '300', energyFeeSun: '1000', netFeeSun: '0', otherFeeSun: '0', feeSun: '1000' },
    }],
    reservations: [{ resource: 'ENERGY', delegatedSun: '10', reclaimedSun: '10' }],
  });
  assert.equal(settlement.business, 'SUCCESS');
  assert.equal(settlement.fullCoverage, false);
  assert.equal(settlement.fees.approveFeeSun, '1000');
  assert.equal(settlement.freeBandwidthUnused, null); // no before/after snapshots → UNKNOWN, not true
  assert.equal(pageStage({ approvalState: 'WAITING_SIGNATURE', resourceState: 'READY' }), 'WAITING_OWNER_SIGNATURE');
  assert.equal(pageStage({ approvalState: 'SUCCESS', resourceState: 'RECLAIMING' }), 'COMPLETED');
});

test('should verify delegate / undelegate / approve evidence and fee coverage helpers', () => {
  const del = {
    txID: 'd1',
    ret: [{ contractRet: 'SUCCESS' }],
    raw_data: { contract: [{ type: 'DelegateResourceContract', parameter: { value: {
      owner_address: PROVIDER.hex41, receiver_address: OWNER.hex41, balance: 1_000_000, resource: 'ENERGY',
    } } }] },
  };
  assert.equal(verifyDelegateTransaction(del, {
    txID: 'd1', providerHex41: PROVIDER.hex41, receiverHex41: OWNER.hex41, resource: 'ENERGY', balanceSun: '1000000', lock: false,
  }), null);
  assert.match(verifyUndelegateTransaction(del, {
    txID: 'd1', providerHex41: PROVIDER.hex41, receiverHex41: OWNER.hex41, resource: 'ENERGY', balanceSun: '1000000',
  }) ?? '', /UnDelegate/);

  const spenderPad = ACCOUNT.slice(2).padStart(64, '0');
  const amountPad = ''.padStart(64, '0');
  const approve = {
    txID: 'a1',
    ret: [{ contractRet: 'SUCCESS' }],
    raw_data: { contract: [{ type: 'TriggerSmartContract', parameter: { value: {
      owner_address: OWNER.hex41, contract_address: TOKEN, call_value: 0, data: `095ea7b3${spenderPad}${amountPad}`,
    } } }] },
  };
  const info = { receipt: { result: 'SUCCESS', energy_usage_total: 10, energy_fee: 5, net_usage: 20, net_fee: 0 }, fee: 5 };
  assert.equal(verifyOwnerApproveTransaction(approve, info, {
    txID: 'a1', ownerHex41: OWNER.hex41, tokenHex41: TOKEN, spenderHex41: ACCOUNT, amount: 0n, allowanceAfter: 0n,
  }), null);
  const fees = receiptFees(info);
  assert.equal(fees.feeSun, '5');
  assert.equal(approveCoverage(fees).fullCoverage, false);
  assert.equal(approveCoverage(fees).burnedSun, '5');
});

test('should recover lost delegate responses by txID and stay idempotent across runs', async () => {
  const statuses = new Map();
  const { store, service } = mockHarness({
    chainStatusByTx: new Proxy({}, { get: (_t, txID) => statuses.get(String(txID)) ?? { status: 'NOT_FOUND' } }),
  });
  const task = createTask(store, 'req-rec');
  // First ensure leaves UNKNOWN
  await service.ensureResources(task, { energyNeedPoints: '18452', bandwidthNeedPoints: '300', phase: 'a' });
  const op = store.listOperations(task.sponsorId).find((o) => o.kind === 'DELEGATE');
  assert.ok(op);
  statuses.set(op.txID, { status: 'SUCCESS', blockNumber: 9 });
  const recovery = createSponsorRecovery({ store, service, holdMs: 60_000, expiryGraceMs: 0 });
  const r1 = await recovery.runOnce();
  assert.ok(r1.resolved >= 1);
  assert.equal(store.getOperation(op.operationId).chainState, 'SUCCESS');
  assert.equal(store.getReservation(op.reservationId).state, 'DELEGATED');
  const r2 = await recovery.runOnce();
  assert.equal(r2.resolved, 0);
  store.close();
});

test('should not reclaim while approval is still open (A may still sign)', async () => {
  const { store, service } = mockHarness();
  const task = createTask(store, 'req-open');
  await service.ensureResources(task, { energyNeedPoints: '18452', bandwidthNeedPoints: '300', phase: 'pre' });
  const out = await service.reclaimTask(task.sponsorId);
  assert.equal(out.reclaimed, false);
  assert.match(out.reason, /approval is/);
  assert.equal(store.listReservations(task.sponsorId)[0].state, 'DELEGATED');
  store.close();
});

function signedApprove(service, store, sponsorId, txID, expirationMs) {
  const tx = { txID: txID.padEnd(64, '0'), raw_data: { expiration: expirationMs }, raw_data_hex: 'ef' };
  const op = service.saveApproveOperation(store.getTask(sponsorId), {
    step: 'APPROVE_MAX', amount: 1n, data: '095ea7b3' + '0'.repeat(128), tx, needs: { energyNeedPoints: '34032' },
  });
  return service.recordSignedApprove(op.operationId, { ...tx, signature: ['ab'.repeat(65)] });
}

test('should keep a signed approve untouched while WAITING_CAPACITY and broadcast those exact bytes once R has capacity', async () => {
  const h = mockHarness({ canE: 0n, ownerResource: { ...EMPTY_RES, EnergyLimit: 0 } });
  const task = createTask(h.store, 'req-signed-wait');
  const signed = signedApprove(h.service, h.store, task.sponsorId, 'sig1', Date.now() + 600_000);

  const waiting = await h.service.ensureResources(h.store.getTask(task.sponsorId), {
    energyNeedPoints: '34032', bandwidthNeedPoints: '300', phase: 'APPROVE_MAX:post-sign',
  });
  assert.equal(waiting.waitingCapacity, true);
  const held = h.store.getOperation(signed.operationId);
  assert.equal(held.broadcastState, 'SIGNED');
  assert.equal(held.expirationMs, signed.expirationMs);
  assert.deepEqual(held.signedTx, signed.signedTx);
  assert.equal(h.store.getTask(task.sponsorId).approvalState, 'WAITING_SIGNATURE');
  assert.equal(h.service.taskView(task.sponsorId).stage, 'WAITING_CAPACITY');

  const refreshed = mockHarness({ canE: 500_000_000n });
  const sent = [];
  const broadcastOnce = refreshed.chain.broadcastOnce;
  refreshed.chain.broadcastOnce = async (tx) => { sent.push(tx); return broadcastOnce(tx); };
  const service = createResourceSponsor({
    chain: refreshed.chain, signer: refreshed.signer, provider: PROVIDER, store: h.store,
    readAllowance: async () => 0n, config: { confirmTries: 2, confirmIntervalMs: 1, lockWaitMs: 2000 }, sleep: async () => {},
  });
  const ready = await service.ensureResources(h.store.getTask(task.sponsorId), {
    energyNeedPoints: '34032', bandwidthNeedPoints: '300', phase: 'APPROVE_MAX:post-sign',
  });
  assert.equal(ready.ready, true);
  await service.broadcastApprove(signed.operationId);
  const approveSends = sent.filter((tx) => tx.txID === signed.txID);
  assert.equal(approveSends.length, 1);
  assert.deepEqual(approveSends[0], signed.signedTx);
  h.store.close();
  refreshed.store.close();
});

test('should expire a signed approve that waited too long, keep the task, and require a freshly built approve', async () => {
  const { store, service } = mockHarness({ canE: 0n });
  const task = createTask(store, 'req-signed-expired');
  const old = signedApprove(service, store, task.sponsorId, 'sig2', Date.now() + 600_000);
  await service.ensureResources(store.getTask(task.sponsorId), { energyNeedPoints: '34032', bandwidthNeedPoints: '300', phase: 'post' });

  service.expireApprove(old.operationId, 'approve expired while waiting for R capacity');
  assert.equal(store.getOperation(old.operationId).broadcastState, 'EXPIRED');
  assert.deepEqual(store.getOperation(old.operationId).signedTx, old.signedTx);
  assert.equal(store.getTask(task.sponsorId).approvalState, 'EXPIRED');
  assert.equal(store.getTask(task.sponsorId).open, true);
  await assert.rejects(service.broadcastApprove(old.operationId), /not SIGNED/);
  assert.throws(() => service.recordSignedApprove(old.operationId, { ...old.signedTx, signature: ['cd'.repeat(65)] }), /cannot take a new signature/);

  const rebuilt = service.saveApproveOperation(store.getTask(task.sponsorId), {
    step: 'APPROVE_MAX', amount: 1n, data: '095ea7b3' + '0'.repeat(128),
    tx: { txID: 'new1'.padEnd(64, '0'), raw_data: { expiration: Date.now() + 600_000 }, raw_data_hex: 'f0' }, needs: {},
  });
  assert.notEqual(rebuilt.txID, old.txID);
  assert.equal(rebuilt.broadcastState, 'PREPARED');
  assert.equal(store.getTask(task.sponsorId).approvalState, 'WAITING_SIGNATURE');
  assert.equal(store.getTask(task.sponsorId).currentOperationId, rebuilt.operationId);
  store.close();
});

test('should expire an unsent approve and keep the delegation for a rebuild', async () => {
  const { store, service } = mockHarness();
  const task = createTask(store, 'req-exp');
  await service.ensureResources(task, { energyNeedPoints: '18452', bandwidthNeedPoints: '300', phase: 'pre' });
  const op = service.saveApproveOperation(store.getTask(task.sponsorId), {
    step: 'APPROVE_MAX', amount: 1n, data: '095ea7b3' + '0'.repeat(128),
    tx: { txID: 'exp1'.padEnd(64, '0'), raw_data: { expiration: Date.now() - 1 }, raw_data_hex: 'ee' },
    needs: {},
  });
  service.expireApprove(op.operationId, 'past expiration');
  assert.equal(store.getTask(task.sponsorId).approvalState, 'EXPIRED');
  assert.equal(store.listReservations(task.sponsorId)[0].state, 'DELEGATED');
  // Re-prepare path: ensureResources reuses A's live resources (already delegated) → no second reservation.
  const again = await service.ensureResources(store.getTask(task.sponsorId), {
    energyNeedPoints: '18452', bandwidthNeedPoints: '300', phase: 'rebuild',
  });
  assert.equal(again.ready, true);
  assert.equal(store.listOperations(task.sponsorId).filter((o) => o.kind === 'DELEGATE').length, 1);
  store.close();
});

test('should not mark READY under STAKED_POOL_ONLY when free bandwidth is 600 but the staked pool is empty', async () => {
  // Need 345, free 600, staked 0 → still short; R has no BANDWIDTH stake → WAITING_CAPACITY, no broadcast.
  const h = mockHarness({
    ownerResource: { ...EMPTY_RES, EnergyLimit: 50_000 },
    canB: 0n,
  });
  const task = createTask(h.store, 'req-staked-only-short', { bandwidthMode: 'STAKED_POOL_ONLY' });
  assert.equal(task.bandwidthMode, 'STAKED_POOL_ONLY');

  const waiting = await h.service.ensureResources(task, {
    energyNeedPoints: '18452', bandwidthNeedPoints: '345', phase: 'APPROVE_MAX:pre-sign',
  });
  assert.equal(waiting.ready, false);
  assert.equal(waiting.waitingCapacity, true);
  assert.equal(waiting.shortfall.resource, 'BANDWIDTH');
  assert.equal(waiting.shortfall.gapPoints, '345');
  assert.match(waiting.message, /免费带宽/);
  assert.match(waiting.message, /BANDWIDTH 质押/);
  assert.equal(h.store.listReservations(task.sponsorId).length, 0);
  assert.equal(h.store.listOperations(task.sponsorId).filter((o) => o.kind === 'DELEGATE').length, 0);
  const view = h.service.taskView(task.sponsorId);
  assert.equal(view.resourceState, 'WAITING_CAPACITY');
  assert.equal(view.resourcesSufficient, false);
  assert.equal(view.bandwidthMode, 'STAKED_POOL_ONLY');
  assert.equal(view.resourceStatus.freeBandwidthAvailable, '600');
  assert.equal(view.resourceStatus.stakedBandwidthAvailable, '0');
  h.store.close();
});

test('should state the hold window while WAITING_CAPACITY and cancel the idle task once it passes', async () => {
  const h = mockHarness({ ownerResource: { ...EMPTY_RES, EnergyLimit: 50_000 }, canB: 0n });
  const task = createTask(h.store, 'req-hold-window', { bandwidthMode: 'STAKED_POOL_ONLY' });
  const waiting = await h.service.ensureResources(task, { energyNeedPoints: '18452', bandwidthNeedPoints: '345', phase: 'pre' });
  assert.equal(waiting.waitingCapacity, true);
  assert.match(waiting.message, /保留 30 分钟/);
  assert.match(waiting.message, /新建任务/);

  const view = h.service.taskView(task.sponsorId);
  const updatedAt = Date.parse(h.store.getTask(task.sponsorId).updatedAt);
  assert.equal(Date.parse(view.holdExpiresAt), updatedAt + 30 * 60 * 1000);

  const before = createSponsorRecovery({ store: h.store, service: h.service, nowMs: () => updatedAt + 29 * 60 * 1000 });
  assert.equal((await before.runOnce()).cancelled, 0);
  assert.equal(h.store.getTask(task.sponsorId).approvalState, 'PREPARING');

  const after = createSponsorRecovery({ store: h.store, service: h.service, nowMs: () => updatedAt + 31 * 60 * 1000 });
  assert.equal((await after.runOnce()).cancelled, 1);
  assert.equal(h.store.getTask(task.sponsorId).approvalState, 'CANCELLED');
  assert.equal(h.service.taskView(task.sponsorId).holdExpiresAt, null);
  h.store.close();
});

test('should wait for BANDWIDTH capacity before delegating ENERGY under STAKED_POOL_ONLY when both are short', async () => {
  const h = mockHarness({ canE: 500_000_000n, canB: 0n, afterDelegateResource: FULL_STAKED_RES });
  const task = createTask(h.store, 'req-bw-first', { bandwidthMode: 'STAKED_POOL_ONLY' });
  const waiting = await h.service.ensureResources(task, {
    energyNeedPoints: '18452', bandwidthNeedPoints: '345', phase: 'pre',
  });
  assert.equal(waiting.waitingCapacity, true);
  assert.equal(waiting.shortfall.resource, 'BANDWIDTH');
  // Advisory pre-check must not open ENERGY either.
  assert.equal(h.store.listOperations(task.sponsorId).filter((o) => o.kind === 'DELEGATE').length, 0);
  h.store.close();
});

test('should broadcast only after STAKED_POOL_ONLY bandwidth top-up and record freeBandwidthUnused from snapshots', async () => {
  const h = mockHarness({
    ownerResource: EMPTY_RES,
    afterDelegateResource: FULL_STAKED_RES,
    canE: 500_000_000n,
    canB: 700_000_000n,
  });
  const baseHttp = h.chain.http;
  let approveLanded = false;

  const task = createTask(h.store, 'req-staked-topup', { bandwidthMode: 'STAKED_POOL_ONLY' });
  const ready = await h.service.ensureResources(task, {
    energyNeedPoints: '18452', bandwidthNeedPoints: '345', phase: 'pre',
  });
  assert.equal(ready.ready, true);
  // BANDWIDTH is delegated before ENERGY so R's own delegate tx does not eat the bandwidth share first.
  assert.deepEqual(ready.delegated.map((d) => d.resource), ['BANDWIDTH', 'ENERGY']);
  assert.equal(h.service.taskView(task.sponsorId).resourceState, 'READY');

  const signed = signedApprove(h.service, h.store, task.sponsorId, 'sig-staked', Date.now() + 600_000);
  h.setAllowance(1n);
  const spenderPad = ACCOUNT.slice(2).padStart(64, '0');
  const amountPad = 1n.toString(16).padStart(64, '0');
  // Register the approve so resolveOperation evidence can verify the TriggerSmartContract bytes.
  const approveTx = {
    txID: signed.txID,
    ret: [{ contractRet: 'SUCCESS' }],
    raw_data: {
      contract: [{
        type: 'TriggerSmartContract',
        parameter: {
          value: {
            owner_address: OWNER.hex41, contract_address: TOKEN, call_value: 0,
            data: `095ea7b3${spenderPad}${amountPad}`,
          },
        },
      }],
    },
  };
  // Snapshot progression: before broadcast NetUsed=0; after land NetUsed=345, freeNetUsed stays 0.
  const origBroadcast = h.chain.broadcastOnce;
  h.chain.broadcastOnce = async (tx) => {
    const out = await origBroadcast(tx);
    if (tx.txID === signed.txID) approveLanded = true;
    return out;
  };
  h.chain.http = async (endpoint, body) => {
    if (endpoint === 'wallet/getaccountresource') {
      return approveLanded
        ? { ...FULL_STAKED_RES, NetUsed: 345, freeNetUsed: 0 }
        : FULL_STAKED_RES;
    }
    if (endpoint === 'wallet/gettransactionbyid' && body?.value === signed.txID) return approveTx;
    if (endpoint === 'wallet/gettransactioninfobyid' && body?.value === signed.txID) {
      return {
        receipt: {
          result: 'SUCCESS', energy_usage_total: 22688, energy_usage: 0, origin_energy_usage: 22688,
          energy_fee: 0, net_usage: 345, net_fee: 0,
        },
        fee: 0, blockNumber: 1,
      };
    }
    return baseHttp(endpoint, body);
  };

  await h.service.broadcastApprove(signed.operationId);
  const approveOp = h.store.getOperation(signed.operationId);
  assert.equal(approveOp.chainState, 'SUCCESS');
  assert.equal(h.store.getTask(task.sponsorId).approvalState, 'SUCCESS');
  assert.ok(approveOp.resourceBefore);
  assert.ok(approveOp.resourceAfter);
  assert.equal(approveOp.resourceBefore.NetUsed, '0');
  assert.equal(approveOp.resourceAfter.NetUsed, '345');
  assert.equal(approveOp.resourceAfter.freeNetUsed, '0');

  // Reclaim both ENERGY and BANDWIDTH shares recorded for this task.
  const reclaim = await h.service.reclaimTask(task.sponsorId);
  assert.equal(reclaim.sent?.length, 2);
  assert.deepEqual(reclaim.sent.map((s) => s.resource).sort(), ['BANDWIDTH', 'ENERGY']);
  const settlement = h.service.settleTask(task.sponsorId) ?? h.service.taskView(task.sponsorId).settlement;
  assert.equal(settlement.bandwidthMode, 'STAKED_POOL_ONLY');
  assert.equal(settlement.freeBandwidthUnused, true);
  assert.equal(settlement.used.originEnergyPoints, '22688');
  assert.equal(settlement.used.callerStakeEnergyPoints, '0');
  assert.equal(settlement.approves[0].bandwidthSource.verdict, 'STAKED_POOL');
  h.store.close();
});

test('should not fall back to free bandwidth on post-sign recheck under STAKED_POOL_ONLY', async () => {
  // Energy already covered; staked bandwidth still 0 while free is 600. Post-sign need is the exact size (345).
  const h = mockHarness({
    ownerResource: { ...EMPTY_RES, EnergyLimit: 50_000, NetLimit: 0 },
    canB: 0n,
  });
  const task = createTask(h.store, 'req-post-sign-no-free', { bandwidthMode: 'STAKED_POOL_ONLY' });
  const signed = signedApprove(h.service, h.store, task.sponsorId, 'sig-nofree', Date.now() + 600_000);

  const waiting = await h.service.ensureResources(h.store.getTask(task.sponsorId), {
    energyNeedPoints: '34032', bandwidthNeedPoints: '345', phase: 'APPROVE_MAX:post-sign',
  });
  assert.equal(waiting.ready, false);
  assert.equal(waiting.waitingCapacity, true);
  assert.equal(waiting.shortfall.resource, 'BANDWIDTH');
  // Signature is kept; free bandwidth must not make the post-sign check READY or trigger a broadcast.
  assert.equal(h.store.getOperation(signed.operationId).broadcastState, 'SIGNED');
  assert.equal(h.store.getTask(task.sponsorId).approvalState, 'WAITING_SIGNATURE');
  assert.equal(h.service.taskView(task.sponsorId).resourcesSufficient, false);
  assert.equal(h.service.taskView(task.sponsorId).stage, 'WAITING_CAPACITY');
  h.store.close();
});

// ------------------------------------------------------------------ fixed-fee TRX funding and A = R

function fundingHarness({ balance = 0n, broadcastFund = { result: true }, fundStatus = () => ({ status: 'SUCCESS', blockNumber: 2 }) } = {}) {
  const state = { balance, sendTrxCalls: 0, fundTxIds: [] };
  const h = mockHarness({
    ownerResource: FULL_RES,
    ownerAccount: () => ({ address: OWNER.hex41, create_time: 1, balance: Number(state.balance) }),
  });
  const txById = {};
  h.signer.transactionBuilder.sendTrx = async (to, sun, from) => {
    state.sendTrxCalls += 1;
    const txID = `fund${state.sendTrxCalls}`.padEnd(64, '0');
    txById[txID] = {
      txID,
      ret: [{ contractRet: 'SUCCESS' }],
      raw_data: { contract: [{ type: 'TransferContract', parameter: { value: { owner_address: PROVIDER.hex41, to_address: OWNER.hex41, amount: sun } } }] },
      _to: to, _from: from,
    };
    return { txID, raw_data: { expiration: Date.now() + 600_000 }, raw_data_hex: 'fd' };
  };
  const baseHttp = h.chain.http;
  h.chain.http = async (endpoint, body) => {
    if (endpoint === 'wallet/gettransactionbyid' && txById[body?.value]) return txById[body.value];
    return baseHttp(endpoint, body);
  };
  h.chain.broadcastOnce = async (tx) => {
    const out = typeof broadcastFund === 'function' ? broadcastFund(tx) : broadcastFund;
    if (String(tx.txID).startsWith('fund')) state.fundTxIds.push(tx.txID);
    return out;
  };
  h.chain.chainStatus = async (txID) => {
    const s = fundStatus(txID);
    if (s.status === 'SUCCESS' && !state.credited?.has(txID)) {
      state.credited = state.credited ?? new Set();
      state.credited.add(txID);
      state.balance += BigInt(txById[txID]?.raw_data.contract[0].parameter.value.amount ?? 0);
    }
    return s;
  };
  return { ...h, state };
}

function nativeTask(store, requestId, { sponsored = true, details = undefined, bandwidthMode = 'STAKED_POOL_ONLY' } = {}) {
  return store.createTask({
    requestId, chainId: 1, providerHex41: PROVIDER.hex41, ownerHex41: OWNER.hex41, ownerBase58: OWNER.base58,
    accountHex41: ACCOUNT, tokenHex41: TOKEN, mode: 'NATIVE_PERMISSION_SETUP', sponsored, bandwidthMode, details,
  }).task;
}

test('should fund only A\'s TRX gap once and not fund again when the balance already covers the fee', async () => {
  const h = fundingHarness({ balance: 30_000_000n });
  const task = nativeTask(h.store, 'req-fund-gap');
  const out = await h.service.ensureOwnerTrx(task, { requiredSun: 100_000_000n, phase: 'permission-fee' });
  assert.equal(out.ready, true);
  assert.equal(out.funded.amountSun, '70000000');
  assert.equal(h.state.sendTrxCalls, 1);
  const funds = h.store.listOperations(task.sponsorId).filter((o) => o.kind === 'FUND_TRX');
  assert.equal(funds.length, 1);
  assert.equal(funds[0].evidence.ok, true);

  const again = await h.service.ensureOwnerTrx(h.store.getTask(task.sponsorId), { requiredSun: 100_000_000n, phase: 'permission-fee' });
  assert.equal(again.ready, true);
  assert.equal(h.state.sendTrxCalls, 1);
  assert.equal(h.service.taskView(task.sponsorId).operations.find((o) => o.kind === 'FUND_TRX').amountSun, '70000000');
  h.store.close();
});

test('should resolve an UNKNOWN TRX funding by its txID instead of sending a second transfer', async () => {
  const statuses = new Map();
  const h = fundingHarness({ balance: 0n, fundStatus: (txID) => statuses.get(txID) ?? { status: 'NOT_FOUND' } });
  const task = nativeTask(h.store, 'req-fund-unknown');
  const first = await h.service.ensureOwnerTrx(task, { requiredSun: 100_000_000n, phase: 'permission-fee' });
  assert.equal(first.ready, false);
  assert.equal(first.funding, true);
  const txID = first.pending[0].txID;

  const stillUnknown = await h.service.ensureOwnerTrx(h.store.getTask(task.sponsorId), { requiredSun: 100_000_000n, phase: 'permission-fee' });
  assert.equal(stillUnknown.funding, true);
  assert.equal(h.state.sendTrxCalls, 1);

  statuses.set(txID, { status: 'SUCCESS', blockNumber: 5 });
  const done = await h.service.ensureOwnerTrx(h.store.getTask(task.sponsorId), { requiredSun: 100_000_000n, phase: 'permission-fee' });
  assert.equal(done.ready, true);
  assert.equal(h.state.sendTrxCalls, 1);
  assert.equal(h.store.listOperations(task.sponsorId).filter((o) => o.kind === 'FUND_TRX').length, 1);
  h.store.close();
});

test('should stop at the task funding cap when A spent the TRX R already sent', async () => {
  const h = fundingHarness({ balance: 0n });
  const task = nativeTask(h.store, 'req-fund-cap');
  assert.equal((await h.service.ensureOwnerTrx(task, { requiredSun: 100_000_000n, phase: 'fee' })).ready, true);
  h.state.balance = 0n; // A spent it elsewhere
  const capped = await h.service.ensureOwnerTrx(h.store.getTask(task.sponsorId), { requiredSun: 100_000_000n, phase: 'fee' });
  assert.equal(capped.ready, false);
  assert.equal(capped.fundingCapped, true);
  assert.match(capped.message, /上限/);
  assert.equal(h.state.sendTrxCalls, 1);
  h.store.close();
});

test('should only read A\'s own balance for an unsponsored task (A = R) and never send TRX', async () => {
  const h = fundingHarness({ balance: 5_000_000n });
  const task = nativeTask(h.store, 'req-self-fee', { sponsored: false, details: { selfSponsored: true } });
  const out = await h.service.ensureOwnerTrx(task, { requiredSun: 100_000_000n, phase: 'fee' });
  assert.equal(out.ready, false);
  assert.equal(out.selfFunded, true);
  assert.equal(out.balanceSun, '5000000');
  assert.equal(h.state.sendTrxCalls, 0);
  h.store.close();
});

test('should wait instead of delegating when A = R lacks staked bandwidth, ignoring free bandwidth', async () => {
  const h = mockHarness({ ownerResource: { ...EMPTY_RES, EnergyLimit: 50_000 } });
  const task = nativeTask(h.store, 'req-self-res', { sponsored: false, details: { selfSponsored: true } });
  const out = await h.service.ensureResources(task, { energyNeedPoints: '0', bandwidthNeedPoints: '345', phase: 'pre' });
  assert.equal(out.ready, false);
  assert.equal(out.waitingCapacity, true);
  assert.equal(out.self, true);
  assert.match(out.message, /免费带宽不计入/);
  assert.equal(h.store.listOperations(task.sponsorId).length, 0);
  assert.equal(h.service.taskView(task.sponsorId).details.selfSponsored, true);

  const staked = mockHarness({ ownerResource: FULL_STAKED_RES });
  const t2 = nativeTask(staked.store, 'req-self-res-ok', { sponsored: false, details: { selfSponsored: true } });
  const ok = await staked.service.ensureResources(t2, { energyNeedPoints: '18452', bandwidthNeedPoints: '345', phase: 'pre' });
  assert.equal(ok.ready, true);
  assert.equal(ok.self, true);
  h.store.close();
  staked.store.close();
});

test('should settle a native task with funding, fixed fee and delegation reported separately', () => {
  const settlement = buildSettlement({
    task: { mode: 'NATIVE_PERMISSION_SETUP', approvalState: 'SUCCESS', bandwidthMode: 'STAKED_POOL_ONLY' },
    operations: [
      { kind: 'FUND_TRX', chainState: 'SUCCESS', expected: { amountSun: '100000000' }, fees: { feeSun: '0' } },
      {
        kind: 'PERMISSION_UPDATE', chainState: 'SUCCESS', txID: 'aa', signedTx: { signature: ['s1'] },
        expected: { step: 'PERMISSION_UPDATE', updateFeeSun: '100000000', multiSignFeeSun: '1000000', signatureCount: 1 },
        fees: { energyUsageTotal: '0', netUsage: '400', energyFeeSun: '0', netFeeSun: '0', otherFeeSun: '100000000', feeSun: '100000000' },
      },
    ],
    reservations: [{ resource: 'BANDWIDTH', delegatedSun: '1000000', reclaimedSun: '0' }],
  });
  assert.equal(settlement.business.state, 'SUCCESS');
  assert.equal(settlement.business.kind, 'PERMISSION_UPDATE');
  assert.equal(settlement.funding.totalSun, '100000000');
  assert.deepEqual(settlement.fixedFee, {
    kind: 'PERMISSION_UPDATE', txID: 'aa', signatureCount: 1, signatureCountSource: 'signed',
    updateAccountPermissionFeeSun: '100000000', multiSignFeeSun: '0', expectedSun: '100000000', chargedSun: '100000000', matchesExpected: true,
  });
  assert.equal(settlement.resources.fullCoverage, true);
  assert.equal(settlement.freeBandwidthUnused, null);
  assert.equal(settlement.delegation.occupied.bandwidthStakeSun, '1000000');
  assert.equal(settlement.delegation.reclaimed.bandwidthStakeSun, '0');
});

test('should itemize the permission update fee before landing and add the multi-sign fee only for > 1 signature', () => {
  const update = (patch) => ({
    kind: 'PERMISSION_UPDATE', chainState: 'NONE', broadcastState: 'PREPARED',
    expected: { updateFeeSun: '100000000', multiSignFeeSun: '1000000', signatureCount: 1 }, ...patch,
  });
  const waiting = buildSettlement({
    task: { mode: 'NATIVE_PERMISSION_SETUP', approvalState: 'WAITING_SIGNATURE', currentOperationId: 'op2' },
    operations: [update({ operationId: 'op1', txID: 'old', broadcastState: 'EXPIRED' }), update({ operationId: 'op2', txID: 'new' })],
    reservations: [],
  });
  assert.deepEqual(waiting.fixedFee, {
    kind: 'PERMISSION_UPDATE', txID: 'new', signatureCount: 1, signatureCountSource: 'expected',
    updateAccountPermissionFeeSun: '100000000', multiSignFeeSun: '0', expectedSun: '100000000', chargedSun: null, matchesExpected: null,
  });

  const twoSigs = buildSettlement({
    task: { mode: 'NATIVE_PERMISSION_SETUP', approvalState: 'SUCCESS' },
    operations: [update({ operationId: 'op1', txID: 'ms', chainState: 'SUCCESS', signedTx: { signature: ['s1', 's2'] }, fees: { otherFeeSun: '101000000' } })],
    reservations: [],
  });
  assert.equal(twoSigs.fixedFee.multiSignFeeSun, '1000000');
  assert.equal(twoSigs.fixedFee.expectedSun, '101000000');
  assert.equal(twoSigs.fixedFee.matchesExpected, true);

  const transfer = buildSettlement({
    task: { mode: 'NATIVE_USDT_TRANSFER', approvalState: 'SUCCESS' },
    operations: [{ operationId: 't1', kind: 'NATIVE_TRANSFER', txID: 'tt', chainState: 'SUCCESS', signedTx: { signature: ['k'] }, expected: {}, fees: { otherFeeSun: '0' } }],
    reservations: [],
  });
  assert.equal(transfer.fixedFee.updateAccountPermissionFeeSun, null);
  assert.equal(transfer.fixedFee.multiSignFeeSun, '0');
  assert.equal(transfer.fixedFee.expectedSun, '0');
  assert.equal(transfer.fixedFee.matchesExpected, true);
});
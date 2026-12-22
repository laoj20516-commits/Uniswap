import { NILE_USDT, hexAddress } from '../../../sync-node-tron/scripts/unified-workflow/policy.mjs';
import { assertServerManagedPlan } from '../r563/managed-loop.mjs';
import { SERVER_MANAGED_MODE } from '../r563/modes.mjs';
import { assertLiveBindingConfirm, LIVE_APPROVE_TOKEN } from '../r563/live-gates.mjs';
import { prepareLiveEvidenceDir, readCompleteEvidence, writeLiveEvidencePack } from './evidence-store.mjs';
import { createRecoveryManager } from './recovery-manager.mjs';

const TXID = /^[a-f0-9]{64}$/i;

function fail(code) {
  throw Object.assign(new Error(code), { code });
}

export function prepareNileLiveRun({
  plan, broadcastEnabled, approveBroadcast,
  confirmOwner, confirmSpender, confirmRecipient, confirmAmount,
}) {
  if (broadcastEnabled !== true) fail('BROADCAST_DISABLED');
  if (approveBroadcast !== LIVE_APPROVE_TOKEN) fail('OPERATOR_CONFIRM_REQUIRED');
  const requested = assertServerManagedPlan({
    ...plan,
    token: plan?.token || NILE_USDT,
    mode: plan?.mode || SERVER_MANAGED_MODE,
  });
  assertLiveBindingConfirm({ ...requested, confirmOwner, confirmSpender, confirmRecipient, confirmAmount });
  const owner = hexAddress(requested.owner);
  const spender = hexAddress(requested.spender);
  const token = hexAddress(requested.token);
  if (owner === spender || token !== hexAddress(NILE_USDT) || requested.mode !== SERVER_MANAGED_MODE) {
    fail('PLAN_REJECTED');
  }
  return { ...requested, owner, spender, recipient: owner, token };
}

function wrapRecovery(api, recovery, plan) {
  async function confirmStep(kind, action, record) {
    let txid = recovery.shouldSkipBroadcast(kind, plan);
    if (!txid) {
      let preparedTxid;
      const beforeBroadcast = (id) => {
        if (!TXID.test(String(id))) fail('BROADCAST_UNKNOWN');
        preparedTxid = id.toLowerCase();
        record(plan, preparedTxid, 'PENDING', { exclusive: true });
      };
      txid = String(await api[action](plan, { beforeBroadcast })).toLowerCase();
      if (!preparedTxid) beforeBroadcast(txid);
      if (txid !== preparedTxid) fail('BROADCAST_UNKNOWN');
    }
    const receipt = await api.confirm(txid, { kind, plan });
    if (receipt?.status === 'FAILED' || receipt?.ok === false) fail('RECEIPT_FAILED');
    if (receipt?.status !== 'SUCCESS' || String(receipt?.txID).toLowerCase() !== txid) fail('RECEIPT_PENDING');
    record(plan, txid, 'SUCCESS');
    return { status: 'SUCCESS', txID: txid, blockNumber: receipt.blockNumber ?? null, blockID: receipt.blockID ?? null };
  }

  return {
    approve: () => confirmStep('APPROVE', 'approve', recovery.recordApprove),
    transfer: () => confirmStep('TRANSFER_FROM', 'transfer', recovery.recordTransfer),
  };
}

export async function runNileLiveProductionE2e({
  api, recovery = createRecoveryManager(), env = process.env, writeEvidence, evidenceDir,
  audit = () => {}, ...request
} = {}) {
  const plan = prepareNileLiveRun(request);
  if (!api) fail('CHAIN_UNAVAILABLE');
  const resume = recovery.resume(plan);
  const binding = { ...plan, amount: plan.amount.toString() };
  if (resume.action === 'ALREADY_COMPLETE') {
    const row = resume.row;
    const evidence = readCompleteEvidence(row.evidenceFile, {
      ...binding, approvalTxid: row.approveTxid, transferTxid: row.transferTxid,
    }, row.evidenceHash);
    return {
      ...binding,
      approval: row.approveTxid,
      transfer: row.transferTxid,
      approvalTxid: row.approveTxid,
      transferTxid: row.transferTxid,
      broadcastEnabled: true,
      realTransaction: true,
      evidenceFile: evidence?.evidenceFile ?? null,
      resumed: true,
      PRODUCTION_E2E_SUCCESS: Boolean(evidence),
    };
  }

  if (!writeEvidence) evidenceDir = prepareLiveEvidenceDir({ evidenceDir, env });
  await api.validate(plan);
  if (resume.action === 'START' && await api.allowance(plan) !== 0n) fail('NONZERO_ALLOWANCE');

  const wrapped = wrapRecovery(api, recovery, plan);
  const approveReceipt = await wrapped.approve();
  audit({ stage: 'APPROVAL_CONFIRMED', txid: approveReceipt.txID });
  const transferStarted = ['WAIT_TRANSFER', 'FINALIZE_EVIDENCE'].includes(resume.action);
  const allowanceAfterApprove = transferStarted ? resume.row.allowanceAfterApprove : String(await api.allowance(plan));
  if (allowanceAfterApprove !== binding.amount) fail('ALLOWANCE_MISMATCH');
  recovery.recordAllowance(plan, allowanceAfterApprove);
  const transferReceipt = await wrapped.transfer();
  audit({ stage: 'TRANSFER_CONFIRMED', txid: transferReceipt.txID });
  const allowanceAfterTransfer = String(await api.allowance(plan));
  const pack = {
    ...binding,
    approval: approveReceipt.txID,
    transfer: transferReceipt.txID,
    approvalTxid: approveReceipt.txID,
    transferTxid: transferReceipt.txID,
    approveReceipt,
    transferReceipt,
    allowanceAfterApprove,
    allowanceAfterTransfer,
  };

  let evidence = null;
  if (allowanceAfterTransfer === '0' && pack.approvalTxid !== pack.transferTxid) {
    const written = await writeLiveEvidencePack({
      pack: { ...pack, PRODUCTION_E2E_SUCCESS: true },
      env, evidenceDir, write: writeEvidence,
    });
    evidence = readCompleteEvidence(written?.file, pack);
    if (evidence) recovery.recordEvidence(plan, evidence.evidenceFile, evidence.evidenceHash);
  }
  return {
    ...pack,
    broadcastEnabled: true,
    realTransaction: true,
    evidenceFile: evidence?.evidenceFile ?? null,
    recovery: recovery.snapshot(plan),
    PRODUCTION_E2E_SUCCESS: Boolean(evidence),
  };
}

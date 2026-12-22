import { randomUUID } from 'node:crypto';
import { assertNotOwnerMigrationPath, canIndependentlySpend } from './authority.mjs';
import { createDelegatedPlan, confirmDelegatedPlan, DelegatedPlanError } from './plan.mjs';
import { evaluateDelegatedPolicy, evaluateAllowanceForSpend } from './policy.mjs';
import { assembleDelegatedPhases } from './phases.mjs';

export function createDelegatedExecutionService({
  now = Date.now,
  readAllowance = null,
  signerAddress = null,
} = {}) {
  /** @type {Map<string, object>} */
  const plans = new Map();

  function getPlan(id) {
    return plans.get(id) || null;
  }

  function createPlan(input, sessionOwner) {
    assertNotOwnerMigrationPath(input);
    const plan = createDelegatedPlan({
      ...input,
      owner: input.owner || sessionOwner,
      spender: input.spender || signerAddress,
    }, { now });
    if (sessionOwner && plan.owner !== sessionOwner) {
      throw new DelegatedPlanError('OWNER_MISMATCH');
    }
    const id = randomUUID();
    const row = { id, ...plan, spentBaseUnits: '0', executionCount: 0, stopped: false };
    plans.set(id, row);
    return row;
  }

  function confirmPlan(id, sessionOwner) {
    const row = getPlan(id);
    if (!row) throw new DelegatedPlanError('PLAN_NOT_FOUND');
    const next = { ...confirmDelegatedPlan(row, { owner: sessionOwner, confirmedAt: now() }), id: row.id, spentBaseUnits: row.spentBaseUnits, executionCount: row.executionCount, stopped: row.stopped };
    plans.set(id, next);
    return next;
  }

  function stopPlan(id, sessionOwner) {
    const row = getPlan(id);
    if (!row) throw new DelegatedPlanError('PLAN_NOT_FOUND');
    if (row.owner !== sessionOwner) throw new DelegatedPlanError('OWNER_MISMATCH');
    const next = { ...row, stopped: true, stoppedAt: now() };
    plans.set(id, next);
    return next;
  }

  function recordApprove(id, { txid, allowanceBaseUnits, sessionOwner }) {
    const row = getPlan(id);
    if (!row) throw new DelegatedPlanError('PLAN_NOT_FOUND');
    if (row.owner !== sessionOwner) throw new DelegatedPlanError('OWNER_MISMATCH');
    if (!row.holderConfirmed) throw new DelegatedPlanError('HOLDER_CONFIRM_REQUIRED');
    if (typeof txid !== 'string' || !/^[0-9a-fA-F]{64}$/.test(txid)) {
      throw new DelegatedPlanError('APPROVE_TXID_REQUIRED');
    }
    evaluateAllowanceForSpend(allowanceBaseUnits, row.approveAmountBaseUnits);
    const next = {
      ...row,
      approveTxid: txid,
      allowanceVerified: true,
      allowanceBaseUnits: String(allowanceBaseUnits),
      allowanceReadAt: now(),
    };
    plans.set(id, next);
    return next;
  }

  async function refreshAllowance(id, sessionOwner) {
    const row = getPlan(id);
    if (!row) throw new DelegatedPlanError('PLAN_NOT_FOUND');
    if (row.owner !== sessionOwner) throw new DelegatedPlanError('OWNER_MISMATCH');
    if (typeof readAllowance !== 'function') throw new DelegatedPlanError('ALLOWANCE_READER_UNAVAILABLE');
    const allowanceBaseUnits = await readAllowance({ owner: row.owner, spender: row.spender, tokenHex41: row.tokenHex41 });
    const covers = (() => {
      try {
        evaluateAllowanceForSpend(allowanceBaseUnits, row.approveAmountBaseUnits);
        return true;
      } catch {
        return false;
      }
    })();
    const next = {
      ...row,
      allowanceBaseUnits: String(allowanceBaseUnits),
      allowanceVerified: covers && row.holderConfirmed === true && Boolean(row.approveTxid),
      allowanceReadAt: now(),
    };
    plans.set(id, next);
    return next;
  }

  function previewExecute(id, transfer, sessionOwner) {
    const row = getPlan(id);
    if (!row) throw new DelegatedPlanError('PLAN_NOT_FOUND');
    if (row.owner !== sessionOwner) throw new DelegatedPlanError('OWNER_MISMATCH');
    if (row.stopped) throw new DelegatedPlanError('PLAN_STOPPED');
    if (!row.approveTxid) throw new DelegatedPlanError('FIRST_APPROVE_REQUIRED');
    const policy = evaluateDelegatedPolicy(row, transfer, { now });
    evaluateAllowanceForSpend(row.allowanceBaseUnits, transfer.amountBaseUnits);
    const spendOk = canIndependentlySpend({
      trc20Approve: row.allowanceVerified === true,
      independentSigner: Boolean(signerAddress),
    });
    if (!spendOk) throw new DelegatedPlanError('SPEND_LAYERS_INCOMPLETE');
    return {
      dryRun: true,
      broadcast: false,
      planId: id,
      ...policy,
      note: '广播默认关闭；策略≠合约强制约束',
      PRODUCTION_E2E_SUCCESS: false,
    };
  }

  const executing = new Set();
  async function execute(id, transfer, owner, { prepare, broadcast }) {
    if (executing.has(id)) throw new DelegatedPlanError('EXECUTION_IN_PROGRESS');
    previewExecute(id, transfer, owner);
    const row = getPlan(id);
    if (row.spender !== signerAddress) throw new DelegatedPlanError('SIGNER_MISMATCH');
    executing.add(id);
    try {
      const signed = await prepare(row, transfer.amountBaseUnits);
      if (getPlan(id) !== row) throw new DelegatedPlanError('PLAN_CHANGED');
      previewExecute(id, transfer, owner);
      // Reserve before submission so an ambiguous node response cannot release the budget.
      plans.set(id, {
        ...row,
        spentBaseUnits: String(BigInt(row.spentBaseUnits) + BigInt(transfer.amountBaseUnits)),
        executionCount: row.executionCount + 1,
      });
      return { txid: signed.txID, broadcast: await broadcast(signed) };
    } finally {
      executing.delete(id);
    }
  }

  function publicPlan(row) {
    if (!row) return null;
    return {
      id: row.id,
      owner: row.owner,
      spender: row.spender,
      recipient: row.recipient,
      tokenHex41: row.tokenHex41,
      approveAmountBaseUnits: row.approveAmountBaseUnits,
      policy: row.policy,
      holderConfirmed: row.holderConfirmed === true,
      allowanceVerified: row.allowanceVerified === true,
      approveTxid: row.approveTxid || null,
      stopped: row.stopped === true,
      PRODUCTION_E2E_SUCCESS: false,
    };
  }

  function desktopGrantStatus(owner) {
    if (!owner) return null;
    const latest = [...plans.values()].filter(plan => plan.owner === owner).at(-1);
    if (!latest) return { stage: 'NO_PLAN' };
    if (latest.stopped) return { stage: 'STOPPED' };
    if (latest.policy.expiresAt <= now()) return { stage: 'EXPIRED' };
    if (!latest.holderConfirmed) return { stage: 'AWAITING_CONFIRMATION' };
    if (!latest.approveTxid || latest.allowanceVerified !== true) return { stage: 'AWAITING_CHAIN_EVIDENCE' };
    if (!signerAddress || latest.spender !== signerAddress) return { stage: 'SIGNER_MISMATCH' };
    return { stage: 'EVIDENCE_RECORDED' };
  }

  function statusSnapshot(session = {}) {
    const latest = [...plans.values()].filter((p) => !session.owner || p.owner === session.owner).at(-1) || null;
    return {
      ...assembleDelegatedPhases({
        walletSession: Boolean(session.owner) || session.sessionSync === true,
        sessionSync: session.sessionSync === true,
        deviceBound: session.deviceBound === true,
        passkeyIdentity: session.passkeyIdentity === true,
        walletConnectCapable: session.walletConnectCapable === true,
        planConfirmed: latest?.holderConfirmed === true,
        allowanceVerified: latest?.allowanceVerified === true,
        signerReady: Boolean(signerAddress),
        policyReady: Boolean(latest?.policy),
        revokeProbe: latest?.stopped === true,
        nileE2eEvidence: false,
      }),
      latestPlan: publicPlan(latest),
    };
  }

  return {
    createPlan,
    confirmPlan,
    stopPlan,
    recordApprove,
    refreshAllowance,
    previewExecute,
    execute,
    getPlan,
    statusSnapshot,
    desktopGrantStatus,
  };
}

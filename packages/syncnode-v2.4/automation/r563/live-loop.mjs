import { execute } from '../r562-readiness/src/lab-workflow.mjs';
import { NILE_USDT } from '../../../sync-node-tron/scripts/unified-workflow/policy.mjs';
import { assertServerManagedPlan } from './managed-loop.mjs';
import { SERVER_MANAGED_MODE } from './modes.mjs';
import { assertLiveBindingConfirm, assertLiveBroadcastGates } from './live-gates.mjs';
import { writeR563Evidence, defaultR563EvidenceDir } from './live-evidence.mjs';

function fail(code, detail) {
  throw Object.assign(new Error(detail ? `${code}:${detail}` : code), { code });
}

/**
 * Real Nile approve → transferFrom → receipts. Requires explicit broadcast + confirm token.
 * PRODUCTION_E2E_SUCCESS only after both receipts SUCCESS and evidence on disk.
 */
export async function runServerManagedLiveLoop({
  plan,
  api,
  env = process.env,
  broadcastEnabled = false,
  approveBroadcast = null,
  confirmOwner,
  confirmSpender,
  confirmRecipient,
  confirmAmount,
  audit = () => {},
  writeEvidence,
  evidenceDir,
} = {}) {
  const gates = assertLiveBroadcastGates({ env, broadcastEnabled, approveBroadcast });
  const normalized = assertServerManagedPlan({
    ...plan,
    token: plan?.token || NILE_USDT,
    mode: plan?.mode || SERVER_MANAGED_MODE,
  });
  assertLiveBindingConfirm({
    owner: normalized.owner,
    spender: normalized.spender,
    recipient: normalized.recipient,
    amount: normalized.amount.toString(),
    confirmOwner,
    confirmSpender,
    confirmRecipient,
    confirmAmount,
  });
  if (!api) fail('CHAIN_UNAVAILABLE', 'live api');

  const stages = [];
  const result = await execute(api, normalized, (event) => {
    stages.push(event);
    audit({ stage: 'LIVE', ...event });
  });

  const pack = {
    schemaVersion: 1,
    phase: 'R5.63_LIVE_APPROVE_TRANSFERFROM',
    network: 'nile',
    plan: {
      owner: normalized.owner,
      spender: normalized.spender,
      recipient: normalized.recipient,
      amount: normalized.amount.toString(),
      token: normalized.token || NILE_USDT,
    },
    approvalTxid: result.approval,
    transferTxid: result.transfer,
    stages,
    broadcastEnabled: gates.broadcastEnabled,
    realTransaction: true,
    PRODUCTION_E2E_SUCCESS: false,
  };

  const approvalOk = typeof result.approval === 'string' && /^[a-f0-9]{64}$/i.test(result.approval);
  const transferOk = typeof result.transfer === 'string' && /^[a-f0-9]{64}$/i.test(result.transfer);
  let evidenceFile = null;
  if (approvalOk && transferOk) {
    const write = writeEvidence || writeR563Evidence;
    const written = write({
      evidenceDir: evidenceDir || defaultR563EvidenceDir({ env }),
      fileName: `r563-live-${result.transfer.slice(0, 16)}-${Date.now()}.json`,
      pack: { ...pack, PRODUCTION_E2E_SUCCESS: true },
      env,
    });
    evidenceFile = written?.file || null;
    pack.PRODUCTION_E2E_SUCCESS = Boolean(evidenceFile);
  }

  return {
    ...result,
    ...pack,
    evidenceFile,
    realTransaction: true,
    PRODUCTION_E2E_SUCCESS: pack.PRODUCTION_E2E_SUCCESS === true && Boolean(evidenceFile),
  };
}

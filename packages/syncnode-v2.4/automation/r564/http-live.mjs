import { readCompleteEvidence } from './evidence-store.mjs';
import { SERVER_MANAGED_MODE } from '../r563/modes.mjs';
import { NILE_USDT, hexAddress } from '../../../sync-node-tron/scripts/unified-workflow/policy.mjs';
import { createRecoveryManager } from './recovery-manager.mjs';
import { prepareNileLiveRun, runNileLiveProductionE2e } from './production-e2e.mjs';

const fields = [
  'network', 'mode', 'owner', 'spender', 'recipient', 'token', 'amount', 'amountBaseUnits',
  'approveBroadcast', 'confirmOwner', 'confirmSpender', 'confirmRecipient', 'confirmAmount',
];
const errors = new Map([
  ['BROADCAST_DISABLED', 403], ['OPERATOR_CONFIRM_REQUIRED', 403], ['OWNER_MISMATCH', 403],
  ['CHAIN_UNAVAILABLE', 503], ['RECEIPT_PENDING', 409], ['RUN_IN_PROGRESS', 409],
  ['EVIDENCE_NOT_VERIFIED', 409], ['EVIDENCE_DIR_UNSAFE', 503], ['EVIDENCE_UNAVAILABLE', 503], ['PLAN_STOPPED', 409], ['OWNER_SIGN_REQUIRED', 409],
  ['CONFIRM_MISMATCH', 400], ['PLAN_REJECTED', 400], ['NONZERO_ALLOWANCE', 409],
  ['ALLOWANCE_MISMATCH', 409], ['SIGNER_ROLE_MISMATCH', 403], ['RECEIPT_FAILED', 409],
  ['SIGNED_TRANSACTION_MISMATCH', 409], ['BROADCAST_REJECTED', 409], ['BROADCAST_UNKNOWN', 409],
]);

function reject(res, code) {
  return res.status(errors.get(code) ?? 400).json({
    ok: false, error: code, code, PRODUCTION_E2E_SUCCESS: false,
  });
}

export function mountR564LiveApi(app, {
  auth, onlyKeys, broadcastEnabled = false, createLiveChainApi, getSignerAddress,
  recovery = createRecoveryManager(), evidenceDir, legacyRun = false,
} = {}) {
  if (typeof auth !== 'function') throw new TypeError('Wallet session middleware required');
  const configured = typeof createLiveChainApi === 'function';
  let running = false;
  app.get('/api/r564/live/status', (_req, res) => {
    res.set('Cache-Control', 'no-store').json({
      ok: true, network: 'nile', configured, running,
      broadcastEnabled: configured && broadcastEnabled === true,
      PRODUCTION_E2E_SUCCESS: false,
    });
  });

  app.get('/api/r564/live/evidence', auth, (req, res) => {
    const { spender, amount } = req.query;
    if (typeof spender !== 'string' || typeof amount !== 'string' || !/^[1-9][0-9]{0,6}$/.test(amount)
      || Number(amount) > 1000000) return reject(res, 'PLAN_REJECTED');
    let plan;
    try {
      const owner = hexAddress(req.walletSession.owner);
      plan = { owner, spender: hexAddress(spender), recipient: owner, amount,
        mode: SERVER_MANAGED_MODE, network: 'nile', token: hexAddress(NILE_USDT) };
    } catch {
      return reject(res, 'PLAN_REJECTED');
    }
    const row = recovery.snapshot(plan);
    if (!row?.evidenceHash) return reject(res, 'EVIDENCE_NOT_VERIFIED');
    const evidence = readCompleteEvidence(row.evidenceFile, {
      ...plan, approvalTxid: row.approveTxid, transferTxid: row.transferTxid,
    }, row.evidenceHash);
    if (!evidence) return reject(res, 'EVIDENCE_NOT_VERIFIED');
    return res.json({
      ...plan, approvalTxid: evidence.approvalTxid, transferTxid: evidence.transferTxid,
      approveReceipt: evidence.approveReceipt, transferReceipt: evidence.transferReceipt,
      allowanceAfterTransfer: evidence.allowanceAfterTransfer,
      evidenceHash: evidence.evidenceHash, PRODUCTION_E2E_SUCCESS: true,
    });
  });

  const paths = ['/api/r564/live/run'];
  if (legacyRun) paths.push('/api/r563/managed/run');
  app.post(paths, (_req, res, next) => {
    if (broadcastEnabled !== true) return reject(res, 'BROADCAST_DISABLED');
    if (!configured) return reject(res, 'CHAIN_UNAVAILABLE');
    next();
  }, auth, async (req, res) => {
    if (running) return reject(res, 'RUN_IN_PROGRESS');
    try {
      const body = req.body || {};
      onlyKeys(body, fields);
      const { approveBroadcast, confirmOwner, confirmSpender, confirmRecipient, confirmAmount, ...input } = body;
      const plan = {
        ...input, spender: input.spender || getSignerAddress?.(), recipient: input.recipient || input.owner,
      };
      const request = {
        plan, broadcastEnabled, approveBroadcast, confirmOwner, confirmSpender, confirmRecipient, confirmAmount,
      };
      const prepared = prepareNileLiveRun(request);
      if (hexAddress(req.walletSession.owner) !== prepared.owner) return reject(res, 'OWNER_MISMATCH');
      running = true;
      try {
        const result = await runNileLiveProductionE2e({
          ...request, api: createLiveChainApi(), recovery, evidenceDir,
        });
        if (!result.PRODUCTION_E2E_SUCCESS) return reject(res, 'EVIDENCE_NOT_VERIFIED');
        return res.json({ ok: true, ...result });
      } finally {
        running = false;
      }
    } catch (error) {
      const code = error.code ?? error.message;
      return reject(res, errors.has(code) ? code : 'REQUEST_FAILED');
    }
  });
}

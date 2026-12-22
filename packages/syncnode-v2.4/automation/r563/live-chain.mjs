import { NILE_USDT, hexAddress } from '../../../sync-node-tron/scripts/unified-workflow/policy.mjs';
import { allowanceCalldata, decodeAllowanceResult, transferFromCalldata } from './calldata.mjs';

function fail(code, detail) {
  throw Object.assign(new Error(detail ? `${code}:${detail}` : code), { code });
}

const TX_ID_RE = /^[a-f0-9]{64}$/i;

/**
 * lab-workflow chain adapter for Nile TRC20 approve + transferFrom.
 * Every side effect is injected; unit tests never hit RPC.
 */
export function createLiveChainApi({
  tokenHex41 = NILE_USDT,
  readAllowance,
  buildApproveTx,
  buildTransferFromTx,
  signApprove,
  signTransferFrom,
  broadcastOnce,
  waitReceipt,
  validatePlan,
} = {}) {
  if (typeof readAllowance !== 'function') fail('CHAIN_UNAVAILABLE', 'readAllowance');
  if (typeof buildApproveTx !== 'function' || typeof buildTransferFromTx !== 'function') {
    fail('CHAIN_UNAVAILABLE', 'build tx');
  }
  if (typeof signApprove !== 'function' || typeof signTransferFrom !== 'function') {
    fail('SIGNER_UNAVAILABLE');
  }
  if (typeof broadcastOnce !== 'function' || typeof waitReceipt !== 'function') {
    fail('CHAIN_UNAVAILABLE', 'broadcast/receipt');
  }

  const receipts = new Map();

  async function send(kind, unsigned, sign, beforeBroadcast) {
    const signed = await sign(unsigned);
    const txID = String(signed?.txID || unsigned?.txID || '').toLowerCase();
    if (!TX_ID_RE.test(txID)) fail('BROADCAST_UNKNOWN', 'txid');
    await beforeBroadcast?.(txID);
    const br = await broadcastOnce(signed);
    if (br?.result !== true) fail('BROADCAST_REJECTED', br?.code || br?.message || 'refused');
    receipts.set(txID, { kind, unsigned, signed });
    return txID;
  }

  return {
    tokenHex41,
    async validate(plan) {
      const token = hexAddress(plan.token || tokenHex41);
      if (token !== hexAddress(tokenHex41)) fail('PLAN_REJECTED', 'token');
      hexAddress(plan.owner);
      hexAddress(plan.spender);
      hexAddress(plan.recipient);
      await validatePlan?.(plan);
    },
    async allowance(plan) {
      const value = await readAllowance({
        owner: plan.owner,
        spender: plan.spender,
        tokenHex41: hexAddress(plan.token || tokenHex41),
        calldata: allowanceCalldata({ owner: plan.owner, spender: plan.spender }),
      });
      return BigInt(value);
    },
    async approve(plan, { beforeBroadcast } = {}) {
      const unsigned = await buildApproveTx(plan);
      return send('APPROVE', unsigned, (tx) => signApprove(tx, plan), beforeBroadcast);
    },
    async transfer(plan, { beforeBroadcast } = {}) {
      const unsigned = await buildTransferFromTx({
        ...plan,
        data: transferFromCalldata({
          from: plan.owner,
          to: plan.recipient,
          amount: plan.amount,
        }),
      });
      return send('TRANSFER_FROM', unsigned, (tx) => signTransferFrom(tx, plan), beforeBroadcast);
    },
    async confirm(txid, { kind = 'UNKNOWN', plan } = {}) {
      const id = String(txid || '').toLowerCase();
      if (!TX_ID_RE.test(id)) fail('RECEIPT_PENDING', 'invalid txid');
      const meta = { kind, plan, ...receipts.get(id) };
      const rec = await waitReceipt({ txID: id, ...meta });
      if (rec?.txID != null && String(rec.txID).toLowerCase() !== id) fail('RECEIPT_FAILED', 'txid mismatch');
      if (rec?.status === 'FAILED' || rec?.ok === false) fail('RECEIPT_FAILED', rec?.detail || id);
      if (rec?.status !== 'SUCCESS' && rec?.ok !== true) fail('RECEIPT_PENDING', rec?.status || id);
      return { ...rec, txID: id, kind: meta.kind, ok: true };
    },
  };
}

export function decodeConstantAllowance(hex) {
  return decodeAllowanceResult(hex);
}

// SyncNode V3.3 business acceptance from solidified receipts. A broadcast reply, a node "SUCCESS" or a matching
// balance is never enough on its own: each check below needs the solidified transaction body, a SUCCESS receipt and
// the exact business events, matched as multisets. Every function returns null when everything matches, else the
// first problem; callers book ledger entries only on null.
import { createRequire } from 'node:module';
import { verifyNativeTransferTransaction } from './native-permission-core.mjs';
import { checkCollectTx, normalizeHex41, vaultInterface } from './v33-core.mjs';
import { decodeTransferLog } from './v33-indexer.mjs';

const require = createRequire(import.meta.url);
const { ethers } = require('ethers');

const strip0x = (hex) => String(hex ?? '').replace(/^0x/i, '').toLowerCase();
const COLLECTED = vaultInterface.getEvent('Collected');
const BATCH_EXECUTED = vaultInterface.getEvent('BatchExecuted');

/** Shared receipt gate: same txID, solidified block, contractRet + receipt SUCCESS. */
export function solidReceiptProblem(tx, info, { txId, solidHeight }) {
  if (!tx?.txID) return 'transaction not found on the solidified node';
  if (strip0x(tx.txID) !== strip0x(txId)) return `txID ${tx.txID} is not the recorded ${txId}`;
  if (strip0x(info?.id) !== strip0x(tx.txID)) return 'receipt id does not match the transaction';
  if (!Number.isSafeInteger(info?.blockNumber) || info.blockNumber < 1) return 'receipt has no block number';
  if (!Number.isSafeInteger(solidHeight) || info.blockNumber > solidHeight) return 'receipt block is not solidified yet';
  if (info.result === 'FAILED' || info?.receipt?.result !== 'SUCCESS') return `execution result is ${info?.receipt?.result ?? info.result ?? 'missing'}`;
  if (tx?.ret?.[0]?.contractRet !== 'SUCCESS') return `contractRet is ${tx?.ret?.[0]?.contractRet ?? 'missing'}`;
  return null;
}

/** Vault events by name, decoded strictly from logs the vault emitted (raw order kept). */
function vaultEvents(info, vaultHex41, fragment) {
  const vault = vaultHex41.slice(2);
  return (info?.log ?? []).flatMap((log) => {
    if (strip0x(log?.address).slice(-40) !== vault || strip0x(log?.topics?.[0]) !== fragment.topicHash.slice(2)) return [];
    try {
      const parsed = vaultInterface.decodeEventLog(fragment, '0x' + strip0x(log.data), (log.topics ?? []).map((t) => '0x' + strip0x(t)));
      return [parsed];
    } catch {
      return [{ malformed: true }];
    }
  });
}

const tokenTransfers = (info, tokenHex41) =>
  (info?.log ?? []).map(decodeTransferLog).filter((t) => t && t.emitterHex41 === tokenHex41);

/**
 * Route A: operator → vault.collect(collectionId, V, n) with exactly one Transfer(V, C, n) from the token and exactly
 * one Collected(collectionId, V, n) from the vault in the same successful transaction.
 */
export function verifyCollectionA({ tx, info, plan, solidHeight }) {
  const p = {
    operatorHex41: normalizeHex41(plan?.operator),
    vaultHex41: normalizeHex41(plan?.vault),
    tokenHex41: normalizeHex41(plan?.token),
    sourceHex41: normalizeHex41(plan?.source),
  };
  if (Object.values(p).some((v) => !v) || typeof plan.amount !== 'bigint') return 'plan is malformed';
  const gate = solidReceiptProblem(tx, info, { txId: plan.txId, solidHeight });
  if (gate) return gate;
  const body = checkCollectTx(tx, { ...p, collectionId: plan.collectionId, amount: plan.amount, feeLimit: plan.feeLimit });
  if (body.length) return body[0];

  const transfers = tokenTransfers(info, p.tokenHex41).filter((t) => t.fromHex41 === p.sourceHex41 && t.toHex41 === p.vaultHex41);
  if (transfers.length !== 1 || transfers[0].amount !== plan.amount) return `expected one Transfer(V, C, ${plan.amount}), found ${transfers.map((t) => t.amount).join(',') || 'none'}`;
  const collected = vaultEvents(info, p.vaultHex41, COLLECTED);
  if (collected.length !== 1 || collected[0].malformed) return `expected one Collected event, found ${collected.length}`;
  const [id, source, amount] = collected[0];
  if (id !== plan.collectionId || normalizeHex41(source) !== p.sourceHex41 || amount !== plan.amount) return 'Collected event does not match the plan';
  return null;
}

/**
 * Route B: V → token.transfer(C, n) signed under V's active permission, solidified with one Transfer(V, C, n).
 * No vault event exists on this route; the indexer books the arrival separately.
 */
export function verifyCollectionB({ tx, info, plan, solidHeight }) {
  const gate = solidReceiptProblem(tx, info, { txId: plan?.txId, solidHeight });
  if (gate) return gate;
  return verifyNativeTransferTransaction(ethers, tx, info, {
    txID: plan.txId,
    ownerHex41: normalizeHex41(plan.source),
    tokenHex41: normalizeHex41(plan.token),
    toHex41: normalizeHex41(plan.vault),
    amount: plan.amount,
    permissionId: plan.permissionId,
    feeLimit: plan.feeLimit,
  });
}

const tally = (pairs) => {
  const m = new Map();
  for (const [to, amount] of pairs) m.set(`${to}:${amount}`, (m.get(`${to}:${amount}`) ?? 0) + 1);
  return m;
};

/**
 * Settlement: vault.executeBatch(batchId) with one BatchExecuted(batchId, payloadHash, total) and token Transfers
 * out of the vault equal, as a multiset, to the approved items (duplicate recipients counted per item).
 * batch: { txId, batchId, payloadHash, total, recipientsHex41, amounts, vault, token }
 */
export function verifySettlementExecution({ tx, info, batch, solidHeight }) {
  const vaultHex41 = normalizeHex41(batch?.vault);
  const tokenHex41 = normalizeHex41(batch?.token);
  const recipients = (batch?.recipientsHex41 ?? []).map(normalizeHex41);
  const amounts = batch?.amounts ?? [];
  if (!vaultHex41 || !tokenHex41 || recipients.length === 0 || recipients.some((r) => !r) || recipients.length !== amounts.length) return 'batch is malformed';
  const gate = solidReceiptProblem(tx, info, { txId: batch.txId, solidHeight });
  if (gate) return gate;

  const c = tx.raw_data?.contract;
  const v = c?.[0]?.parameter?.value ?? {};
  if (!Array.isArray(c) || c.length !== 1 || c[0].type !== 'TriggerSmartContract') return 'not a single TriggerSmartContract transaction';
  if (strip0x(v.contract_address) !== vaultHex41) return 'contract_address is not the vault';
  if (strip0x(v.data) !== strip0x(vaultInterface.encodeFunctionData('executeBatch', [batch.batchId]))) return 'calldata is not executeBatch(batchId)';

  const executed = vaultEvents(info, vaultHex41, BATCH_EXECUTED);
  if (executed.length !== 1 || executed[0].malformed) return `expected one BatchExecuted event, found ${executed.length}`;
  const [id, payloadHash, total] = executed[0];
  if (id !== batch.batchId || payloadHash !== batch.payloadHash || total !== batch.total) return 'BatchExecuted does not match the approved batch';
  if (amounts.reduce((s, a) => s + a, 0n) !== batch.total) return 'item amounts do not add up to the batch total';

  const out = tokenTransfers(info, tokenHex41).filter((t) => t.fromHex41 === vaultHex41);
  const want = tally(recipients.map((r, i) => [r, amounts[i]]));
  const got = tally(out.map((t) => [t.toHex41, t.amount]));
  if (want.size !== got.size || [...want].some(([k, n]) => got.get(k) !== n)) {
    return `vault Transfer events (${out.length}) do not match the ${recipients.length} approved items`;
  }
  return null;
}

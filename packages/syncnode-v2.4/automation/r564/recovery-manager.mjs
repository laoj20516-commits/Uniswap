import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { NILE_USDT, hexAddress } from '../../../sync-node-tron/scripts/unified-workflow/policy.mjs';

function fail(code) {
  throw Object.assign(new Error(code), { code });
}

export function planKey(plan) {
  const body = [
    hexAddress(plan.owner), hexAddress(plan.spender), hexAddress(plan.recipient),
    BigInt(plan.amount ?? plan.amountBaseUnits).toString(),
    hexAddress(plan.token || NILE_USDT),
  ].join('|');
  return createHash('sha256').update(body).digest('hex');
}

export function openNileRecovery(file) {
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS recovery (plan_key TEXT PRIMARY KEY, body TEXT NOT NULL);
  `);
  const read = db.prepare('SELECT body FROM recovery WHERE plan_key = ?');
  const write = db.prepare('INSERT OR REPLACE INTO recovery (plan_key, body) VALUES (?, ?)');
  const store = {
    get: (key) => JSON.parse(read.get(key)?.body ?? 'null'),
    set: (key, row) => write.run(key, JSON.stringify(row)),
  };
  return {
    ...createRecoveryManager({
      store,
      atomic(update) {
        db.exec('BEGIN IMMEDIATE');
        try {
          const result = update();
          db.exec('COMMIT');
          return result;
        } catch (error) {
          db.exec('ROLLBACK');
          throw error;
        }
      },
    }),
    close: () => db.close(),
  };
}

export function createRecoveryManager({ store = new Map(), atomic = (update) => update() } = {}) {
  const get = (plan) => store.get(planKey(plan)) || null;
  function update(plan, change) {
    return atomic(() => {
      const key = planKey(plan);
      const previous = store.get(key) || {};
      if (previous.revoked) fail('PLAN_STOPPED');
      const row = { ...previous, ...change(previous), updatedAt: Date.now() };
      store.set(key, row);
      return row;
    });
  }

  function recordTransaction(plan, step, txid, status, phase, { exclusive = false } = {}) {
    return update(plan, (previous) => {
      const existing = previous[step + 'Txid'];
      if (existing && (exclusive || existing.toLowerCase() !== txid.toLowerCase())) fail('RECEIPT_PENDING');
      if (previous[step + 'Status'] === 'SUCCESS') return {};
      return { [step + 'Txid']: txid, [step + 'Status']: status, status: phase };
    });
  }

  return {
    planKey,
    get,
    snapshot: get,
    markRevoked: (plan) => update(plan, () => ({ revoked: true, status: 'REVOKED' })),
    recordApprove: (plan, txid, status, options) => recordTransaction(
      plan, 'approve', txid, status, status === 'SUCCESS' ? 'APPROVE_CONFIRMED' : 'APPROVE_PENDING', options,
    ),
    recordTransfer: (plan, txid, status, options) => recordTransaction(
      plan, 'transfer', txid, status, status === 'SUCCESS' ? 'TRANSFER_CONFIRMED' : 'TRANSFER_PENDING', options,
    ),
    recordAllowance: (plan, amount) => update(plan, () => ({ allowanceAfterApprove: amount })),
    recordEvidence: (plan, evidenceFile, evidenceHash) => update(plan, () => ({ evidenceFile, evidenceHash, status: 'COMPLETE' })),
    resume(plan) {
      const row = get(plan);
      if (!row) return { action: 'START' };
      if (row.revoked) fail('PLAN_STOPPED');
      if (row.approveStatus === 'SUCCESS' && row.transferStatus === 'SUCCESS') {
        return { action: row.evidenceFile ? 'ALREADY_COMPLETE' : 'FINALIZE_EVIDENCE', row };
      }
      if (row.approveStatus === 'PENDING') return { action: 'WAIT_APPROVE', row };
      if (row.transferStatus === 'PENDING') return { action: 'WAIT_TRANSFER', row };
      if (row.approveStatus === 'SUCCESS') return { action: 'SKIP_APPROVE', row };
      return { action: 'START', row };
    },
    shouldSkipBroadcast(kind, plan) {
      const row = get(plan);
      if (row?.revoked) fail('PLAN_STOPPED');
      const step = kind === 'APPROVE' ? 'approve' : 'transfer';
      const status = row?.[step + 'Status'];
      if (status !== 'PENDING' && status !== 'SUCCESS') return false;
      const txid = row[step + 'Txid'];
      if (!/^[a-f0-9]{64}$/i.test(txid)) fail('RECEIPT_PENDING');
      return txid.toLowerCase();
    },
  };
}

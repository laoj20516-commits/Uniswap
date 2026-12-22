// Startup + periodic recovery for resource sponsorship (cf. SyncNode_R2 createSponsorRecovery).
// Each run: resolve every recorded transaction whose outcome is unknown (by its own txID; re-send the same
// signed bytes only while it can still be accepted), expire unsent approves past their expiration, cancel
// tasks whose approve stayed EXPIRED beyond the hold window, reclaim final tasks, settle closed ones.
// Nothing is released just because time passed: a delegate/undelegate is only treated as dead once the
// chain says FAILED, the node rejected it, or it is NOT_FOUND after its own expiration.
import { APPROVAL_ABANDONABLE, APPROVAL_FINAL, DEFAULT_SPONSOR_HOLD_MS } from './resource-sponsor-core.mjs';

/**
 * @param {object} deps
 * @param {ReturnType<import('./resource-sponsor-store.mjs').openSponsorStore>} deps.store
 * @param {ReturnType<import('./resource-sponsor-service.mjs').createResourceSponsor>} deps.service
 * @param {number} [deps.holdMs]  how long an EXPIRED (unsigned / unsent) approve keeps its delegation for a re-sign
 * @param {number} [deps.expiryGraceMs]
 * @param {(work: () => Promise<unknown>) => Promise<unknown>} [deps.withLock]  serialises with request handlers
 * @param {(result: { resolved: number, expired: number, cancelled: number, reclaimed: number, settled: number }) => Promise<void> | void} [deps.afterRun]
 *   runs inside the same lock after each recovery pass (e.g. sync local-wallet plans whose resource tasks were cancelled)
 */
export function createSponsorRecovery({
  store,
  service,
  holdMs = DEFAULT_SPONSOR_HOLD_MS,
  expiryGraceMs = 60 * 1000,
  nowMs = () => Date.now(),
  log = () => {},
  withLock = (work) => work(),
  afterRun = async () => {},
}) {
  async function step(label, id, work) {
    try {
      return await work();
    } catch (e) {
      log({ event: 'sponsor-recovery-error', step: label, id, error: e?.message ?? String(e) });
      return null;
    }
  }

  async function runUnlocked() {
    const out = { resolved: 0, expired: 0, cancelled: 0, reclaimed: 0, settled: 0 };

    for (const op of store.listUnresolvedOperations()) {
      const after = await step('resolve', op.operationId, () => service.resolveOperation(op.operationId, { allowRebroadcast: true }));
      if (after && (after.chainState === 'SUCCESS' || after.chainState === 'FAILED' || ['REJECTED', 'EXPIRED'].includes(after.broadcastState))) out.resolved += 1;
    }

    for (const op of store.listUnsentOwnerOperations()) {
      if (op.expirationMs != null && nowMs() > op.expirationMs + expiryGraceMs) {
        await step('expire-owner-tx', op.operationId, () => service.expireOwnerOperation(op.operationId, `${op.kind} expired before it was broadcast`));
        out.expired += 1;
      }
    }

    for (const task of store.listOpenTasks()) {
      if (APPROVAL_ABANDONABLE.includes(task.approvalState) && nowMs() - Date.parse(task.updatedAt) > holdMs) {
        await step('cancel-stale', task.sponsorId, () => service.cancelTask(task.sponsorId, `task stayed ${task.approvalState} beyond the hold window`));
        out.cancelled += 1;
        continue;
      }
      const fresh = service.refreshTask(task.sponsorId);
      if (fresh && fresh.open && APPROVAL_FINAL.includes(fresh.approvalState) && ['READY', 'RECLAIM_PENDING', 'RECLAIMING'].includes(fresh.resourceState)) {
        const r = await step('reclaim', task.sponsorId, () => service.reclaimTask(task.sponsorId, { wait: false }));
        if (r?.sent?.length) out.reclaimed += r.sent.length;
      }
    }

    for (const task of [...store.listOpenTasks(), ...store.listUnsettledClosedTasks()]) {
      if (task.settledAt) continue;
      const settled = await step('settle', task.sponsorId, () => service.settleTask(task.sponsorId));
      if (settled) out.settled += 1;
    }
    return out;
  }

  const runOnce = () => withLock(async () => {
    const out = await runUnlocked();
    try {
      await afterRun(out);
    } catch (e) {
      log({ event: 'sponsor-recovery-error', step: 'after-run', error: e?.message ?? String(e) });
    }
    return out;
  });

  let timer;
  let stopped = true;

  function schedule(intervalMs) {
    timer = setTimeout(() => {
      runOnce()
        .then((r) => { if (r && Object.values(r).some((n) => n > 0)) log({ event: 'sponsor-recovery', ...r }); })
        .catch((e) => log({ event: 'sponsor-recovery-error', error: e?.message ?? String(e) }))
        .finally(() => { if (!stopped) schedule(intervalMs); });
    }, intervalMs);
    timer.unref?.();
  }

  return {
    runOnce,
    /** Runs once immediately, then every `intervalMs` after the previous run finished (no overlap). */
    start(intervalMs) {
      if (!stopped) return;
      stopped = false;
      runOnce()
        .catch((e) => log({ event: 'sponsor-recovery-error', error: e?.message ?? String(e) }))
        .finally(() => { if (!stopped) schedule(intervalMs); });
    },
    stop() {
      stopped = true;
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
    },
  };
}

/**
 * R5.45 PWA fallback — official SyncNode PWA / Deposit export handoff when iCTRL is unavailable or fails.
 * Reuses R5.38 TronLink export handoff semantics; does not automate TronLink pages.
 */
import { createTronlinkExportHandoff } from '../r538/tronlink-export-handoff.mjs';

const reject = (code, message) => Object.assign(Error(message), { code });

/**
 * @param {object} [deps]
 * @param {ReturnType<typeof createTronlinkExportHandoff>} [deps.handoff]
 * @param {function} [deps.openPwa] optional host opener (URL / deep link)
 */
export function createPwaFallbackController(deps = {}) {
  const handoff = deps.handoff || createTronlinkExportHandoff(deps);
  const openPwa = deps.openPwa || null;

  /**
   * @param {object} ctx
   * @param {{ reason?: string }} [meta]
   */
  async function run(ctx, meta = {}) {
    if (!ctx?.taskId) throw reject('TASK_REQUIRED', 'taskId required for PWA fallback');
    if (typeof openPwa === 'function') {
      await openPwa({
        taskId: ctx.taskId,
        ownerAddress: ctx.ownerAddress,
        reason: meta.reason || 'ICTRL_FALLBACK',
      });
    }
    const wait = handoff.awaitOfficialConfirmation(ctx);
    return Object.freeze({
      ok: true,
      channel: 'PWA',
      fallback: true,
      reason: meta.reason || 'ICTRL_UNAVAILABLE',
      NAV_ONLY_COMPLETE: false,
      HOLDER_EXPORT_CONFIRMED: false,
      status: wait.status,
      note: wait.note,
      source: 'PWA_FALLBACK_CONTROLLER',
    });
  }

  return { run, handoff };
}

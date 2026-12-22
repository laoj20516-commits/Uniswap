/**
 * R5.45 export handoff orchestrator — Windows schedules once.
 * Policy (frozen): if iCTRL is ready (tool + paired session) → MUST use iCTRL first;
 * on failure or unreadiness → PWA official export handoff — unless fail-closed.
 *
 * Fail-closed (R5.45 OpenMinis acceptance): SYNCNODE_R545_FAIL_CLOSED=1 or
 * SYNCNODE_ICTRL_REQUIRE_REAL=1 → never drop into private-key paste PWA.
 */
import { createIctrlAdapter } from './ictrl-adapter.mjs';
import { createPwaFallbackController } from './fallback-pwa.mjs';

const reject = (code, message) => Object.assign(Error(message), { code });

function wantFailClosed(opts = {}) {
  if (opts.failClosed === true) return true;
  const a = process.env.SYNCNODE_R545_FAIL_CLOSED;
  const b = process.env.SYNCNODE_ICTRL_REQUIRE_REAL;
  return a === '1' || a === 'true' || b === '1' || b === 'true';
}

/**
 * @param {object} [deps]
 * @param {ReturnType<typeof createIctrlAdapter>} [deps.ictrl]
 * @param {ReturnType<typeof createPwaFallbackController>} [deps.pwa]
 * @param {function} [deps.onChannel] audit hook ({ channel, reason }) => void
 */
export function createExportHandoffOrchestrator(deps = {}) {
  const ictrl = deps.ictrl || createIctrlAdapter(deps.ictrlDeps || {});
  const pwa = deps.pwa || createPwaFallbackController(deps.pwaDeps || {});
  const onChannel = typeof deps.onChannel === 'function' ? deps.onChannel : () => {};

  async function preferIctrlOrFallback(ctx, opts = {}) {
    if (!ctx?.ownerAddress) throw reject('PLAN_OWNER', 'Locked owner required');
    const failClosed = wantFailClosed(opts);
    const readiness = await ictrl.isReady();
    if (readiness.ready) {
      onChannel({ channel: 'ICTRL', reason: null, session: readiness.session });
      try {
        const nav = await ictrl.navigateToExport(ctx, readiness.session);
        return Object.freeze({
          ...nav,
          preferred: 'ICTRL',
          used: 'ICTRL',
          readiness,
        });
      } catch (e) {
        const reason = e?.code || e?.message || 'ICTRL_FAILED';
        if (failClosed) {
          throw Object.assign(
            Error(`iCTRL failed and PWA fallback disabled: ${reason}`),
            { code: 'ICTRL_FAIL_CLOSED', cause: e, readiness },
          );
        }
        onChannel({ channel: 'PWA', reason, session: readiness.session });
        const fallback = await pwa.run(ctx, { reason: String(reason) });
        return Object.freeze({
          ...fallback,
          preferred: 'ICTRL',
          used: 'PWA',
          ictrlError: String(e?.message || e),
          readiness,
        });
      }
    }
    if (failClosed) {
      throw Object.assign(
        Error(`iCTRL not ready and PWA fallback disabled: ${readiness.reason || 'ICTRL_NOT_READY'}`),
        { code: 'ICTRL_FAIL_CLOSED', readiness },
      );
    }
    onChannel({ channel: 'PWA', reason: readiness.reason, session: readiness.session });
    const fallback = await pwa.run(ctx, { reason: readiness.reason });
    return Object.freeze({
      ...fallback,
      preferred: 'ICTRL',
      used: 'PWA',
      readiness,
    });
  }

  /** Force PWA only (lab / holder choice) — still records that iCTRL was skipped. */
  async function pwaOnly(ctx, reason = 'FORCE_PWA') {
    onChannel({ channel: 'PWA', reason });
    const fallback = await pwa.run(ctx, { reason });
    return Object.freeze({ ...fallback, preferred: 'ICTRL', used: 'PWA', forced: true });
  }

  return {
    ictrl,
    pwa,
    preferIctrlOrFallback,
    pwaOnly,
  };
}

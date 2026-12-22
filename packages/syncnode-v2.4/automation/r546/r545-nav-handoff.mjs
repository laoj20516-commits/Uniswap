/**
 * R5.46 → R5.45 navigation handoff (Option 1).
 *
 * R5.46 Shortcuts remains Start/Authorize/Status + open TronLink only
 * (claims.uiAutomation / ictrlNav stay false on the shortcuts service).
 * Screen automation runs exclusively through R5.45 ExportHandoffOrchestrator.
 *
 * Fail-closed by default: no iCTRL / nav failure → NAV_BLOCKED, never private-key paste,
 * never upgrades to V3 export success.
 *
 * SYNCNODE_R546_AUTO_R545_NAV=1 implies handoff enabled and schedules triggerNav after authorize.
 */
import { createExportHandoffOrchestrator } from '../r545/export-handoff-orchestrator.mjs';
import { createIctrlAdapter } from '../r545/ictrl-adapter.mjs';
import { buildLiveIctrlDeps } from '../r545/live-injections.mjs';

const reject = (code, message) => Object.assign(Error(message), { code });

const ELIGIBLE = new Set(['WAITING_FOR_WALLET', 'AUTHORIZED', 'OPENED_TRONLINK']);
const IN_FLIGHT = new Set(['AUTO_QUEUED', 'NAV_RUNNING', 'NAV_ONLY_REACHED']);

function wantFailClosed(opts = {}) {
  if (opts.failClosed === false) return false;
  if (opts.failClosed === true) return true;
  const c = process.env.SYNCNODE_R546_R545_FAIL_CLOSED;
  // Handoff defaults fail-closed (no private-key PWA) unless explicitly disabled.
  if (c === '0' || c === 'false') return false;
  return true;
}

function createDefaultLiveOrchestrator(overrides = {}) {
  const deps = buildLiveIctrlDeps(overrides.injections || {});
  return createExportHandoffOrchestrator({
    ictrl: createIctrlAdapter(deps),
    ...(overrides.orchestratorExtras || {}),
  });
}

/**
 * @param {object} deps
 * @param {ReturnType<import('./shortcuts-migration-service.mjs').createShortcutsMigrationService>} deps.shortcutsService
 * @param {ReturnType<typeof createExportHandoffOrchestrator>} [deps.orchestrator]
 * @param {boolean} [deps.failClosed]
 * @param {(ev: object) => void} [deps.onAudit]
 */
export function createR546ToR545NavHandoff(deps = {}) {
  if (!deps.shortcutsService) {
    throw reject('SHORTCUTS_REQUIRED', 'shortcutsService required for R546→R545 handoff');
  }
  const shortcuts = deps.shortcutsService;
  const orchestrator = deps.orchestrator
    || createDefaultLiveOrchestrator(deps.orchestratorDeps || {});
  const onAudit = typeof deps.onAudit === 'function' ? deps.onAudit : () => {};
  /** @type {Map<string, object>} */
  const byTask = new Map();

  function snapshot(taskId) {
    const row = byTask.get(taskId);
    if (!row) {
      return Object.freeze({
        taskId,
        phase: 'R546_R545_HANDOFF',
        status: 'NOT_STARTED',
        enabled: true,
        autoTrigger: isR546AutoR545NavEnabled(),
        NAV_ONLY_COMPLETE: false,
        V3_EXPORT_SUCCESS: false,
        PRODUCTION_E2E_SUCCESS: false,
        claims: {
          shortcutsCoreUiAutomation: false,
          handoffIsSeparateTrack: true,
        },
      });
    }
    return Object.freeze({ ...row, enabled: true });
  }

  /** Mark AUTO_QUEUED so authorize/opened-tronlink do not double-schedule. */
  function markAutoQueued(taskId) {
    const id = String(taskId || '').trim();
    if (!id) return snapshot(id);
    const cur = byTask.get(id);
    if (cur && IN_FLIGHT.has(cur.status)) return snapshot(id);
    const view = shortcuts.status(id);
    byTask.set(id, {
      taskId: id,
      phase: 'R546_R545_HANDOFF',
      status: 'AUTO_QUEUED',
      ownerAddress: view.ownerAddress,
      deviceId: view.deviceId,
      shortcutsStatus: view.status,
      queuedAt: Date.now(),
      auto: true,
      NAV_ONLY_COMPLETE: false,
      V3_EXPORT_SUCCESS: false,
      PRODUCTION_E2E_SUCCESS: false,
      claims: {
        shortcutsCoreUiAutomation: false,
        handoffIsSeparateTrack: true,
      },
    });
    onAudit({ event: 'r546_r545_auto_queued', taskId: id });
    return snapshot(id);
  }

  /**
   * Schedule fail-closed nav after authorize (SYNCNODE_R546_AUTO_R545_NAV=1).
   * Returns immediately; progress via status(taskId).
   */
  function scheduleAutoNav(taskId) {
    const id = String(taskId || '').trim();
    if (!id) return { scheduled: false, reason: 'TASK_REQUIRED' };
    const cur = byTask.get(id);
    if (cur && IN_FLIGHT.has(cur.status)) {
      return { scheduled: false, reason: 'ALREADY_IN_FLIGHT', handoff: snapshot(id) };
    }
    markAutoQueued(id);
    Promise.resolve()
      .then(() => triggerNav(id, { auto: true }))
      .catch((err) => {
        onAudit({
          event: 'r546_r545_auto_nav_blocked',
          taskId: id,
          code: err?.code || null,
          message: String(err?.message || err),
        });
      });
    return { scheduled: true, handoff: snapshot(id) };
  }

  /**
   * Trigger R5.45 iCTRL-first navigation for an authorized shortcuts task.
   * Does not mutate shortcuts.claims (uiAutomation/ictrlNav remain false).
   */
  async function triggerNav(taskId, opts = {}) {
    const id = String(taskId || '').trim();
    if (!id) throw reject('TASK_REQUIRED', 'taskId required');

    const existing = byTask.get(id);
    if (!opts.force && existing?.status === 'NAV_ONLY_REACHED') {
      return snapshot(id);
    }
    if (!opts.force && existing?.status === 'NAV_RUNNING') {
      return snapshot(id);
    }

    const view = shortcuts.status(id);
    if (!ELIGIBLE.has(view.status)) {
      throw reject(
        'BAD_STATE',
        `R545 handoff requires status in ${[...ELIGIBLE].join('|')}; got ${view.status}`,
      );
    }

    const failClosed = wantFailClosed({ ...deps, ...opts });
    const startedAt = Date.now();
    const base = {
      taskId: id,
      phase: 'R546_R545_HANDOFF',
      ownerAddress: view.ownerAddress,
      deviceId: view.deviceId,
      shortcutsStatus: view.status,
      shortcutsNextAction: view.nextAction,
      startedAt,
      failClosed,
      auto: opts.auto === true || existing?.auto === true,
      V3_EXPORT_SUCCESS: false,
      PRODUCTION_E2E_SUCCESS: false,
      claims: {
        shortcutsCoreUiAutomation: false,
        handoffIsSeparateTrack: true,
      },
    };

    byTask.set(id, {
      ...base,
      status: 'NAV_RUNNING',
      NAV_ONLY_COMPLETE: false,
    });
    onAudit({ event: 'r546_r545_nav_start', taskId: id, failClosed, auto: base.auto });

    const ctx = {
      ownerAddress: view.ownerAddress,
      taskId: id,
      deviceId: view.deviceId,
      source: 'R546_TO_R545_HANDOFF',
      planHash: view.planHash,
    };

    try {
      const result = await orchestrator.preferIctrlOrFallback(ctx, { failClosed });
      const navOnly = result.NAV_ONLY_COMPLETE === true && result.used === 'ICTRL';
      // Fail-closed handoff must not accept PWA private-key path as success.
      if (failClosed && result.used === 'PWA') {
        const blocked = {
          ...base,
          status: 'NAV_BLOCKED',
          code: 'PWA_FALLBACK_REJECTED',
          reason: 'Fail-closed handoff rejects PWA private-key fallback',
          used: result.used,
          preferred: result.preferred,
          readiness: result.readiness || null,
          finishedAt: Date.now(),
          NAV_ONLY_COMPLETE: false,
        };
        byTask.set(id, blocked);
        onAudit({ event: 'r546_r545_nav_blocked', taskId: id, code: blocked.code });
        throw Object.assign(Error(blocked.reason), { code: blocked.code, handoff: snapshot(id) });
      }

      const done = {
        ...base,
        status: navOnly ? 'NAV_ONLY_REACHED' : 'NAV_INCOMPLETE',
        used: result.used,
        preferred: result.preferred,
        readiness: result.readiness || null,
        pages: result.pages ?? null,
        backend: result.backend ?? null,
        finishedAt: Date.now(),
        NAV_ONLY_COMPLETE: navOnly,
        HOLDER_EXPORT_CONFIRMED: false,
      };
      byTask.set(id, done);
      onAudit({
        event: 'r546_r545_nav_done',
        taskId: id,
        status: done.status,
        NAV_ONLY_COMPLETE: navOnly,
      });
      return snapshot(id);
    } catch (e) {
      if (e?.code === 'PWA_FALLBACK_REJECTED') throw e;
      const code = e?.code || 'ICTRL_HANDOFF_FAILED';
      const blocked = {
        ...base,
        status: 'NAV_BLOCKED',
        code,
        reason: String(e?.message || e),
        readiness: e?.readiness || null,
        finishedAt: Date.now(),
        NAV_ONLY_COMPLETE: false,
      };
      byTask.set(id, blocked);
      onAudit({ event: 'r546_r545_nav_blocked', taskId: id, code });
      if (failClosed || opts.throwOnBlock !== false) {
        throw Object.assign(Error(blocked.reason), { code, handoff: snapshot(id), cause: e });
      }
      return snapshot(id);
    }
  }

  return {
    triggerNav,
    scheduleAutoNav,
    markAutoQueued,
    status: snapshot,
    orchestrator,
    /** @internal */
    _byTask: byTask,
  };
}

/**
 * Env gate: mount handoff when HANDOFF=1 or AUTO=1.
 * AUTO alone is enough to enable the track (still separate from R5.46 claims).
 */
export function isR546R545HandoffEnabled(envMap = process.env) {
  const v = envMap.SYNCNODE_R546_R545_HANDOFF;
  if (v === '1' || v === 'true') return true;
  return isR546AutoR545NavEnabled(envMap);
}

export function isR546AutoR545NavEnabled(envMap = process.env) {
  const v = envMap.SYNCNODE_R546_AUTO_R545_NAV;
  return v === '1' || v === 'true';
}

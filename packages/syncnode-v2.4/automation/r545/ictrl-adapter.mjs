/**
 * R5.45 iCTRL adapter — iPhone automation control surface (not on-chain verification).
 * Production iCTRL binary/session is injected; this module only defines the contract + readiness gates.
 * Does not claim real-device acceptance without evidence.
 */

const reject = (code, message) => Object.assign(Error(message), { code });

/**
 * @typedef {object} IctrlSession
 * @property {string} deviceId
 * @property {string} [udid]
 * @property {boolean} paired
 * @property {number} [connectedAt]
 */

/**
 * @param {object} [deps]
 * @param {() => Promise<{ available:boolean, version?:string|null, reason?:string|null }>} [deps.probeTool]
 * @param {() => Promise<IctrlSession|null>} [deps.discoverSession]
 * @param {(ctx:object, session:IctrlSession) => Promise<object>} [deps.navigateTronLink]
 * @param {(ctx:object, session:IctrlSession) => Promise<object>} [deps.guideExportHandoff]
 * @param {(taskId:string) => Promise<object>} [deps.monitorSession]
 */
export function createIctrlAdapter(deps = {}) {
  const {
    probeTool = async () => ({ available: false, version: null, reason: 'ICTRL_NOT_INJECTED' }),
    discoverSession = async () => null,
    navigateTronLink = null,
    guideExportHandoff = null,
    monitorSession = async () => ({ status: 'UNKNOWN' }),
  } = deps;

  async function probe() {
    const out = await probeTool();
    if (!out || typeof out.available !== 'boolean') {
      throw reject('ICTRL_PROBE_INVALID', 'probeTool must return { available:boolean }');
    }
    return Object.freeze({
      available: out.available,
      version: out.version ?? null,
      reason: out.reason ?? null,
    });
  }

  async function discover() {
    const session = await discoverSession();
    if (!session) return null;
    if (typeof session.deviceId !== 'string' || !session.deviceId) {
      throw reject('ICTRL_SESSION_INVALID', 'session.deviceId required');
    }
    return Object.freeze({
      deviceId: session.deviceId,
      udid: session.udid ?? null,
      paired: session.paired === true,
      // R5.44 navigateToBackupEntry requires verified control session (explicit pair evidence).
      verified: session.verified === true,
      connectedAt: session.connectedAt ?? null,
    });
  }

  /**
   * Ready = tool available AND paired+verified control session.
   * verified requires SYNCNODE_ICTRL_PAIRED=1 (Apple pair evidence) for R5.44 navigateToBackupEntry.
   * Frozen policy: when ready, orchestrator MUST prefer iCTRL over PWA.
   */
  async function isReady() {
    const tool = await probe();
    if (!tool.available) {
      return Object.freeze({ ready: false, channel: null, tool, session: null, reason: tool.reason || 'ICTRL_UNAVAILABLE' });
    }
    const session = await discover();
    if (!session?.paired) {
      return Object.freeze({ ready: false, channel: null, tool, session, reason: 'ICTRL_NO_PAIRED_SESSION' });
    }
    if (session.verified !== true) {
      return Object.freeze({ ready: false, channel: null, tool, session, reason: 'ICTRL_SESSION_UNVERIFIED' });
    }
    return Object.freeze({ ready: true, channel: 'ICTRL', tool, session, reason: null });
  }

  async function navigateToExport(ctx, session) {
    if (typeof navigateTronLink !== 'function') {
      throw reject('ICTRL_NAV_UNWIRED', 'Inject navigateTronLink before iCTRL navigation');
    }
    if (!ctx?.ownerAddress) throw reject('PLAN_OWNER', 'Locked owner required');
    if (!session?.paired) throw reject('ICTRL_NO_PAIRED_SESSION', 'Paired iCTRL session required');
    if (session.verified !== true) throw reject('ICTRL_SESSION_UNVERIFIED', 'Verified iCTRL session required');
    const out = await navigateTronLink(ctx, session);
    if (out?.ok === false || out?.NAV_ONLY_COMPLETE !== true) {
      throw reject('ICTRL_NAV_INCOMPLETE', 'iCTRL navigation did not reach official export gate');
    }
    return Object.freeze({
      ok: true,
      channel: 'ICTRL',
      NAV_ONLY_COMPLETE: true,
      HOLDER_EXPORT_CONFIRMED: false,
      pages: out.pages ?? out.steps ?? null,
      backend: typeof out.backend === 'string' ? out.backend : null,
      source: 'ICTRL_ADAPTER',
    });
  }

  async function exportHandoff(ctx, session) {
    if (typeof guideExportHandoff !== 'function') {
      throw reject('ICTRL_HANDOFF_UNWIRED', 'Inject guideExportHandoff for export monitoring');
    }
    return guideExportHandoff(ctx, session);
  }

  async function monitor(taskId) {
    return monitorSession(taskId);
  }

  return {
    probe,
    discover,
    isReady,
    navigateToExport,
    exportHandoff,
    monitor,
  };
}

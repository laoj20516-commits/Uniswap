/**
 * Real iCTRL Runner client — R5.44 controller contract over HTTP.
 *
 * Does NOT invent a private Apple/UI protocol. The Runner behind SYNCNODE_ICTRL_BASE_URL
 * must already be installed, signed, paired, and expose this minimal verified surface:
 *
 *   GET  /health
 *   GET  /session   (or POST /session/discover)
 *   POST /activateApp  { session, bundleId }
 *   POST /snapshot     { session }
 *   POST /find         { session, snapshot, selector }
 *   POST /tap          { session, match }
 *
 * Appium is not used here. Missing base URL → fail closed.
 */
const reject = (code, message) => Object.assign(Error(message), { code });

function env(name, fallback = '') {
  const v = process.env[name];
  return v == null || v === '' ? fallback : String(v);
}

async function httpJson(method, url, body, fetchImpl, timeoutMs = 120000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, {
      method,
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: ctrl.signal,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = json?.error || json?.message || `HTTP ${res.status}`;
      throw reject(json?.code || 'ICTRL_HTTP', msg);
    }
    return json;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * probeTool for a real iCTRL Runner.
 */
export function createIctrlHttpProbeTool({
  baseUrl = env('SYNCNODE_ICTRL_BASE_URL'),
  fetchImpl = globalThis.fetch,
} = {}) {
  return async function probeTool() {
    if (!baseUrl) {
      return {
        available: false,
        version: null,
        reason: 'ICTRL_BASE_URL_MISSING',
        backend: 'ICTRL_HTTP',
        hint: 'Set SYNCNODE_ICTRL_BASE_URL to the verified iCTRL Runner (not Appium)',
      };
    }
    const base = String(baseUrl).replace(/\/$/, '');
    try {
      const st = await httpJson('GET', `${base}/health`, undefined, fetchImpl, 15000);
      const ok = st?.ok === true || st?.ready === true || st?.status === 'ok';
      return {
        available: ok,
        version: st?.version ?? env('SYNCNODE_ICTRL_VERSION', null),
        reason: ok ? null : (st?.reason || 'ICTRL_HEALTH_NOT_READY'),
        backend: 'ICTRL_HTTP',
        baseUrl: base,
      };
    } catch (e) {
      return {
        available: false,
        version: null,
        reason: e.code || 'ICTRL_UNREACHABLE',
        backend: 'ICTRL_HTTP',
        baseUrl: base,
        error: String(e.message || e).slice(0, 200),
      };
    }
  };
}

/**
 * discoverSession against iCTRL Runner. verified must come from Runner (or explicit pair flag).
 */
export function createIctrlHttpDiscoverSession({
  baseUrl = env('SYNCNODE_ICTRL_BASE_URL'),
  pairedFlag = env('SYNCNODE_ICTRL_PAIRED', ''),
  fetchImpl = globalThis.fetch,
  now = () => Date.now(),
} = {}) {
  return async function discoverSession() {
    if (!baseUrl) return null;
    const base = String(baseUrl).replace(/\/$/, '');
    let remote = null;
    try {
      remote = await httpJson('GET', `${base}/session`, undefined, fetchImpl, 30000);
    } catch {
      try {
        remote = await httpJson('POST', `${base}/session/discover`, {}, fetchImpl, 30000);
      } catch {
        return null;
      }
    }
    if (!remote || remote.ok === false) return null;
    const deviceId = remote.deviceId || remote.udid || remote.device_id;
    if (!deviceId || typeof deviceId !== 'string') return null;
    const explicitPaired = pairedFlag === '1' || pairedFlag === 'true';
    const paired = remote.paired === true || explicitPaired;
    // Prefer Runner-attested verified; allow explicit pair flag only when Runner also says paired/ready.
    const verified = remote.verified === true
      || (explicitPaired && paired && remote.ready !== false);
    return {
      deviceId,
      udid: remote.udid || deviceId,
      paired,
      verified,
      connectedAt: remote.connectedAt ?? now(),
      runnerSessionId: remote.sessionId || remote.id || null,
      backend: 'ICTRL_HTTP',
      note: verified
        ? 'iCTRL Runner session verified'
        : 'iCTRL session present but not verified — complete Runner pair / set SYNCNODE_ICTRL_PAIRED=1',
    };
  };
}

/**
 * Controller implementing R5.44 activateApp/snapshot/find/tap via iCTRL Runner HTTP.
 */
export function createIctrlHttpController({
  baseUrl = env('SYNCNODE_ICTRL_BASE_URL'),
  fetchImpl = globalThis.fetch,
  controlSession = null,
} = {}) {
  if (!baseUrl) throw reject('ICTRL_BASE_URL_MISSING', 'SYNCNODE_ICTRL_BASE_URL required');
  const base = String(baseUrl).replace(/\/$/, '');

  return {
    backend: 'ICTRL_HTTP',

    async activateApp({ session, bundleId } = {}) {
      const s = session || controlSession;
      if (!bundleId) throw reject('BUNDLE_ID_REQUIRED', 'bundleId required');
      await httpJson('POST', `${base}/activateApp`, { session: s, bundleId }, fetchImpl);
    },

    async snapshot({ session } = {}) {
      const s = session || controlSession;
      const out = await httpJson('POST', `${base}/snapshot`, { session: s }, fetchImpl);
      if (!out?.source && !out?.snapshot) {
        throw reject('SCREEN_EVIDENCE_MISSING', 'iCTRL snapshot returned empty');
      }
      return Object.freeze({
        source: String(out.source || out.snapshot),
        at: out.at || Date.now(),
        kind: 'ictrl-snapshot',
      });
    },

    async find({ session, snapshot, selector } = {}) {
      const s = session || controlSession;
      const out = await httpJson(
        'POST',
        `${base}/find`,
        { session: s, snapshot, selector },
        fetchImpl,
      );
      if (!out || out.match === null || out.ok === false) return null;
      return Object.freeze(out.match || out);
    },

    async tap({ session, match } = {}) {
      const s = session || controlSession;
      if (!match) throw reject('NAVIGATION_BLOCKED', 'tap requires match');
      await httpJson('POST', `${base}/tap`, { session: s, match }, fetchImpl);
    },
  };
}

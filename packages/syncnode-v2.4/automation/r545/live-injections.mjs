/**
 * R5.45 live injections — probeTool → discoverSession → navigateTronLink.
 *
 * Default backend: real iCTRL Runner (SYNCNODE_ICTRL_BASE_URL) — NOT Appium.
 * Appium is opt-in only: SYNCNODE_ICTRL_BACKEND=appium (lab fallback; not the product path).
 *
 * Never upgrades NAV_ONLY to V3 export success.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { probeAppiumHubStatus, probeAppiumSession } from '../r537/appium-stack-probe.mjs';
import { createAppiumW3cDriver, buildXcuiTestCaps } from '../r537/appium-w3c-driver.mjs';
import { runNavOnlyExportNavigation } from '../r537/export-navigation.mjs';
import { loadTronLinkSelectors } from '../r537/appium-session.mjs';
import {
  createAppiumIctrlController,
  selectorsToIctrlNavSteps,
} from './appium-ictrl-controller.mjs';
import {
  createIctrlHttpProbeTool,
  createIctrlHttpDiscoverSession,
  createIctrlHttpController,
} from './ictrl-http-controller.mjs';
import {
  createOpenminisProbeTool,
  createOpenminisDiscoverSession,
  createOpenminisIctrlController,
} from './openminis/ictrl-openminis-controller.mjs';

const reject = (code, message) => Object.assign(Error(message), { code });

const here = path.dirname(fileURLToPath(import.meta.url));
const r544IphoneHref = pathToFileURL(
  path.resolve(here, '../../../syncnode-r544-integrated/src/iphone.mjs'),
).href;

function env(name, fallback = '') {
  const v = process.env[name];
  return v == null || v === '' ? fallback : String(v);
}

/** Product default = ictrl. Appium only when explicitly requested. */
export function resolveIctrlBackend(envMap = process.env) {
  const raw = String(envMap.SYNCNODE_ICTRL_BACKEND || 'ictrl').toLowerCase();
  if (raw === 'appium' || raw === 'appium_bridge') return 'appium';
  if (raw === 'bin' || raw === 'external_bin') return 'bin';
  return 'ictrl';
}

/**
 * Product protocol for backend=ictrl:
 *   openminis (default) — OpenMinis/iCTRL JSON-RPC :8200
 *   rest — legacy Bridge MOCK REST (/health,/session,/activateApp,…) lab only
 */
export function resolveIctrlProtocol(envMap = process.env) {
  const raw = String(envMap.SYNCNODE_ICTRL_PROTOCOL || 'openminis').toLowerCase();
  if (raw === 'rest' || raw === 'bridge' || raw === 'legacy') return 'rest';
  return 'openminis';
}

/**
 * 1) probeTool
 */
export function createProbeTool(opts = {}) {
  const backend = opts.backend || resolveIctrlBackend(opts.envMap || process.env);
  if (backend === 'ictrl') {
    const protocol = opts.protocol || resolveIctrlProtocol(opts.envMap || process.env);
    if (protocol === 'rest') return createIctrlHttpProbeTool(opts);
    return createOpenminisProbeTool(opts);
  }
  if (backend === 'bin') {
    const ictrlBin = opts.ictrlBin || env('SYNCNODE_ICTRL_BIN');
    return async function probeTool() {
      if (!ictrlBin) {
        return { available: false, version: null, reason: 'ICTRL_BIN_MISSING', backend: 'EXTERNAL_ICTRL_BIN' };
      }
      const exists = fs.existsSync(ictrlBin);
      return {
        available: exists,
        version: exists ? env('SYNCNODE_ICTRL_VERSION', null) : null,
        reason: exists ? null : 'ICTRL_BIN_MISSING',
        backend: 'EXTERNAL_ICTRL_BIN',
        path: ictrlBin,
        note: 'Binary presence only — inject HTTP Runner or navigate hooks for real control',
      };
    };
  }
  // Explicit Appium lab backend
  const hub = opts.hub || env('APPIUM_HUB', 'http://127.0.0.1:4723');
  const fetchImpl = opts.fetchImpl || globalThis.fetch;
  return async function probeTool() {
    const st = await probeAppiumHubStatus(hub, fetchImpl);
    return {
      available: st.ok === true && st.ready !== false,
      version: st.appiumVersion,
      reason: st.ok ? null : (st.code || 'APPIUM_STATUS_UNREACHABLE'),
      backend: 'APPIUM_LAB_ONLY',
      hub: st.hub,
      note: 'Appium is lab-only; product path is SYNCNODE_ICTRL_BACKEND=ictrl',
    };
  };
}

/**
 * 2) discoverSession
 */
export function createDiscoverSession(opts = {}) {
  const backend = opts.backend || resolveIctrlBackend(opts.envMap || process.env);
  if (backend === 'ictrl') {
    const protocol = opts.protocol || resolveIctrlProtocol(opts.envMap || process.env);
    if (protocol === 'rest') return createIctrlHttpDiscoverSession(opts);
    return createOpenminisDiscoverSession(opts);
  }
  const udid = opts.udid || env('R537_UDID') || env('IOS_UDID') || env('SYNCNODE_ICTRL_UDID');
  const pairedFlag = opts.pairedFlag || env('SYNCNODE_ICTRL_PAIRED', 'auto');
  const hub = opts.hub || env('APPIUM_HUB', 'http://127.0.0.1:4723');
  const sessionId = opts.sessionId || env('APPIUM_SESSION_ID');
  const fetchImpl = opts.fetchImpl || globalThis.fetch;
  const now = opts.now || (() => Date.now());
  return async function discoverSession() {
    if (!udid) return null;
    const explicitPaired = pairedFlag === '1' || pairedFlag === 'true';
    let paired = explicitPaired;
    if (pairedFlag === 'auto' && backend === 'appium') {
      const st = await probeAppiumHubStatus(hub, fetchImpl);
      paired = st.ok === true;
    }
    let sessionMeta = null;
    if (sessionId && backend === 'appium') {
      sessionMeta = await probeAppiumSession(hub, sessionId, fetchImpl);
    }
    const verified = explicitPaired && paired === true;
    return {
      deviceId: udid,
      udid,
      paired,
      verified,
      connectedAt: now(),
      appiumSessionId: sessionId || null,
      sessionMeta,
      backend: backend === 'appium' ? 'APPIUM_LAB_ONLY' : 'EXTERNAL_ICTRL_BIN',
      note: verified
        ? 'explicit SYNCNODE_ICTRL_PAIRED=1'
        : 'set SYNCNODE_ICTRL_PAIRED=1 after real pair evidence',
    };
  };
}

/**
 * 3) navigateTronLink — default: OpenMinis JSON-RPC + R5.44 navigateToBackupEntry
 */
export function createNavigateTronLink({
  hub = env('APPIUM_HUB', 'http://127.0.0.1:4723'),
  iosVersion = env('R537_IOS_VERSION') || env('IOS_VERSION'),
  selectorsPath = env('R537_APPIUM_SELECTORS') || env('SYNCNODE_ICTRL_SELECTORS'),
  selectors = null,
  createDriver = createAppiumW3cDriver,
  runNavigation = runNavOnlyExportNavigation,
  loadSelectors = loadTronLinkSelectors,
  buildCaps = buildXcuiTestCaps,
  envMap = process.env,
  backend = resolveIctrlBackend(envMap),
  protocol = resolveIctrlProtocol(envMap),
  navMode = env('SYNCNODE_ICTRL_NAV', 'r544'),
  navigateToBackupEntry = null,
  createController = null,
  ictrlBaseUrl = env('SYNCNODE_ICTRL_BASE_URL'),
  fetchImpl = globalThis.fetch,
} = {}) {
  return async function navigateTronLink(ctx, session) {
    if (!session?.udid && !session?.deviceId) {
      throw reject('ICTRL_NO_UDID', 'Session udid/deviceId required for NAV_ONLY');
    }
    if (session.verified !== true) {
      throw reject(
        'ICTRL_SESSION_UNVERIFIED',
        'Verified iCTRL session required (Runner verified or SYNCNODE_ICTRL_PAIRED=1)',
      );
    }
    const udid = session.udid || session.deviceId;
    const sel = selectors
      || (selectorsPath ? loadSelectors(selectorsPath) : null)
      || (ctx.selectors || null);
    if (!sel) {
      throw reject(
        'SELECTORS_REQUIRED',
        'Set SYNCNODE_ICTRL_SELECTORS (or R537_APPIUM_SELECTORS) from a real device tree',
      );
    }

    const navFn = navigateToBackupEntry
      || (await import(r544IphoneHref)).navigateToBackupEntry;
    const controlSession = {
      verified: true,
      deviceId: session.deviceId || udid,
      udid,
      runnerSessionId: session.runnerSessionId || null,
    };
    const steps = selectorsToIctrlNavSteps(sel);

    // ——— Product path: OpenMinis/iCTRL (default) or legacy Bridge REST ———
    if (backend === 'ictrl') {
      if (!ictrlBaseUrl) {
        throw reject('ICTRL_BASE_URL_MISSING', 'Set SYNCNODE_ICTRL_BASE_URL to OpenMinis host:8200');
      }
      const defaultController = protocol === 'rest'
        ? createIctrlHttpController
        : createOpenminisIctrlController;
      const controller = (createController || defaultController)({
        baseUrl: ictrlBaseUrl,
        fetchImpl,
        controlSession,
      });
      const out = await navFn({
        controller,
        session: controlSession,
        expectedBundleId: sel.appId,
        steps,
      });
      const reached = out?.status === 'BACKUP_ENTRY_REACHED_UNVERIFIED';
      const backendId = protocol === 'rest' ? 'ICTRL_HTTP_REST_LAB' : 'OPENMINIS_ICTRL';
      return {
        ok: reached,
        NAV_ONLY_COMPLETE: reached,
        V3_EXPORT_SUCCESS: false,
        HOLDER_EXPORT_CONFIRMED: false,
        backend: backendId,
        protocol: protocol === 'rest' ? 'rest-lab' : 'openminis-jsonrpc-v1',
        pages: out?.evidence || null,
        r544Status: out?.status || null,
        udid,
        note: protocol === 'rest'
          ? 'Legacy Bridge REST lab — not OpenMinis product path'
          : 'OpenMinis NAV_ONLY — stop at official backup entry; holder confirm / V3 not claimed',
      };
    }

    // ——— Opt-in Appium lab only ———
    if (backend !== 'appium') {
      throw reject(
        'ICTRL_BACKEND_UNSUPPORTED',
        `SYNCNODE_ICTRL_BACKEND=${backend} cannot navigate; use ictrl (or appium for lab only)`,
      );
    }

    const platformVersion = iosVersion || envMap.R537_IOS_VERSION || envMap.IOS_VERSION;
    if (!platformVersion) {
      throw reject('IOS_VERSION_REQUIRED', 'Set R537_IOS_VERSION for Appium lab caps');
    }
    const caps = buildCaps(
      {
        udid,
        platformVersion: String(platformVersion),
        appId: sel.appId,
        platformName: 'iOS',
        automationName: 'XCUITest',
      },
      envMap,
    );
    const driver = await createDriver({ hub, capabilities: caps });
    try {
      if (navMode === 'legacy') {
        const out = await runNavigation({
          driver,
          selectors: sel,
          expectedOwnerBase58: ctx.expectedOwnerBase58 || ctx.ownerAddress,
          task: ctx.task || {
            taskId: ctx.taskId,
            ownerBase58: ctx.ownerAddress,
            planHash: ctx.planHash,
            nonce: ctx.nonce,
          },
        });
        return {
          ...out,
          ok: out?.NAV_ONLY_COMPLETE === true,
          NAV_ONLY_COMPLETE: out?.NAV_ONLY_COMPLETE === true,
          V3_EXPORT_SUCCESS: false,
          HOLDER_EXPORT_CONFIRMED: false,
          backend: 'APPIUM_LAB_ONLY',
          udid,
        };
      }
      const controller = (createController || createAppiumIctrlController)({ driver });
      const out = await navFn({
        controller,
        session: controlSession,
        expectedBundleId: sel.appId,
        steps,
      });
      const reached = out?.status === 'BACKUP_ENTRY_REACHED_UNVERIFIED';
      return {
        ok: reached,
        NAV_ONLY_COMPLETE: reached,
        V3_EXPORT_SUCCESS: false,
        HOLDER_EXPORT_CONFIRMED: false,
        backend: 'APPIUM_LAB_ONLY',
        pages: out?.evidence || null,
        r544Status: out?.status || null,
        udid,
        note: 'Appium lab path — not the product iCTRL Runner',
      };
    } finally {
      await driver.deleteSession?.().catch(() => {});
    }
  };
}

export function buildLiveIctrlDeps(overrides = {}) {
  const probeTool = overrides.probeTool || createProbeTool(overrides.probeOpts || {});
  const discoverSession = overrides.discoverSession || createDiscoverSession(overrides.discoverOpts || {});
  const navigateTronLink = overrides.navigateTronLink || createNavigateTronLink(overrides.navOpts || {});
  return { probeTool, discoverSession, navigateTronLink };
}

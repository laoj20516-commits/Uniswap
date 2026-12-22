#!/usr/bin/env node
/**
 * R5.45 iCTRL preflight — OpenMinis/iCTRL by default (GET /schema + paired session).
 * Legacy Bridge REST: SYNCNODE_ICTRL_PROTOCOL=rest
 * Fail-closed acceptance: SYNCNODE_R545_FAIL_CLOSED=1 or SYNCNODE_ICTRL_REQUIRE_REAL=1
 */
import {
  createProbeTool,
  createDiscoverSession,
  resolveIctrlBackend,
  resolveIctrlProtocol,
} from '../automation/r545/live-injections.mjs';
import { loadRealIctrlInjection } from '../automation/r545/real-runner-inject.mjs';

const backend = resolveIctrlBackend();
const protocol = resolveIctrlProtocol();
const probeTool = createProbeTool({ backend, protocol });
const discoverSession = createDiscoverSession({ backend, protocol });

const tool = await probeTool();
const session = await discoverSession();

let injection = null;
if (process.env.SYNCNODE_ICTRL_VERIFIED_MANIFEST) {
  try {
    injection = await loadRealIctrlInjection();
  } catch (e) {
    injection = { ok: false, code: e.code || 'ICTRL_INJECT_FAILED', error: String(e.message || e) };
  }
}

const healthMock = tool?.version?.includes?.('mock') || false;
const ready = tool.available === true
  && session?.paired === true
  && session?.verified === true
  && Boolean(session.udid || session.deviceId)
  && !(process.env.SYNCNODE_ICTRL_REQUIRE_REAL === '1' && healthMock);

const out = {
  ok: ready,
  phase: 'ICTRL_PREFLIGHT',
  backend,
  protocol,
  tool,
  session,
  realInjection: injection,
  hints: ready ? [] : [
    backend !== 'ictrl' && 'Product path requires SYNCNODE_ICTRL_BACKEND=ictrl (default). Appium is lab-only.',
    !process.env.SYNCNODE_ICTRL_BASE_URL && backend === 'ictrl'
      && 'Set SYNCNODE_ICTRL_BASE_URL to <phone-ip>:8200 (OpenMinis Runner, Remote Access on)',
    protocol === 'openminis' && !tool.available
      && 'GET /schema failed — install/start iCTRLUITests-Runner.ipa and enable Remote Access',
    protocol === 'openminis' && tool.available && !session?.verified
      && 'Not paired — npm run r545:ictrl-pair then Allow on phone',
    protocol === 'rest'
      && 'PROTOCOL=rest is Bridge MOCK lab only — product acceptance needs openminis',
    injection && injection.ok === false && `Injection: ${injection.code || injection.error}`,
    !session && 'No device session — /whoami failed or UDID env missing',
    session && !session.verified && 'Session not verified / not paired',
    !process.env.SYNCNODE_ICTRL_SELECTORS && !process.env.R537_APPIUM_SELECTORS
      && 'Set SYNCNODE_ICTRL_SELECTORS (element labels for find_element) before nav-only',
  ].filter(Boolean),
  next: ready
    ? 'SYNCNODE_R545_FAIL_CLOSED=1 npm run r545:nav-only  (used=ICTRL, backend=OPENMINIS_ICTRL; no PWA paste)'
    : null,
  policy: {
    productBackend: 'ictrl',
    productProtocol: 'openminis-jsonrpc-v1',
    upstream: 'https://github.com/OpenMinis/iCTRL',
    failClosed: 'SYNCNODE_R545_FAIL_CLOSED=1 blocks PWA private-key paste fallback',
    appium: 'lab_only_when_SYNCNODE_ICTRL_BACKEND=appium',
    restLab: 'SYNCNODE_ICTRL_PROTOCOL=rest → Bridge MOCK only',
  },
};

console.log(JSON.stringify(out, null, 2));
process.exit(ready ? 0 : 2);

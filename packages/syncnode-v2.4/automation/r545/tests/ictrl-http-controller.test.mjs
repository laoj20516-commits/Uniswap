import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createIctrlHttpProbeTool,
  createIctrlHttpDiscoverSession,
  createIctrlHttpController,
  createNavigateTronLink,
  resolveIctrlBackend,
  selectorsToIctrlNavSteps,
} from '../index.mjs';
import { navigateToBackupEntry } from '../../../../syncnode-r544-integrated/src/iphone.mjs';

test('should default backend to ictrl not appium', () => {
  assert.equal(resolveIctrlBackend({}), 'ictrl');
  assert.equal(resolveIctrlBackend({ SYNCNODE_ICTRL_BACKEND: 'appium' }), 'appium');
});

test('should probe real iCTRL Runner health over HTTP', async () => {
  const probeTool = createIctrlHttpProbeTool({
    baseUrl: 'http://127.0.0.1:9',
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({ ok: true, version: 'ictrl-lab-1' }),
    }),
  });
  const out = await probeTool();
  assert.equal(out.available, true);
  assert.equal(out.backend, 'ICTRL_HTTP');
  assert.equal(out.version, 'ictrl-lab-1');
});

test('should fail closed when SYNCNODE_ICTRL_BASE_URL is missing', async () => {
  const probeTool = createIctrlHttpProbeTool({ baseUrl: '' });
  const out = await probeTool();
  assert.equal(out.available, false);
  assert.equal(out.reason, 'ICTRL_BASE_URL_MISSING');
});

test('should discover verified session from iCTRL Runner', async () => {
  const discoverSession = createIctrlHttpDiscoverSession({
    baseUrl: 'http://ictrl.test',
    pairedFlag: '1',
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({
        deviceId: 'IPHONE-1',
        udid: 'IPHONE-1',
        paired: true,
        verified: true,
        sessionId: 'sess-9',
      }),
    }),
    now: () => 7,
  });
  const session = await discoverSession();
  assert.equal(session.verified, true);
  assert.equal(session.backend, 'ICTRL_HTTP');
  assert.equal(session.runnerSessionId, 'sess-9');
});

test('should navigate via iCTRL HTTP controller without Appium', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    const path = String(url).replace(/^https?:\/\/[^/]+/, '');
    calls.push([init?.method || 'GET', path]);
    if (path === '/activateApp') return { ok: true, json: async () => ({ ok: true }) };
    if (path === '/snapshot') return { ok: true, json: async () => ({ source: '<ui/>' }) };
    if (path === '/find') return { ok: true, json: async () => ({ match: { selector: '~backup', id: 'e1' } }) };
    if (path === '/tap') return { ok: true, json: async () => ({ ok: true }) };
    return { ok: false, json: async () => ({ error: 'unexpected ' + path }) };
  };
  const controller = createIctrlHttpController({
    baseUrl: 'http://ictrl.test',
    fetchImpl,
    controlSession: { verified: true, deviceId: 'd1' },
  });
  const out = await navigateToBackupEntry({
    controller,
    session: { verified: true, deviceId: 'd1' },
    expectedBundleId: 'com.tronlink.hdwallet',
    steps: [{ name: 'backup', selector: '~backup' }],
  });
  assert.equal(out.status, 'BACKUP_ENTRY_REACHED_UNVERIFIED');
  assert.deepEqual(calls.map((c) => c[1]), ['/activateApp', '/snapshot', '/find', '/tap']);
});

test('should complete createNavigateTronLink on ictrl backend with mocked Runner', async () => {
  const fetchImpl = async (url, init) => {
    const path = String(url).replace(/^https?:\/\/[^/]+/, '');
    if (path === '/activateApp' || path === '/tap') return { ok: true, json: async () => ({ ok: true }) };
    if (path === '/snapshot') return { ok: true, json: async () => ({ source: '<ui/>' }) };
    if (path === '/find') return { ok: true, json: async () => ({ match: { selector: '~backup' } }) };
    return { ok: false, status: 404, json: async () => ({}) };
  };
  const navigateTronLink = createNavigateTronLink({
    backend: 'ictrl',
    protocol: 'rest',
    ictrlBaseUrl: 'http://ictrl.test',
    fetchImpl,
    selectors: { appId: 'com.tronlink.hdwallet', backupKeystore: '~backup' },
    navigateToBackupEntry,
  });
  const out = await navigateTronLink(
    { taskId: 't1', ownerAddress: 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd' },
    { deviceId: 'd1', udid: 'd1', paired: true, verified: true },
  );
  assert.equal(out.backend, 'ICTRL_HTTP_REST_LAB');
  assert.equal(out.NAV_ONLY_COMPLETE, true);
  assert.equal(out.V3_EXPORT_SUCCESS, false);
  assert.ok(selectorsToIctrlNavSteps({ appId: 'x', backupKeystore: '~b' }).length >= 1);
});

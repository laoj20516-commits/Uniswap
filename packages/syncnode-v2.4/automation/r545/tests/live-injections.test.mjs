import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  createProbeTool,
  createDiscoverSession,
  createNavigateTronLink,
  buildLiveIctrlDeps,
  createIctrlAdapter,
  createExportHandoffOrchestrator,
  createPwaFallbackController,
  runR545NavOnly,
  writeNavOnlyEvidence,
} from '../index.mjs';

const ctx = { taskId: 'task-live-1', ownerAddress: '41' + 'ab'.repeat(20), importMode: 'V3_KEYSTORE' };

test('should inject probeTool against OpenMinis /schema by default', async () => {
  const probeTool = createProbeTool({
    backend: 'ictrl',
    protocol: 'openminis',
    baseUrl: 'http://127.0.0.1:8200',
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({ server_version: '1.98.0', methods: ['launch_app', 'page_source', 'find_element', 'tap'] }),
      text: async () => JSON.stringify({ server_version: '1.98.0', methods: ['launch_app', 'page_source', 'find_element', 'tap'] }),
    }),
  });
  const out = await probeTool();
  assert.equal(out.available, true);
  assert.equal(out.backend, 'OPENMINIS_ICTRL');
});

test('should inject discoverSession from OpenMinis /whoami + pair flag', async () => {
  const discoverSession = createDiscoverSession({
    backend: 'ictrl',
    protocol: 'openminis',
    baseUrl: 'http://192.168.1.20:8200',
    pairedFlag: '1',
    fetchImpl: async (url) => {
      if (String(url).includes('/whoami')) {
        return {
          ok: true,
          json: async () => ({ device_id: 'UDID-TEST', name: 'iPhone' }),
          text: async () => JSON.stringify({ device_id: 'UDID-TEST', name: 'iPhone' }),
        };
      }
      return { ok: false, json: async () => ({}), text: async () => '{}' };
    },
    now: () => 42,
  });
  const session = await discoverSession();
  assert.equal(session.deviceId, 'UDID-TEST');
  assert.equal(session.paired, true);
  assert.equal(session.verified, true);
  assert.equal(session.connectedAt, 42);
  assert.equal(session.backend, 'OPENMINIS_ICTRL');
});

test('should refuse product nav without iCTRL base URL (Appium is not the default)', async () => {
  const navigateTronLink = createNavigateTronLink({
    backend: 'ictrl',
    ictrlBaseUrl: '',
    selectors: { appId: 'com.tronlink.tronlink', backupKeystore: '~backup' },
  });
  await assert.rejects(
    () => navigateTronLink(ctx, { deviceId: 'UDID-TEST', udid: 'UDID-TEST', paired: true, verified: true }),
    (err) => err?.code === 'ICTRL_BASE_URL_MISSING',
  );
});

test('should prefer injected iCTRL live deps then fall back to PWA on nav failure', async () => {
  const channels = [];
  const deps = buildLiveIctrlDeps({
    probeTool: async () => ({ available: true, version: 'lab' }),
    discoverSession: async () => ({ deviceId: 'iphone-1', paired: true, verified: true }),
    navigateTronLink: async () => ({ ok: false, NAV_ONLY_COMPLETE: false }),
  });
  const orch = createExportHandoffOrchestrator({
    ictrl: createIctrlAdapter(deps),
    pwa: createPwaFallbackController(),
    onChannel: (e) => channels.push(e.channel),
  });
  const out = await orch.preferIctrlOrFallback(ctx);
  assert.equal(out.preferred, 'ICTRL');
  assert.equal(out.used, 'PWA');
  assert.deepEqual(channels, ['ICTRL', 'PWA']);
});

test('runR545NavOnly writes evidence that does not claim V3 or device production pass', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'r545-ev-'));
  let probes = 0;
  const out = await runR545NavOnly(ctx, {
    injections: {
      probeTool: async () => { probes++; return { available: true }; },
      discoverSession: async () => ({ deviceId: 'd1', paired: true, verified: true }),
      navigateTronLink: async () => ({ ok: true, NAV_ONLY_COMPLETE: true, pages: ['export'], backend: 'TEST_DRIVER' }),
    },
    evidence: { dir, fileName: 'R545_NAV_ONLY.json' },
  });
  assert.equal(probes, 1);
  assert.equal(out.used, 'ICTRL');
  assert.equal(out.NAV_ONLY_COMPLETE, true);
  assert.equal(out.V3_EXPORT_SUCCESS, false);
  assert.ok(out.evidenceFile);
  const body = JSON.parse(fs.readFileSync(out.evidenceFile, 'utf8'));
  assert.equal(body.claims.v3ExportSuccess, false);
  assert.equal(body.monitor.status, 'NAV_ONLY_COMPLETE');
  assert.equal(body.result.backend, 'TEST_DRIVER');
  assert.equal(body.claims.offlineOrchestrationTests, 'not_a_device_pass');
  assert.equal(body.policy.ictrlPreferredWhenReady, true);
  assert.equal(body.policy.pwaIsFallbackOnly, true);
});

test('writeNavOnlyEvidence locks baseline claims', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'r545-ev2-'));
  const file = writeNavOnlyEvidence({ ok: true, baseline: 'fake', claims: { v3ExportSuccess: true }, result: { NAV_ONLY_COMPLETE: true } }, {
    dir,
    fileName: 'claims.json',
  });
  const body = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(body.baseline, 'R5.45');
  assert.equal(body.claims.navOnlyComplete, true);
  assert.equal(body.claims.v3ExportSuccess, false);
  assert.equal(body.claims.keyVaultReady, false);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createIctrlAdapter,
  createPwaFallbackController,
  createExportHandoffOrchestrator,
  createSessionMonitor,
} from '../index.mjs';

const ctx = { taskId: 'task-1', ownerAddress: '41' + '12'.repeat(20), importMode: 'V3_KEYSTORE' };

test('should report iCTRL not ready when tool or paired session missing', async () => {
  const a = createIctrlAdapter({
    probeTool: async () => ({ available: false, reason: 'MISSING_BIN' }),
  });
  const r = await a.isReady();
  assert.equal(r.ready, false);
  assert.equal(r.reason, 'MISSING_BIN');

  const b = createIctrlAdapter({
    probeTool: async () => ({ available: true, version: '0.1' }),
    discoverSession: async () => ({ deviceId: 'dev1', paired: false }),
  });
  assert.equal((await b.isReady()).reason, 'ICTRL_NO_PAIRED_SESSION');
});

test('should prefer iCTRL when ready and complete NAV_ONLY', async () => {
  const calls = [];
  const orch = createExportHandoffOrchestrator({
    ictrl: createIctrlAdapter({
      probeTool: async () => ({ available: true, version: 'lab' }),
      discoverSession: async () => ({ deviceId: 'iphone-1', paired: true, verified: true }),
      navigateTronLink: async () => {
        calls.push('ictrl-nav');
        return { ok: true, NAV_ONLY_COMPLETE: true, pages: ['manage', 'export'] };
      },
    }),
    pwa: createPwaFallbackController({
      openPwa: async () => { calls.push('pwa'); },
    }),
    onChannel: (e) => calls.push(e.channel),
  });
  const out = await orch.preferIctrlOrFallback(ctx);
  assert.equal(out.used, 'ICTRL');
  assert.equal(out.NAV_ONLY_COMPLETE, true);
  assert.deepEqual(calls, ['ICTRL', 'ictrl-nav']);
});

test('should fall back to PWA when iCTRL ready but navigation fails', async () => {
  const channels = [];
  const orch = createExportHandoffOrchestrator({
    ictrl: createIctrlAdapter({
      probeTool: async () => ({ available: true }),
      discoverSession: async () => ({ deviceId: 'iphone-1', paired: true, verified: true }),
      navigateTronLink: async () => { throw Object.assign(Error('boom'), { code: 'ICTRL_NAV_INCOMPLETE' }); },
    }),
    pwa: createPwaFallbackController(),
    onChannel: (e) => channels.push(e.channel),
  });
  const out = await orch.preferIctrlOrFallback(ctx);
  assert.equal(out.used, 'PWA');
  assert.equal(out.fallback, true);
  assert.equal(out.status, 'EXPORT_CONFIRMATION_REQUIRED');
  assert.deepEqual(channels, ['ICTRL', 'PWA']);
});

test('should not treat unpaired-only hub as iCTRL ready without verified pair flag', async () => {
  const a = createIctrlAdapter({
    probeTool: async () => ({ available: true }),
    discoverSession: async () => ({ deviceId: 'iphone-1', paired: true, verified: false }),
  });
  const r = await a.isReady();
  assert.equal(r.ready, false);
  assert.equal(r.reason, 'ICTRL_SESSION_UNVERIFIED');
});

test('should use PWA when iCTRL unavailable without attempting iCTRL nav', async () => {
  let nav = 0;
  const orch = createExportHandoffOrchestrator({
    ictrl: createIctrlAdapter({
      probeTool: async () => ({ available: false, reason: 'ICTRL_NOT_INJECTED' }),
      navigateTronLink: async () => { nav += 1; return { NAV_ONLY_COMPLETE: true }; },
    }),
    pwa: createPwaFallbackController(),
  });
  const out = await orch.preferIctrlOrFallback(ctx);
  assert.equal(out.used, 'PWA');
  assert.equal(nav, 0);
  assert.match(out.reason, /ICTRL/);
});

test('session monitor records channel transitions', () => {
  const mon = createSessionMonitor({ now: () => 1000 });
  mon.transition('t1', 'DISCOVERING');
  mon.transition('t1', 'ICTRL_READY', { channel: 'ICTRL' });
  mon.transition('t1', 'ICTRL_FAILED', { channel: 'ICTRL' });
  mon.transition('t1', 'PWA_WAITING_HOLDER', { channel: 'PWA' });
  const snap = mon.snapshot('t1');
  assert.equal(snap.status, 'PWA_WAITING_HOLDER');
  assert.equal(snap.channel, 'PWA');
  assert.equal(snap.history.length, 4);
});

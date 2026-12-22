import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {
  createShortcutsMigrationService,
  createR546ToR545NavHandoff,
  mountShortcutsApi,
} from '../index.mjs';
import { createExportHandoffOrchestrator } from '../../r545/export-handoff-orchestrator.mjs';
import { createIctrlAdapter } from '../../r545/ictrl-adapter.mjs';

const OWNER = 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd';

function readyIctrlOrchestrator() {
  const ictrl = createIctrlAdapter({
    probeTool: async () => ({ available: true, version: 'test' }),
    discoverSession: async () => ({
      deviceId: 'UDID-1',
      udid: 'UDID-1',
      paired: true,
      verified: true,
    }),
    navigateTronLink: async () => ({
      ok: true,
      NAV_ONLY_COMPLETE: true,
      pages: ['export'],
      backend: 'TEST_DRIVER',
    }),
  });
  return createExportHandoffOrchestrator({
    ictrl,
    pwa: { run: async () => ({ ok: true, channel: 'PWA', NAV_ONLY_COMPLETE: false }) },
  });
}

function unreadIctrlOrchestrator() {
  const ictrl = createIctrlAdapter({
    probeTool: async () => ({ available: false, reason: 'ICTRL_DOWN' }),
    discoverSession: async () => null,
  });
  return createExportHandoffOrchestrator({
    ictrl,
    pwa: {
      run: async () => {
        throw new Error('PWA must not run under fail-closed handoff test');
      },
    },
  });
}

test('handoff should reach NAV_ONLY via R545 without flipping r546 uiAutomation claims', async () => {
  const svc = createShortcutsMigrationService({ now: () => 3_000_000 });
  const started = svc.start({ ownerAddress: OWNER, taskId: 'h1' });
  const auth = svc.authorize({
    taskId: started.taskId,
    nonce: started.nonce,
    planHash: started.planHash,
  });
  assert.equal(auth.claims.uiAutomation, false);
  assert.equal(auth.claims.ictrlNav, false);

  const handoff = createR546ToR545NavHandoff({
    shortcutsService: svc,
    orchestrator: readyIctrlOrchestrator(),
  });
  const out = await handoff.triggerNav(started.taskId);
  assert.equal(out.status, 'NAV_ONLY_REACHED');
  assert.equal(out.NAV_ONLY_COMPLETE, true);
  assert.equal(out.V3_EXPORT_SUCCESS, false);
  assert.equal(out.PRODUCTION_E2E_SUCCESS, false);
  assert.equal(out.claims.shortcutsCoreUiAutomation, false);
  assert.equal(out.claims.handoffIsSeparateTrack, true);

  const again = svc.status(started.taskId);
  assert.equal(again.claims.uiAutomation, false);
  assert.equal(again.claims.ictrlNav, false);
});

test('handoff should fail-closed when iCTRL not ready (no PWA private-key path)', async () => {
  const svc = createShortcutsMigrationService();
  const started = svc.start({ ownerAddress: OWNER });
  svc.authorize({
    taskId: started.taskId,
    nonce: started.nonce,
    planHash: started.planHash,
  });
  const handoff = createR546ToR545NavHandoff({
    shortcutsService: svc,
    orchestrator: unreadIctrlOrchestrator(),
    failClosed: true,
  });
  await assert.rejects(
    () => handoff.triggerNav(started.taskId),
    (e) => e.code === 'ICTRL_FAIL_CLOSED' || e.handoff?.status === 'NAV_BLOCKED',
  );
  const st = handoff.status(started.taskId);
  assert.equal(st.status, 'NAV_BLOCKED');
  assert.equal(st.NAV_ONLY_COMPLETE, false);
});

test('handoff should reject before authorize', async () => {
  const svc = createShortcutsMigrationService();
  const started = svc.start({ ownerAddress: OWNER });
  const handoff = createR546ToR545NavHandoff({
    shortcutsService: svc,
    orchestrator: readyIctrlOrchestrator(),
  });
  await assert.rejects(
    () => handoff.triggerNav(started.taskId),
    (e) => e.code === 'BAD_STATE',
  );
});

test('HTTP r545-nav endpoint should be opt-in and keep shortcuts claims false', async () => {
  const svc = createShortcutsMigrationService();
  const app = express();
  app.use(express.json());
  const { handoff } = mountShortcutsApi(app, {
    token: '',
    service: svc,
    r545Handoff: true,
    r545HandoffDeps: { orchestrator: readyIctrlOrchestrator() },
  });
  assert.ok(handoff);

  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}/api/shortcuts`;

  const health = await (await fetch(`${base}/health`)).json();
  assert.equal(health.claims.uiAutomation, false);
  assert.equal(health.r545NavHandoff.enabled, true);

  const started = await (await fetch(`${base}/migration/start`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ownerAddress: OWNER }),
  })).json();

  const auth = await (await fetch(`${base}/migration/authorize`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      taskId: started.taskId,
      nonce: started.nonce,
      planHash: started.planHash,
    }),
  })).json();
  assert.equal(auth.claims.uiAutomation, false);
  assert.equal(auth.r545Handoff.enabled, true);

  const nav = await (await fetch(`${base}/migration/${started.taskId}/r545-nav`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{}',
  })).json();
  assert.equal(nav.NAV_ONLY_COMPLETE, true);
  assert.equal(nav.status, 'NAV_ONLY_REACHED');

  const st = await (await fetch(`${base}/migration/${started.taskId}/status`)).json();
  assert.equal(st.claims.ictrlNav, false);
  assert.equal(st.r545Handoff.NAV_ONLY_COMPLETE, true);

  await new Promise((r) => server.close(r));
});

test('HTTP should omit r545-nav routes when handoff disabled', async () => {
  const app = express();
  app.use(express.json());
  mountShortcutsApi(app, { token: '', r545Handoff: false });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const { port } = server.address();
  const res = await fetch(`http://127.0.0.1:${port}/api/shortcuts/migration/x/r545-nav`, {
    method: 'POST',
  });
  assert.equal(res.status, 404);
  await new Promise((r) => server.close(r));
});

test('SYNCNODE_R546_AUTO_R545_NAV=1 should auto-queue nav on authorize without flipping claims', async () => {
  const svc = createShortcutsMigrationService();
  const app = express();
  app.use(express.json());
  const { handoff } = mountShortcutsApi(app, {
    token: '',
    service: svc,
    autoR545Nav: true,
    r545HandoffDeps: { orchestrator: readyIctrlOrchestrator() },
  });
  assert.ok(handoff);

  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}/api/shortcuts`;

  const health = await (await fetch(`${base}/health`)).json();
  assert.equal(health.r545NavHandoff.enabled, true);
  assert.equal(health.r545NavHandoff.autoTrigger, true);
  assert.equal(health.claims.uiAutomation, false);

  const started = await (await fetch(`${base}/migration/start`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ownerAddress: OWNER }),
  })).json();

  const auth = await (await fetch(`${base}/migration/authorize`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      taskId: started.taskId,
      nonce: started.nonce,
      planHash: started.planHash,
    }),
  })).json();
  assert.equal(auth.claims.uiAutomation, false);
  assert.equal(auth.claims.ictrlNav, false);
  assert.equal(auth.r545Handoff.autoTrigger, true);
  assert.equal(auth.r545Handoff.auto.scheduled, true);
  assert.ok(['AUTO_QUEUED', 'NAV_RUNNING', 'NAV_ONLY_REACHED'].includes(auth.r545Handoff.status));

  // Wait for async auto nav to settle.
  let final = handoff.status(started.taskId);
  for (let i = 0; i < 50 && final.status !== 'NAV_ONLY_REACHED' && final.status !== 'NAV_BLOCKED'; i += 1) {
    await new Promise((r) => setTimeout(r, 20));
    final = handoff.status(started.taskId);
  }
  assert.equal(final.NAV_ONLY_COMPLETE, true);
  assert.equal(final.auto, true);
  assert.equal(final.PRODUCTION_E2E_SUCCESS, false);

  // opened-tronlink must not double-schedule after success.
  const opened = await (await fetch(`${base}/migration/${started.taskId}/opened-tronlink`, {
    method: 'POST',
  })).json();
  assert.equal(opened.r545Handoff.auto.scheduled, false);
  assert.equal(opened.r545Handoff.auto.reason, 'ALREADY_IN_FLIGHT');

  const core = svc.status(started.taskId);
  assert.equal(core.claims.uiAutomation, false);

  await new Promise((r) => server.close(r));
});

test('isR546R545HandoffEnabled should be true when only AUTO env is set', async () => {
  const { isR546R545HandoffEnabled, isR546AutoR545NavEnabled } = await import('../r545-nav-handoff.mjs');
  assert.equal(isR546AutoR545NavEnabled({ SYNCNODE_R546_AUTO_R545_NAV: '1' }), true);
  assert.equal(isR546R545HandoffEnabled({ SYNCNODE_R546_AUTO_R545_NAV: '1' }), true);
  assert.equal(isR546R545HandoffEnabled({}), false);
});

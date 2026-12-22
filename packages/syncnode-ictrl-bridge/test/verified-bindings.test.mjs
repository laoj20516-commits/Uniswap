import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  parseVerifiedManifest,
  createRealIctrlAdapterFromManifest,
  createHttpRunnerBindings,
} from '../src/verified-bindings.mjs';
import { resolveBridgeRuntime } from '../src/resolve-adapter.mjs';
import { createWorkflow, STEPS } from '../src/workflow.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const statusModule = path.join(here, '../fixtures/verified-status.mjs');
const navigateModule = path.join(here, '../fixtures/verified-navigate.mjs');

function validDoc(extra = {}) {
  return {
    schema: 1,
    kind: 'syncnode-ictrl-verified-bindings',
    runnerId: 'lab-runner-1',
    observedAt: '2026-11-19T12:00:00+08:00',
    realDeviceVerified: true,
    attestationNote: 'Lab attestation: pair+tap verified on fixture modules for unit test only',
    statusModule,
    navigateModule,
    deviceId: 'iphone-verified-lab',
    ...extra,
  };
}

test('should reject TEMPLATE / unverified manifests', () => {
  assert.throws(
    () => parseVerifiedManifest(validDoc({ realDeviceVerified: false })),
    (e) => e.code === 'ICTRL_NOT_DEVICE_VERIFIED',
  );
  assert.throws(
    () => parseVerifiedManifest(validDoc({ mock: true })),
    (e) => e.code === 'ICTRL_MANIFEST_MOCK',
  );
  assert.throws(
    () => parseVerifiedManifest(validDoc({ attestationNote: 'short' })),
    (e) => e.code === 'ICTRL_MANIFEST_ATTESTATION',
  );
  assert.throws(
    () => parseVerifiedManifest(validDoc({
      statusModule: undefined,
      navigateModule: undefined,
      httpBaseUrl: 'http://127.0.0.1:8794',
      allowLoopback: false,
    })),
    (e) => e.code === 'ICTRL_MANIFEST_LOOPBACK',
  );
});

test('should inject RealIctrlAdapter from verified module bindings', async () => {
  const injected = await createRealIctrlAdapterFromManifest(validDoc());
  assert.equal(injected.mode, 'REAL_INJECTED');
  assert.equal(injected.realDeviceVerified, true);
  const st = await injected.adapter.status('iphone-verified-lab');
  assert.equal(st.ready, true);
  const nav = await injected.adapter.navigate({
    deviceId: 'iphone-verified-lab',
    step: 'OPEN_TRONLINK',
    taskId: 't',
    planHash: 'p',
  });
  assert.equal(nav.ok, true);
});

test('should run workflow on injected RealIctrlAdapter', async () => {
  const injected = await createRealIctrlAdapterFromManifest(validDoc());
  const w = createWorkflow({ adapter: injected.adapter, clock: () => 1000, ttlMs: 120000 });
  const out = await w.start({
    owner: 'A',
    deviceId: 'iphone-verified-lab',
    nonce: 'n-real-1',
    approved: true,
    expiresAt: 5000,
  });
  assert.equal(out.state, 'AWAITING_HOLDER_OFFICIAL_CONFIRMATION');
  assert.deepEqual(out.completed, STEPS);
});

test('should refuse HTTP runner that reports MOCK_ONLY', async () => {
  const bindings = createHttpRunnerBindings(
    validDoc({
      statusModule: undefined,
      navigateModule: undefined,
      httpBaseUrl: 'http://runner.test',
      allowLoopback: false,
    }),
    {
      fetchImpl: async () => ({
        ok: true,
        json: async () => ({ ready: true, deviceId: 'x', mode: 'MOCK_ONLY' }),
      }),
    },
  );
  await assert.rejects(() => bindings.status('x'), (e) => e.code === 'ICTRL_RUNNER_MOCK');
});

test('resolveBridgeRuntime uses Real when manifest provided', async () => {
  const fs = await import('node:fs/promises');
  const tmp = path.join(here, '../fixtures/_lab-verified-manifest.json');
  await fs.writeFile(tmp, JSON.stringify(validDoc(), null, 2));
  const runtime = await resolveBridgeRuntime({
    manifestPath: tmp,
  });
  assert.equal(runtime.mode, 'REAL_INJECTED');
  assert.equal(runtime.realDeviceVerified, true);
  const h = await runtime.r545.health();
  assert.equal(h.mode, 'REAL_INJECTED');
  await fs.unlink(tmp).catch(() => {});
});

test('resolveBridgeRuntime stays MOCK without manifest', async () => {
  const runtime = await resolveBridgeRuntime({ forceMock: true });
  assert.equal(runtime.mode, 'MOCK_ONLY');
  assert.equal(runtime.realDeviceVerified, false);
});

test('requireReal fail-closed without manifest', async () => {
  await assert.rejects(
    resolveBridgeRuntime({ requireReal: true, manifestPath: '' }),
    /ICTRL_REAL_REQUIRED|manifest/i,
  );
});

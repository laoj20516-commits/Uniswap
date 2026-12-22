import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createOpenminisProbeTool,
  createOpenminisIctrlController,
  createExportHandoffOrchestrator,
  createIctrlAdapter,
  createPwaFallbackController,
  resolveIctrlProtocol,
} from '../index.mjs';
import { navigateToBackupEntry as r544Nav } from '../../../../syncnode-r544-integrated/src/iphone.mjs';
import { openminisCrypto } from '../openminis/openminis-ictrl-client.mjs';

test('should default protocol to openminis', () => {
  assert.equal(resolveIctrlProtocol({}), 'openminis');
  assert.equal(resolveIctrlProtocol({ SYNCNODE_ICTRL_PROTOCOL: 'rest' }), 'rest');
});

test('should probe OpenMinis via GET /schema not /health', async () => {
  const urls = [];
  const probe = createOpenminisProbeTool({
    baseUrl: 'http://10.0.0.5:8200',
    fetchImpl: async (url) => {
      urls.push(String(url));
      return {
        ok: true,
        json: async () => ({ server_version: '1.98.17', methods: ['tap', 'launch_app'] }),
        text: async () => JSON.stringify({ server_version: '1.98.17', methods: ['tap', 'launch_app'] }),
      };
    },
  });
  const out = await probe();
  assert.equal(out.available, true);
  assert.equal(out.backend, 'OPENMINIS_ICTRL');
  assert.match(urls[0], /\/schema$/);
  assert.ok(!urls.some((u) => u.endsWith('/health')));
});

test('should map R5.44 controller to OpenMinis RPC methods', async () => {
  const calls = [];
  const client = {
    call: async (method, params) => {
      calls.push([method, params]);
      if (method === 'launch_app') return { ok: true };
      if (method === 'page_source') return { tree: [{ label: '备份' }] };
      if (method === 'find_element') return { ref: 'ref-1', visibility: 'in_view' };
      if (method === 'tap') return { ok: true };
      throw new Error(`unexpected ${method}`);
    },
  };
  const controller = createOpenminisIctrlController({
    baseUrl: 'http://10.0.0.5:8200',
    client,
  });
  const out = await r544Nav({
    controller,
    session: { verified: true, deviceId: 'd1' },
    expectedBundleId: 'com.tronlink.hdwallet',
    steps: [{ name: 'backup', selector: '备份' }],
  });
  assert.equal(out.status, 'BACKUP_ENTRY_REACHED_UNVERIFIED');
  assert.deepEqual(calls.map((c) => c[0]), ['launch_app', 'page_source', 'find_element', 'tap']);
  assert.equal(calls[3][1].ref, 'ref-1');
});

test('should fail closed instead of PWA private-key paste when required', async () => {
  const orch = createExportHandoffOrchestrator({
    ictrl: createIctrlAdapter({
      probeTool: async () => ({ available: false, reason: 'ICTRL_SCHEMA_UNREACHABLE' }),
    }),
    pwa: createPwaFallbackController({
      openPwa: async () => { throw new Error('PWA must not run'); },
    }),
  });
  await assert.rejects(
    () => orch.preferIctrlOrFallback(
      { taskId: 't1', ownerAddress: '41' + '12'.repeat(20) },
      { failClosed: true },
    ),
    (e) => e.code === 'ICTRL_FAIL_CLOSED',
  );
});

test('should round-trip keystream xor (protocol v1 helper)', () => {
  const key = Buffer.alloc(32, 7);
  const nonce = Buffer.alloc(16, 3);
  const plain = Buffer.from('{"jsonrpc":"2.0","method":"device_info","id":1}');
  const ct = openminisCrypto.keystreamXor(key, nonce, plain);
  const back = openminisCrypto.keystreamXor(key, nonce, ct);
  assert.equal(back.toString('utf8'), plain.toString('utf8'));
});

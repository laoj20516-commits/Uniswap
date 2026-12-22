import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getJson,
  runDiagnostics,
  withTimeout,
  discoverProvider,
  safeSerialize,
  providerDiscoverySnapshot,
} from '../../../web/pwa/r548-diagnostics.js';

test('should report ok health and found provider when both succeed', async () => {
  const r = await runDiagnostics({
    getJsonImpl: async () => ({
      ok: true,
      phase: 'R5.48',
      mode: 'SIGNATURE_ADAPTER_PROBE',
      broadcastEnabled: false,
      prepareMode: 'V25_TRON_ADAPTERS',
    }),
    discoverImpl: async () => ({ provider: {}, source: 'TIP6963' }),
  });
  assert.equal(r.health.state, 'ok');
  assert.equal(r.provider.state, 'found');
  assert.equal(r.health.PRODUCTION_E2E_SUCCESS, false);
});

test('should keep health ok when provider discovery fails', async () => {
  const r = await runDiagnostics({
    getJsonImpl: async () => ({ ok: true, phase: 'R5.48' }),
    discoverImpl: async () => { throw new Error('NO_PROVIDER'); },
  });
  assert.equal(r.health.state, 'ok');
  assert.equal(r.provider.state, 'error');
});

test('should keep provider missing when health fails', async () => {
  const r = await runDiagnostics({
    getJsonImpl: async () => { throw new Error('HTTP_404'); },
    discoverImpl: async () => ({ provider: null, source: 'NOT_FOUND' }),
  });
  assert.equal(r.health.reason, 'HTTP_404');
  assert.equal(r.provider.state, 'missing');
});

test('should report HTTP_404 from getJson', async () => {
  await assert.rejects(
    getJson('/x', { fetchImpl: async () => ({ ok: false, status: 404, headers: { get: () => 'application/json' } }) }),
    /HTTP_404/,
  );
});

test('should reject HTML content-type as NON_JSON_RESPONSE', async () => {
  await assert.rejects(
    getJson('/x', { fetchImpl: async () => ({ ok: true, headers: { get: () => 'text/html' } }) }),
    /NON_JSON_RESPONSE/,
  );
});

test('should parse JSON success from getJson', async () => {
  const data = await getJson('/x', {
    fetchImpl: async () => ({
      ok: true,
      headers: { get: () => 'application/json; charset=utf-8' },
      json: async () => ({ ok: true }),
    }),
  });
  assert.equal(data.ok, true);
});

test('should fail closed when withTimeout elapses', async () => {
  await assert.rejects(withTimeout(new Promise(() => {}), 10, 'TEST'), /TEST:TIMEOUT/);
});

test('should return NOT_FOUND and remove TIP-6963 listener when provider absent', async () => {
  const listeners = new Map();
  const win = {
    addEventListener: (n, f) => listeners.set(n, f),
    removeEventListener: (n) => listeners.delete(n),
    dispatchEvent: () => true,
    tron: null,
    tronLink: null,
  };
  const r = await discoverProvider({ win, timeoutMs: 1 });
  assert.equal(r.source, 'NOT_FOUND');
  assert.equal(listeners.size, 0);
});

test('should serialize cyclic provider graphs without throwing', () => {
  const provider = { isTronLink: true, request: async () => [] };
  const tronWeb = { defaultAddress: { base58: 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd' } };
  provider.tronWeb = tronWeb;
  tronWeb.provider = provider;
  const text = safeSerialize({ discovered: { provider, source: 'TIP6963' }, probes: { windowTron: true } });
  assert.match(text, /TronLinkProviderSnapshot|Circular/);
  assert.doesNotThrow(() => JSON.parse(text));
});

test('providerDiscoverySnapshot omits live provider object', () => {
  const provider = { isTronLink: true, request() {} };
  provider.self = provider;
  const snap = providerDiscoverySnapshot({ provider, source: 'TIP6963', probes: { windowTron: true } });
  assert.equal(snap.hasProvider, true);
  assert.equal(snap.source, 'TIP6963');
  assert.equal(Object.hasOwn(snap, 'provider'), false);
  assert.doesNotThrow(() => JSON.stringify(snap));
});

test('should redact nested wallet credentials and preserve status flags', () => {
  const data = { wallet: { private_key: 'secret', accessToken: 'secret', mnemonic: 'secret', signature: ['secret'], hasSignature: true } };
  const report = safeSerialize(data);
  assert.doesNotMatch(report, /secret/);
  assert.equal(JSON.parse(report).wallet.hasSignature, true);
});

test('should omit exception details from serialization failures', () => {
  assert.doesNotMatch(safeSerialize({ get data() { throw new Error('secret'); } }), /secret/);
});

for (const phase of ['fetch', 'body']) {
  test('should bound ' + phase + ' even when abort is ignored', async () => {
    const pending = new Promise(() => {});
    const fetchImpl = async () => phase === 'fetch' ? pending : { ok: true, json: () => pending };
    await assert.rejects(withTimeout(getJson('/', { fetchImpl, timeoutMs: 15 }), 500, 'GUARD'), /REQUEST_TIMEOUT/);
  });
}

test('should keep both diagnostic results when a dependency rejects with null', async () => {
  const result = await runDiagnostics({
    getJsonImpl: () => Promise.reject(null),
    discoverImpl: async () => ({ provider: {} }),
  });
  assert.equal(result.health.reason, 'HEALTH_ERROR');
  assert.equal(result.provider.state, 'found');
});

test('should omit free-form provider errors and reject string success flags', async () => {
  const result = await runDiagnostics({
    getJsonImpl: async () => ({ ok: true, PRODUCTION_E2E_SUCCESS: 'false' }),
    discoverImpl: async () => { throw new Error('secret payload'); },
  });
  assert.equal(result.health.PRODUCTION_E2E_SUCCESS, false);
  assert.equal(result.provider.reason, 'PROVIDER_ERROR');
  assert.doesNotMatch(safeSerialize(result), /secret/);
});

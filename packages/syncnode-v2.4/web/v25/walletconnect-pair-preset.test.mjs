/**
 * wcPairId / orchestration pre-create: attach via GET; never POST createPair on miss.
 */
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';

describe('connectWalletConnect pairId preset', () => {
  /** @type {typeof fetch|undefined} */
  let originalFetch;

  afterEach(() => {
    if (originalFetch) globalThis.fetch = originalFetch;
    originalFetch = undefined;
  });

  it('should fail closed when preset pairId is 404 (no createPair POST)', async () => {
    const pairId = '22222222-2222-3333-4444-555555555555';
    const calls = [];
    originalFetch = globalThis.fetch;
    globalThis.fetch = async (input, init = {}) => {
      const url = String(input);
      const method = (init.method || 'GET').toUpperCase();
      calls.push({ url, method });
      return new Response(JSON.stringify({ error: 'WALLETCONNECT_PAIR_NOT_FOUND' }), {
        status: 404,
        headers: { 'content-type': 'application/json' },
      });
    };
    Object.defineProperty(globalThis.navigator, 'userAgent', {
      value: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0.0.0',
      configurable: true,
    });
    globalThis.document = { getElementById: () => null };

    const { connectWalletConnect } = await import(`./walletconnect.mjs?preset-404=${Date.now()}`);
    await assert.rejects(
      () => connectWalletConnect(globalThis, { pairId, onStep: () => {} }),
      (err) => {
        assert.match(String(err.message || err), /编排预创建|不存在|已过期/);
        assert.equal(err.code, 'WC_PAIR_PRESET_NOT_FOUND');
        return true;
      },
    );
    assert.ok(calls.some((c) => c.method === 'GET' && c.url.includes(pairId)));
    assert.equal(calls.some((c) => c.method === 'POST'), false);
  });

  it('should GET preset pair and not POST createPair while pairing', async () => {
    const pairId = '11111111-2222-3333-4444-555555555555';
    const uri = 'wc:deadbeef@2?relay-protocol=irn&symKey=abc';
    const calls = [];
    let poll = 0;
    originalFetch = globalThis.fetch;
    globalThis.fetch = async (input, init = {}) => {
      const url = String(input);
      const method = (init.method || 'GET').toUpperCase();
      calls.push({ url, method });
      if (method === 'POST') {
        return new Response(JSON.stringify({ error: 'UNEXPECTED_POST' }), {
          status: 500,
          headers: { 'content-type': 'application/json' },
        });
      }
      poll += 1;
      if (poll === 1) {
        return new Response(
          JSON.stringify({ pairId, status: 'pairing', uri, expiresAt: Date.now() + 60_000 }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      // Abort poll quickly with a hard failure after proving GET attach
      return new Response(JSON.stringify({ error: 'TEST_STOP_POLL', status: 'failed' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };
    Object.defineProperty(globalThis.navigator, 'userAgent', {
      value: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0.0.0',
      configurable: true,
    });
    globalThis.document = { getElementById: () => null };

    const { connectWalletConnect } = await import(`./walletconnect.mjs?preset-ok=${Date.now()}`);
    const steps = [];
    await assert.rejects(
      () =>
        connectWalletConnect(globalThis, {
          pairId,
          onStep: (t) => steps.push(t),
        }),
      /TEST_STOP_POLL|配对失败|不可用|服务端/,
    );
    assert.ok(steps.some((s) => s.includes('正在接入现有 WalletConnect 配对')));
    assert.ok(calls.every((c) => c.method === 'GET'));
    assert.ok(calls[0].url.includes(`/api/walletconnect/pair/${pairId}`));
  });
});

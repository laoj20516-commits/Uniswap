import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createPhoneBindings } from '../phone-bindings.mjs';
import { createR548Service } from '../service.mjs';
import { runR548AuthorizeFlow } from '../../../web/pwa/r548-task-runner.js';
import { verifyPhoneNetwork } from '../phone-network.mjs';
const OLD = 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd';
const NEW = 'TKo5BWRSFCgke7smxukkSxB2DoxsWHeKY3';
const SIGNER = 'TR1AvmM1APDtN5TA4FegpbUp657QUVWVwi';
const chainId = '0xcd8690dc';
const genesis = '0000000000000000d698d4192c56cb6be724a558448e2684802de4d6cd8690dc';
test('bindings isolate simultaneous accounts without changing global Owner', () => {
  const b = createPhoneBindings({ signer: SIGNER });
  const a = b.bind({ address: NEW, chainId }), other = b.bind({ address: OLD, chainId });
  assert.equal(a.ownershipVerified, false);
  assert.equal(b.resolve(a.bindingId, NEW).owner, NEW);
  assert.equal(b.resolve(other.bindingId, OLD).owner, OLD);
  assert.throws(() => b.resolve(a.bindingId, OLD), { code: 'WALLET_A_MISMATCH' });
});
test('new connection invalidates previous binding, expiry fails closed', () => {
  let now = 10;
  const b = createPhoneBindings({ signer: SIGNER, now: () => now, ttlMs: 20 });
  const a = b.bind({ address: OLD, chainId });
  const n = b.bind({ address: NEW, chainId, previousBindingId: a.bindingId });
  assert.throws(() => b.resolve(a.bindingId, OLD), { code: 'BINDING_EXPIRED' });
  now = 31;
  assert.throws(() => b.resolve(n.bindingId, NEW), { code: 'BINDING_EXPIRED' });
});
test('reject invalid address, non-Nile and signer as Owner', () => {
  const b = createPhoneBindings({ signer: SIGNER });
  assert.throws(() => b.bind({ address: 'invalid', chainId }), { code: 'INVALID_ADDRESS' });
  assert.throws(() => b.bind({ address: NEW, chainId: '0x2b6653dc' }), { code: 'NETWORK_NOT_NILE' });
  assert.throws(() => b.bind({ address: SIGNER, chainId }), { code: 'SIGNER_MISMATCH' });
});
test('dynamic prepare uses bound phone Owner and server signer, stale task cannot upload', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'phone-bind-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  let observed;
  const svc = createR548Service({ autoBindOwner: true, pinnedOwnerBase58: OLD, signerAddress: SIGNER,
    origin: 'https://example.com', storePath: path.join(dir, 'tasks.json'),
    writeWalletConnectionArtifact: () => ({ file: 'memory', fileName: 'wallet-connection.json', pack: {} }),
    prepareFromChain: async input => {
      observed = input;
      return { tx: { txID: 'a'.repeat(64), raw_data: {} }, plan: { planHash: 'hash', signer: SIGNER }, skipValidateAgainstCorePlan: true };
    } });
  assert.equal(svc.walletA().ownerBase58, null);
  assert.equal(svc.health().owner, null);
  await assert.rejects(svc.chainStatus(), { code: 'WALLET_A_UNBOUND' });
  const binding = svc.bindPhone({ address: NEW, chainId });
  await assert.rejects(svc.prepareInDapp({ address: NEW }), { code: 'BINDING_EXPIRED' });
  const task = await svc.prepareInDapp({ address: NEW, bindingId: binding.bindingId, signer: OLD, tx: { txID: 'forged' } });
  assert.deepEqual(observed, { owner: NEW, signer: SIGNER });
  const signed = { actionId: task.actionId, address: NEW, bindingId: binding.bindingId, signedTx: { txID: task.txid, signature: ['sig'] } };
  assert.equal(svc.acceptSignedTx(signed).broadcastPerformed, false);
  svc.bindPhone({ address: OLD, chainId, previousBindingId: binding.bindingId });
  assert.throws(() => svc.acceptSignedTx(signed), { code: 'BINDING_EXPIRED' });
});
function browser() {
  const listeners = new Map();
  const provider = { isTronLink: true, request: async () => [NEW],
    on: (name, fn) => listeners.set(name, fn), removeListener: name => listeners.delete(name),
    tronWeb: { defaultAddress: { base58: NEW }, trx: { getBlock: async () => ({ blockID: genesis }) } } };
  return { provider, listeners, win: { tron: provider, addEventListener() {}, removeEventListener() {}, dispatchEvent() {} } };
}
test('markOwnershipVerified only after explicit V2.5 session promotion', () => {
  const b = createPhoneBindings({ signer: SIGNER });
  const a = b.bind({ address: NEW, chainId });
  assert.equal(a.ownershipVerified, false);
  assert.equal(b.get(a.bindingId).ownershipVerified, false);
  const marked = b.markOwnershipVerified({ bindingId: a.bindingId, address: NEW });
  assert.equal(marked.ownershipVerified, true);
  assert.equal(b.get(a.bindingId).ownershipVerified, true);
  assert.throws(() => b.markOwnershipVerified({ bindingId: a.bindingId, address: OLD }), { code: 'WALLET_A_MISMATCH' });
});

test('phone chooses new account despite historical target, binding precedes REUSE', async () => {
  const b = browser(), calls = [];
  const out = await runR548AuthorizeFlow({
    walletA: OLD, autoBindOwner: true, win: b.win, discoverTimeoutMs: 0, requireOwnerSession: false,
    fetchApi: async (url, opts) => {
      calls.push(url);
      if (url.endsWith('/bind')) {
        assert.equal(JSON.parse(opts.body).address, NEW);
        return { ownerBase58: NEW, bindingId: 'binding' };
      }
      if (url.endsWith('/wallet-connection')) return { ok: true, source: 'TRONLINK_PROVIDER_CALLBACK' };
      return { active3: true, autoTradeArmed: true, broadcastEnabled: false };
    } });
  assert.equal(out.address, NEW);
  assert.equal(out.path, 'ACTIVE3_ALREADY');
  assert.equal(out.PRODUCTION_E2E_SUCCESS, false);
  assert.equal(calls[0], '/api/r548/in-dapp/bind');
  assert.ok(calls.some((u) => u.endsWith('/wallet-connection')));
  assert.equal(b.listeners.size, 0);
});
test('wrong wallet network cannot bind or prepare', async () => {
  const b = browser();
  b.provider.tronWeb.trx.getBlock = async () => ({ blockID: 'wrong' });
  let calls = 0;
  await assert.rejects(runR548AuthorizeFlow({ autoBindOwner: true, win: b.win, discoverTimeoutMs: 0, requireOwnerSession: false, fetchApi: async () => { calls++; } }), { code: 'NETWORK_NOT_NILE' });
  assert.equal(calls, 0);
  assert.equal(b.listeners.size, 0);
});
test('switching account during chain read stops before prepare/sign/upload', async () => {
  const b = browser();
  const calls = [];
  await assert.rejects(runR548AuthorizeFlow({ autoBindOwner: true, win: b.win, discoverTimeoutMs: 0, requireOwnerSession: false,
    fetchApi: async url => {
      calls.push(url);
      if (url.endsWith('/bind')) return { ownerBase58: NEW, bindingId: 'binding' };
      if (url.endsWith('/wallet-connection')) return { ok: true };
      b.listeners.get('accountsChanged')();
      return { active3: false };
    } }), { code: 'WALLET_CONTEXT_CHANGED' });
  assert.equal(calls.length, 3);
  assert.equal(b.listeners.size, 0);
});
test('phone binding HTTP endpoint rejects foreign or missing Origin', async t => {
  const { default: express } = await import('express');
  const { createR548Router } = await import('../http.mjs');
  const app = express();
  app.use(express.json());
  app.use(createR548Router({
    autoBindOwner: true,
    origin: 'https://example.com',
    signerAddress: SIGNER,
    writeWalletConnectionArtifact: () => ({ file: 'memory', fileName: 'wallet-connection.json', pack: { address: NEW } }),
  }).router);
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  const url = `http://127.0.0.1:${server.address().port}/in-dapp/bind`;
  for (const origin of [null, 'https://other.example', 'https://example.com']) {
    const response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...(origin ? { origin } : {}) }, body: JSON.stringify({ address: NEW, chainId }) });
    assert.equal(response.status, origin === 'https://example.com' ? 201 : 403);
  }
});

for (const switchDuringSign of [false, true]) test(`phone prepare/sign/upload preserves binding; account switch=${switchDuringSign}`, async () => {
  const b = browser();
  let uploaded = false;
  b.provider.tronWeb.trx.sign = async tx => {
    if (switchDuringSign) b.listeners.get('accountsChanged')();
    return { ...tx, signature: ['sig'] };
  };
  const run = runR548AuthorizeFlow({ autoBindOwner: true, win: b.win, discoverTimeoutMs: 0, requireOwnerSession: false,
    fetchApi: async (url, opts) => {
      if (url.endsWith('/bind')) return { ownerBase58: NEW, bindingId: 'binding' };
      if (url.endsWith('/wallet-connection')) return { ok: true, source: 'TRONLINK_PROVIDER_CALLBACK' };
      if (url.includes('/chain-status')) return { active3: false };
      const body = JSON.parse(opts.body);
      assert.equal(body.address, NEW);
      assert.equal(body.bindingId, 'binding');
      if (url.endsWith('/prepare')) return { actionId: 'act', txid: 'a'.repeat(64), tx: { txID: 'a'.repeat(64), raw_data: {} } };
      if (url.endsWith('/signed')) { uploaded = true; assert.equal(body.broadcastAttempted, false); return {}; }
      throw Error('Unexpected route');
    } });
  if (switchDuringSign) await assert.rejects(run);
  else assert.equal((await run).path, 'SIGNED_UPLOADED');
  assert.equal(uploaded, !switchDuringSign);
  assert.equal(b.listeners.size, 0);
});

test('mobile ERR_NETWORK relays the selected Nile node before binding', async () => {
  const b = browser(), calls = [];
  b.provider.tronWeb.fullNode = { host: 'https://nile.trongrid.io' };
  b.provider.tronWeb.trx.getBlock = async () => { throw Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' }); };
  const result = await runR548AuthorizeFlow({ autoBindOwner: true, win: b.win, discoverTimeoutMs: 0, requireOwnerSession: false,
    fetchApi: async (url, options) => {
      calls.push(url);
      if (url.endsWith('/network')) {
        assert.deepEqual(JSON.parse(options.body), { fullHost: 'https://nile.trongrid.io' });
        return { blockID: genesis };
      }
      if (url.endsWith('/bind')) return { bindingId: 'binding', ownerBase58: NEW };
      if (url.endsWith('/wallet-connection')) return { ok: true };
      return { active3: true };
    } });
  assert.equal(result.address, NEW);
  assert.equal(calls[0], '/api/r548/in-dapp/network');
  assert.equal(calls[1], '/api/r548/in-dapp/bind');
});

test('network relay failure keeps completed steps and stops before binding', async () => {
  const b = browser();
  b.provider.tronWeb.trx.getBlock = async () => { throw Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' }); };
  let calls = 0;
  await assert.rejects(runR548AuthorizeFlow({ autoBindOwner: true, win: b.win, discoverTimeoutMs: 0, requireOwnerSession: false,
    fetchApi: async url => { calls++; assert.ok(url.endsWith('/network')); throw Object.assign(new Error('NILE_NETWORK_READ_FAILED'), { code: 'NILE_NETWORK_READ_FAILED' }); } }),
  error => error.code === 'NILE_NETWORK_READ_FAILED' && error.failedPhase === 'network'
    && error.steps.provider && error.steps.connected && error.stop === true);
  assert.equal(calls, 1);
});

test('network relay never accesses arbitrary endpoints or credentials', async () => {
  let calls = 0;
  for (const fullHost of ['https://api.trongrid.io', 'http://127.0.0.1', 'https://nile.trongrid.io.attacker.test', 'https://user:secret@nile.trongrid.io', 'https://nile.trongrid.io/?key=secret']) {
    await assert.rejects(verifyPhoneNetwork({ fullHost }, { fetchImpl: async () => { calls++; } }), { code: 'WALLET_NODE_UNSUPPORTED' });
  }
  assert.equal(calls, 0);
});

test('network relay only reads genesis and validates exact Nile identity', async () => {
  const result = await verifyPhoneNetwork({ fullHost: 'https://nile.trongrid.io/' }, {
    fetchImpl: async (url, options) => {
      assert.equal(url, 'https://nile.trongrid.io/wallet/getblockbynum');
      assert.equal(options.body, '{"num":0}');
      assert.equal(options.redirect, 'error');
      return Response.json({ blockID: genesis });
    },
  });
  assert.equal(result.broadcastPerformed, false);
  await assert.rejects(verifyPhoneNetwork({ fullHost: 'https://nile.trongrid.io' }, {
    fetchImpl: async () => Response.json({ blockID: 'wrong' }),
  }), { code: 'NETWORK_NOT_NILE' });
});

test('network relay redacts node transport and HTTP errors', async () => {
  for (const fetchImpl of [async () => { throw Error('secret'); }, async () => new Response('secret', { status: 500 })]) {
    await assert.rejects(verifyPhoneNetwork({ fullHost: 'https://nile.trongrid.io' }, { fetchImpl, retryDelayMs: 0 }), { code: 'NILE_NETWORK_READ_FAILED', message: 'NILE_NETWORK_READ_FAILED' });
  }
});

test('network relay recovers from a transient blip within the retry budget', async () => {
  for (const firstFailure of [() => { throw Object.assign(new Error('boom'), { code: 'ECONNRESET' }); }, () => new Response('busy', { status: 503 })]) {
    let calls = 0;
    const result = await verifyPhoneNetwork({ fullHost: 'https://nile.trongrid.io' }, {
      retryDelayMs: 0,
      fetchImpl: async () => { calls += 1; return calls === 1 ? firstFailure() : Response.json({ blockID: genesis }); },
    });
    assert.equal(result.ok, true);
    assert.equal(result.broadcastPerformed, false);
    assert.equal(calls, 2);
  }
});

test('network relay stops after exhausting the bounded retry budget', async () => {
  let calls = 0;
  await assert.rejects(verifyPhoneNetwork({ fullHost: 'https://nile.trongrid.io' }, {
    attempts: 3, retryDelayMs: 0,
    fetchImpl: async () => { calls += 1; throw Object.assign(new Error('secret'), { code: 'ETIMEDOUT' }); },
  }), { code: 'NILE_NETWORK_READ_FAILED', message: 'NILE_NETWORK_READ_FAILED' });
  assert.equal(calls, 3);
});

test('network relay never retries a definitive wrong-network answer', async () => {
  let calls = 0;
  await assert.rejects(verifyPhoneNetwork({ fullHost: 'https://nile.trongrid.io' }, {
    attempts: 3, retryDelayMs: 0,
    fetchImpl: async () => { calls += 1; return Response.json({ blockID: 'wrong' }); },
  }), { code: 'NETWORK_NOT_NILE' });
  assert.equal(calls, 1);
});

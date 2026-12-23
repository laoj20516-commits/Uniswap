import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyProviderError,
  assertWalletA,
  assertNileChainId,
  attachWalletGuards,
  requestAccounts,
  waitForAuthorizedAddress,
  signUnsignedTransaction,
  runR548AuthorizeFlow,
} from '../../../web/pwa/r548-task-runner.js';
import { OWNER } from '../core.mjs';

test('classifyProviderError maps 4001 to USER_REJECTED', () => {
  assert.equal(classifyProviderError({ code: 4001, message: 'User rejected' }).code, 'USER_REJECTED');
});

test('classifyProviderError maps -32000 to RATE_LIMITED', () => {
  assert.equal(classifyProviderError({ code: -32000 }).code, 'RATE_LIMITED');
});

test('assertWalletA rejects mismatch', () => {
  assert.throws(() => assertWalletA('TOther', OWNER), /WALLET_A_MISMATCH/);
  assert.equal(assertWalletA(OWNER, OWNER), true);
});

test('signUnsignedTransaction rejects missing signature method', async () => {
  await assert.rejects(
    () => signUnsignedTransaction({}, { txID: 'a'.repeat(64), raw_data: {} }),
    /SIGN_METHOD_UNSUPPORTED/,
  );
});

test('runR548AuthorizeFlow happy path with mocks (no broadcast)', async () => {
  const unsigned = {
    txID: 'c'.repeat(64),
    raw_data: { contract: [{ type: 'AccountPermissionUpdateContract' }] },
  };
  const signed = { ...unsigned, signature: ['ab'.repeat(65)] };
  const provider = {
    request: async () => [OWNER],
    tronWeb: {
      ready: true,
      defaultAddress: { base58: OWNER },
      trx: { sign: async (tx) => ({ ...tx, signature: signed.signature }) },
    },
  };
  const win = {
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() { return true; },
    tron: { isTronLink: true, ...provider, request: provider.request, tronWeb: provider.tronWeb },
  };
  const calls = [];
  const fetchApi = async (path, opts) => {
    calls.push({ path, opts });
    if (path.startsWith('/api/r548/chain-status')) {
      // First call: not yet active; after sign: still false (no broadcast)
      const n = calls.filter((c) => String(c.path).startsWith('/api/r548/chain-status')).length;
      return {
        ok: true,
        active3: n > 1,
        autoTradeArmed: false,
        broadcastEnabled: false,
      };
    }
    if (path === '/api/r548/in-dapp/prepare') {
      return {
        accepted: true,
        actionId: 'act-1',
        txid: unsigned.txID,
        planHash: 'ph',
        tx: unsigned,
      };
    }
    if (path === '/api/r548/in-dapp/signed') {
      const body = JSON.parse(opts.body);
      assert.equal(body.broadcastAttempted, false);
      assert.equal(body.signedTx.txID, unsigned.txID);
      return {
        ok: true,
        evidence: { signatureReceived: true, chainSuccess: false, PRODUCTION_E2E_SUCCESS: false },
        broadcastEnabled: false,
      };
    }
    if (path === '/api/r548/in-dapp/wallet-connection') {
      return { ok: true, source: 'TRONLINK_PROVIDER_CALLBACK' };
    }
    throw new Error(`unexpected ${path}`);
  };

  const out = await runR548AuthorizeFlow({
    walletA: OWNER,
    win,
    discoverTimeoutMs: 0,
    requireOwnerSession: false,
    fetchApi,
  });
  assert.equal(out.ok, true);
  assert.equal(out.path, 'SIGNED_UPLOADED');
  assert.equal(out.PRODUCTION_E2E_SUCCESS, false);
  assert.equal(out.steps.uploaded, true);
  assert.equal(out.steps.chainReadback, true);
  assert.ok(calls.length >= 3);
});

test('runR548AuthorizeFlow short-circuits when Active #3 already on chain', async () => {
  const provider = {
    request: async () => [OWNER],
    tronWeb: { ready: true, defaultAddress: { base58: OWNER }, trx: { sign: async () => { throw new Error('should not sign'); } } },
  };
  const win = {
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() { return true; },
    tron: { isTronLink: true, ...provider, request: provider.request, tronWeb: provider.tronWeb },
  };
  const out = await runR548AuthorizeFlow({
    walletA: OWNER,
    win,
    discoverTimeoutMs: 0,
    requireOwnerSession: false,
    fetchApi: async (path) => {
      if (path.startsWith('/api/r548/chain-status')) {
        return { ok: true, active3: true, autoTradeArmed: true, permissionId: 3, broadcastEnabled: false };
      }
      if (path === '/api/r548/in-dapp/wallet-connection') {
        return { ok: true, source: 'TRONLINK_PROVIDER_CALLBACK' };
      }
      throw new Error(`unexpected ${path}`);
    },
  });
  assert.equal(out.path, 'ACTIVE3_ALREADY');
  assert.equal(out.autoTradeArmed, true);
  assert.equal(out.steps.signerReady, true);
  assert.equal(out.PRODUCTION_E2E_SUCCESS, false);
});

test('assertNileChainId accepts Nile hex case-insensitively', () => {
  assert.doesNotThrow(() => assertNileChainId('0xCD8690DC'));
  assert.throws(() => assertNileChainId('0x2b6653dc'), /NETWORK_NOT_NILE/);
});

test('attachWalletGuards notifies on accountsChanged and cleans up', () => {
  const handlers = new Map();
  const provider = {
    on(name, fn) { handlers.set(name, fn); },
    removeListener(name) { handlers.delete(name); },
  };
  let reason = null;
  const detach = attachWalletGuards(provider, (r) => { reason = r; });
  assert.equal(typeof handlers.get('accountsChanged'), 'function');
  handlers.get('accountsChanged')();
  assert.equal(reason, 'WALLET_CONTEXT_CHANGED');
  detach();
  assert.equal(handlers.size, 0);
});

test('requestAccounts uses single-flight lock', async () => {
  let calls = 0;
  let release;
  const gate = new Promise((r) => { release = r; });
  const provider = {
    request: async () => {
      calls += 1;
      await gate;
      return [OWNER];
    },
  };
  const a = requestAccounts(provider);
  const b = requestAccounts(provider);
  release();
  const [ra, rb] = await Promise.all([a, b]);
  assert.equal(calls, 1);
  assert.deepEqual(ra, [OWNER]);
  assert.deepEqual(rb, [OWNER]);
});

test('waitForAuthorizedAddress reads after tronWeb becomes ready', async () => {
  const provider = { tronWeb: false };
  const win = { tronWeb: false };
  setTimeout(() => {
    provider.tronWeb = { defaultAddress: { base58: OWNER } };
  }, 30);
  const addr = await waitForAuthorizedAddress({ provider, win, timeoutMs: 1000, intervalMs: 10 });
  assert.equal(addr, OWNER);
});

test('runR548AuthorizeFlow STOPs on wrong wallet before prepare', async () => {
  const wrong = 'TZGYYyLtqn29dxtGqpN2xxPQRkuDJjNFrg';
  const provider = {
    request: async () => [wrong],
    tronWeb: { defaultAddress: { base58: wrong }, trx: { sign: async () => { throw new Error('should not sign'); } } },
  };
  const win = {
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() { return true; },
    tron: { isTronLink: true, ...provider, request: provider.request, tronWeb: provider.tronWeb },
  };
  let prepareCalled = false;
  await assert.rejects(
    () => runR548AuthorizeFlow({
      walletA: OWNER,
      win,
      discoverTimeoutMs: 0,
      requireOwnerSession: false,
      fetchApi: async (path) => {
        if (path.startsWith('/api/r548/in-dapp/prepare')) {
          prepareCalled = true;
          throw new Error('prepare must not run');
        }
        throw new Error(`unexpected ${path}`);
      },
    }),
    /WALLET_A_MISMATCH/,
  );
  assert.equal(prepareCalled, false);
});

test('an Owner with no bound device stops at DEVICE_BINDING_REQUIRED with honest step states', async () => {
  const address = OWNER;
  const events = [];
  const provider = {
    isTronLink: true,
    request: async () => [address],
    tronWeb: {
      defaultAddress: { base58: address },
      fullNode: { host: 'https://nile.example' },
      trx: {
        getBlock: async () => { throw Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' }); },
        signMessageV2: async () => 'sig',
        sign: async () => { throw new Error('Active #3 sign must not run'); },
      },
    },
  };
  const out = await runR548AuthorizeFlow({
    autoBindOwner: true,
    discoverTimeoutMs: 0,
    requireOwnerSession: true,
    win: { tron: provider, addEventListener() {}, removeEventListener() {}, dispatchEvent() {} },
    onStep: (ev) => events.push(ev),
    fetchApi: async (url) => {
      if (url === '/api/r548/in-dapp/network') return { blockID: '0000000000000000d698d4192c56cb6be724a558448e2684802de4d6cd8690dc' };
      if (url.endsWith('/bind')) return { bindingId: 'binding', ownerBase58: address };
      if (url.endsWith('/wallet-connection')) return { ok: true };
      if (url.startsWith('/api/session/challenge?')) {
        throw Object.assign(new Error('CHALLENGE_NOT_PENDING'), { status: 404, code: 'CHALLENGE_NOT_PENDING' });
      }
      if (url === '/api/session/challenge') return { id: 'chal-1', message: 'SyncNode V2.5 Wallet Session\nOwner: x' };
      if (url === '/api/session') return { token: 'b'.repeat(43), owner: address };
      if (url.endsWith('/owner-session')) return { ownershipVerified: true };
      if (url === '/api/r52/status') return { enabled: true };
      if (url.startsWith('/api/owner-migration/handoff-status')) return { turn: 'DONE', vaultConfigured: true, boundDeviceCount: 0 };
      throw new Error(`unexpected ${url}`);
    },
  });
  assert.equal(out.path, 'OWNER_SESSION_VERIFIED_DEVICE_BINDING_REQUIRED');
  assert.equal(out.next[0], 'DEVICE_BINDING_REQUIRED');
  assert.equal(out.deviceApproval.status, 'DEVICE_APPROVAL_BLOCKED');
  assert.equal(out.steps.prepared, false);
  const last = (phase) => events.filter((e) => e.phase === phase).at(-1);
  assert.equal(last('network').state, 'ok');
  assert.match(last('network').message, /Windows 只读核验/);
  assert.ok(events.filter((e) => e.phase === 'network').slice(0, -1).every((e) => e.state === 'start'));
  assert.doesNotMatch(last('verify').message, /钱包 A：/);
  assert.match(last('bound').message, /不是 DeviceApproval 设备绑定/);
  assert.equal(last('device-approval').state, 'blocked');
  assert.match(last('device-approval').message, /DEVICE_BINDING_REQUIRED/);
  assert.ok(!events.some((e) => e.phase === 'chain'));
});

test('after bind, V2.5 Owner session is required before Active #3; R52 pauses for DeviceApproval', async () => {
  const address = OWNER;
  const token = 'a'.repeat(43);
  const actions = [];
  const provider = {
    isTronLink: true,
    request: async () => [address],
    tronWeb: {
      defaultAddress: { base58: address },
      trx: {
        getBlock: async () => ({ blockID: '0000000000000000d698d4192c56cb6be724a558448e2684802de4d6cd8690dc' }),
        signMessageV2: async (message) => {
          actions.push('login-sign');
          assert.match(message, /^SyncNode V2\.5 Wallet Session/);
          return 'sig';
        },
        sign: async () => { throw new Error('Active #3 sign must not run while paused for DeviceApproval'); },
      },
    },
  };
  const out = await runR548AuthorizeFlow({
    autoBindOwner: true,
    discoverTimeoutMs: 0,
    requireOwnerSession: true,
    win: { tron: provider, addEventListener() {}, removeEventListener() {}, dispatchEvent() {} },
    fetchApi: async (url, opts) => {
      actions.push(url);
      if (url.endsWith('/bind')) return { bindingId: 'binding', ownerBase58: address, ownershipVerified: false };
      if (url.endsWith('/wallet-connection')) return { ok: true };
      if (url.startsWith('/api/session/challenge?')) {
        throw Object.assign(new Error('CHALLENGE_NOT_PENDING'), { status: 404, code: 'CHALLENGE_NOT_PENDING' });
      }
      if (url === '/api/session/challenge') {
        assert.equal(JSON.parse(opts.body).owner, address);
        return { id: 'chal-1', message: 'SyncNode V2.5 Wallet Session\nOrigin: https://example\nOwner: x', expiresAt: Date.now() + 60000 };
      }
      if (url === '/api/session') {
        assert.deepEqual(JSON.parse(opts.body).signatures, ['sig']);
        return { token, expiresAt: Date.now() + 60000, owner: address };
      }
      if (url.endsWith('/owner-session')) {
        assert.equal(opts.headers.authorization, `Bearer ${token}`);
        assert.equal(JSON.parse(opts.body).bindingId, 'binding');
        return { ownershipVerified: true, bindingId: 'binding', ownerBase58: address };
      }
      if (url === '/api/r52/status') return { enabled: true };
      if (url.startsWith('/api/owner-migration/handoff-status')) {
        return { turn: 'AWAIT_DEVICE_BINDING', depositReady: false };
      }
      if (url.includes('/prepare') || url.includes('/chain-status')) {
        throw new Error('Active #3 must not start before DeviceApproval when R52 is enabled');
      }
      throw new Error(`unexpected ${url}`);
    },
  });
  assert.equal(out.path, 'OWNER_SESSION_VERIFIED_AWAIT_DEVICE_APPROVAL');
  assert.equal(out.steps.ownerSession, true);
  assert.equal(out.steps.deviceApprovalHandoff, true);
  assert.equal(out.steps.prepared, false);
  assert.equal(out.PRODUCTION_E2E_SUCCESS, false);
  assert.ok(actions.includes('login-sign'));
  assert.ok(actions.includes('/api/session/challenge'));
});

test('Owner session then continueActive3AfterSession resumes Active #3 when R52 off', async () => {
  const address = OWNER;
  const token = 'b'.repeat(43);
  const provider = {
    isTronLink: true,
    request: async () => [address],
    tronWeb: {
      defaultAddress: { base58: address },
      trx: {
        getBlock: async () => ({ blockID: '0000000000000000d698d4192c56cb6be724a558448e2684802de4d6cd8690dc' }),
        signMessageV2: async () => 'sig',
        sign: async () => { throw new Error('should not sign when already active3'); },
      },
    },
  };
  const out = await runR548AuthorizeFlow({
    autoBindOwner: true,
    discoverTimeoutMs: 0,
    requireOwnerSession: true,
    continueActive3AfterSession: true,
    win: { tron: provider, addEventListener() {}, removeEventListener() {}, dispatchEvent() {} },
    fetchApi: async (url) => {
      if (url.endsWith('/bind')) return { bindingId: 'binding', ownerBase58: address };
      if (url.endsWith('/wallet-connection')) return { ok: true };
      if (url.startsWith('/api/session/challenge?')) {
        throw Object.assign(new Error('CHALLENGE_NOT_PENDING'), { status: 404, code: 'CHALLENGE_NOT_PENDING' });
      }
      if (url === '/api/session/challenge') {
        return { id: 'c', message: 'SyncNode V2.5 Wallet Session\nx', expiresAt: Date.now() + 1000 };
      }
      if (url === '/api/session') return { token, expiresAt: Date.now() + 1000, owner: address };
      if (url.endsWith('/owner-session')) return { ownershipVerified: true };
      if (url === '/api/r52/status') return { enabled: false };
      if (url.includes('/chain-status')) return { active3: true, autoTradeArmed: false, broadcastEnabled: false };
      throw new Error(`unexpected ${url}`);
    },
  });
  assert.equal(out.path, 'ACTIVE3_ALREADY');
  assert.equal(out.steps.ownerSession, true);
  assert.equal(out.ownerSession.ownershipVerified, true);
});

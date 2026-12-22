import test from 'node:test';
import assert from 'node:assert/strict';
import { consumePhoneLaunch } from '../../../web/pwa/phone-launch.js';
import { buildSyncNodeMigrationDappHref } from '../../../web/pwa/tronlink-open.js';
import { runR548AuthorizeFlow } from '../../../web/pwa/r548-task-runner.js';
function setup(href) {
  const map = new Map();
  const state = { href, storage: { getItem: k => map.get(k), setItem: (k,v) => map.set(k,v) }, replaceUrl: url => { state.cleaned = url; } };
  return state;
}
test('homepage launch continues exactly once; URL is cleared before wallet prompt', () => {
  const link = buildSyncNodeMigrationDappHref('https://syncnode.example');
  const target = JSON.parse(new URL(link).searchParams.get('param')).url;
  const state = setup(target);
  assert.equal(consumePhoneLaunch(state), true);
  assert.equal(new URL(state.cleaned).searchParams.has('launch'), false);
  assert.equal(consumePhoneLaunch(state), false);
  assert.equal(consumePhoneLaunch({ ...state, href: state.cleaned }), false);
});
test('direct link, stale launch and unavailable storage never start automatically', () => {
  const fresh = JSON.parse(new URL(buildSyncNodeMigrationDappHref('https://syncnode.example')).searchParams.get('param')).url;
  assert.equal(consumePhoneLaunch(setup('https://syncnode.example/pwa/tronlink-migration-ready.html')), false);
  assert.equal(consumePhoneLaunch({ ...setup(fresh), now: Date.now() + 360000 }), false);
  assert.equal(consumePhoneLaunch({ ...setup(fresh), storage: { getItem() { throw Error('unavailable'); } } }), false);
});

test('one homepage launch proceeds through connect, bind, prepare, wallet signature and upload', async () => {
  const address = 'TURkt1DrJpL97drta3wPYdRLUjkHXXmUtg';
  const target = JSON.parse(new URL(buildSyncNodeMigrationDappHref('https://syncnode.example')).searchParams.get('param')).url;
  const state = setup(target), actions = [];
  let allowConnection;
  const permission = new Promise(resolve => { allowConnection = resolve; });
  const provider = { isTronLink: true, request: async () => { actions.push('connect'); await permission; return [address]; },
    tronWeb: { defaultAddress: { base58: address }, trx: {
      getBlock: async () => ({ blockID: '0000000000000000d698d4192c56cb6be724a558448e2684802de4d6cd8690dc' }),
      sign: async tx => { actions.push('wallet-sign-confirmation'); return { ...tx, signature: ['signature'] }; },
    } } };
  assert.equal(consumePhoneLaunch(state), true);
  const pending = runR548AuthorizeFlow({
    autoBindOwner: true,
    discoverTimeoutMs: 0,
    // Legacy Active #3-only path under test; Owner session covered in owner-session tests.
    requireOwnerSession: false,
    win: { tron: provider, addEventListener() {}, removeEventListener() {}, dispatchEvent() {} },
    fetchApi: async (url, options) => {
      if (url.endsWith('/bind')) { actions.push('bind'); return { bindingId: 'binding', ownerBase58: address }; }
      if (url.endsWith('/wallet-connection')) return { ok: true, source: 'TRONLINK_PROVIDER_CALLBACK' };
      if (url.includes('/chain-status')) return { active3: false, broadcastEnabled: false };
      if (url.endsWith('/prepare')) { actions.push('prepare'); return { actionId: 'action', txid: 'a'.repeat(64), tx: { txID: 'a'.repeat(64), raw_data: {} } }; }
      if (url.endsWith('/signed')) { actions.push('upload'); assert.equal(JSON.parse(options.body).broadcastAttempted, false); return {}; }
      throw Error('Unexpected request');
    } });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(actions, ['connect'], 'Waiting for consent must not prepare or sign');
  allowConnection();
  const result = await pending;
  assert.deepEqual(actions, ['connect', 'bind', 'prepare', 'wallet-sign-confirmation', 'upload']);
  assert.equal(result.path, 'SIGNED_UPLOADED');
  assert.equal(result.PRODUCTION_E2E_SUCCESS, false);
  assert.equal(consumePhoneLaunch(state), false);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { TronWeb, utils } from 'tronweb';
import { TronLinkAdapter } from '@tronweb3/tronwallet-adapter-tronlink';
import { fixture, complete, OWNER, TEST_KEY } from './fixture.mjs';
import {
  CAPABILITIES, discoverTronWallets, inspectWallet, listFunctions, readTronWebNetwork, readAdapterNetwork, assertNile,
  subscribeWalletEvents, ProviderSigner, AdapterSigner, CapabilityRegistry, registryKey, correctRawWalletExport, SignerRouter, CHAIN_IDS, NILE_GENESIS,
  TIP6963_ANNOUNCE, TIP6963_REQUEST, TronLinkSigner,
} from '../src/index.mjs';

const MAINNET_GENESIS = '00000000000000001ebf88508a03865c71d452e25f4d51194196a1d22b6653dc';
const OWNER_BASE58 = TronWeb.address.fromHex(OWNER);

function fakeTronWeb({ genesis = NILE_GENESIS, host = 'https://api.nileex.io', withSign = true } = {}) {
  const calls = [];
  class Trx {
    getBlockByNumber(n) { calls.push(['getBlockByNumber', n]); return Promise.resolve({ blockID:genesis }); }
    multiSign() { calls.push(['multiSign']); }
    sendRawTransaction() { calls.push(['sendRawTransaction']); }
    signMessageV2() { calls.push(['signMessageV2']); }
    getAccount() { calls.push(['getAccount']); }
    get trap() { throw Error('getter triggered'); }
  }
  if (withSign) Trx.prototype.sign = function (tx) { calls.push(['sign']); return Promise.resolve(utils.crypto.signTransaction(TEST_KEY, tx)); };
  class Builder { sendTrx() { calls.push(['sendTrx']); } updateAccountPermissions() { calls.push(['updateAccountPermissions']); } }
  const tronWeb = { ready:true, defaultAddress:{ hex:OWNER, base58:OWNER_BASE58 }, fullNode:{ host }, solidityNode:{ host }, trx:new Trx(), transactionBuilder:new Builder() };
  return { calls, tronWeb };
}

class FakeAdapter {
  #listeners = new Map();
  constructor({ chainId = CHAIN_IDS.nile, key = TEST_KEY } = {}) { this.name = 'TronLink'; this.connected = true; this.address = OWNER_BASE58; this.chainId = chainId; this.key = key; this.signs = 0; }
  on(e, f) { this.#listeners.set(e, [...(this.#listeners.get(e) ?? []), f]); return this; }
  off(e, f) { this.#listeners.set(e, (this.#listeners.get(e) ?? []).filter(x => x !== f)); return this; }
  emit(e, ...a) { for (const f of this.#listeners.get(e) ?? []) f(...a); }
  listenerCount() { return [...this.#listeners.values()].reduce((n, l) => n + l.length, 0); }
  async network() { return { chainId:this.chainId, fullNode:'https://api.nileex.io', solidityNode:'https://api.nileex.io' }; }
  async signTransaction(tx) { this.signs++; return utils.crypto.signTransaction(this.key, tx); }
}

function fakeWindow() {
  const win = new EventTarget();
  win.Event = Event;
  return win;
}
const announce = (win, detail) => win.dispatchEvent(new CustomEvent(TIP6963_ANNOUNCE, { detail }));

test('inspection reads descriptors only: no wallet call, no getter, no proxy get', () => {
  const { calls, tronWeb } = fakeTronWeb(); tronWeb.version = '6.5.1';
  const provider = new Proxy({ request() { calls.push(['request']); }, on() {}, removeListener() {}, isTronLink:true, tronWeb },
    { get() { throw Error('proxy get used'); } });
  const report = inspectWallet({ provider, tronWeb, source:'tip6963', info:{ name:'TronLink', uuid:'u-1', rdns:'org.tronlink' }, now:() => 1 });
  assert.deepEqual(calls, []);
  const status = Object.fromEntries(report.capabilities.map(c => [c.id, c.detection]));
  assert.equal(status['tronWeb.trx.sign'], 'detected');
  assert.equal(status['tronWeb.trx.multiSign'], 'detected');
  assert.equal(status['tronWeb.transactionBuilder.updateAccountPermissions'], 'detected');
  assert.equal(status['tronWeb.transactionBuilder.delegateResource'], 'missing');
  assert.equal(status['rpc.eth_requestAccounts'], 'declared');
  assert.equal(status['event.provider.chainChanged'], 'declared');
  assert.equal(status['event.legacy.connect'], 'declared');
  assert.equal(status['adapter.signTransaction'], 'absent-layer');
  assert.equal(report.capabilities.find(c => c.id === 'tronWeb.trx.sendRawTransaction').policy, 'blocked');
  assert.ok(report.surfaces.trx.includes('sign') && !report.surfaces.trx.includes('trap'));
  // The injected TronWeb library version must not be mistaken for the wallet build.
  assert.deepEqual(report.wallet, { name:'TronLink', rdns:'org.tronlink', uuid:'u-1', version:null, tronWebVersion:'6.5.1', flags:{ isTronLink:true } });
  assert.equal(registryKey(report.wallet, 'nile'), 'TronLink@unversioned+tronweb.6.5.1/nile');
  assert.equal(registryKey({ ...report.wallet, version:'4.11.2' }, 'nile'), 'TronLink@4.11.2+tronweb.6.5.1/nile');
});

test('adapter catalog matches the real @tronweb3/tronwallet-adapter-tronlink prototype', () => {
  const real = listFunctions(TronLinkAdapter.prototype);
  for (const c of CAPABILITIES.filter(c => c.layer === 'adapter' && c.detectable)) assert.ok(real.includes(c.path[0]), `${c.id} not on TronLinkAdapter`);
  const report = inspectWallet({ adapter:Object.create(TronLinkAdapter.prototype), source:'adapter' });
  const status = Object.fromEntries(report.capabilities.map(c => [c.id, c.detection]));
  assert.equal(status['adapter.signTransaction'], 'detected');
  assert.equal(status['adapter.network'], 'detected');
  assert.equal(status['event.adapter.accountsChanged'], 'declared');
});

test('TIP-6963 discovery dedupes, ignores malformed announcements and falls back to legacy globals', async () => {
  const win = fakeWindow(); const provider = { request() {}, tronWeb:false, isTronLink:true }; const other = { request() {}, tronWeb:{}, isTronLink:true };
  win.addEventListener(TIP6963_REQUEST, () => {
    announce(win, { info:{ uuid:'a', name:'TronLink', rdns:'org.tronlink' }, provider });
    announce(win, { info:{ uuid:'a', name:'Spoof' }, provider:other });
    announce(win, { info:{ name:'no-uuid' }, provider:other });
    announce(win, { info:{ uuid:'b', name:'no-request' }, provider:{} });
  });
  win.tron = provider;
  const found = await discoverTronWallets({ window:win, timeoutMs:5 });
  assert.deepEqual(found.map(w => [w.info.uuid, w.info.name, w.source]), [['a', 'TronLink', 'tip6963']]);
  assert.equal(found[0].tronWeb, null);
  win.tron = other;
  assert.deepEqual((await discoverTronWallets({ window:win, timeoutMs:5 })).map(w => w.source), ['tip6963', 'window.tron']);
  const legacy = fakeWindow(); legacy.tronWeb = fakeTronWeb().tronWeb;
  assert.deepEqual((await discoverTronWallets({ window:legacy, timeoutMs:5 })).map(w => w.source), ['window.tronWeb']);
  assert.deepEqual(await discoverTronWallets({ window:null }), []);
});

test('discovery stops listening on abort instead of waiting for the timeout', async () => {
  const win = fakeWindow(); const controller = new AbortController(); const started = Date.now();
  const pending = discoverTronWallets({ window:win, timeoutMs:60000, signal:controller.signal });
  controller.abort();
  assert.deepEqual(await pending, []);
  assert.ok(Date.now() - started < 5000);
  announce(win, { info:{ uuid:'late', name:'Late' }, provider:{ request() {} } });
  const aborted = new AbortController(); aborted.abort();
  assert.deepEqual(await discoverTronWallets({ window:win, timeoutMs:60000, signal:aborted.signal }), []);
});

test('wallet network is identified by genesis, so any Nile host passes and a mainnet node on a Nile-looking host fails', async () => {
  for (const host of ['https://api.nileex.io', 'https://nile.trongrid.io/', 'http://127.0.0.1:8090']) {
    const net = assertNile(await readTronWebNetwork(fakeTronWeb({ host }).tronWeb));
    assert.equal(net.chainId, CHAIN_IDS.nile); assert.equal(net.network, 'nile');
  }
  await assert.rejects(async () => assertNile(await readTronWebNetwork(fakeTronWeb({ genesis:MAINNET_GENESIS, host:'https://api.nileex.io' }).tronWeb)), /not on Nile/);
  await assert.rejects(readTronWebNetwork(fakeTronWeb({ genesis:'nile' }).tronWeb), /genesis/);
  await assert.rejects(readTronWebNetwork({}), /genesis/);
  assert.equal(assertNile(await readAdapterNetwork(new FakeAdapter())).network, 'nile');
  await assert.rejects(async () => assertNile(await readAdapterNetwork(new FakeAdapter({ chainId:CHAIN_IDS.mainnet }))), /not on Nile/);
  await assert.rejects(readAdapterNetwork({}), /network/);
});

test('ProviderSigner refuses locked, wrong-network and not-yet-connected wallets before signing', async () => {
  const locked = fakeTronWeb(); locked.tronWeb.defaultAddress = { hex:false };
  await assert.rejects(new ProviderSigner(locked.tronWeb).context(), /locked/);
  const mainnet = fakeTronWeb({ genesis:MAINNET_GENESIS });
  await assert.rejects(new ProviderSigner(mainnet.tronWeb).sign({}), /not on Nile/);
  assert.ok(!mainnet.calls.some(([m]) => m === 'sign'));
  const provider = { request() {}, tronWeb:false };
  await assert.rejects(new ProviderSigner(provider).context(), /unavailable/);
  provider.tronWeb = fakeTronWeb().tronWeb;
  assert.equal((await new ProviderSigner(provider).context()).fullNode, 'https://api.nileex.io');
  assert.equal(TronLinkSigner, ProviderSigner);
});

test('registry separates wallet versions and networks, preserves evidence within an inspection', () => {
  const { tronWeb } = fakeTronWeb(); const clock = () => 7;
  const report = inspectWallet({ tronWeb, source:'window.tronWeb', info:{ name:'TronLink' }, now:clock });
  report.wallet.version = '4.6.0';
  const r = new CapabilityRegistry();
  const key = r.record(report, { network:'nile', now:clock });
  assert.equal(key, 'TronLink@4.6.0/nile');
  assert.equal(r.record(report, { network:'mainnet' }), 'TronLink@4.6.0/mainnet');
  assert.equal(r.supports(key, 'tronWeb.trx.sign'), true);
  assert.equal(r.status(key, 'tronWeb.trx.sendRawTransaction'), 'detected');
  assert.equal(r.supports(key, 'tronWeb.trx.sendRawTransaction'), false);
  assert.throws(() => r.markVerified(key, 'tronWeb.trx.sign', { passed:true, evidence:' ' }), /evidence/);
  assert.throws(() => r.markVerified(key, 'adapter.signTransaction', { passed:true, evidence:'x' }), /not present/);
  assert.throws(() => r.status(key, 'tronWeb.trx.everything'), /Unknown capability/);
  r.markVerified(key, 'tronWeb.trx.sign', { passed:true, evidence:'nile-e2e txID abc', now:clock });
  assert.deepEqual(r.get(key).capabilities['tronWeb.trx.sign'], { status:'verified', evidence:'nile-e2e txID abc', verifiedAt:7 });
  const restored = CapabilityRegistry.fromJSON(JSON.parse(JSON.stringify(r)));
  assert.deepEqual(restored.toJSON(), r.toJSON());
  r.markVerified(key, 'tronWeb.trx.multiSign', { passed:false, evidence:'wallet rejected permissionId 2' });
  assert.equal(r.supports(key, 'tronWeb.trx.multiSign'), false);
  r.record(report, { network:'nile' });
  assert.equal(r.status(key, 'tronWeb.trx.sign'), 'detected');
  assert.equal(r.status(key, 'tronWeb.trx.multiSign'), 'detected');
  const without = inspectWallet({ tronWeb:fakeTronWeb({ withSign:false }).tronWeb, info:{ name:'TronLink' } }); without.wallet.version = '4.6.0';
  r.record(without, { network:'nile' });
  assert.equal(r.status(key, 'tronWeb.trx.sign'), 'missing');
  const corrupt = r.toJSON(); corrupt.entries[0].key = 'Other@1/nile';
  assert.throws(() => CapabilityRegistry.fromJSON(corrupt), /Corrupt/);
  assert.throws(() => registryKey({ name:'x' }, 'devnet'), /network/);
});

test('router refuses broadcast, message, multisig, unknown wallets and missing capabilities', () => {
  const r = new CapabilityRegistry(); const router = new SignerRouter({ registry:r });
  const key = r.record(inspectWallet({ tronWeb:fakeTronWeb({ withSign:false }).tronWeb }), { network:'nile' });
  assert.throws(() => router.route(key, 'broadcast'), /REAL_BROADCAST_DISABLED/);
  assert.throws(() => router.route(key, 'sign.message'), /verify-only and never routed/);
  assert.throws(() => router.route(key, 'sign.multisig'), /unsupported/);
  assert.throws(() => router.route(key), /No signer/);
  router.register(key, new ProviderSigner(fakeTronWeb().tronWeb));
  assert.throws(() => router.register(key, new ProviderSigner({})), /already/);
  assert.throws(() => router.route(key), /tronWeb.trx.sign is missing/);
  assert.throws(() => router.register('unknown@unversioned/mainnet', new ProviderSigner({})), /Nile/);
  assert.throws(() => router.register('x@1/nile', { context() {}, sign() {} }), /Unsupported signer/);
  assert.throws(() => new SignerRouter({}), /registry/);
});

test('routed injected-provider wallet on api.nileex.io completes both NileFlow stages', async () => {
  const f = fixture(); const { calls, tronWeb } = fakeTronWeb();
  const registry = new CapabilityRegistry(); const router = new SignerRouter({ registry });
  const key = registry.record(inspectWallet({ tronWeb, source:'window.tronWeb' }), { network:'nile' });
  router.register(key, new ProviderSigner(tronWeb));
  const flow = f.makeFlow({ wallet:router.route(key) });
  assert.equal((await complete(flow, await flow.proposePermissions(f.target))).verified, true);
  assert.equal((await complete(flow, await flow.proposeTransfer())).verified, true);
  assert.equal(calls.filter(([m]) => m === 'sign').length, 2);
  assert.ok(!calls.some(([m]) => ['sendRawTransaction', 'multiSign', 'signMessageV2'].includes(m)));
  assert.equal(f.node.submitCount, 2);
});

test('routed adapter wallet signs through NileFlow; a different signing key is caught', async () => {
  const f = fixture(); const adapter = new FakeAdapter();
  const registry = new CapabilityRegistry(); const router = new SignerRouter({ registry });
  const key = registry.record(inspectWallet({ adapter, info:{ name:'TronLink' }, source:'adapter' }), { network:'nile' });
  router.register(key, new AdapterSigner(adapter));
  const flow = f.makeFlow({ wallet:router.route(key) });
  assert.equal((await complete(flow, await flow.proposeTransfer())).verified, true);
  assert.equal(adapter.signs, 1);

  const g = fixture(); const impostor = new FakeAdapter({ key:'2'.padStart(64, '0') });
  const flow2 = g.makeFlow({ wallet:new AdapterSigner(impostor) });
  const p = await flow2.proposeTransfer();
  await assert.rejects(flow2.sign(p.id, p.signConfirmation), /Unauthorized signer/);
  assert.equal(g.node.submitCount, 0);
  adapter.connected = false;
  await assert.rejects(new AdapterSigner(adapter).context(), /not connected/);
});

test('wallet events normalize provider, adapter and same-window legacy messages and unsubscribe cleanly', () => {
  const seen = []; const listeners = new Map();
  const provider = { on(e, f) { listeners.set(e, f); }, removeListener(e, f) { if (listeners.get(e) === f) listeners.delete(e); } };
  const adapter = new FakeAdapter(); const win = fakeWindow();
  let throwOnce = true;
  const off = subscribeWalletEvents({ provider, adapter, window:win }, e => { if (throwOnce) { throwOnce = false; throw Error('ui bug'); } seen.push(e); });
  listeners.get('accountsChanged')([OWNER_BASE58]);
  listeners.get('accountsChanged')([OWNER_BASE58]);
  listeners.get('chainChanged')({ chainId:'0xCD8690DC' });
  adapter.emit('stateChanged', 'Disconnected');
  win.dispatchEvent(Object.assign(new Event('message'), { source:win, data:{ isTronLink:true, message:{ action:'setNode', data:{} } } }));
  win.dispatchEvent(Object.assign(new Event('message'), { source:{}, data:{ isTronLink:true, message:{ action:'setAccount', data:{ address:'T' } } } }));
  win.dispatchEvent(Object.assign(new Event('message'), { source:win, data:{ isTronLink:true, message:{ action:'evil' } } }));
  assert.deepEqual(seen, [
    { source:'provider', type:'accountsChanged', address:OWNER_BASE58 },
    { source:'provider', type:'chainChanged', chainId:CHAIN_IDS.nile },
    { source:'adapter', type:'stateChanged', state:'Disconnected' },
    { source:'legacy', type:'setNode', nodeChanged:true },
  ]);
  off(); off();
  assert.equal(listeners.size, 0); assert.equal(adapter.listenerCount(), 0);
  win.dispatchEvent(Object.assign(new Event('message'), { source:win, data:{ isTronLink:true, message:{ action:'disconnect' } } }));
  assert.equal(seen.length, 4);
  assert.throws(() => subscribeWalletEvents({}, null), /handler/);
});

test('correctRawWalletExport splits TronWeb version, declares legacy events, and applies host verifications', () => {
  const raw = {
    registry:{
      schema:1,
      entries:[{
        key:'TronLink@6.5.1/nile',
        wallet:{ name:'TronLink', rdns:'org.tronlink.www', uuid:'bfda97b4-3f01-4dde-a3a0-9fc13fb60cb5', version:'6.5.1', flags:{ isTronLink:true } },
        network:'nile',
        source:'tip6963',
        inspectedAt:1,
        recordedAt:2,
        capabilities:{
          'provider.request':{ status:'detected' },
          'rpc.eth_requestAccounts':{ status:'declared' },
          'event.legacy.connect':{ status:'missing' },
          'event.legacy.disconnect':{ status:'missing' },
          'tronWeb.trx.getBlockByNumber':{ status:'detected' },
          'tronWeb.trx.sign':{ status:'detected' },
        },
      }],
    },
    network:{ genesis:NILE_GENESIS, chainId:CHAIN_IDS.nile, network:'nile', fullNode:'https://nile.trongrid.io', solidityNode:'https://nile.trongrid.io', source:'genesis' },
  };
  const out = correctRawWalletExport(raw, {
    extensionVersion:'4.11.2',
    extensionVersionSource:'manifest.json',
    probeSession:{ id:'fixture-probe', observedAt:'2026-11-03T05:17:00+08:00', kind:'read-only' },
    verifications:[
      { id:'rpc.eth_requestAccounts', evidence:'connected' },
      { id:'event.legacy.connect', evidence:'legacy connect observed' },
      { id:'tronWeb.trx.getBlockByNumber', evidence:'nile genesis' },
    ],
  });
  const entry = out.registry.entries[0];
  assert.equal(entry.key, 'TronLink@4.11.2+tronweb.6.5.1/nile');
  assert.deepEqual(entry.wallet, {
    name:'TronLink', rdns:'org.tronlink.www', uuid:'bfda97b4-3f01-4dde-a3a0-9fc13fb60cb5',
    version:'4.11.2', tronWebVersion:'6.5.1', flags:{ isTronLink:true },
  });
  assert.equal(entry.capabilities['event.legacy.disconnect'].status, 'declared');
  assert.equal(entry.capabilities['event.legacy.connect'].status, 'verified');
  assert.equal(entry.capabilities['rpc.eth_requestAccounts'].status, 'verified');
  assert.equal(entry.capabilities['tronWeb.trx.getBlockByNumber'].status, 'verified');
  assert.equal(entry.capabilities['tronWeb.trx.sign'].status, 'detected');
  assert.deepEqual(out.provenance.corrections, [
    'raw export used injected TronWeb 6.5.1 as wallet version',
    'raw export marked legacy postMessage events missing although legacy connect was observed',
  ]);
  assert.equal(out.provenance.extensionVersion, '4.11.2');
  assert.equal(out.provenance.probeSession.id, 'fixture-probe');
  assert.deepEqual(out.provenance.verificationSource.ids, [
    'rpc.eth_requestAccounts', 'event.legacy.connect', 'tronWeb.trx.getBlockByNumber',
  ]);
  assert.match(out.provenance.scope, /must not be treated as a new verification/i);
  assert.equal(raw.registry.entries[0].wallet.version, '6.5.1');
  assert.equal(raw.registry.entries[0].capabilities['event.legacy.connect'].status, 'missing');
  assert.throws(() => correctRawWalletExport(raw, { extensionVersion:'4.11.2' }), /extensionVersionSource/);
  assert.throws(() => correctRawWalletExport(raw, {
    extensionVersion:'4.11.2', extensionVersionSource:'manifest.json',
    verifications:[{ id:'rpc.eth_requestAccounts', evidence:'x' }],
  }), /probeSession\.id/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { TronWeb, Trx, utils } from 'tronweb';
import {
  CAPABILITIES, CapabilityRegistry, inspectWallet, flowPlan, runReadChecks, buildPreviews, requestUserAction, applyResults,
  surfaceResults, createEventVerifier, consoleTypedData, NILE_USDT_HEX, ProviderSigner, createSigningChannel, signingResult,
  requestReviewedTrialSignature,
} from '../src/wallet/index.mjs';
import { SignatureStore } from '../src/signature-store.mjs';
import { NILE_GENESIS, CHAIN_IDS, NILE_USDT_DEPLOYMENT } from '../src/constants.mjs';
import { NILE_USDT_HEX as USDT_MODULE_HEX } from '../src/nile-usdt.mjs';
import { verifyCapabilitySignature } from '../src/wallet-signature-check.mjs';
import { seal } from '../src/transaction.mjs';
import { TEST_KEY, OWNER, TO } from './fixture.mjs';

// Second public disposable vector, used only to produce a signature from the wrong key.
const OTHER_KEY = '2'.padStart(64, '0');
const NONCE = '0123456789abcdef';
const verify = async body => verifyCapabilitySignature(body);

const unsigned = (type, value) => {
  const raw_data = { contract:[{ type, parameter:{ value } }], expiration:1800000060000 };
  return { txID:createHash('sha256').update(JSON.stringify(raw_data)).digest('hex'), raw_data };
};
const sealedTransfer = (from, to, amount) => seal({ ref_block_bytes:'0064', ref_block_hash:'1234567812345678', timestamp:1800000000000, expiration:1800000060000,
  contract:[{ type:'TransferContract', parameter:{ type_url:'type.googleapis.com/protocol.TransferContract', value:{ owner_address:from, to_address:to, amount } } }] });

function fakeTronWeb({ key = TEST_KEY, overrides = {} } = {}) {
  const calls = { sign:0, send:0, signMessageV2:0 };
  const account = {
    address:OWNER, type:'Normal',
    owner_permission:{ type:0, permission_name:'owner', threshold:1, keys:[{ address:OWNER, weight:1 }] },
    active_permission:[{ type:2, id:2, permission_name:'active', threshold:1, keys:[{ address:OWNER, weight:1 }], operations:'7fff1fc0033e0000000000000000000000000000000000000000000000000000' }],
  };
  const trx = {
    getBlockByNumber:async () => ({ blockID:NILE_GENESIS }),
    getAccount:async () => structuredClone(account),
    getBalance:async () => 5000000,
    getAccountResources:async () => ({ freeNetLimit:600 }),
    getChainParameters:async () => [{ key:'getTransactionFee', value:1000 }],
    getTransaction:async id => ({ txID:id, ret:[{ contractRet:'SUCCESS' }] }),
    getTransactionInfo:async id => ({ id, blockNumber:NILE_USDT_DEPLOYMENT.blockNumber }),
    sign:async () => { calls.sign++; throw Error('sign must not be called'); },
    sendRawTransaction:async () => { calls.send++; throw Error('broadcast must not be called'); },
    sendTransaction:async () => { calls.send++; throw Error('broadcast must not be called'); },
    signMessageV2:async message => { calls.signMessageV2++; return Trx.signMessageV2(message, key); },
    _signTypedData:async (domain, types, value) => Trx._signTypedData(domain, types, value, key),
    multiSign:async (tx, _privateKey, permissionId) => {
      const c = tx.raw_data.contract[0];
      return utils.crypto.signTransaction(key, seal({ ...tx.raw_data, contract:[{ ...c, Permission_id:permissionId }] }));
    },
    ...overrides.trx,
  };
  const transactionBuilder = {
    sendTrx:async (to, amount, from) => sealedTransfer(from, to, amount),
    triggerSmartContract:async (contract, _fn, _opts, _params, from) => ({ result:{ result:true }, transaction:unsigned('TriggerSmartContract', { owner_address:from, contract_address:contract }) }),
    updateAccountPermissions:async (from, owner, _witness, actives) => unsigned('AccountPermissionUpdateContract', { owner_address:from, owner, actives }),
    freezeBalanceV2:async (amount, resource, from) => unsigned('FreezeBalanceV2Contract', { owner_address:from, frozen_balance:amount, resource }),
    unfreezeBalanceV2:async (amount, resource, from) => unsigned('UnfreezeBalanceV2Contract', { owner_address:from, unfreeze_balance:amount, resource }),
    delegateResource:async (amount, to, resource, from) => unsigned('DelegateResourceContract', { owner_address:from, receiver_address:to, balance:amount, resource }),
    undelegateResource:async (amount, to, resource, from) => unsigned('UnDelegateResourceContract', { owner_address:from, receiver_address:to, balance:amount, resource }),
    ...overrides.transactionBuilder,
  };
  const tronWeb = {
    isAddress:TronWeb.isAddress, address:{ toHex:TronWeb.address.toHex },
    defaultAddress:{ hex:OWNER, base58:TronWeb.address.fromHex(OWNER) },
    fullNode:{ host:'https://nile.trongrid.io' }, solidityNode:{ host:'https://nile.trongrid.io' },
    trx, transactionBuilder,
    contract:async () => ({ symbol:() => ({ call:async () => 'USDT' }), balanceOf:() => ({ call:async () => 7n }) }),
    ...overrides.root,
  };
  return { tronWeb, calls };
}

const fakeAdapter = (overrides = {}) => ({
  name:'TronLink', connected:true, address:TronWeb.address.fromHex(OWNER),
  network:async () => ({ chainId:CHAIN_IDS.nile }),
  connect:async () => {}, disconnect:async () => {}, switchChain:async () => {},
  signTransaction:async () => { throw Error('not used'); }, multiSign:async () => { throw Error('not used'); },
  signMessage:async () => { throw Error('not used'); }, signTypedData:async () => { throw Error('not used'); },
  on() {}, off() {},
  ...overrides,
});
const fakeProvider = tronWeb => ({ request:async () => [OWNER], on() {}, removeListener() {}, tronWeb, isTronLink:true });

function setup({ tronWebOptions, adapterOverrides } = {}) {
  const { tronWeb, calls } = fakeTronWeb(tronWebOptions);
  const adapter = fakeAdapter(adapterOverrides);
  const registry = new CapabilityRegistry();
  const report = inspectWallet({ info:{ name:'TronLink' }, provider:fakeProvider(tronWeb), tronWeb, adapter, source:'tip6963', now:() => 1 });
  report.wallet.version = '4.11.2';
  const key = registry.record(report, { network:'nile', now:() => 2 });
  return { tronWeb, calls, adapter, registry, key };
}

test('should map every catalog capability to exactly one request flow and keep broadcast uncallable', async () => {
  const plan = flowPlan();
  assert.deepEqual(plan.map(p => p.id), CAPABILITIES.map(c => c.id));
  const broadcast = plan.filter(p => p.mode === 'broadcast-disabled').map(p => p.id);
  assert.deepEqual(broadcast.sort(), CAPABILITIES.filter(c => c.effect === 'broadcast').map(c => c.id).sort());
  assert.ok(broadcast.length >= 2);
  for (const id of broadcast) await assert.rejects(requestUserAction(id, { account:OWNER }), /REAL_BROADCAST_DISABLED/);
  for (const id of ['tronWeb.trx.sign', 'adapter.signTransaction']) await assert.rejects(requestUserAction(id, { account:OWNER }), /reviewed preview/);
  const clickable = plan.filter(p => p.mode === 'user-action' || p.id === 'adapter.connect');
  assert.ok(clickable.length >= 10);
  for (const { id } of clickable) {
    const result = await requestUserAction(id, { account:OWNER, timeoutMs:50 });
    assert.equal(result.outcome, 'error', `${id} should fail closed without a wallet`);
  }
});

test('should verify every read check against Nile and record nothing for errors', async () => {
  const { tronWeb, adapter, registry, key } = setup({ tronWebOptions:{ overrides:{ trx:{ getBalance:async () => { throw Error('node offline'); } } } } });
  const results = await runReadChecks({ tronWeb, adapter, account:OWNER });
  const byId = Object.fromEntries(results.map(r => [r.id, r]));
  assert.equal(byId['tronWeb.trx.getBalance'].outcome, 'error');
  for (const id of ['tronWeb.trx.getBlockByNumber', 'tronWeb.trx.getAccount', 'tronWeb.trx.getAccountResources', 'tronWeb.trx.getChainParameters',
    'tronWeb.trx.getTransaction', 'tronWeb.trx.getTransactionInfo', 'tronWeb.contract', 'adapter.network']) assert.equal(byId[id].outcome, 'verified', id);
  const log = applyResults(registry, key, results, () => 3);
  assert.equal(registry.status(key, 'tronWeb.trx.getBlockByNumber'), 'verified');
  assert.equal(registry.status(key, 'tronWeb.trx.getBalance'), 'detected');
  assert.equal(log.find(e => e.id === 'tronWeb.trx.getBalance').applied, false);
});

test('should record a wrong-network genesis as failed, not verified', async () => {
  const { tronWeb, registry, key } = setup({ tronWebOptions:{ overrides:{ trx:{ getBlockByNumber:async () => ({ blockID:'00'.repeat(32) }) } } } });
  const results = await runReadChecks({ tronWeb, account:OWNER });
  assert.equal(results.find(r => r.id === 'tronWeb.trx.getBlockByNumber').outcome, 'mismatch');
  assert.equal(results.find(r => r.id === 'adapter.network').outcome, 'skipped');
  applyResults(registry, key, results);
  assert.equal(registry.status(key, 'tronWeb.trx.getBlockByNumber'), 'failed');
});

test('should stop read checks when the page is torn down', async () => {
  const controller = new AbortController();
  const { tronWeb } = setup({ tronWebOptions:{ overrides:{ trx:{ getAccount:() => { controller.abort(Error('pagehide')); return new Promise(() => {}); } } } } });
  await assert.rejects(runReadChecks({ tronWeb, account:OWNER, signal:controller.signal }), /pagehide/);
});

const params = (over = {}) => ({ confirmed:true, recipient:TronWeb.address.fromHex(TO), trxAmountSun:'1', usdtAmount:'1', resourceAmountSun:'1000000', feeLimitSun:'30000000', resource:'ENERGY', ...over });

test('should build unsigned previews for every builder without signing or broadcasting', async () => {
  const { tronWeb, calls } = setup();
  const results = await buildPreviews({ tronWeb, account:OWNER, params:params() });
  assert.equal(results.length, 7);
  for (const r of results) {
    assert.equal(r.outcome, 'verified', `${r.id}: ${r.evidence}`);
    assert.match(r.data.preview.txID, /^[0-9a-f]{64}$/);
  }
  assert.deepEqual(calls, { sign:0, send:0, signMessageV2:0 });
});

test('should refuse to build from unconfirmed or self-directed parameters', async () => {
  const { tronWeb } = setup();
  await assert.rejects(buildPreviews({ tronWeb, account:OWNER, params:params({ confirmed:false }) }), /确认构造参数/);
  await assert.rejects(buildPreviews({ tronWeb, account:OWNER, params:params({ recipient:OWNER }) }), /不同于当前账户/);
  await assert.rejects(buildPreviews({ tronWeb, account:OWNER, params:params({ resourceAmountSun:'999999' }) }), /资源数量/);
  await assert.rejects(buildPreviews({ tronWeb, account:OWNER, params:params({ feeLimitSun:'1000000001' }) }), /fee_limit/);
});

test('should mark a builder whose owner is not the connected account as mismatched', async () => {
  const { tronWeb } = setup({ tronWebOptions:{ overrides:{ transactionBuilder:{ sendTrx:async (to, amount) => sealedTransfer(TO, to, amount) } } } });
  const results = await buildPreviews({ tronWeb, account:OWNER, params:params({ recipient:'41' + '3'.repeat(40) }) });
  const send = results.find(r => r.id === 'tronWeb.transactionBuilder.sendTrx');
  assert.equal(send.outcome, 'mismatch');
  assert.match(send.evidence, /owner_address/);
});

test('should verify signMessageV2 by recovering the connected account', async () => {
  const { tronWeb, calls } = setup();
  const result = await requestUserAction('tronWeb.trx.signMessageV2', { tronWeb, account:OWNER, nonce:NONCE, verify });
  assert.equal(result.outcome, 'verified', result.evidence);
  assert.equal(calls.signMessageV2, 1);
});

test('should record a message signed by another key as mismatch', async () => {
  const { tronWeb } = setup({ tronWebOptions:{ key:OTHER_KEY } });
  const result = await requestUserAction('tronWeb.trx.signMessageV2', { tronWeb, account:OWNER, nonce:NONCE, verify });
  assert.equal(result.outcome, 'mismatch');
});

test('should record mismatch when the server-pinned account differs from the connected signer', async () => {
  const { tronWeb } = setup();
  const pinnedElsewhere = async body => ({ ...verifyCapabilitySignature(body), matches:false });
  const message = await requestUserAction('tronWeb.trx.signMessageV2', { tronWeb, account:OWNER, nonce:NONCE, verify:pinnedElsewhere });
  assert.equal(message.outcome, 'mismatch');
  const multi = await requestUserAction('tronWeb.trx.multiSign', { tronWeb, account:OWNER, recipient:TO, verify:pinnedElsewhere });
  assert.equal(multi.outcome, 'mismatch');
});

test('should not retry after the user rejects a signature request', async () => {
  let prompts = 0;
  const { tronWeb } = setup({ tronWebOptions:{ overrides:{ trx:{ signMessageV2:async () => { prompts++; throw Error('Confirmation declined by user'); } } } } });
  const result = await requestUserAction('tronWeb.trx.signMessageV2', { tronWeb, account:OWNER, nonce:NONCE, verify });
  assert.equal(result.outcome, 'error');
  assert.match(result.evidence, /declined/);
  assert.equal(prompts, 1);
});

test('should verify TIP-712 typed data on both the injected and adapter paths', async () => {
  const { tronWeb } = setup();
  const injected = await requestUserAction('tronWeb.trx.signTypedData', { tronWeb, account:OWNER, nonce:NONCE, verify });
  assert.equal(injected.outcome, 'verified', injected.evidence);
  const adapter = fakeAdapter({ signTypedData:async ({ domain, types, message }) => Trx._signTypedData(domain, types, message, TEST_KEY) });
  assert.equal((await requestUserAction('adapter.signTypedData', { tronWeb, adapter, account:OWNER, nonce:NONCE, verify })).outcome, 'verified');
  const wrong = fakeAdapter({ signTypedData:async ({ domain, types, message }) => Trx._signTypedData(domain, types, message, OTHER_KEY) });
  assert.equal((await requestUserAction('adapter.signTypedData', { tronWeb, adapter:wrong, account:OWNER, nonce:NONCE, verify })).outcome, 'mismatch');
  assert.equal(consoleTypedData(OWNER, NONCE).domain.chainId, 0xcd8690dc);
});

test('should verify multiSign through the active permission and never broadcast it', async () => {
  const { tronWeb, calls } = setup();
  const result = await requestUserAction('tronWeb.trx.multiSign', { tronWeb, account:OWNER, recipient:TO, verify });
  assert.equal(result.outcome, 'verified', result.evidence);
  assert.match(result.evidence, /#2/);
  assert.equal(calls.send, 0);
  const unpermissioned = fakeAdapter({ multiSign:async tx => utils.crypto.signTransaction(TEST_KEY, tx) });
  assert.equal((await requestUserAction('adapter.multiSign', { tronWeb, adapter:unpermissioned, account:OWNER, recipient:TO, verify })).outcome, 'mismatch');
});

test('should reject a signed transaction whose bytes were altered after signing', () => {
  const signed = utils.crypto.signTransaction(TEST_KEY, sealedTransfer(OWNER, TO, 1));
  assert.deepEqual(verifyCapabilitySignature({ kind:'transaction', tx:signed }).signers, [OWNER]);
  const tampered = structuredClone(signed);
  tampered.raw_data.contract[0].parameter.value.amount = 2;
  assert.throws(() => verifyCapabilitySignature({ kind:'transaction', tx:tampered }), /mismatch/);
  assert.throws(() => verifyCapabilitySignature({ kind:'broadcast', tx:signed }), /Unsupported signature kind/);
});

test('should verify events only when received, including events that arrive before inspection', () => {
  const { registry, key } = setup();
  const events = createEventVerifier({ registry, now:() => 10 });
  events.observe({ source:'provider', type:'accountsChanged', address:OWNER });
  assert.equal(events.pending(), 1);
  assert.equal(registry.status(key, 'event.provider.accountsChanged'), 'declared');
  events.setKey(key);
  assert.equal(events.pending(), 0);
  assert.equal(registry.status(key, 'event.provider.accountsChanged'), 'verified');
  assert.equal(registry.status(key, 'provider.on'), 'verified');
  assert.equal(registry.status(key, 'event.provider.chainChanged'), 'declared');
  assert.equal(registry.status(key, 'event.provider.disconnect'), 'declared');
});

test('should never route verify-only or unsupported-v1 capabilities even after verification', () => {
  const { registry, key } = setup();
  for (const id of ['tronWeb.trx.signMessageV2', 'adapter.signTypedData', 'tronWeb.trx.multiSign', 'adapter.multiSign']) {
    registry.markVerified(key, id, { passed:true, evidence:'test' });
    assert.equal(registry.supports(key, id), false, id);
  }
  assert.equal(registry.supports(key, 'tronWeb.trx.sign'), true);
  assert.equal(registry.supports(key, 'tronWeb.trx.sendRawTransaction'), false);
});

test('should treat a successful rpc request as proof of the provider.request transport', () => {
  const [, transport] = surfaceResults({ id:'rpc.eth_requestAccounts', outcome:'verified', evidence:'ok' });
  assert.equal(transport.id, 'provider.request');
  assert.equal(surfaceResults({ id:'rpc.eth_requestAccounts', outcome:'error', evidence:'x' }).length, 1);
  assert.equal(NILE_USDT_HEX, USDT_MODULE_HEX);
});

// Mirrors the trial server's preview → sign-intent → signed sequence, persisting through the real SignatureStore.
function trialApi(t, { pinned = OWNER } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'syncnode-channel-'));
  t.after(() => fs.rmSync(dir, { recursive:true, force:true }));
  const store = new SignatureStore(dir, { account:pinned });
  const unsignedTx = sealedTransfer(OWNER, TO, 1);
  let state = { state:'preview', owner:OWNER, tx:{ txID:unsignedTx.txID } };
  const routes = [];
  const api = async (route, data) => {
    routes.push(route);
    if (route === 'state') return structuredClone(state);
    if (route === 'sign-intent') {
      assert.equal(data.confirmation, `SIGN ${unsignedTx.txID}`);
      state = { ...state, state:'signing' };
      return { tx:structuredClone(unsignedTx) };
    }
    if (route === 'signed') {
      state = { ...state, state:'signed', realSignatureVerified:true };
      return { ...structuredClone(state), signatureEvidence:store.verifyAndSave({ kind:'transaction', tx:data.tx }) };
    }
    if (route === 'sign-failed') { state = { ...state, state:'stopped' }; return structuredClone(state); }
    throw Error(`unexpected route ${route}`);
  };
  return { api, routes, dir, txID:unsignedTx.txID };
}
const signWithTestKey = async tx => utils.crypto.signTransaction(TEST_KEY, structuredClone(tx));

test('should sign through the injected trx.sign channel and verify against the pinned account', async t => {
  const { tronWeb } = fakeTronWeb({ overrides:{ trx:{ sign:signWithTestKey } } });
  const { api, routes, dir, txID } = trialApi(t);
  const wallet = createSigningChannel('provider', { providerSigner:new ProviderSigner(tronWeb) });
  const accepted = await requestReviewedTrialSignature({ wallet, api, reviewedTransactionId:txID });
  const result = signingResult('provider', accepted);
  assert.equal(result.id, 'tronWeb.trx.sign');
  assert.equal(result.outcome, 'verified', result.evidence);
  assert.deepEqual(routes, ['state', 'sign-intent', 'signed']);
  assert.equal(fs.readdirSync(dir).length, 1);
});

test('should sign through the adapter signTransaction channel with a base58 adapter address', async t => {
  let adapterSigns = 0;
  const { tronWeb } = fakeTronWeb();
  const adapter = fakeAdapter({ signTransaction:tx => { adapterSigns++; return signWithTestKey(tx); } });
  const { api, txID } = trialApi(t);
  const wallet = createSigningChannel('adapter', { adapter, tronWeb });
  assert.equal((await wallet.context()).account, OWNER);
  const result = signingResult('adapter', await requestReviewedTrialSignature({ wallet, api, reviewedTransactionId:txID }));
  assert.equal(result.id, 'adapter.signTransaction');
  assert.equal(result.outcome, 'verified', result.evidence);
  assert.equal(adapterSigns, 1);
});

test('should refuse the adapter channel until the adapter is connected, without connecting implicitly', () => {
  let connects = 0;
  const adapter = fakeAdapter({ connected:false, connect:async () => { connects++; } });
  assert.throws(() => createSigningChannel('adapter', { adapter, tronWeb:fakeTronWeb().tronWeb }), /adapter\.connect/);
  assert.throws(() => createSigningChannel('provider', {}), /请先连接钱包/);
  assert.throws(() => createSigningChannel('broadcast', {}), /未知签名通道/);
  assert.equal(connects, 0);
});

test('should stop before any wallet prompt when the adapter account or network differs from the preview', async t => {
  const { tronWeb } = fakeTronWeb();
  for (const overrides of [{ address:TronWeb.address.fromHex(TO) }, { network:async () => ({ chainId:CHAIN_IDS.mainnet }) }]) {
    let prompts = 0;
    const adapter = fakeAdapter({ ...overrides, signTransaction:async tx => { prompts++; return signWithTestKey(tx); } });
    const { api, routes, txID } = trialApi(t);
    await assert.rejects(requestReviewedTrialSignature({ wallet:createSigningChannel('adapter', { adapter, tronWeb }), api, reviewedTransactionId:txID }));
    assert.equal(prompts, 0);
    assert.ok(!routes.includes('sign-intent'));
  }
});

test('should report a declined adapter signature once, without retrying', async t => {
  let prompts = 0;
  const adapter = fakeAdapter({ signTransaction:async () => { prompts++; throw Error('Confirmation declined by user'); } });
  const { api, routes, txID } = trialApi(t);
  await assert.rejects(requestReviewedTrialSignature({ wallet:createSigningChannel('adapter', { adapter, tronWeb:fakeTronWeb().tronWeb }), api, reviewedTransactionId:txID }), /declined/);
  assert.equal(prompts, 1);
  assert.deepEqual(routes, ['state', 'sign-intent', 'sign-failed']);
});

test('should not count a signature as verified when the server-pinned account differs or evidence is missing', async t => {
  const { tronWeb } = fakeTronWeb({ overrides:{ trx:{ sign:signWithTestKey } } });
  const { api, txID } = trialApi(t, { pinned:TO });
  const accepted = await requestReviewedTrialSignature({ wallet:createSigningChannel('provider', { providerSigner:new ProviderSigner(tronWeb) }), api, reviewedTransactionId:txID });
  assert.equal(signingResult('provider', accepted).outcome, 'mismatch');
  assert.equal(signingResult('provider', { ...accepted, signatureEvidence:undefined }).outcome, 'error');
  assert.equal(signingResult('provider', { ...accepted, state:'stopped' }).outcome, 'error');
  assert.equal(signingResult('provider', { ...accepted, signatureEvidence:{ ...accepted.signatureEvidence, txID:'0'.repeat(64) } }).outcome, 'error');
});

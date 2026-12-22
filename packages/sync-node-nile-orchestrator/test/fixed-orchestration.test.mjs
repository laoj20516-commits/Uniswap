import test from 'node:test';
import assert from 'node:assert/strict';
import { TronWeb, Trx, utils } from 'tronweb';
import { fixture, TEST_KEY, OWNER, TO } from './fixture.mjs';
import { seal } from '../src/transaction.mjs';
import { verifyCapabilitySignature } from '../src/wallet-signature-check.mjs';
import {
  FixedEvidenceOrchestrator, ResourceProposal, evidenceConfirmation, WATCH_ASSET_PARAMS, consoleMessage, consoleTypedData, SignerRouter, CapabilityRegistry,
} from '../src/wallet/index.mjs';
import { NILE_USDT } from '../src/constants.mjs';

const verify = async body => verifyCapabilitySignature(body);
const NONCE = '0123456789abcdef';
const sealed = (type, value) => seal({ ref_block_bytes:'0064', ref_block_hash:'1234567812345678', timestamp:1800000000000, expiration:1800000060000,
  contract:[{ type, parameter:{ type_url:`type.googleapis.com/protocol.${type}`, value } }] });

function tronWeb() {
  const calls = { message:0, typed:0, watch:0, multi:0, send:0, sign:0 };
  const account = {
    address:OWNER,
    owner_permission:{ threshold:1, keys:[{ address:OWNER, weight:1 }] },
    active_permission:[{ id:2, threshold:1, keys:[{ address:OWNER, weight:1 }], operations:'7fff1fc0033e0000000000000000000000000000000000000000000000000000' }],
  };
  return { calls, tronWeb:{
    isAddress:TronWeb.isAddress, address:{ toHex:TronWeb.address.toHex },
    defaultAddress:{ hex:OWNER },
    trx:{
      getAccount:async () => structuredClone(account),
      signMessageV2:async message => { calls.message++; return Trx.signMessageV2(message, TEST_KEY); },
      _signTypedData:async (domain, types, value) => { calls.typed++; return Trx._signTypedData(domain, types, value, TEST_KEY); },
      multiSign:async (unsigned, _key, permissionId) => {
        calls.multi++;
        const c = unsigned.raw_data.contract[0];
        return utils.crypto.signTransaction(TEST_KEY, seal({ ...unsigned.raw_data, contract:[{ ...c, Permission_id:permissionId }] }));
      },
      sendRawTransaction:async () => { calls.send++; throw Error('broadcast'); },
      sign:async () => { calls.sign++; throw Error('trx.sign is not this path'); },
    },
    transactionBuilder:{
      sendTrx:async (to, amount, from) => sealed('TransferContract', { owner_address:from, to_address:to, amount }),
      freezeBalanceV2:async (amount, resource, from) => sealed('FreezeBalanceV2Contract', { owner_address:from, frozen_balance:amount, resource }),
      unfreezeBalanceV2:async (amount, resource, from) => sealed('UnfreezeBalanceV2Contract', { owner_address:from, unfreeze_balance:amount, resource }),
      delegateResource:async (amount, to, resource, from, lock) => sealed('DelegateResourceContract', { owner_address:from, receiver_address:to, balance:amount, resource, lock }),
      undelegateResource:async (amount, to, resource, from) => sealed('UnDelegateResourceContract', { owner_address:from, receiver_address:to, balance:amount, resource }),
    },
    request:async () => { calls.watch++; return true; },
  } };
}

const params = (over = {}) => ({ confirmed:true, resource:'ENERGY', resourceAmountSun:'1000000', recipient:TronWeb.address.fromHex(TO), ...over });

test('should keep message, typed-data, watch-asset and multisign proposals independent', async () => {
  const flow = new FixedEvidenceOrchestrator();
  const built = tronWeb();
  const message = await flow.prepare('tronWeb.trx.signMessageV2', { account:OWNER, nonce:NONCE });
  const watch = await flow.prepare('rpc.wallet_watchAsset', { account:OWNER });
  assert.equal(message.state, 'preview');
  assert.equal(watch.state, 'preview');
  assert.equal(message.confirmation, await evidenceConfirmation('message', consoleMessage(OWNER, NONCE)));
  assert.equal(watch.confirmation, await evidenceConfirmation('watch-asset', WATCH_ASSET_PARAMS));
  assert.match(message.confirmation, /^EVIDENCE message [0-9a-f]{64}$/);
  assert.equal(message.confirmation.startsWith('SIGN '), false);
  assert.equal(built.calls.message, 0);
  assert.equal(built.calls.watch, 0);
  const watched = await flow.commit('rpc.wallet_watchAsset', watch.confirmation, { account:OWNER, provider:built.tronWeb });
  assert.equal(watched.outcome, 'verified');
  assert.equal(flow.status('tronWeb.trx.signMessageV2').state, 'preview');
  assert.equal(built.calls.message, 0);
  assert.equal(built.calls.watch, 1);
});

test('should refuse a payment confirmation before any wallet call', async () => {
  const flow = new FixedEvidenceOrchestrator();
  const built = tronWeb();
  const prepared = await flow.prepare('tronWeb.trx.signMessageV2', { account:OWNER, nonce:NONCE, tronWeb:built.tronWeb });
  await assert.rejects(flow.commit('tronWeb.trx.signMessageV2', `SIGN ${'ab'.repeat(32)}`, { account:OWNER, tronWeb:built.tronWeb, verify }), /确认串/);
  await assert.rejects(flow.commit('tronWeb.trx.signMessageV2', `BROADCAST ${'ab'.repeat(32)}`, { account:OWNER, tronWeb:built.tronWeb, verify }), /确认串/);
  assert.equal(built.calls.message, 0);
  assert.equal(flow.status('tronWeb.trx.signMessageV2').state, 'preview');
  const signed = await flow.commit('tronWeb.trx.signMessageV2', prepared.confirmation, { account:OWNER, tronWeb:built.tronWeb, verify });
  assert.equal(signed.outcome, 'verified');
  assert.equal(built.calls.message, 1);
  await assert.rejects(flow.commit('tronWeb.trx.signMessageV2', prepared.confirmation, { account:OWNER, tronWeb:built.tronWeb, verify }), /请先编排/);
  assert.equal(built.calls.message, 1);
});

test('should sign the prepared 1 SUN multisign transaction once and leave the typed-data slot alone', async () => {
  const flow = new FixedEvidenceOrchestrator();
  const built = tronWeb();
  const adapter = { signTypedData:async () => { throw Error('adapter typed data must not run'); }, multiSign:async () => { throw Error('adapter multisign must not run'); } };
  const typed = await flow.prepare('adapter.signTypedData', { account:OWNER, nonce:NONCE });
  assert.equal(typed.display, JSON.stringify(consoleTypedData(OWNER, NONCE), null, 2));
  const multi = await flow.prepare('tronWeb.trx.multiSign', { account:OWNER, tronWeb:built.tronWeb, recipient:TO });
  assert.match(multi.confirmation, /^EVIDENCE multisign [0-9a-f]{64}$/);
  const result = await flow.commit('tronWeb.trx.multiSign', multi.confirmation, { account:OWNER, tronWeb:built.tronWeb, adapter, verify });
  assert.equal(result.outcome, 'verified', result.evidence);
  assert.match(result.evidence, /未广播/);
  assert.equal(built.calls.multi, 1);
  assert.equal(built.calls.send, 0);
  assert.equal(flow.status('adapter.signTypedData').state, 'preview');
  assert.throws(() => flow.broadcast(), /REAL_BROADCAST_DISABLED/);
});

test('should reject multisign evidence when the recovered permission is not the preview permission', async () => {
  const flow = new FixedEvidenceOrchestrator();
  const built = tronWeb();
  built.tronWeb.trx.multiSign = async unsigned => utils.crypto.signTransaction(TEST_KEY, unsigned);
  const multi = await flow.prepare('tronWeb.trx.multiSign', { account:OWNER, tronWeb:built.tronWeb, recipient:TronWeb.address.fromHex(TO) });
  const result = await flow.commit('tronWeb.trx.multiSign', multi.confirmation, { account:OWNER, tronWeb:built.tronWeb, verify });
  assert.equal(result.outcome, 'mismatch');
  assert.equal(built.calls.send, 0);
});

test('should keep resource proposals sign-only and off the TRX permission and USDT paths', async () => {
  const proposal = new ResourceProposal();
  const built = tronWeb();
  let signs = 0;
  const wallet = { context:async () => ({ account:OWNER, network:'nile' }), sign:async tx => { signs++; return utils.crypto.signTransaction(TEST_KEY, tx); } };
  await assert.rejects(proposal.prepare({ kind:'TRX', tronWeb:built.tronWeb, account:OWNER, params:params() }), /质押、解锁、代理和回收/);
  const freeze = await proposal.prepare({ kind:'freeze', tronWeb:built.tronWeb, account:OWNER, params:params() });
  assert.equal(freeze.type, 'FreezeBalanceV2Contract');
  assert.equal(freeze.broadcastEnabled, false);
  assert.deepEqual(freeze.separateFrom, ['qr-trx', 'permission-tightening', 'nile-usdt']);
  assert.match(freeze.confirmation, /^RESOURCE-SIGN freeze [0-9a-f]{64}$/);
  assert.notEqual(freeze.confirmation, `SIGN ${freeze.txID}`);
  await assert.rejects(proposal.sign({ confirmation:`SIGN ${freeze.txID}`, wallet, verify }), /确认串/);
  assert.equal(signs, 0);
  const signed = await proposal.sign({ confirmation:freeze.confirmation, wallet, verify });
  assert.equal(signed.state, 'signed');
  assert.equal(signed.signatureEvidence.signers[0], OWNER);
  assert.equal(signed.tx.signature, undefined);
  assert.equal(signs, 1);
  assert.equal(built.calls.send, 0);
  assert.throws(() => proposal.broadcast(), /REAL_BROADCAST_DISABLED/);
  await assert.rejects(proposal.sign({ confirmation:freeze.confirmation, wallet, verify }), /请先生成/);
  assert.equal(signs, 1);
});

test('should build each resource contract from its own proposal and refuse a locked delegation', async () => {
  const built = tronWeb();
  for (const [kind, type] of [['unfreeze', 'UnfreezeBalanceV2Contract'], ['delegate', 'DelegateResourceContract'], ['undelegate', 'UnDelegateResourceContract']]) {
    const proposal = new ResourceProposal();
    const view = await proposal.prepare({ kind, tronWeb:built.tronWeb, account:OWNER, params:params({ resource:'BANDWIDTH' }) });
    assert.equal(view.type, type);
    assert.equal(view.parameter.resource, 'BANDWIDTH');
    assert.equal(view.broadcastEnabled, false);
  }
  built.tronWeb.transactionBuilder.delegateResource = async (amount, to, resource, from) => ({
    txID:'cd'.repeat(32),
    raw_data:{ contract:[{ type:'DelegateResourceContract', parameter:{ value:{ owner_address:from, receiver_address:to, balance:amount, resource, lock:true } } }] },
  });
  await assert.rejects(new ResourceProposal().prepare({ kind:'delegate', tronWeb:built.tronWeb, account:OWNER, params:params() }), /不锁定/);
  await assert.rejects(new ResourceProposal().prepare({ kind:'delegate', tronWeb:built.tronWeb, account:OWNER, params:params({ recipient:OWNER }) }), /不同于当前账户/);
});

test('should stop a declined resource signature without retrying or broadcasting', async () => {
  const proposal = new ResourceProposal();
  const built = tronWeb();
  let signs = 0;
  const wallet = { context:async () => ({ account:OWNER, network:'nile' }), sign:async () => { signs++; throw Error('Confirmation declined by user'); } };
  const view = await proposal.prepare({ kind:'unfreeze', tronWeb:built.tronWeb, account:OWNER, params:params() });
  await assert.rejects(proposal.sign({ confirmation:view.confirmation, wallet, verify }), /declined/);
  assert.equal(signs, 1);
  assert.equal(proposal.status().state, 'stopped');
  assert.equal(built.calls.send, 0);
  assert.equal((await proposal.cancel()).state, 'cancelled');
});

test('should reject evidence and resource confirmations inside the existing TRX flow and trial sign step', async () => {
  const { flow } = fixture();
  const preview = await flow.proposeTransfer();
  await assert.rejects(flow.sign(preview.id, `EVIDENCE message ${'ab'.repeat(32)}`), /Explicit proposal-specific/);
  await assert.rejects(flow.sign(preview.id, `RESOURCE-SIGN freeze ${'ab'.repeat(32)}`), /Explicit proposal-specific/);
  const registry = new CapabilityRegistry();
  const router = new SignerRouter({ registry });
  assert.throws(() => router.route('TronLink@4/nile', 'sign.message'), /verify-only|never routed|Message signing/);
  assert.throws(() => router.route('TronLink@4/nile', 'sign.multisig'), /Multisig/);
  assert.throws(() => router.route('TronLink@4/nile', 'broadcast'), /REAL_BROADCAST_DISABLED/);
  assert.equal(NILE_USDT, WATCH_ASSET_PARAMS.options.address);
});

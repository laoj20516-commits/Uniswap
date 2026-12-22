import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture, complete, OWNER, TO } from './fixture.mjs';
import { parseQR, NileNode, TronLinkSigner, snapshot } from '../src/index.mjs';
import { hash, copy, NILE_GENESIS } from '../src/policy.mjs';
import { seal } from '../src/transaction.mjs';

test('permission and transfer each require sign and submit, with solid readback between', async () => {
  const f = fixture(); const p = await f.flow.proposePermissions(f.target);
  assert.equal(p.proposal.atomic, false); assert.equal(f.wallet.calls, 0); assert.equal(f.node.submitCount, 0);
  await assert.rejects(f.flow.proposeTransfer(), /Previous stage/);
  await assert.rejects(f.flow.sign(p.id, 'yes'), /Explicit/);
  assert.equal((await complete(f.flow, p)).verified, true);
  const transfer = await f.flow.proposeTransfer();
  assert.equal(transfer.proposal.expected.value.amount, 1000000);
  assert.equal((await complete(f.flow, transfer)).verified, true);
  assert.equal(f.wallet.calls, 2); assert.equal(f.node.submitCount, 2);
  assert.equal((await f.node.solidAccount()).balance, 199000000);
  for (const [i,row] of f.flow.audit().entries()) {
    const {hash:actual, ...body} = row; assert.equal(actual, hash(body));
    assert.equal(row.previous, i === 0 ? null : f.flow.audit()[i-1].hash);
  }
  await assert.rejects(f.flow.proposeTransfer(), /replay/);
});

test('QR cannot carry permissions, calldata, mainnet, invalid checksum, unsafe amount or expiry', () => {
  const f = fixture();
  for (const change of [{permissions:{}}, {data:'attack'}, {network:'mainnet'}, {to:'TInvalid'}, {amountSun:'1.5'}, {amountSun:'9007199254740992'}, {expiresAt:f.clock.now}, {asset:'USDT'}])
    assert.throws(() => parseQR(JSON.stringify({...f.qr,...change}), f.clock.now));
  assert.throws(() => parseQR('https://evil.invalid'), /JSON/);
  assert.throws(() => parseQR('x'.repeat(2049)), /large/);
});

test('owner replacement, added keys, weaker threshold and operation expansion are refused', async () => {
  for (const modify of [t => t.owner.keys[0].address = TO, t => t.actives[0].keys.push({address:TO,weight:1}),
    t => t.actives[0].threshold = 0, t => t.actives[0].operations = 'ff'+'00'.repeat(31), t => t.actives.push(copy(t.actives[0]))]) {
    const f = fixture(); modify(f.target);
    await assert.rejects(f.flow.proposePermissions(f.target)); assert.equal(f.wallet.calls, 0);
  }
});

test('RPC string permission enums and numeric enums normalize identically', () => {
  const f = fixture(); const other = copy(f.account); other.owner_permission.type='Owner'; other.active_permission[0].type='Active';
  assert.deepEqual(snapshot(other, OWNER), snapshot(f.account, OWNER));
});

test('wallet rejection stops flow without retries or transfer', async () => {
  const f = fixture(); f.wallet.sign = async () => {throw 'Confirmation declined by user';};
  const p = await f.flow.proposePermissions(f.target);
  await assert.rejects(f.flow.sign(p.id, p.signConfirmation));
  assert.equal(f.flow.status()[0].state, 'stopped'); assert.equal(f.node.submitCount, 0);
  await assert.rejects(f.flow.sign(p.id, p.signConfirmation), /unavailable/);
  await assert.rejects(f.flow.proposeTransfer(), /Previous/);
});

test('wrong wallet or node network fails before wallet signing', async () => {
  const f = fixture(); f.wallet.context = async () => ({account:TO,network:'nile'});
  await assert.rejects(f.flow.proposeTransfer(), /Wallet/);
  f.wallet.context = async () => ({account:OWNER,network:'nile'}); f.node.identity = async () => 'mainnet';
  await assert.rejects(f.flow.proposeTransfer(), /network/); assert.equal(f.wallet.calls, 0);
});

test('wallet network switch during signing and stale permission snapshot stop submission', async () => {
  const f = fixture(); const p = await f.flow.proposeTransfer(); const original = f.wallet.sign;
  f.wallet.sign = async tx => {const signed = await original(tx); f.wallet.context = async () => ({account:TO,network:'nile'}); return signed;};
  await assert.rejects(f.flow.sign(p.id, p.signConfirmation), /Wallet/); assert.equal(f.node.submitCount, 0);
  const g = fixture(); const q = await g.flow.proposeTransfer();
  const changed = copy(g.account); changed.active_permission[0].operations = '00'.repeat(32);
  g.node.account = async () => changed;
  await assert.rejects(g.flow.sign(q.id, q.signConfirmation), /Permissions changed/);
});

test('tampered protobuf, multiple contracts and replaced recipient rejected before signing', async () => {
  for (const tamper of [tx => tx.raw_data_hex = '00', tx => tx.raw_data.contract.push(copy(tx.raw_data.contract[0])), tx => tx.raw_data.contract[0].parameter.value.to_address = OWNER]) {
    const f = fixture(); const build = f.node.build.bind(f.node);
    f.node.build = async (...args) => {const tx = await build(...args); tamper(tx); return tx;};
    await assert.rejects(f.flow.proposeTransfer()); assert.equal(f.wallet.calls, 0);
  }
});

test('wallet cannot replace the reviewed transaction even with a valid signature', async () => {
  const f = fixture(); const original = f.wallet.sign;
  f.wallet.sign = tx => {tx.raw_data.contract[0].parameter.value.to_address=OWNER; return original(seal(tx.raw_data));};
  const p = await f.flow.proposeTransfer(); await assert.rejects(f.flow.sign(p.id, p.signConfirmation), /differs/);
});

test('invalid signature rejected and signature never treated as submission', async () => {
  const f = fixture(); const p = await f.flow.proposeTransfer();
  f.wallet.sign = async tx => ({...tx,signature:['00'.repeat(65)]});
  await assert.rejects(f.flow.sign(p.id,p.signConfirmation)); assert.equal(f.node.submitCount,0);
});

test('proposal expiry and cancellation prevent signing', async () => {
  const f = fixture(); const p = await f.flow.proposeTransfer(); f.clock.now += 60001;
  await assert.rejects(f.flow.sign(p.id,p.signConfirmation), /expired/);
  const g = fixture(); const q = await g.flow.proposeTransfer(); g.flow.cancel(q.id);
  await assert.rejects(g.flow.sign(q.id,q.signConfirmation), /unavailable/);
});

test('separate submit confirmation and duplicate/concurrent suppression', async () => {
  const f = fixture(); const p = await f.flow.proposeTransfer();
  const [one,two] = await Promise.allSettled([f.flow.sign(p.id,p.signConfirmation), f.flow.sign(p.id,p.signConfirmation)]);
  assert.equal(one.status,'fulfilled'); assert.equal(two.status,'rejected'); assert.equal(f.wallet.calls,1);
  await assert.rejects(f.flow.submit(p.id,'yes'), /Explicit/); assert.equal(f.node.submitCount,0);
  await f.flow.submit(p.id, one.value.submitConfirmation);
  await assert.rejects(f.flow.submit(p.id, one.value.submitConfirmation), /unavailable/);
});

test('missing solid receipt remains pending and failed execution never verifies', async () => {
  const f = fixture(); const p = await f.flow.proposeTransfer(); const s = await f.flow.sign(p.id,p.signConfirmation);
  await f.flow.submit(p.id,s.submitConfirmation);
  const receipt = f.node.receipt.bind(f.node); f.node.receipt = async () => ({});
  assert.deepEqual(await f.flow.reconcile(p.id), {verified:false});
  f.node.receipt = async id => ({...await receipt(id),result:'FAILED'});
  await assert.rejects(f.flow.reconcile(p.id), /execution failed/);
  assert.equal(f.flow.status()[0].state,'pending');
});

test('permission mismatch on solid readback blocks transfer proposal', async () => {
  const f = fixture(); const p = await f.flow.proposePermissions(f.target);
  const s = await f.flow.sign(p.id,p.signConfirmation); await f.flow.submit(p.id,s.submitConfirmation);
  f.node.solidAccount = async () => f.account;
  await assert.rejects(f.flow.reconcile(p.id), /permission readback/);
  await assert.rejects(f.flow.proposeTransfer(), /Previous/);
});

test('later transfer failure preserves confirmed permissions; no automatic rollback', async () => {
  const f = fixture(); await complete(f.flow, await f.flow.proposePermissions(f.target));
  const p = await f.flow.proposeTransfer(); f.wallet.sign = async () => {throw Error('declined');};
  await assert.rejects(f.flow.sign(p.id,p.signConfirmation));
  assert.equal((await f.node.solidAccount()).active_permission[0].operations,f.target.actives[0].operations);
  assert.equal(f.node.submitCount,1);
});

test('real and arbitrary broadcast callbacks are unreachable even after two confirmations', async () => {
  const f = fixture(); let called=0;
  const proxy = new Proxy(f.node, {get(target, key) { if (key==='broadcast') return () => {called++;}; const v=target[key]; return typeof v==='function' ? v.bind(target) : v; }});
  const flow = f.makeFlow({node:proxy}); const p = await flow.proposeTransfer(); const s = await flow.sign(p.id,p.signConfirmation);
  await assert.rejects(flow.submit(p.id,s.submitConfirmation), /REAL_BROADCAST_DISABLED/);
  assert.equal(called,0); assert.equal(flow.status()[0].state,'submission-unknown');
  await assert.rejects(flow.submit(p.id,s.submitConfirmation), /unavailable/);
  assert.throws(() => new NileNode().broadcast(), /REAL_BROADCAST_DISABLED/);
});

test('Nile client only reads/builds and checks genesis; TronLink rejects other networks', async () => {
  const calls=[]; const node = new NileNode({fetchImpl:async (url, req) => {calls.push({url,body:JSON.parse(req.body)}); return {ok:true,json:async () => ({blockID:NILE_GENESIS})};}});
  assert.equal(await node.identity(),NILE_GENESIS);
  assert.match(calls[0].url,/^https:\/\/nile.trongrid.io\/walletsolidity\/getblockbynum$/);
  assert.equal(calls[0].body.num,0);
  const mainnetGenesis = '00000000000000001ebf88508a03865c71d452e25f4d51194196a1d22b6653dc';
  await assert.rejects(new TronLinkSigner({ready:true,defaultAddress:{hex:OWNER},fullNode:{host:'https://nile.trongrid.io'},trx:{getBlockByNumber:async () => ({blockID:mainnetGenesis})}}).context(), /Nile/);
});

test('permission multisig accounts and expired signed proposals stop before submission', async () => {
  const f = fixture(); const changed = copy(f.account); changed.owner_permission.keys.push({address:TO,weight:1});
  f.node.account = async () => changed;
  await assert.rejects(f.flow.proposeTransfer(), /multisig/);
  const g = fixture(); const p = await g.flow.proposeTransfer(); const s = await g.flow.sign(p.id,p.signConfirmation);
  g.clock.now += 60001;
  await assert.rejects(g.flow.submit(p.id,s.submitConfirmation), /expired/); assert.equal(g.node.submitCount,0);
});

test('receipt from another transaction and unfinalized height cannot pass acceptance', async () => {
  const f = fixture(); const p = await f.flow.proposeTransfer(); const s = await f.flow.sign(p.id,p.signConfirmation);
  await f.flow.submit(p.id,s.submitConfirmation); const receipt = f.node.receipt.bind(f.node);
  f.node.receipt = async id => ({...await receipt(id),id:'f'.repeat(64)});
  await assert.rejects(f.flow.reconcile(p.id), /txID mismatch/);
  f.node.receipt = receipt; f.node.solidHead = async () => ({block_header:{raw_data:{number:1}}});
  await assert.rejects(f.flow.reconcile(p.id), /not solid/);
});

test('mutating a returned preview or audit copy cannot change the signed amount', async () => {
  const f = fixture(); const p = await f.flow.proposeTransfer();
  p.proposal.expected.value.amount=999; p.proposal.tx.raw_data.contract[0].parameter.value.amount=999;
  const audit = f.flow.audit(); audit[0].data.amountSun='999';
  await complete(f.flow,p);
  assert.equal((await f.node.solidAccount()).balance,199000000);
  assert.equal(f.flow.audit()[0].data.amountSun,'1000000');
  assert.equal(f.flow.audit().at(-1).data.simulated,true);
});

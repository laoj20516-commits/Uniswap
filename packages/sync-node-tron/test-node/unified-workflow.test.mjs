import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {harness,A,B,S,KEY_B,KEY_S} from './helpers/unified-workflow-harness.mjs';
import {canonical,digest,approvalMessage} from '../scripts/unified-workflow/policy.mjs';
import {Trx} from '../scripts/unified-workflow/tron-adapters.mjs';
import {ethers} from '../scripts/unified-workflow/tron-adapters.mjs';

test('canonical hashing rejects ambiguous values and is independent of property order',()=>{
 assert.equal(digest({b:2,a:1}),digest({a:1,b:2}));
 for(const value of [{a:undefined},{a:NaN},{a:1.5},[,1],new Date(),JSON.parse('{"__proto__":{}}')])assert.throws(()=>canonical(value));
 const sparse=[,1];sparse.extra=2;assert.throws(()=>canonical(sparse));const symbol={a:1};symbol[Symbol('x')]=1;assert.throws(()=>canonical(symbol));
});
test('should report a signer that already holds Owner authority as not ready without throwing',async t=>{
 const h=harness();t.after(()=>h.store.close());
 const fresh=await h.services.readAccount(A);assert.equal(fresh.ready,true);assert.equal(fresh.action,'ADD');assert.equal(fresh.permissionId,3);
 h.account.owner_permission.keys=[{address:A,weight:1},{address:S,weight:1}];
 const conflict=await h.services.readAccount(A);assert.equal(conflict.signerHasOtherAuthority,true);assert.equal(conflict.ready,false);assert.match(conflict.reason,/already holds/);
 await assert.rejects(()=>h.engine.prepareActivation(h.request,{...h.session,ownerFingerprint:conflict.ownerFingerprint}),/fresh independent signer/);
 assert.equal(h.sent.length,0);assert.equal(h.signerCalls,0);
});
test('expired idle workflow is retired locally so the Owner can prepare a fresh plan',async t=>{
 const h=harness({allowBroadcast:false});t.after(()=>h.store.close());
 const first=await h.engine.prepareActivation(h.request,h.session);
 h.clock.now=first.plan.policy.expiresAt+1;
 h.session.expiresAt=h.clock.now+3600000;
 assert.equal(h.engine.currentWorkflow(h.session),null);
 const kept=h.engine.get(first.id,h.session);
 assert.equal(kept.localBlockedReason,'LOCALLY_REVOKED');
 assert.equal(kept.state,'FAILED');
 const second=await h.engine.prepareActivation({...h.request,policy:{...h.request.policy,expiresAt:h.clock.now+3600000},proof:{...h.request.proof,requestId:'proof-request-2'}},h.session);
 assert.notEqual(second.id,first.id);
 assert.equal(second.localBlockedReason,'INITIALIZATION_REQUIRED');
 assert.equal(second.plan.prepared.action,'ADD');
 assert.equal(h.sent.length,0);
 assert.equal(h.signerCalls,0);
});
test('activation is dry-run by default and runtime broadcast switch is separately required',async t=>{
 const h=harness({allowBroadcast:false});t.after(()=>h.store.close());const v=await h.engine.prepareActivation(h.request,h.session);const approval=await h.approve(v);
 const out=await h.engine.activateIndependentSigner(v.id,{approval},h.session);assert.equal(out.dryRun,true);assert.equal(h.signerCalls,0);assert.equal(h.sent.length,0);
 await assert.rejects(()=>h.engine.activateIndependentSigner(v.id,{approval,signedOwnerTransaction:h.signedOwner(v),dryRun:false},h.session),/disabled/);
});
test('false approval cannot reach owner transaction or broadcast',async t=>{
 const h=harness();t.after(()=>h.store.close());const v=await h.engine.prepareActivation(h.request,h.session);h.services.verifyApproval=async()=>false;
 await assert.rejects(()=>h.engine.activateIndependentSigner(v.id,{approval:awaitableApproval(v),dryRun:false},h.session),/approval rejected/);assert.equal(h.sent.length,0);
});
function awaitableApproval(v){return{planHash:v.planHash,signatures:[]};}
test('real Owner message verification refuses unrelated keys, scope changes, duplicate signatures and stale snapshots',async t=>{
 const h=harness();t.after(()=>h.store.close());const v=await h.engine.prepareActivation(h.request,h.session),approval=await h.approve(v);
 const activate=a=>h.engine.activateIndependentSigner(v.id,{approval:a,dryRun:false,signedOwnerTransaction:h.signedOwner(v)},h.session);
 await assert.rejects(()=>activate({...approval,planHash:'0'.repeat(64)}),/bind/);
 await assert.rejects(()=>activate({...approval,signatures:[...approval.signatures,...approval.signatures]}),/Duplicate/);
 const bad=await Trx.signMessageV2(approvalMessage(v.plan),KEY_B);await assert.rejects(()=>activate({...approval,signatures:[bad]}),/Owner/);
 h.account.owner_permission.threshold=2;await assert.rejects(()=>activate(approval),/changed/);assert.equal(h.sent.length,0);
});
test('actual protobuf and recovered signatures gate activation, then standing execution is idempotent',async t=>{
 const h=harness();t.after(()=>h.store.close());const active=await h.activate();assert.equal(active.state,'STANDING_ACTIVE');assert.equal(h.sent.length,2);assert.equal(h.signerCalls,1);
 assert.deepEqual(active.events.slice(-2).map(e=>e.stage),['SIGNER_VERIFIED','STANDING_ACTIVE']);
 assert.equal(active.signerActivation.status,'STANDING_ACTIVE');
 assert.equal(active.signerActivation.permissionVerified,true);
 assert.equal(active.signerActivation.signerVerified,true);
 assert.equal(active.signerActivation.signerAddress,S);
 assert.equal(active.signerActivation.permissionId,active.plan.prepared.permissionId);
 const dry=await h.engine.execute(active.id,h.transfer(),h.session);assert.equal(dry.status,'DRY_RUN');assert.equal(h.sent.length,2);
 const out=await h.engine.execute(active.id,h.transfer(),h.session,{dryRun:false});assert.equal(out.status,'COMPLETED');assert.equal(h.sent.length,3);
 assert.equal(out.operation.authorization.method,'STANDING_POLICY');assert.equal(h.store.get(active.id).initializationAuthorization.method,'OWNER_SIGNATURES');assert.equal(h.store.operations(active.id).find(o=>o.id.includes(':proof:')).authorization.method,'OWNER_INITIALIZATION');
 const again=await h.engine.execute(active.id,h.transfer(),h.session,{dryRun:false});assert.equal(again.operation.txID,out.operation.txID);assert.equal(h.sent.length,3);
 await assert.rejects(()=>h.engine.execute(active.id,{...h.transfer(),amount:'11'},h.session,{dryRun:false}),/terms changed/);
});
test('signed Owner transaction mutation is rejected before any broadcast',async t=>{
 const h=harness();t.after(()=>h.store.close());const v=await h.engine.prepareActivation(h.request,h.session);const signed=h.signedOwner(v);signed.raw_data.contract[0].parameter.value.owner.keys[0].address=B;
 const approval=await h.approve(v);await assert.rejects(()=>h.engine.activateIndependentSigner(v.id,{approval,signedOwnerTransaction:signed,dryRun:false},h.session),/differs/);assert.equal(h.sent.length,0);
});
test('false receipt or false permission readback never activates a signer',async t=>{
 const h=harness();t.after(()=>h.store.close());h.services.requireConfirmed=async()=>false;
 const v=await h.engine.prepareActivation(h.request,h.session);
 const approval=await h.approve(v);
 await assert.rejects(()=>h.engine.activateIndependentSigner(v.id,{approval,signedOwnerTransaction:h.signedOwner(v),dryRun:false},h.session),/confirmed/);assert.equal(h.signerCalls,0);assert.equal(h.sent.length,1);
 assert.notEqual(h.engine.get(v.id,h.session).state,'STANDING_ACTIVE');
});
test('budget, session, recipient, permission revocation and expiry block signing',async t=>{
 const h=harness();t.after(()=>h.store.close());const active=await h.activate();
 await assert.rejects(()=>h.engine.execute(active.id,{...h.transfer(),recipient:S},h.session,{dryRun:false}),/policy/);
 await assert.rejects(()=>h.engine.execute(active.id,h.transfer(),{...h.session,owner:B},{dryRun:false}),/session/);
 h.account.active_permission[1].operations='0'.repeat(64);await assert.rejects(()=>h.engine.execute(active.id,h.transfer(),h.session,{dryRun:false}),/permission/);
 assert.equal(h.signerCalls,1);
});
test('response loss is reconciled after store restart without re-signing or re-broadcasting',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'wf25-'));const h=harness({file:path.join(dir,'state.sqlite')});t.after(()=>{h.store.close();fs.rmSync(dir,{recursive:true,force:true});});
 const view=await h.engine.prepareActivation(h.request,h.session),approval=await h.approve(view);const broadcast=h.chain.broadcastOnce;h.chain.broadcastOnce=async tx=>{await broadcast(tx);return{result:null};};
 const pending=await h.engine.activateIndependentSigner(view.id,{approval,signedOwnerTransaction:h.signedOwner(view),dryRun:false},h.session);assert.equal(pending.operation.state,'PENDING');assert.equal(h.sent.length,1);
 h.reopen();await h.engine.reconcile(view.id,view.id+':permission',h.session);h.chain.broadcastOnce=broadcast;
 const active=await h.engine.activateIndependentSigner(view.id,{dryRun:false},h.session);assert.equal(active.state,'STANDING_ACTIVE');assert.equal(h.sent.length,2);assert.equal(h.signerCalls,1);
});
test('permission readback must be explicit evidence; false is never activation',async t=>{
 const h=harness();t.after(()=>h.store.close());h.services.verifyPermission=async()=>false;
 const v=await h.engine.prepareActivation(h.request,h.session),approval=await h.approve(v);
 await assert.rejects(()=>h.engine.activateIndependentSigner(v.id,{approval,signedOwnerTransaction:h.signedOwner(v),dryRun:false},h.session),/readback/);
 assert.equal(h.sent.length,1);assert.equal(h.signerCalls,0);assert.notEqual(h.engine.get(v.id,h.session).state,'STANDING_ACTIVE');
});
test('wrong independent key and changed protobuf are refused before proof broadcast',async t=>{
 const h=harness();t.after(()=>h.store.close());h.signer.signDigest=async id=>new ethers.SigningKey('0x'+KEY_B).sign('0x'+id).serialized.slice(2);
 await assert.rejects(()=>h.activate(),/threshold/);assert.equal(h.sent.length,1);
 const other=harness();t.after(()=>other.store.close());const original=other.services.signTransfer;
 other.services.signTransfer=async(...args)=>{const tx=await original.apply(other.services,args);tx.raw_data.contract[0].parameter.value.contract_address=B;return tx;};
 await assert.rejects(()=>other.activate(),/differs/);assert.equal(other.sent.length,1);
});
test('a success-looking receipt without the exact token event or confirmed-block membership fails',async t=>{
 for(const missing of ['event','block']){
  const h=harness();t.after(()=>h.store.close());const http=h.chain.http;
  h.chain.http=async(ep,body)=>{const out=await http(ep,body);if(missing==='event'&&ep==='walletsolidity/gettransactioninfobyid'&&out.log?.length)out.log=[];if(missing==='block'&&ep==='walletsolidity/getblockbynum')out.transactions=[];return out;};
  await assert.rejects(()=>h.activate(),missing==='event'?/Transfer/:/block/);
 }
});
test('concurrent duplicate requests sign and broadcast only one durable transaction',async t=>{
 const h=harness();t.after(()=>h.store.close());const active=await h.activate();
 const results=await Promise.all([h.engine.execute(active.id,h.transfer('same-request'),h.session,{dryRun:false}),h.engine.execute(active.id,h.transfer('same-request'),h.session,{dryRun:false})]);
 assert.ok(results.some(r=>r.status==='COMPLETED'));assert.equal(h.sent.length,3);assert.equal(h.signerCalls,2);
 const op=h.store.operation(active.id+':execute:same-request');assert.equal(op.state,'COMPLETED');assert.equal(op.prepared.tx.txID,op.txID);
});
test('proof consumes total budget and both dry-run/live refuse an exhausted allowance',async t=>{
 const h=harness();t.after(()=>h.store.close());Object.assign(h.request.policy,{maxPerTransaction:'10',maxTotal:'11'});const active=await h.activate();
 await h.engine.execute(active.id,h.transfer('budget-request'),h.session,{dryRun:false});
 for(const dryRun of [true,false])await assert.rejects(()=>h.engine.execute(active.id,{...h.transfer('extra-request'),amount:'1'},h.session,{dryRun}),/budget/);
 assert.equal(h.sent.length,3);assert.equal(h.signerCalls,2);
});
test('execution count, fee ceiling, canonical amounts and policy expiry are enforced',async t=>{
 const h=harness();t.after(()=>h.store.close());h.request.policy.maxExecutions=2;const active=await h.activate();
 await assert.rejects(()=>h.engine.execute(active.id,{...h.transfer(),feeLimitSun:100000001},h.session,{dryRun:false}),/fee/);
 await assert.rejects(()=>h.engine.execute(active.id,{...h.transfer(),amount:'010'},h.session,{dryRun:false}),/canonical/);
 await h.engine.execute(active.id,h.transfer(),h.session,{dryRun:false});
 await assert.rejects(()=>h.engine.execute(active.id,h.transfer('count-exceeded'),h.session,{dryRun:false}),/budget/);
 h.clock.now+=3600001;h.session.expiresAt=h.clock.now+10000;
 await assert.rejects(()=>h.engine.execute(active.id,h.transfer('after-expiry'),h.session,{dryRun:false}),/expired/);assert.equal(h.signerCalls,2);
});
test('network mismatch and expired Owner approval never sign or broadcast',async t=>{
 const h=harness();t.after(()=>h.store.close());h.chain.assertChain=async()=>1;
 await assert.rejects(()=>h.engine.prepareActivation(h.request,h.session),/Nile/);assert.equal(h.sent.length,0);
 const other=harness();t.after(()=>other.store.close());const view=await other.engine.prepareActivation(other.request,other.session),approval=await other.approve(view);other.clock.now+=300001;
 await assert.rejects(()=>other.engine.activateIndependentSigner(view.id,{approval,signedOwnerTransaction:other.signedOwner(view),dryRun:false},other.session),/expired/);assert.equal(other.sent.length,0);
});
test('local retirement preserves history and blocks old standing execution',async t=>{
 const h=harness();t.after(()=>h.store.close());const active=await h.activate();const row=h.engine.retire(active.id,h.session);assert.equal(row.state,'FAILED');assert.ok(row.revokedAt);
 await assert.rejects(()=>h.engine.execute(active.id,h.transfer(),h.session,{dryRun:false}),/revoked/);assert.equal(h.sent.length,2);
});
test('signer already carrying Owner authority is not silently treated as Active-only',async t=>{
 const h=harness();t.after(()=>h.store.close());h.account.owner_permission.keys=[{address:S,weight:1}];
 await assert.rejects(()=>h.engine.prepareActivation(h.request,h.session),/fresh independent signer/);assert.equal(h.sent.length,0);
});
test('confirmed execution failure is terminal, preserves budget and never activates',async t=>{
 const h=harness();t.after(()=>h.store.close());const broadcast=h.chain.broadcastOnce;
 h.chain.broadcastOnce=async tx=>{const out=await broadcast(tx);if(tx.raw_data.contract[0].type==='TriggerSmartContract'){const row=h.confirmed.get(tx.txID);row.transaction.ret[0].contractRet='OUT_OF_ENERGY';row.info.result='FAILED';row.info.receipt.result='OUT_OF_ENERGY';row.info.log=[];}return out;};
 const row=await h.activate();assert.equal(row.state,'FAILED');assert.equal(row.operation.state,'REJECTED');assert.equal(h.sent.length,2);assert.ok(row.operation.receipt.failed);
 assert.equal(h.store.operations(row.id).filter(op=>op.kind==='TRANSFER').length,1);
});
test('an existing Active signer cannot approve a new Owner initialization policy',async t=>{
 const h=harness();t.after(()=>h.store.close());const old=await h.activate();h.engine.retire(old.id,h.session);
 const view=await h.engine.prepareActivation(h.request,h.session);assert.equal(view.plan.prepared.action,'REUSE');
 const activeSignature=await Trx.signMessageV2(approvalMessage(view.plan),KEY_S);
 await assert.rejects(()=>h.engine.activateIndependentSigner(view.id,{approval:{planHash:view.planHash,signatures:[activeSignature]},dryRun:false},h.session),/Owner/);assert.equal(h.sent.length,2);
});
test('session revocation during signing stops the later broadcast',async t=>{
 const h=harness();t.after(()=>h.store.close());const active=await h.activate();const sign=h.services.signTransfer;
 h.services.signTransfer=async(...args)=>{const tx=await sign.apply(h.services,args);h.session.revokedAt=h.clock.now;return tx;};
 await assert.rejects(()=>h.engine.execute(active.id,h.transfer(),h.session,{dryRun:false}),/session/);assert.equal(h.sent.length,2);
});

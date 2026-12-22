import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createOwnerSigningGateway} from '../server/owner-signing-gateway.mjs';
import {createOwnerSigningSubmission} from '../server/owner-signing-submission.mjs';
import {harness,A} from '../../sync-node-tron/test-node/helpers/unified-workflow-harness.mjs';
import {pairedDevice} from '../../sync-node-tron/test-node/helpers/paired-device.mjs';
import {createDeviceApprovalGate,createV24DeviceRegistry} from '../../sync-node-tron/scripts/unified-workflow/device-approval.mjs';
import {digest} from '../../sync-node-tron/scripts/unified-workflow/policy.mjs';

async function fixture(t,{enabled=true}={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'r537-submit-')),device=pairedDevice(dir);let h;
 const deviceGate=createDeviceApprovalGate({registry:createV24DeviceRegistry({stateFile:device.stateFile}),deviceOwners:{[device.deviceId]:[A]},requireBinding:true,now:()=>h.clock.now});
 h=harness({deviceGate});
 const vault={status:()=>({configured:true,owner:A,vaultId:'fixture-vault'}),custodyOptions:async()=>({}),sealCustody:async(_r,_b,protect)=>protect(Buffer.alloc(32)),async signCustody(plan,_sealed,_binding,_protection,before){await before();return {approval:await h.approve({plan,planHash:digest(plan)}),signedOwnerTransaction:h.signedOwner({plan})};}};
 const gateway=createOwnerSigningGateway({file:path.join(dir,'gateway.sqlite'),vault,engine:h.engine,services:h.services,deviceGate,protection:{kind:'KMS',protect:async()=>({opaque:'fixture'}),unprotect:async()=>Buffer.alloc(32)},now:()=>h.clock.now});
 const config={file:path.join(dir,'submission.sqlite'),gateway,engine:h.engine,services:h.services,deviceGate,allowBroadcast:enabled,now:()=>h.clock.now};let service=createOwnerSigningSubmission(config);
 t.after(()=>{service.close();gateway.close();h.store.close();assert.equal(path.dirname(path.resolve(dir)),path.resolve(os.tmpdir()));fs.rmSync(dir,{recursive:true,force:true});});
 const v=await h.engine.prepareActivation(h.request,h.session);
 const g=await gateway.options({workflowIds:[v.id],expiresAt:h.clock.now+240000},h.session);
 const approved=await gateway.commit(g.grant.id,{response:{},consentToContinuousServerCustody:true,deviceApproval:device.approve({plan:g.plan,planHash:g.planHash},{workflowId:g.plan.id,nonce:g.nonce})},h.session);
 const signed=await gateway.signWithToken(g.grant.id,{workflowId:v.id,planHash:v.planHash},approved.grantToken);
 const approval=device.approve(v,{workflowId:v.id,expiresAt:h.clock.now+120000});
 const input={planHash:v.planHash,transactionId:signed.signedOwnerTransaction.txID,approveBroadcast:true,deviceApproval:approval};
 return {h,v,g,gateway,signed,input,dir,device,get service(){return service;},reopen(){service.close();service=createOwnerSigningSubmission(config);},broadcast:()=>service.broadcast(signed.requestId,input,h.session)};
}
test('gateway signed result activates through two exact approvals then executes bounded independent transfer',async t=>{
 const f=await fixture(t);assert.equal(f.h.sent.length,0);
 const pending=await f.broadcast();assert.equal(pending.state,'AWAITING_PROOF_APPROVAL');assert.equal(f.h.sent.length,1);assert.equal(f.h.sent[0].txID,f.input.transactionId);
 await assert.rejects(f.h.engine.activateIndependentSigner(f.v.id,{dryRun:false},f.h.session),/exact proof/);assert.equal(f.h.sent.length,1);
 for(const patch of [{transactionId:'wrong'},{approveBroadcast:false},{planHash:'wrong'}])await assert.rejects(f.service.proof(f.signed.requestId,{planHash:f.v.planHash,transactionId:pending.proofPreview.transactionId,approveBroadcast:true,...patch},f.h.session));
 f.reopen();const active=await f.service.proof(f.signed.requestId,{planHash:f.v.planHash,transactionId:pending.proofPreview.transactionId,approveBroadcast:true},f.h.session);
 assert.equal(active.state,'ACTIVE');assert.equal(f.h.sent.length,2);assert.equal(f.h.sent[1].txID,pending.proofPreview.transactionId);
 await assert.rejects(f.broadcast());await assert.rejects(f.service.proof(f.signed.requestId,{planHash:f.v.planHash,transactionId:pending.proofPreview.transactionId,approveBroadcast:true},f.h.session));
 const input={transfer:f.h.transfer('gateway-transfer'),policyHash:active.policyHash,dryRun:true};await f.service.execute(active.id,input,f.h.session);assert.equal(f.h.sent.length,2);
 await assert.rejects(f.service.execute(active.id,{...input,dryRun:false},f.h.session));
 const transfer=await f.service.execute(active.id,{...input,dryRun:false,approveBroadcast:true},f.h.session);assert.equal(transfer.status,'COMPLETED');assert.equal(f.h.sent.length,3);
 await f.service.execute(active.id,{...input,dryRun:false,approveBroadcast:true},f.h.session);assert.equal(f.h.sent.length,3);
});
test('runtime default off, mismatched transaction, missing approval and wrong Owner never broadcast',async t=>{
 const off=await fixture(t,{enabled:false});await assert.rejects(off.broadcast(),/disabled/);assert.equal(off.h.sent.length,0);
 const f=await fixture(t);
 for(const patch of [{transactionId:'wrong'},{planHash:'wrong'},{approveBroadcast:false},{deviceApproval:null}])await assert.rejects(f.service.broadcast(f.signed.requestId,{...f.input,...patch},f.h.session));
 await assert.rejects(f.service.broadcast(f.signed.requestId,f.input,{...f.h.session,owner:'41'+'00'.repeat(20)}));assert.equal(f.h.sent.length,0);
});
test('response loss after permission broadcast reconciles receipt without resubmission',async t=>{
 const f=await fixture(t),original=f.h.chain.broadcastOnce;
 f.h.chain.broadcastOnce=async tx=>{await original(tx);throw Error('lost response');};
 await assert.rejects(f.broadcast(),/reconciliation/);assert.equal(f.h.sent.length,1);f.reopen();await assert.rejects(f.broadcast());
 const recovered=await f.service.reconcile(f.signed.requestId,f.h.session);assert.equal(recovered.state,'AWAITING_PROOF_APPROVAL');assert.equal(f.h.sent.length,1);
 f.h.chain.broadcastOnce=original;
 await f.service.proof(f.signed.requestId,{planHash:f.v.planHash,transactionId:recovered.proofPreview.transactionId,approveBroadcast:true},f.h.session);assert.equal(f.h.sent.length,2);
});
test('concurrent permission submissions cannot send twice',async t=>{
 const f=await fixture(t);const results=await Promise.allSettled([f.broadcast(),f.broadcast()]);assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(f.h.sent.length,1);
});
test('grant revocation after signing blocks initial broadcast',async t=>{
 const f=await fixture(t);f.gateway.revoke(f.g.grant.id,f.h.session);await assert.rejects(f.broadcast());assert.equal(f.h.sent.length,0);
});

test('fresh device consent can authorize the exact proof after the original prompt expires',async t=>{
 const f=await fixture(t),pending=await f.broadcast();f.h.clock.now+=130000;
 const v=await f.service.devicePlan(f.signed.requestId,f.h.session);
 const deviceApproval=f.device.approve(v,{workflowId:v.id,expiresAt:f.h.clock.now+100000});
 const active=await f.service.proof(f.signed.requestId,{planHash:f.v.planHash,transactionId:pending.proofPreview.transactionId,approveBroadcast:true,deviceApproval},f.h.session);
 assert.equal(active.state,'ACTIVE');assert.equal(f.h.sent.length,2);
});

test('revocation during final transaction validation is rechecked immediately before node submission',async t=>{
 const f=await fixture(t),original=f.h.services.validateOwnerTransaction;let count=0;
 f.h.services.validateOwnerTransaction=async(...args)=>{const out=await original(...args);if(++count===3)f.gateway.revoke(f.g.grant.id,f.h.session);return out;};
 await assert.rejects(f.broadcast());assert.equal(count,3);assert.equal(f.h.sent.length,0);
});
test('proof response loss completes from its receipt without sending a second proof',async t=>{
 const f=await fixture(t),pending=await f.broadcast(),original=f.h.chain.broadcastOnce;
 f.h.chain.broadcastOnce=async tx=>{await original(tx);throw Error('lost proof response');};
 await assert.rejects(f.service.proof(f.signed.requestId,{planHash:f.v.planHash,transactionId:pending.proofPreview.transactionId,approveBroadcast:true},f.h.session));assert.equal(f.h.sent.length,2);
 f.reopen();const out=await f.service.reconcile(f.signed.requestId,f.h.session);assert.equal(out.state,'ACTIVE');assert.equal(f.h.sent.length,2);
});

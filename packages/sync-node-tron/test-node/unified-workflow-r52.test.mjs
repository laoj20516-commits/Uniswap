import test from 'node:test';import assert from 'node:assert/strict';
import fs from 'node:fs';import {randomBytes} from 'node:crypto';
import {A,B,KEY_A} from './helpers/unified-workflow-harness.mjs';
import {unifiedPasswordLab,ORIGIN as origin} from './helpers/password-vault-lab.mjs';
import {canonical,walletSessionMessage} from '../scripts/unified-workflow/policy.mjs';
import {Trx} from '../scripts/unified-workflow/tron-adapters.mjs';
// R5.2 dual channel under R5.35: vault channel = PASSWORD_V1 unlockToken, device channel = DeviceApproval.
const setup=(t,options)=>unifiedPasswordLab(t,options);
test('R5.2: both channels unlock once, independently verify three signatures, then separately approve chain initialization',async t=>{
 const s=await setup(t);const c=await s.unified.authorize(s.o.context.id,s.input(),s.h.session);
 assert.equal(c.status,'READY_FOR_BROADCAST');assert.equal(s.unlocks,1);assert.equal(s.h.sent.length,0);assert.deepEqual(c.signatureEvidence,{sessionVerified:true,approvalVerified:true,transactionVerified:true,transactionId:s.view.plan.prepared.permissionTransaction.txID});
 assert.doesNotMatch(JSON.stringify(c),/prf|privateKey|loginSignature|signedOwnerTransaction|unlockToken/i);assert.ok(!JSON.stringify(c).includes(s.unlockToken));
 const out=await s.unified.broadcast(c.id,s.broadcast(),s.h.session);assert.equal(out.context.status,'AUTOMATION_ACTIVE');assert.equal(s.h.sent.length,2);assert.equal(s.unlocks,1);
 await s.h.engine.execute(s.view.id,s.h.transfer(),s.h.session,{dryRun:false});assert.equal(s.unlocks,1);assert.equal(s.h.sent.length,3);
 await assert.rejects(()=>s.unified.broadcast(c.id,s.broadcast(),s.h.session),/already consumed/);assert.equal(s.h.sent.length,3);
});
test('R5.2: wrong device, workflow, nonce, owner, plan or incomplete action approval never unlocks',async t=>{
 const s=await setup(t);const base=s.input();
 for(const patch of [{deviceApproval:{...base.deviceApproval,workflowId:'wrong'}},{deviceApproval:{...base.deviceApproval,nonce:'a'.repeat(32)}},{deviceApproval:{...base.deviceApproval,ownerAddress:B}},{deviceApproval:{...base.deviceApproval,deviceId:'f'.repeat(64)}},{planHash:'f'.repeat(64)},{approvedActions:['SESSION_LOGIN']}])await assert.rejects(()=>s.unified.authorize(s.o.context.id,{...base,...patch},s.h.session));
 assert.equal(s.unlocks,0);assert.equal(s.h.sent.length,0);
});
test('R5.2: unpairing immediately prevents authorization',async t=>{
 const s=await setup(t);fs.writeFileSync(s.device.stateFile,JSON.stringify({devices:{}}));await assert.rejects(()=>s.unified.authorize(s.o.context.id,s.input(),s.h.session),/not paired/);assert.equal(s.unlocks,0);
});
// The R5.1 WebAuthn assertion checks (origin, rpId, UV, signature, PRF) have no counterpart once the vault channel is
// the PASSWORD_V1 unlock session; their R5.35 equivalents are a missing, forged, locked or signed-out unlock token,
// a Passkey-only body, and an expired authorization.
for(const scenario of ['passkey-body','missing-token','forged-token','locked-token','owner-signed-out','expired'])test('R5.2: rejects '+scenario+' without broadcast',async t=>{
 const s=await setup(t);const input=s.input();
 if(scenario==='passkey-body'){delete input.unlockToken;input.response={id:'legacy-passkey'};}
 if(scenario==='missing-token')delete input.unlockToken;
 if(scenario==='forged-token')input.unlockToken=randomBytes(32).toString('base64url');
 if(scenario==='locked-token')s.vault.lockPassword(s.unlockToken);
 if(scenario==='owner-signed-out')s.vault.lockPasswordOwner(A);
 if(scenario==='expired')s.h.clock.now+=300001;
 const expected={'passkey-body':{code:'PASSKEY_DEPRECATED'},'missing-token':{code:'UNLOCK_REQUIRED'},expired:{message:'Unified authorization expired or revoked'}}[scenario]??{code:'UNLOCK_EXPIRED'};
 await assert.rejects(()=>s.unified.authorize(s.o.context.id,input,s.h.session),expected);
 assert.equal(s.h.sent.length,0);assert.equal(s.unlocks,0);
 if(['passkey-body','missing-token'].includes(scenario)){
  // A body without an unlockToken is refused before the device approval is used, so the Owner can retry it.
  assert.equal(s.unified.get(s.o.context.id,s.h.session).status,'AWAITING_APPROVAL');
  assert.equal((await s.unified.authorize(s.o.context.id,s.input(),s.h.session)).status,'READY_FOR_BROADCAST');assert.equal(s.unlocks,1);
 }
});
test('R5.2: concurrent authorization, unlock-token replay and restart cannot unlock or consume UAC twice',async t=>{
 const s=await setup(t,{file:true});const input=s.input();const results=await Promise.allSettled([s.unified.authorize(s.o.context.id,input,s.h.session),s.unified.authorize(s.o.context.id,input,s.h.session)]);assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(s.unlocks,1);
 s.reopen();assert.equal(s.unified.get(s.o.context.id,s.h.session).status,'READY_FOR_BROADCAST');await assert.rejects(()=>s.unified.authorize(s.o.context.id,input,s.h.session));assert.equal(s.unlocks,1);
});
test('R5.2: explicit broadcast and transaction binding are mandatory, default-disabled engine never submits',async t=>{
 const s=await setup(t,{allowBroadcast:false});const c=await s.unified.authorize(s.o.context.id,s.input(),s.h.session);
 await assert.rejects(()=>s.unified.broadcast(c.id,{...s.broadcast(),approveBroadcast:false},s.h.session));await assert.rejects(()=>s.unified.broadcast(c.id,{...s.broadcast(),transactionId:'f'.repeat(64)},s.h.session));
 await assert.rejects(()=>s.unified.broadcast(c.id,s.broadcast(),s.h.session));assert.equal(s.h.sent.length,0);
});
test('R5.2: unpair after signatures rejects the later broadcast',async t=>{
 const s=await setup(t);const c=await s.unified.authorize(s.o.context.id,s.input(),s.h.session);fs.writeFileSync(s.device.stateFile,JSON.stringify({devices:{}}));await assert.rejects(()=>s.unified.broadcast(c.id,s.broadcast(),s.h.session),/not paired/);assert.equal(s.h.sent.length,0);
});
test('R5.2: durable revoked context cannot be authorized or broadcast',async t=>{
 const s=await setup(t,{file:true});s.unified.revoke(s.o.context.id,s.h.session);s.reopen();await assert.rejects(()=>s.unified.authorize(s.o.context.id,s.input(),s.h.session),/revoked/);assert.equal(s.unlocks,0);
});
test('JCS key ordering remains lexical for numeric-looking names',()=>assert.equal(canonical({'2':'b','10':'a'}),'{"10":"a","2":"b"}'));
test('R5.2: lost broadcast response survives restart and continuation never repeats the Owner transaction',async t=>{
 const s=await setup(t,{file:true}),id=s.o.context.id;await s.unified.authorize(id,s.input(),s.h.session);
 const broadcast=s.h.chain.broadcastOnce;s.h.chain.broadcastOnce=async tx=>{await broadcast(tx);return {result:null};};
 const pending=await s.unified.broadcast(id,s.broadcast(),s.h.session);assert.equal(pending.context.status,'CHAIN_PENDING');assert.equal(s.h.sent.length,1);
 s.reopen();s.h.chain.broadcastOnce=broadcast;const out=await s.unified.continue(id,s.h.session);assert.equal(out.context.status,'AUTOMATION_ACTIVE');assert.equal(s.h.sent.length,2);assert.equal(s.h.sent.filter(tx=>tx.raw_data.contract[0].type==='AccountPermissionUpdateContract').length,1);assert.equal(s.unlocks,1);
});
test('R5.2: device unpaired during transaction validation blocks broadcast',async t=>{
 const s=await setup(t),id=s.o.context.id;await s.unified.authorize(id,s.input(),s.h.session);
 const validate=s.h.services.validateOwnerTransaction;let checks=0;s.h.services.validateOwnerTransaction=async(...args)=>{const tx=await validate(...args);if(++checks===2)fs.writeFileSync(s.device.stateFile,JSON.stringify({devices:{}}));return tx;};
 await assert.rejects(()=>s.unified.broadcast(id,s.broadcast(),s.h.session));assert.equal(s.h.sent.length,0);
});
test('R5.2: altered stored signed transaction fails independent validation before broadcast',async t=>{
 const s=await setup(t),id=s.o.context.id;await s.unified.authorize(id,s.input(),s.h.session);const c=s.h.store.context(id),signed=structuredClone(c.signed);signed.signedOwnerTransaction.raw_data.contract[0].parameter.value.owner.threshold=2;s.h.store.changeContext(id,['READY_FOR_BROADCAST'],'READY_FOR_BROADCAST',{signed});
 await assert.rejects(()=>s.unified.broadcast(id,s.broadcast(),s.h.session));assert.equal(s.h.sent.length,0);
});
// WebAuthn device approvals still advance this store; PASSWORD_V1 unlocks never touch it.
test('R5.2: persisted authenticator counters reject older observed counters',async t=>{
 const s=await setup(t,{file:true});const id='device-credential',cs=()=>s.h.store.counterStore;
 await s.unified.authorize(s.o.context.id,s.input(),s.h.session);assert.equal(cs().get(id),0);
 cs().advance(id,0,7);s.reopen();assert.equal(cs().get(id),7);
 assert.throws(()=>cs().advance(id,0,8),/counter changed/);assert.throws(()=>cs().advance(id,7,7),/counter changed/);
 cs().advance(id,7,8);assert.equal(cs().get(id),8);
});
test('R5.2: a correctly signed device approval with a different expiration cannot unlock the vault',async t=>{
 const s=await setup(t),input=s.input();input.deviceApproval=s.device.approve(s.view,{workflowId:s.view.id,nonce:s.o.context.nonce,expiresAt:s.o.context.expiresAt-1000});
 await assert.rejects(()=>s.unified.authorize(s.o.context.id,input,s.h.session),/same authorization expiration/);assert.equal(s.unlocks,0);assert.equal(s.h.sent.length,0);
});
test('R5.2: Session Login and Owner Approval signatures cannot substitute for each other or the Owner transaction',async t=>{
 const s=await setup(t),message=walletSessionMessage({origin,owner:A,nonce:s.o.context.id,expiresAt:s.o.context.expiresAt});
 const login=await Trx.signMessageV2(message,KEY_A),approval=await s.h.approve(s.view);
 await assert.rejects(()=>s.h.services.verifyApproval(s.view.plan,{planHash:s.view.planHash,signatures:[login]}));
 await assert.rejects(()=>s.h.services.verifyIdentity(A,message,approval.signatures),/Login signer is not Owner/);
 for(const signature of [login,...approval.signatures])await assert.rejects(()=>s.h.services.validateOwnerTransaction(s.view.plan,{...s.view.plan.prepared.permissionTransaction,signature:[signature.replace(/^0x/,'')]}));
 assert.equal(s.h.sent.length,0);
});
test('R5.2: widening persisted policy without a new authorization fails before S signs',async t=>{
 const s=await setup(t);await s.unified.authorize(s.o.context.id,s.input(),s.h.session);await s.unified.broadcast(s.o.context.id,s.broadcast(),s.h.session);const count=s.h.signerCalls;
 s.h.store.update(s.view.id,row=>({...row,plan:{...row.plan,policy:{...row.plan.policy,maxTotal:'999999999'}}}));
 await assert.rejects(()=>s.h.engine.execute(s.view.id,s.h.transfer(),s.h.session,{dryRun:false}),/plan hash mismatch/);assert.equal(s.h.signerCalls,count);assert.equal(s.h.sent.length,2);
});

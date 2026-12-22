import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {generateKeyPairSync,randomBytes} from 'node:crypto';
import {harness,A,B,KEY_A,KEY_B} from './helpers/unified-workflow-harness.mjs';
import {pairedDevice} from './helpers/paired-device.mjs';
import {createDeviceApprovalGate,createV24DeviceRegistry} from '../scripts/unified-workflow/device-approval.mjs';
import {createVaultOwnerSigner,deriveVaultOwner} from '../scripts/unified-workflow/owner-vault-signer.mjs';
import {createVault,unlockWithPasskey} from '../scripts/local-wallet-vault.mjs';
import {NILE_USDT} from '../scripts/unified-workflow/policy.mjs';
import {syntheticPrf,CRED_SECRET,OTHER_CRED_SECRET,TRUSTED} from './local-wallet-vault.fixtures.mjs';

function setup(t,{gate=true,deviceOwners}={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v25-device-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const device=pairedDevice(dir),clock={};
 const deviceGate=gate?createDeviceApprovalGate({registry:createV24DeviceRegistry({stateFile:device.stateFile}),now:()=>clock.ref.now,deviceOwners:deviceOwners?.(device.deviceId)}):null;
 const h=harness({deviceGate});clock.ref=h.clock;t.after(()=>h.store.close());
 return {h,device};
}
function vaultFor(privateKeyHex){
 const prfInput=randomBytes(32),prf=syntheticPrf(CRED_SECRET);
 const envelope=createVault({privateKeyHex,prfInput,prfOutput:prf(prfInput),recoveryKey:randomBytes(32),...TRUSTED,deriveOwner:deriveVaultOwner,expectedOwner:deriveVaultOwner(privateKeyHex)});
 return {envelope,prfOutput:prf(prfInput),otherPrfOutput:syntheticPrf(OTHER_CRED_SECRET)(prfInput)};
}

test('should require a paired-device approval before any Owner transaction when the device gate is configured',async t=>{
 const {h}=setup(t);const v=await h.engine.prepareActivation(h.request,h.session);
 await assert.rejects(async()=>h.engine.activateIndependentSigner(v.id,{approval:await h.approve(v),signedOwnerTransaction:h.signedOwner(v),dryRun:false},h.session),e=>e.code==='DEVICE_APPROVAL_REQUIRED');
 assert.equal(h.sent.length,0);assert.equal(h.store.get(v.id).activationApproved,undefined);
});
test('should activate the signer when the paired device approves the exact plan, without consuming it on dry-run',async t=>{
 const {h,device}=setup(t);const v=await h.engine.prepareActivation(h.request,h.session);const deviceApproval=device.approve(v);
 const dry=await h.engine.activateIndependentSigner(v.id,{approval:await h.approve(v),deviceApproval},h.session);assert.equal(dry.dryRun,true);assert.equal(h.sent.length,0);
 const out=await h.engine.activateIndependentSigner(v.id,{approval:await h.approve(v),signedOwnerTransaction:h.signedOwner(v),deviceApproval,dryRun:false},h.session);
 assert.equal(out.state,'STANDING_ACTIVE');assert.equal(h.sent.length,2);
 const authorization=h.store.get(v.id).initializationAuthorization;
 assert.equal(authorization.method,'OWNER_SIGNATURES');assert.equal(authorization.device.deviceId,device.deviceId);assert.equal(authorization.device.nonce,deviceApproval.nonce);
});
test('should reject device approvals bound to another plan, owner, lifetime, device, key or fields',async t=>{
 const {h,device}=setup(t);const v=await h.engine.prepareActivation(h.request,h.session);const approval=await h.approve(v);
 const activate=deviceApproval=>h.engine.activateIndependentSigner(v.id,{approval,signedOwnerTransaction:h.signedOwner(v),deviceApproval,dryRun:false},h.session);
 const otherKey=generateKeyPairSync('ec',{namedCurve:'prime256v1'}).privateKey;
 await assert.rejects(async()=>activate(device.approve(v,{planHash:'0'.repeat(64)})),e=>e.code==='PLAN_HASH_MISMATCH');
 await assert.rejects(async()=>activate(device.approve(v,{ownerAddress:B})),/owner differs/);
 await assert.rejects(async()=>activate(device.approve(v,{expiresAt:h.clock.now})),/expired or outlives/);
 await assert.rejects(async()=>activate(device.approve(v,{expiresAt:v.plan.expiresAt+1})),/expired or outlives/);
 await assert.rejects(async()=>activate(device.approve(v,{key:otherKey})),/signature invalid/);
 await assert.rejects(async()=>activate(device.approve(v,{id:'f'.repeat(64)})),/not paired/);
 await assert.rejects(async()=>activate({...device.approve(v),nonce:'tampered-nonce-000001'}),/signature invalid/);
 await assert.rejects(async()=>activate({...device.approve(v),extra:1}),/Malformed/);
 assert.equal(h.sent.length,0);assert.equal(h.store.get(v.id).activationApproved,undefined);
});
test('should stop trusting a device once it is removed from the V2.4 relay ledger',async t=>{
 const {h,device}=setup(t);const v=await h.engine.prepareActivation(h.request,h.session);const deviceApproval=device.approve(v);
 fs.writeFileSync(device.stateFile,'\uFEFF'+fs.readFileSync(device.stateFile,'utf8'));
 assert.equal((await h.engine.activateIndependentSigner(v.id,{approval:await h.approve(v),deviceApproval},h.session)).dryRun,true);
 fs.writeFileSync(device.stateFile,JSON.stringify({pairings:{},devices:{},tasks:{},results:{},nonces:{}}));
 await assert.rejects(async()=>h.engine.activateIndependentSigner(v.id,{approval:await h.approve(v),signedOwnerTransaction:h.signedOwner(v),deviceApproval,dryRun:false},h.session),/not paired/);
 assert.equal(h.sent.length,0);
});
test('should only accept approvals from a device for the Owners it is bound to when deviceOwners is configured',async t=>{
 const other=setup(t,{deviceOwners:id=>({[id]:[B]})});const v=await other.h.engine.prepareActivation(other.h.request,other.h.session);
 await assert.rejects(async()=>other.h.engine.activateIndependentSigner(v.id,{approval:await other.h.approve(v),signedOwnerTransaction:other.h.signedOwner(v),deviceApproval:other.device.approve(v),dryRun:false},other.h.session),e=>e.code==='DEVICE_OWNER_NOT_BOUND');
 assert.equal(other.h.sent.length,0);
 const unlisted=setup(t,{deviceOwners:()=>({['f'.repeat(64)]:[A]})});const u=await unlisted.h.engine.prepareActivation(unlisted.h.request,unlisted.h.session);
 await assert.rejects(async()=>unlisted.h.engine.activateIndependentSigner(u.id,{approval:await unlisted.h.approve(u),deviceApproval:unlisted.device.approve(u)},unlisted.h.session),e=>e.code==='DEVICE_OWNER_NOT_BOUND');
 const bound=setup(t,{deviceOwners:id=>({[id]:[A]})});const w=await bound.h.engine.prepareActivation(bound.h.request,bound.h.session);
 const out=await bound.h.engine.activateIndependentSigner(w.id,{approval:await bound.h.approve(w),signedOwnerTransaction:bound.h.signedOwner(w),deviceApproval:bound.device.approve(w),dryRun:false},bound.h.session);
 assert.equal(out.state,'STANDING_ACTIVE');
});
test('should refuse a malformed deviceOwners binding at startup',()=>{
 const registry={publicKeyOf:()=>null},id='a'.repeat(64);
 assert.doesNotThrow(()=>createDeviceApprovalGate({registry,deviceOwners:{},requireBinding:true}));
 for(const deviceOwners of [[],{[id]:[]},{[id]:'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd'},{[id]:['not-an-address']},{['A'.repeat(64)]:[A]},{__proto__x:[A]}])
  assert.throws(()=>createDeviceApprovalGate({registry,deviceOwners}),/deviceOwners/);
});
test('should return null for unreadable, malformed or mismatched V2.4 device records and log parse failures',()=>{
 const logs=[];const id='a'.repeat(64);
 assert.equal(createV24DeviceRegistry({stateFile:'state.json',read:()=>'{not json',log:m=>logs.push(m)}).publicKeyOf(id),null);assert.equal(logs.length,1);
 assert.equal(createV24DeviceRegistry({stateFile:'state.json',read:()=>JSON.stringify({devices:[]})}).publicKeyOf(id),null);
 assert.equal(createV24DeviceRegistry({stateFile:'state.json',read:()=>JSON.stringify({devices:{[id]:{deviceId:'b'.repeat(64),publicKey:'AA=='}}})}).publicKeyOf(id),null);
 const unread=createV24DeviceRegistry({stateFile:'state.json',read:()=>{throw Error('must not read for invalid IDs');}});
 for(const bad of ['','__proto__','A'.repeat(64),undefined,64])assert.equal(unread.publicKeyOf(bad),null);
});
test('should reject a device nonce replayed into a later workflow',async t=>{
 const {h,device}=setup(t);const v=await h.engine.prepareActivation(h.request,h.session);const nonce='replayed-device-nonce-01';
 const out=await h.engine.activateIndependentSigner(v.id,{approval:await h.approve(v),signedOwnerTransaction:h.signedOwner(v),deviceApproval:device.approve(v,{nonce}),dryRun:false},h.session);
 assert.equal(out.state,'STANDING_ACTIVE');h.engine.retire(v.id,h.session);
 const next=await h.engine.prepareActivation({...h.request,proof:{...h.request.proof,requestId:'proof-request-2'}},h.session);assert.equal(next.plan.prepared.action,'REUSE');
 const sent=h.sent.length;
 await assert.rejects(async()=>h.engine.activateIndependentSigner(next.id,{approval:await h.approve(next),deviceApproval:device.approve(next,{nonce}),dryRun:false},h.session),/replayed/);
 assert.equal(h.sent.length,sent);
});
test('should never accept a device approval in place of the Owner approval or Owner transaction signature',async t=>{
 const {h,device}=setup(t);const v=await h.engine.prepareActivation(h.request,h.session);const deviceApproval=device.approve(v);
 await assert.rejects(async()=>h.engine.activateIndependentSigner(v.id,{approval:{planHash:v.planHash,signatures:[deviceApproval.signature]},signedOwnerTransaction:h.signedOwner(v),deviceApproval,dryRun:false},h.session));
 const forged={...structuredClone(v.plan.prepared.permissionTransaction),signature:[Buffer.from(deviceApproval.signature,'base64').toString('hex')]};
 await assert.rejects(async()=>h.engine.activateIndependentSigner(v.id,{approval:await h.approve(v),signedOwnerTransaction:forged,deviceApproval,dryRun:false},h.session));
 await assert.rejects(async()=>h.engine.activateIndependentSigner(v.id,{approval:{planHash:v.planHash,signatures:[]},deviceApproval,dryRun:false},h.session),/bind/);
 assert.equal(h.sent.length,0);assert.equal(h.store.get(v.id).activationApproved,undefined);
 const out=await h.engine.activateIndependentSigner(v.id,{approval:await h.approve(v),signedOwnerTransaction:h.signedOwner(v),deviceApproval,dryRun:false},h.session);
 assert.equal(out.state,'STANDING_ACTIVE');
});
test('should keep the desktop path working without a device gate and refuse a stray device approval',async t=>{
 const h=harness();t.after(()=>h.store.close());const v=await h.engine.prepareActivation(h.request,h.session);
 await assert.rejects(async()=>h.engine.activateIndependentSigner(v.id,{approval:await h.approve(v),deviceApproval:{deviceId:'a'.repeat(64)}},h.session),/not configured/);
 const out=await h.engine.activateIndependentSigner(v.id,{approval:await h.approve(v),signedOwnerTransaction:h.signedOwner(v),dryRun:false},h.session);
 assert.equal(out.state,'STANDING_ACTIVE');
});
test('should activate with an Owner transaction signed from the local wallet vault (path B)',async t=>{
 const h=harness();t.after(()=>h.store.close());const v=await h.engine.prepareActivation(h.request,h.session);
 const vault=vaultFor(KEY_A);const signed=createVaultOwnerSigner({envelope:vault.envelope,trusted:TRUSTED}).signOwnerTransaction(v.plan,vault.prfOutput);
 assert.deepEqual(signed.signature,h.signedOwner(v).signature);
 const out=await h.engine.activateIndependentSigner(v.id,{approval:await h.approve(v),signedOwnerTransaction:signed,dryRun:false},h.session);
 assert.equal(out.state,'STANDING_ACTIVE');assert.equal(h.sent[0].txID,v.plan.prepared.permissionTransaction.txID);
});
test('should refuse to sign from a vault that does not hold wallet A or with the wrong passkey',async t=>{
 const h=harness();t.after(()=>h.store.close());const v=await h.engine.prepareActivation(h.request,h.session);
 const notA=vaultFor(KEY_B);
 assert.throws(()=>createVaultOwnerSigner({envelope:notA.envelope,trusted:TRUSTED}).signOwnerTransaction(v.plan,notA.prfOutput),/does not match expected A/);
 const vault=vaultFor(KEY_A);
 assert.throws(()=>createVaultOwnerSigner({envelope:vault.envelope,trusted:TRUSTED}).signOwnerTransaction(v.plan,vault.otherPrfOutput));
 assert.equal(h.sent.length,0);
});
test('should refuse to sign anything other than the unsigned Owner permission update for wallet A, without unlocking',async t=>{
 const h=harness();t.after(()=>h.store.close());const v=await h.engine.prepareActivation(h.request,h.session);
 const vault=vaultFor(KEY_A);let unlocks=0;
 const signer=createVaultOwnerSigner({envelope:vault.envelope,trusted:TRUSTED,unlock:(...args)=>{unlocks++;return unlockWithPasskey(...args);}});
 const withTx=tx=>{const plan=structuredClone(v.plan);plan.prepared.permissionTransaction=tx;return plan;};
 const otherOwner=withTx(await h.chain.buildPermissionUpdate({...v.plan.prepared.body,owner_address:B}));
 const transfer=withTx(await h.chain.buildTrigger({ownerHex41:A,targetHex41:NILE_USDT,data:'0xa9059cbb'+'00'.repeat(64),permissionId:0,feeLimit:1}));
 const presigned=withTx(h.signedOwner(v));
 const forgedId=withTx({...structuredClone(v.plan.prepared.permissionTransaction),txID:'ab'.repeat(32)});
 for(const plan of [otherOwner,transfer,presigned,forgedId])assert.throws(()=>signer.signOwnerTransaction(plan,vault.prfOutput),/Only the unsigned Owner permission update/);
 assert.equal(unlocks,0);
});

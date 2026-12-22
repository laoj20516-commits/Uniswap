import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {harness,A,B,KEY_A,KEY_B} from './helpers/unified-workflow-harness.mjs';
import {p256Passkey} from './helpers/p256-passkey.mjs';
import {createOwnerVaultService} from '../scripts/unified-workflow/owner-vault-service.mjs';
import {createVaultOwnerSigner,deriveVaultOwner} from '../scripts/unified-workflow/owner-vault-signer.mjs';
import {Trx} from '../scripts/unified-workflow/tron-adapters.mjs';
import {createVault,unlockWithPasskey} from '../scripts/local-wallet-vault.mjs';
import {hexAddress,walletSessionMessage} from '../scripts/unified-workflow/policy.mjs';

const ORIGIN='https://localhost:8785';
function vaultSetup(t,{privateKeyHex=KEY_A,owner=A,origin=ORIGIN,rpId='localhost'}={}){
 const h=harness();t.after(()=>h.store.close());
 const passkey=p256Passkey({rpId,origin}),prfInput=randomBytes(32),vaultId='owner-vault-test';
 const trusted={vaultId,rpId,credentialId:passkey.credentialId};
 const envelope=createVault({privateKeyHex,prfInput,prfOutput:passkey.prf(prfInput),recoveryKey:randomBytes(32),...trusted,deriveOwner:deriveVaultOwner,expectedOwner:deriveVaultOwner(privateKeyHex)});
 const counted={unlocks:0};
 const signer=createVaultOwnerSigner({envelope,trusted,unlock:(...args)=>{counted.unlocks++;return unlockWithPasskey(...args);}});
 const vault=createOwnerVaultService({envelope,trusted,credential:{publicKey:passkey.publicKeyCose,counter:0},owner,origin,now:()=>h.clock.now,signer});
 return {h,passkey,vault,envelope,trusted,counted};
}
const sessionChallenge=(h,owner=A)=>{const id=randomUUID(),expiresAt=h.clock.now+300000;return {id,expiresAt,message:walletSessionMessage({origin:ORIGIN,owner,nonce:id,expiresAt})};};

test('should log in, approve and sign the Owner update for wallet A from one verified passkey assertion each (path B)',async t=>{
 const {h,passkey,vault,counted}=vaultSetup(t);
 const challenge=sessionChallenge(h);const options=await vault.sessionOptions(challenge);
 assert.equal(options.rpId,'localhost');assert.equal(options.userVerification,'required');assert.deepEqual(options.allowCredentials.map(c=>c.id),[passkey.credentialId]);
 const login=await vault.signSession(passkey.assert(options));
 assert.equal(login.id,challenge.id);assert.equal(hexAddress(await Trx.verifyMessageV2(challenge.message,login.signature)),A);
 assert.equal((await h.services.verifyIdentity(A,challenge.message,[login.signature])).verified,true);
 const v=await h.engine.prepareActivation(h.request,h.session);
 const signed=await vault.authorize(passkey.assert(await vault.authorizeOptions(v.id,v.plan)),v.id,v.plan);
 assert.deepEqual(signed.approval,await h.approve(v));assert.deepEqual(signed.signedOwnerTransaction.signature,h.signedOwner(v).signature);
 assert.equal(counted.unlocks,2);
 const out=await h.engine.activateIndependentSigner(v.id,{...signed,dryRun:false},h.session);
 assert.equal(out.state,'STANDING_ACTIVE');assert.equal(h.sent[0].txID,v.plan.prepared.permissionTransaction.txID);
});
test('should reject forged, misdirected or unverified passkey assertions before touching the vault',async t=>{
 const {h,passkey,vault,counted}=vaultSetup(t);const v=await h.engine.prepareActivation(h.request,h.session);
 const other=p256Passkey();
 const attempt=async(assertOptions,code,mutate=r=>r)=>{const options=await vault.authorizeOptions(v.id,v.plan);await assert.rejects(async()=>vault.authorize(mutate(passkey.assert(options,assertOptions)),v.id,v.plan),e=>e.code===code);};
 await attempt({atOrigin:'https://evil.example'},'OWNER_VAULT_ASSERTION_REJECTED');
 await attempt({forRpId:'evil.example'},'OWNER_VAULT_ASSERTION_REJECTED');
 await attempt({userVerified:false},'OWNER_VAULT_ASSERTION_REJECTED');
 await attempt({key:other.privateKey},'OWNER_VAULT_ASSERTION_REJECTED');
 await attempt({},'OWNER_VAULT_ASSERTION_REJECTED',r=>({...r,response:{...r.response,signature:Buffer.from(randomBytes(70)).toString('base64url')}}));
 await attempt({id:other.credentialId},'OWNER_VAULT_CREDENTIAL_REJECTED');
 await attempt({withPrf:false},'OWNER_VAULT_PRF_MISSING');
 await attempt({challenge:Buffer.from(randomBytes(32)).toString('base64url')},'OWNER_VAULT_CHALLENGE_REJECTED');
 assert.equal(counted.unlocks,0);assert.equal(h.sent.length,0);
});
test('should fail decryption when a verified assertion carries a PRF output other than the vault credential\'s',async t=>{
 const {h,passkey,vault,counted}=vaultSetup(t);const v=await h.engine.prepareActivation(h.request,h.session);
 const options=await vault.authorizeOptions(v.id,v.plan);
 await assert.rejects(async()=>vault.authorize(passkey.assert(options,{prfOutput:randomBytes(32)}),v.id,v.plan),e=>e.code==='DECRYPT_FAILED');
 assert.equal(counted.unlocks,1);assert.equal(h.sent.length,0);
});
test('should consume each challenge once and bind it to one purpose, workflow and exact plan',async t=>{
 const {h,passkey,vault,counted}=vaultSetup(t);const v=await h.engine.prepareActivation(h.request,h.session);
 const options=await vault.authorizeOptions(v.id,v.plan);const response=passkey.assert(options);
 await vault.authorize(response,v.id,v.plan);
 await assert.rejects(async()=>vault.authorize(response,v.id,v.plan),e=>e.code==='OWNER_VAULT_CHALLENGE_REJECTED');
 const altered=structuredClone(v.plan);altered.policy.maxTotal='400';
 await assert.rejects(async()=>vault.authorize(passkey.assert(await vault.authorizeOptions(v.id,v.plan)),v.id,altered),e=>e.code==='OWNER_VAULT_CHALLENGE_REJECTED');
 await assert.rejects(async()=>vault.authorize(passkey.assert(await vault.authorizeOptions(v.id,v.plan)),'another-workflow',v.plan),e=>e.code==='OWNER_VAULT_CHALLENGE_REJECTED');
 await assert.rejects(async()=>vault.authorize(passkey.assert(await vault.sessionOptions(sessionChallenge(h))),v.id,v.plan),e=>e.code==='OWNER_VAULT_CHALLENGE_REJECTED');
 await assert.rejects(async()=>vault.signSession(passkey.assert(await vault.authorizeOptions(v.id,v.plan))),e=>e.code==='OWNER_VAULT_CHALLENGE_REJECTED');
 const late=await vault.authorizeOptions(v.id,v.plan);h.clock.now+=300001;
 await assert.rejects(async()=>vault.authorize(passkey.assert(late),v.id,v.plan),e=>e.code==='OWNER_VAULT_CHALLENGE_REJECTED');
 assert.equal(counted.unlocks,1);
});
test('should refuse to sign anything outside the fixed templates, without unlocking',async t=>{
 const {h,passkey,vault,envelope,trusted,counted}=vaultSetup(t);
 const signer=createVaultOwnerSigner({envelope,trusted,unlock:(...args)=>{counted.unlocks++;return unlockWithPasskey(...args);}});
 const prf=passkey.prf(Buffer.from(envelope.prfInput,'base64'));
 const good=sessionChallenge(h).message;
 for(const message of ['hello',good.replace(ORIGIN,'https://evil.example'),good+'\n',sessionChallenge(h,B).message,'SyncNode V2.5 Owner Approval\n'+'0'.repeat(64)])
  await assert.rejects(async()=>signer.signSessionMessage(message,{origin:ORIGIN,owner:A},prf),/wallet session challenge/);
 const v=await h.engine.prepareActivation(h.request,h.session);const presigned=structuredClone(v.plan);presigned.prepared.permissionTransaction=h.signedOwner(v);
 await assert.rejects(async()=>signer.authorizeOwnerUpdate(presigned,prf),/Only the unsigned Owner permission update/);
 await assert.rejects(async()=>vault.authorizeOptions(v.id,{...v.plan,walletAddress:B}),e=>e.code==='OWNER_VAULT_OWNER_MISMATCH');
 assert.equal(counted.unlocks,0);
});
test('should sign only the Owner approval for a REUSE plan that carries no permission transaction',async t=>{
 const {h,passkey,envelope,trusted}=vaultSetup(t);const v=await h.engine.prepareActivation(h.request,h.session);
 const reuse=structuredClone(v.plan);reuse.prepared.action='REUSE';delete reuse.prepared.permissionTransaction;delete reuse.prepared.body;
 const out=await createVaultOwnerSigner({envelope,trusted}).authorizeOwnerUpdate(reuse,passkey.prf(Buffer.from(envelope.prfInput,'base64')));
 assert.deepEqual(Object.keys(out),['approval']);assert.equal(hexAddress(await Trx.verifyMessageV2('SyncNode V2.5 Owner Approval\n'+out.approval.planHash,out.approval.signatures[0])),A);
});
test('should refuse a vault configuration whose binding, Owner or rpId does not match',async t=>{
 const {passkey,envelope,trusted}=vaultSetup(t);const credential={publicKey:passkey.publicKeyCose};
 assert.throws(()=>createOwnerVaultService({envelope,trusted:{...trusted,vaultId:'other'},credential,owner:A,origin:ORIGIN}),/binding differs/);
 assert.throws(()=>createOwnerVaultService({envelope,trusted:{...trusted,credentialId:'other'},credential,owner:A,origin:ORIGIN}),/binding differs/);
 assert.throws(()=>createOwnerVaultService({envelope,trusted,credential,owner:B,origin:ORIGIN}),/configured Owner/);
 assert.throws(()=>createOwnerVaultService({envelope,trusted,credential,owner:A,origin:'https://syncnode.example.com'}),/rpId does not serve/);
 assert.throws(()=>createOwnerVaultService({envelope,trusted,credential:{},owner:A,origin:ORIGIN}),/public key required/);
 const notA=vaultSetup(t,{privateKeyHex:KEY_B,owner:B});
 assert.throws(()=>createOwnerVaultService({envelope:notA.envelope,trusted:notA.trusted,credential:{publicKey:notA.passkey.publicKeyCose},owner:A,origin:ORIGIN}),/configured Owner/);
});
test('should serve a phone domain when the rpId is the origin host or its registrable parent',async t=>{
 const {h,passkey,vault}=vaultSetup(t,{origin:'https://v25.syncnode.example',rpId:'syncnode.example'});
 const v=await h.engine.prepareActivation(h.request,h.session);
 const signed=await vault.authorize(passkey.assert(await vault.authorizeOptions(v.id,v.plan)),v.id,v.plan);
 assert.deepEqual(signed.approval,await h.approve(v));
});

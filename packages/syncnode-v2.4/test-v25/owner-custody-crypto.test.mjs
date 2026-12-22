import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {createVault} from '../../sync-node-tron/scripts/local-wallet-vault.mjs';
import {createOwnerVaultService} from '../../sync-node-tron/scripts/unified-workflow/owner-vault-service.mjs';
import {deriveVaultOwner} from '../../sync-node-tron/scripts/unified-workflow/owner-vault-signer.mjs';
import {p256Passkey} from '../../sync-node-tron/test-node/helpers/p256-passkey.mjs';
import {KEY_A,A} from '../../sync-node-tron/test-node/helpers/unified-workflow-harness.mjs';

test('custody challenge verifies real ES256 assertion, purpose, binding and PRF before KMS protection',async()=>{
 const passkey=p256Passkey(),prfInput=randomBytes(32),trusted={vaultId:'custody-fixture',rpId:'localhost',credentialId:passkey.credentialId};
 const envelope=createVault({privateKeyHex:KEY_A,prfInput,prfOutput:passkey.prf(prfInput),recoveryKey:randomBytes(32),...trusted,deriveOwner:deriveVaultOwner,expectedOwner:deriveVaultOwner(KEY_A)});
 const vault=createOwnerVaultService({envelope,trusted,credential:{publicKey:passkey.publicKeyCose},owner:A,origin:'https://localhost:8785'});
 const binding={id:'grant',owner:A,expiresAt:Date.now()+120000,planHashes:['exact-plan']};let protectedCount=0;
 const protect=key=>{assert.equal(key.length,32);protectedCount++;return 'opaque-kms-ciphertext';};
 const options=await vault.custodyOptions(binding),response=passkey.assert(options);
 assert.equal(await vault.sealCustody(response,binding,protect),'opaque-kms-ciphertext');assert.equal(protectedCount,1);
 await assert.rejects(vault.sealCustody(response,binding,protect));
 const badBinding=await vault.custodyOptions(binding);
 await assert.rejects(vault.sealCustody(passkey.assert(badBinding),{...binding,id:'different'},protect));
 const badPrf=await vault.custodyOptions(binding);
 await assert.rejects(vault.sealCustody(passkey.assert(badPrf,{prfOutput:randomBytes(32)}),binding,protect));
 const badAssertion=await vault.custodyOptions(binding);
 await assert.rejects(vault.sealCustody(passkey.assert(badAssertion,{userVerified:false}),binding,protect));
 const revoke=await vault.revokeOptions();await assert.rejects(vault.sealCustody(passkey.assert(revoke),binding,protect));
 assert.equal(protectedCount,1);
});

test('accepted device consent remains cryptographically bound and rechecks live pairing',async t=>{
 const fs=await import('node:fs'),os=await import('node:os'),path=await import('node:path');
 const {pairedDevice}=await import('../../sync-node-tron/test-node/helpers/paired-device.mjs');
 const {createDeviceApprovalGate,createV24DeviceRegistry}=await import('../../sync-node-tron/scripts/unified-workflow/device-approval.mjs');
 const {digest}=await import('../../sync-node-tron/scripts/unified-workflow/policy.mjs');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'r537-device-'));t.after(()=>{assert.equal(path.dirname(path.resolve(dir)),path.resolve(os.tmpdir()));fs.rmSync(dir,{recursive:true,force:true});});
 const d=pairedDevice(dir);let now=Date.now();const acceptedAt=now;
 const plan={id:'custody-grant',walletAddress:A,expiresAt:now+120000,binding:{planHashes:['exact']}};
 const approval=d.approve({plan,planHash:digest(plan)},{workflowId:plan.id});
 const gate=createDeviceApprovalGate({registry:createV24DeviceRegistry({stateFile:d.stateFile}),deviceOwners:{[d.deviceId]:[A]},requireBinding:true,now:()=>now});
 await gate.verify(plan,approval);now+=180000;await assert.rejects(gate.verify(plan,approval));await gate.verify(plan,approval,acceptedAt);
 await assert.rejects(gate.verify({...plan,binding:{planHashes:['altered']}},approval,acceptedAt));
 fs.writeFileSync(d.stateFile,JSON.stringify({devices:{}}));await assert.rejects(gate.verify(plan,approval,acceptedAt));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {deriveOwnerHex41} from '../../../../sync-node-tron/scripts/local-wallet-keyfile.mjs';
import {tronlinkV3Keystore} from '../../../../sync-node-tron/test-node/helpers/tronlink-v3-fixture.mjs';
import {migrationKeyPair} from '../../../../sync-node-tron/scripts/unified-workflow/migration-transport.mjs';
import {createUnifiedMigrationController} from '../unified-migration-controller.mjs';
import {IMPORT_MODE} from '../migration-state-machine.mjs';

const require=createRequire(import.meta.url);
const {ethers}=require('ethers');

function mockVault(ownerHex41){
 return {
  status:()=>({configured:true,authMode:'PASSWORD_V1',owner:ownerHex41,vaultId:'vault-test'}),
 };
}

test('private-key path: one PWA confirm → Windows pipeline → OWNER_KEYVAULT_READY',async()=>{
 const w=ethers.Wallet.createRandom();
 const hex=w.privateKey.slice(2).toLowerCase();
 const owner=deriveOwnerHex41(hex);
 const kp=migrationKeyPair();
 const ctl=createUnifiedMigrationController({
  ownerVault:mockVault(owner),
 });
 const {lock}=ctl.confirmPlan({
  ownerAddress:owner,
  importMode:IMPORT_MODE.PRIVATE_KEY,
 });
 assert.equal(ctl.hasPlanConfirmation(lock.taskId),true);

 const session={nonce:Buffer.from('s'.repeat(16)).toString('base64url'),deviceId:'cd'.repeat(32)};
 const out=await ctl.runWindowsPipeline(
  lock.taskId,
  {holderConfirmed:true,privateKeyHex:hex},
  {
   skipNavigation:true,
   serverPublicKey:kp.publicKey,
   depositSession:session,
   depositVerified:true,
   commit:false,
  },
 );
 assert.equal(out.view.status,'OWNER_KEYVAULT_READY');
 assert.equal(out.view.OWNER_KEYVAULT_READY,true);
 assert.equal(out.identity.match,true);
 assert.equal(out.audit.schema,'SyncNode.R538.MigrationAudit.v1');
});

test('v3 path shares controller exit and requires keystore password',async()=>{
 const w=ethers.Wallet.createRandom();
 const hex=w.privateKey.slice(2).toLowerCase();
 const owner=deriveOwnerHex41(hex);
 const password='v3-pw';
 const keystore=tronlinkV3Keystore(hex,password,{n:1024});
 const kp=migrationKeyPair();
 const ctl=createUnifiedMigrationController({ownerVault:mockVault(owner)});
 const {lock}=ctl.confirmPlan({
  ownerAddress:owner,
  importMode:IMPORT_MODE.V3_KEYSTORE,
 });
 const session={nonce:Buffer.from('v'.repeat(16)).toString('base64url')};

 await assert.rejects(
  ()=>ctl.runWindowsPipeline(
   lock.taskId,
   {holderConfirmed:true,keystoreUtf8:keystore},
   {skipNavigation:true,serverPublicKey:kp.publicKey,depositSession:session,commit:false},
  ),
  {code:'KEYSTORE_PASSWORD_REQUIRED'},
 );

 const {lock:lock2}=ctl.confirmPlan({
  ownerAddress:owner,
  importMode:IMPORT_MODE.V3_KEYSTORE,
 });
 const out=await ctl.runWindowsPipeline(
  lock2.taskId,
  {holderConfirmed:true,keystoreUtf8:keystore,password},
  {skipNavigation:true,serverPublicKey:kp.publicKey,depositSession:session,commit:false},
 );
 assert.equal(out.view.status,'OWNER_KEYVAULT_READY');
});

test('holder export without confirmation is rejected',async()=>{
 const w=ethers.Wallet.createRandom();
 const hex=w.privateKey.slice(2).toLowerCase();
 const owner=deriveOwnerHex41(hex);
 const ctl=createUnifiedMigrationController({ownerVault:mockVault(owner)});
 const {lock}=ctl.confirmPlan({ownerAddress:owner,importMode:IMPORT_MODE.PRIVATE_KEY});
 ctl.createTask(lock.taskId);
 ctl.gate.advance(lock.taskId,'DEVICE_NAVIGATION',{});
 ctl.gate.advance(lock.taskId,'EXPORT_CONFIRMATION_REQUIRED',{});
 await assert.rejects(
  ()=>ctl.completeAfterExport(lock.taskId,{holderConfirmed:false,privateKeyHex:hex},{depositVerified:true}),
  {code:'HOLDER_CONFIRM_REQUIRED'},
 );
});

test('recovery pause/resume does not allow deposit replay after success',async()=>{
 const w=ethers.Wallet.createRandom();
 const hex=w.privateKey.slice(2).toLowerCase();
 const owner=deriveOwnerHex41(hex);
 const kp=migrationKeyPair();
 const ctl=createUnifiedMigrationController({ownerVault:mockVault(owner)});
 const {lock}=ctl.confirmPlan({ownerAddress:owner,importMode:IMPORT_MODE.PRIVATE_KEY});
 const session={nonce:Buffer.from('r'.repeat(16)).toString('base64url')};
 await ctl.runWindowsPipeline(
  lock.taskId,
  {holderConfirmed:true,privateKeyHex:hex},
  {skipNavigation:true,serverPublicKey:kp.publicKey,depositSession:session,commit:false},
 );
 assert.throws(
  ()=>ctl.adapters.recovery.assertNotDuplicate(ctl.gate.get(lock.taskId).ctx,{action:'DEPOSIT'}),
  {code:'DEPOSIT_REPLAY'},
 );
 assert.throws(
  ()=>ctl.adapters.recovery.assertNotDuplicate(ctl.gate.get(lock.taskId).ctx,{action:'VAULT_INIT'}),
  {code:'VAULT_REPLAY'},
 );
});

test('plan scope change mid-flight rejects without READY',()=>{
 const owner='41'+'ee'.repeat(20);
 const ctl=createUnifiedMigrationController({ownerVault:mockVault(owner)});
 const {lock}=ctl.confirmPlan({ownerAddress:owner,importMode:IMPORT_MODE.PRIVATE_KEY});
 ctl.createTask(lock.taskId);
 const rejected=ctl.gate.rejectScopeChange(lock.taskId,{importMode:IMPORT_MODE.V3_KEYSTORE});
 assert.equal(rejected.ok,false);
 assert.equal(rejected.view.status,'REJECTED');
 assert.notEqual(rejected.view.status,'OWNER_KEYVAULT_READY');
});

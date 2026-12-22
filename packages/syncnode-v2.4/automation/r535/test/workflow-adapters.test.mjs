import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {ethers} from '../../../../sync-node-tron/scripts/unified-workflow/tron-adapters.mjs';
import {deriveOwnerHex41,base58FromHex41} from '../../../../sync-node-tron/scripts/local-wallet-keyfile.mjs';
import {createProductionAdapters} from '../src/production-adapters.mjs';
import {receiveAndInitialize,executeApprovedUsdt,auditEvidence} from '../src/workflow.mjs';
import {KEY_A} from '../../../../sync-node-tron/test-node/helpers/unified-workflow-harness.mjs';

const owner=deriveOwnerHex41(KEY_A);

test('adapters refuse READY without production deps',async()=>{
 const adapters=createProductionAdapters({});
 assert.equal(adapters.meta.productionReady,false);
 assert.equal(adapters.meta.passkeyRequired,false);
 assert.equal(adapters.meta.authMode,'PASSWORD_V1');
 await assert.rejects(adapters.verifyDeviceApproval({approved:true}),/deviceGate|DEVICE/);
});

test('decryptAndVerifyV3 recovers Owner from real V3 + password',async()=>{
 const password=randomBytes(16).toString('hex');
 const keystore=ethers.encryptKeystoreJsonSync(new ethers.Wallet('0x'+KEY_A),password,{scrypt:{N:16384,r:8,p:1}});
 const adapters=createProductionAdapters({});
 const recovered=await adapters.decryptAndVerifyV3({keystore,password});
 assert.equal(recovered.macVerified,true);
 assert.equal(recovered.address,owner);
 assert.equal(recovered.addressBase58,base58FromHex41(owner));
 recovered.wipe();
});

test('receiveAndInitialize requires DeviceApproval + matching Owner',async()=>{
 const password=randomBytes(16).toString('hex');
 const keystore=ethers.encryptKeystoreJsonSync(new ethers.Wallet('0x'+KEY_A),password,{scrypt:{N:16384,r:8,p:1}});
 let verified=false;
 const adapters=createProductionAdapters({
  deviceGate:{async verify(){verified=true;}},
  ownerVault:{status:()=>({configured:true,owner,authMode:'PASSWORD_V1',vaultId:'vault-test'})},
 });
 const session={
  id:'s1',owner,ownerAddress:owner,planHash:'p'.repeat(64),approved:true,
  plan:{id:'wf',walletAddress:owner},deviceApproval:{deviceId:'d',nonce:'n',workflowId:'wf',expiresAt:Date.now()+60000},
 };
 const out=await receiveAndInitialize({session,adapters,material:{keystore,password}});
 assert.equal(verified,true);
 assert.equal(out.status,'OWNER_KEYVAULT_READY');
 assert.equal(out.authMode,'PASSWORD_V1');
 assert.ok(out.v3Digest);
 assert.equal(out.readbackVerified,true);
});

test('executeApprovedUsdt dry-runs when broadcast disabled',async()=>{
 const plan={
  id:'wf1',walletAddress:owner,policy:{expiresAt:Date.now()+3600000,recipients:['41'+'d'.repeat(40)],maxPerTransaction:'1',maxTotal:'1',maxExecutions:1},
  prepared:{permissionId:3},
 };
 const adapters=createProductionAdapters({
  broadcastEnabled:false,
  deviceGate:{async verify(){return true;}},
  engine:{
   get:()=>({planHash:'plan1',plan,state:'STANDING_ACTIVE'}),
   async execute(_id,transfer){return {status:'DRY_RUN',terms:transfer,broadcast:false};},
  },
  services:{},
  ownerVault:{status:()=>({configured:true,owner})},
 });
 const session={
  approved:true,planHash:'plan1',owner,workflowId:'wf1',
  walletSession:{id:'sess',owner},
  plan,deviceApproval:{ok:true},
  transfer:{recipient:'41'+'d'.repeat(40),amount:'1',feeLimitSun:100000000,requestId:'r1'},
 };
 const out=await executeApprovedUsdt({session,adapters});
 assert.equal(out.status,'DRY_RUN');
 assert.equal(out.broadcast,false);
 assert.equal(out.claimedSuccess,false);
 assert.equal(out.signChannel,'INDEPENDENT_SIGNER_S');
 const audit=auditEvidence({owner:base58FromHex41(owner),status:'DRY_RUN',authMode:'PASSWORD_V1'});
 assert.equal(audit.passkeyRequired,false);
 assert.ok(!JSON.stringify(audit).includes(KEY_A));
});

test('signOwnerPermissionWithUnlock requires unlockToken and uses KeyVault SignPort channel',async()=>{
 let called=null;
 const adapters=createProductionAdapters({
  deviceGate:{},engine:{},services:{},
  ownerVault:{
   status:()=>({configured:true,owner,authMode:'PASSWORD_V1'}),
   async authorizeWithUnlock(token,workflowId,plan){
    called={token,workflowId,plan};
    return {approval:{planHash:'p'},signedOwnerTransaction:{txID:'cc'.repeat(32)},signEngine:'tronlink-core',unlockBound:true};
   },
  },
 });
 await assert.rejects(
  ()=>adapters.signOwnerPermissionWithUnlock({plan:{walletAddress:owner}}),
  (e)=>e&&e.code==='UNLOCK_REQUIRED',
 );
 const out=await adapters.signOwnerPermissionWithUnlock({
  unlockToken:'tok',workflowId:'wf1',plan:{walletAddress:owner},
 });
 assert.equal(called.token,'tok');
 assert.equal(out.channel,'OWNER_KEYVAULT_SIGNPORT');
 assert.equal(out.replacesExtensionCli,false);
 assert.equal(out.signEngine,'tronlink-core');
});

test('broadcastAndWait refuses SUCCESS without hex64 txID',async()=>{
 const plan={id:'wf1',walletAddress:owner,policy:{expiresAt:Date.now()+3600000,recipients:['41'+'d'.repeat(40)]},prepared:{permissionId:3}};
 const adapters=createProductionAdapters({
  broadcastEnabled:true,
  deviceGate:{async verify(){return true;}},
  engine:{
   get:()=>({planHash:'plan1',plan,state:'STANDING_ACTIVE'}),
   async execute(){return {status:'COMPLETED',operation:{txID:'short'}};},
  },
  services:{},
  ownerVault:{status:()=>({configured:true,owner})},
 });
 await assert.rejects(
  ()=>adapters.broadcastAndWait(
   {tx:{transfer:{recipient:'41'+'d'.repeat(40),amount:'1'}},planHash:'plan1'},
   {_session:{walletSession:{id:'s',owner}},plan,workflowId:'wf1'},
  ),
  (e)=>e&&e.code==='TRANSACTION_NOT_CONFIRMED',
 );
});

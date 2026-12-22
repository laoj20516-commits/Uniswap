import test from 'node:test';
import assert from 'node:assert/strict';
import {migrationKeyPair,decryptDepositPayload} from '../../../../sync-node-tron/scripts/unified-workflow/migration-transport.mjs';
import {createMigrationOrchestrator} from '../migration-orchestrator.mjs';
import {createR537MigrationService} from '../r537-migration-service.mjs';
import {CLIPBOARD_TRANSPORT} from '../clipboard-decode.mjs';

const OWNER='41'+'ab'.repeat(20);
const v3=JSON.stringify({
 version:3,
 crypto:{
  cipher:'aes-128-ctr',
  ciphertext:'ab'.repeat(32),
  cipherparams:{iv:'cd'.repeat(16)},
  mac:'ef'.repeat(32),
  kdf:'scrypt',
  kdfparams:{dklen:32,n:65536,r:8,p:1,salt:'11'.repeat(16)},
 },
});

function mockDriver(encoded){
 return {
  activateApp:async()=>{},
  execute:async()=>{},
  getClipboard:async()=>encoded,
  $:(sel)=>({click:async()=>{},isDisplayed:async()=>true}),
 };
}

test('full closed-loop states through ECDH without claiming Nile E2E',async()=>{
 const orch=createMigrationOrchestrator({});
 const task=orch.createTask({wdaBundleId:'com.facebook.WebDriverAgentRunner.xctrunner'});
 orch.authorizeDevice(task,{deviceId:'ab'.repeat(32)});
 orch.verifyOwner(task,{ownerHex41:OWNER,ownerBase58:'TOwnerTest'});
 const selectors={appId:'com.tronlink.test',walletManage:'~m',backupKeystore:'~b'};
 await orch.runNavigation(task,{driver:mockDriver(''),selectors});
 assert.equal(task.status,'EXPORT_PAGE_READY');
 orch.confirmOwnerExport(task);
 orch.confirmCopy(task);
 const encoded=Buffer.from(v3,'utf8').toString('base64');
 const recv=await orch.receiveV3(task,{driver:mockDriver(encoded),transport:CLIPBOARD_TRANSPORT.WDA_FOREGROUND});
 assert.equal(task.status,'V3_VALIDATED');
 recv.capture.buffer.fill(0);

 const kp=migrationKeyPair();
 const session={nonce:Buffer.from('n'.repeat(16)).toString('base64url'),deviceId:'ab'.repeat(32)};
 const {upload}=orch.buildEcdhUpload(task,{
  serverPublicKey:kp.publicKey,
  session,
  keystoreUtf8:v3,
  password:'pw-not-logged',
 });
 assert.equal(task.status,'ECDH_DEPOSIT_COMPLETE');
 const plain=JSON.parse(Buffer.from(decryptDepositPayload(kp.privateKey,session,upload)).toString('utf8'));
 assert.equal(plain.keystore,v3);

 await orch.onDepositCommitted(task,{
  deposited:true,
  ownerAddress:OWNER,
  deviceId:'ab'.repeat(32),
  backupHash:'cd'.repeat(32),
  initializeOnlyComplete:true,
 });
 assert.equal(task.status,'INITIALIZE_ONLY_COMPLETE');

 const vault={status:()=>({configured:true,authMode:'PASSWORD_V1'})};
 const orch2=createMigrationOrchestrator({ownerVault:vault});
 orch2.syncVaultReady(task);
 assert.equal(task.status,'OWNER_KEYVAULT_READY');
});

test('R537 service create + Appium then PWA ingest path',()=>{
 const svc=createR537MigrationService({});
 const view=svc.create({
  deviceId:'11'.repeat(32),
  ownerBase58:'TOwner',
  ownerHex41:OWNER,
  clipboardTransport:'PWA_CLIPBOARD',
  wdaBundleId:'com.facebook.WebDriverAgentRunner.xctrunner',
 });
 assert.equal(view.status,'OWNER_VERIFIED');
 svc.markExportPageReady(view.taskId,{source:'APPIUM_XCUITEST_ACTIVATE_APP'});
 const out=svc.ingestPwaV3(view.taskId,v3);
 assert.equal(out.task.status,'V3_VALIDATED');
 assert.equal(svc.status().phase,'R5.37_WIRELESS_MAC_HOST');
 assert.equal(svc.status().lines.manualMark,'CANCELLED');
});

test('ingestPwaV3 blocked until EXPORT_PAGE_READY (hybrid)',()=>{
 const svc=createR537MigrationService({});
 const view=svc.create({deviceId:'22'.repeat(32),ownerBase58:'TOwner2',ownerHex41:OWNER});
 assert.equal(view.status,'OWNER_VERIFIED');
 assert.throws(()=>svc.ingestPwaV3(view.taskId,v3),{code:'AWAITING_APPIUM_NAV'});
});

test('PWA deposit commit advances V3_VALIDATED through DEPOSIT_VERIFIED',async()=>{
 const svc=createR537MigrationService({});
 const view=svc.create({deviceId:'33'.repeat(32),ownerBase58:'TOwner3',ownerHex41:OWNER,clipboardTransport:'PWA_CLIPBOARD'});
 svc.markExportPageReady(view.taskId,{source:'APPIUM_XCUITEST_ACTIVATE_APP'});
 svc.ingestPwaV3(view.taskId,v3);
 const advanced=await svc.onDepositCommitted(view.taskId,{
  deposited:true,
  ownerAddress:OWNER,
  deviceId:'33'.repeat(32),
  backupHash:'ee'.repeat(32),
  initializeOnlyComplete:false,
 });
 assert.equal(advanced.status,'OWNER_ADDRESS_VERIFIED');
});

test('PRIVATE_KEY deposit bridges OWNER_VERIFIED without V3 paste then reaches OWNER_ADDRESS_VERIFIED',async()=>{
 const svc=createR537MigrationService({});
 const view=svc.create({deviceId:'44'.repeat(32),ownerBase58:'TOwner4',ownerHex41:OWNER});
 assert.equal(view.status,'OWNER_VERIFIED');
 await assert.rejects(
  ()=>svc.onDepositCommitted(view.taskId,{
   deposited:true,
   ownerAddress:OWNER,
   deviceId:'44'.repeat(32),
   backupHash:'ff'.repeat(32),
  }),
  {code:'HANDOFF_TRANSITION'},
 );
 const advanced=await svc.onDepositCommitted(view.taskId,{
  deposited:true,
  importMode:'PRIVATE_KEY',
  ownerAddress:OWNER,
  deviceId:'44'.repeat(32),
  backupHash:'ff'.repeat(32),
  initializeOnlyComplete:false,
 });
 assert.equal(advanced.status,'OWNER_ADDRESS_VERIFIED');
 assert.equal(advanced.events.some(e=>e.detail?.source==='PRIVATE_KEY_DEPOSIT'),true);
});

test('onDepositCommitted rejects r537TaskId bound to a different device or owner',async()=>{
 const svc=createR537MigrationService({});
 const view=svc.create({deviceId:'55'.repeat(32),ownerHex41:OWNER});
 svc.markExportPageReady(view.taskId,{source:'APPIUM_XCUITEST_ACTIVATE_APP'});
 svc.ingestPwaV3(view.taskId,v3);
 await assert.rejects(
  ()=>svc.onDepositCommitted(view.taskId,{
   deposited:true,
   ownerAddress:OWNER,
   deviceId:'66'.repeat(32),
   backupHash:'aa'.repeat(32),
  }),
  {code:'R537_TASK_BINDING'},
 );
 await assert.rejects(
  ()=>svc.onDepositCommitted(view.taskId,{
   deposited:true,
   ownerAddress:'41'+'cd'.repeat(20),
   deviceId:'55'.repeat(32),
   backupHash:'aa'.repeat(32),
  }),
  {code:'R537_TASK_BINDING'},
 );
});

test('kick AWAITING_PHONE does not mark INITIALIZE_ONLY_COMPLETE; COMMITTED does',async()=>{
 const kicks=[];
 const postDepositInitializeOnly={
  kick:async(input)=>{
   kicks.push(input);
   return kicks.length===1?{status:'AWAITING_PHONE'}:{status:'COMMITTED'};
  },
 };
 const orch=createMigrationOrchestrator({postDepositInitializeOnly});
 const task=orch.createTask({});
 orch.authorizeDevice(task,{deviceId:'77'.repeat(32)});
 orch.verifyOwner(task,{ownerHex41:OWNER});
 await orch.onDepositCommitted(task,{
  deposited:true,
  importMode:'PRIVATE_KEY',
  ownerAddress:OWNER,
  deviceId:'77'.repeat(32),
  backupHash:'bb'.repeat(32),
  initializeOnlyComplete:false,
 });
 assert.equal(task.status,'OWNER_ADDRESS_VERIFIED');
 assert.equal(kicks.length,1);
 assert.equal(kicks[0].deviceId,'77'.repeat(32));

 // Re-entry after phone DeviceApproval: retry kick without re-bridging deposit.
 await orch.onDepositCommitted(task,{
  deposited:true,
  importMode:'PRIVATE_KEY',
  ownerAddress:OWNER,
  deviceId:'77'.repeat(32),
  backupHash:'bb'.repeat(32),
  initializeOnlyComplete:false,
 });
 assert.equal(task.status,'INITIALIZE_ONLY_COMPLETE');
 assert.equal(kicks.length,2);
 assert.equal(kicks[1].backupHash,'bb'.repeat(32));
});

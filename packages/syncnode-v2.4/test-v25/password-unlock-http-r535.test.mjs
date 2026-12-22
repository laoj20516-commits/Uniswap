import test from 'node:test';
import assert from 'node:assert/strict';
import https from 'node:https';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import selfsigned from 'selfsigned';
import {createV25App} from '../server/v25-workflow.mjs';
import {harness,A,KEY_A} from '../../sync-node-tron/test-node/helpers/unified-workflow-harness.mjs';
import {pairedDevice} from '../../sync-node-tron/test-node/helpers/paired-device.mjs';
import {fakeAcl} from '../../sync-node-tron/test-node/helpers/fake-acl.mjs';
import {createOwnerKeyVault,OWNER_KEY_VAULT_FILE,AUTH_MODE_PASSWORD_V1} from '../../sync-node-tron/scripts/unified-workflow/owner-key-vault.mjs';
import {createOwnerMigration,STANDALONE_INITIALIZE_ONLY} from '../../sync-node-tron/scripts/unified-workflow/owner-migration.mjs';
import {Trx,TronWeb} from '../../sync-node-tron/scripts/unified-workflow/tron-adapters.mjs';
import {authorizedBackupSource} from '../../sync-node-tron/scripts/unified-workflow/owner-backup-source.mjs';
import {createDeviceApprovalGate,createV24DeviceRegistry} from '../../sync-node-tron/scripts/unified-workflow/device-approval.mjs';
import {createUnifiedAuthorization,APPROVED_ACTIONS} from '../../sync-node-tron/scripts/unified-workflow/unified-authorization.mjs';
import {digest} from '../../sync-node-tron/scripts/unified-workflow/policy.mjs';
import {ethers} from '../../sync-node-tron/scripts/unified-workflow/tron-adapters.mjs';
import {isolateWorkflowArtifacts} from './helpers/workflow-artifacts.mjs';
import {withFailureDiagnostics} from './helpers/failure-diagnostics.mjs';
isolateWorkflowArtifacts();

function request(origin,route,{method='GET',body,token}={}){
 return new Promise((resolve,reject)=>{
  const u=new URL(route,origin);
  const payload=body===undefined?undefined:typeof body==='string'?body:JSON.stringify(body);
  const req=https.request({hostname:u.hostname,port:u.port,path:u.pathname+u.search,method,agent:false,rejectUnauthorized:false,headers:{origin,...(payload?{'content-type':'application/json','content-length':Buffer.byteLength(payload)}:{}),...(token?{authorization:'Bearer '+token}:{})}},res=>{
   let data='';res.on('data',c=>data+=c);res.on('end',()=>{let json=null;try{json=JSON.parse(data);}catch{json={raw:data};}resolve({status:res.statusCode,json});});
  });
  req.on('error',reject);if(payload)req.write(payload);req.end();
 });
}

// BF05-01: failure-only diagnostics (stage timings, HTTP/TLS server events, worker child lifecycle, event-loop lag, host state).
// Observation only: silent on pass; assertions, timeouts and product code are unchanged.
test('R5.35 HTTP: password unlock → DeviceApproval → authorize; reject missing unlock / DeviceApproval / Passkey-only',{timeout:120000},withFailureDiagnostics('password-unlock-http-r535',async (t,diag)=>{
 diag.watchChildProcesses();diag.phase('setup');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'r535-http-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const cert=selfsigned.generate([{name:'commonName',value:'localhost'}],{keySize:2048,algorithm:'sha256'});
 const server=https.createServer({key:cert.private,cert:cert.cert});diag.watchServer(server,'owner-https');
 await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>{server.closeAllConnections();server.close(r);}));
 const origin='https://localhost:'+server.address().port;
 const device=pairedDevice(dir);let h,vault;
 const deviceGate=createDeviceApprovalGate({registry:createV24DeviceRegistry({stateFile:device.stateFile}),deviceOwners:{[device.deviceId]:[A]},requireBinding:true,now:()=>h.clock.now});
 const acl=fakeAcl(),password=randomBytes(24).toString('base64url');
 const backup=ethers.encryptKeystoreJsonSync(new ethers.Wallet('0x'+KEY_A),password,{scrypt:{N:16384,r:8,p:1}});
 const backupFile=path.join(dir,'authorized-backup.json'),passwordFile=path.join(dir,'authorized-backup.password');
 fs.writeFileSync(backupFile,backup);fs.writeFileSync(passwordFile,password+'\n');acl.restrict(backupFile);acl.restrict(passwordFile);
 const backupSource=authorizedBackupSource({file:backupFile,passwordFile});
 h=harness({deviceGate,allowBroadcast:true,keyCustody:()=>vault&&vault.status().configured===false?vault.acquisitionStatus():null});t.after(()=>h.store.close());
 const vaultDir=path.join(dir,'vault');
 vault=createOwnerKeyVault({explicitMigration:true,dir:vaultDir,serverKey:randomBytes(32),rpId:'localhost',origin,counterStore:h.store.counterStore,acl,repoRoot:null,keySource:backupSource,now:()=>h.clock.now});
 const migration=createOwnerMigration({vault,engine:h.engine,services:h.services,store:h.store,deviceGate,origin,backupSource,acl,repoRoot:null,now:()=>h.clock.now});
 const unified=createUnifiedAuthorization({vault,engine:h.engine,services:h.services,store:h.store,deviceGate,origin,now:()=>h.clock.now});
 const relayRows=new Map();
 const approvalRelay={async request(body){const id=randomUUID();relayRows.set(id,{...body,id,workflowId:body.plan.id,status:'pending'});return {id};},async read(id){return relayRows.get(id);}};
 const approveLatest=()=>{const r=[...relayRows.values()].at(-1);assert.ok(r);r.approval=device.approve({plan:r.plan,planHash:r.planHash},{workflowId:r.workflowId,nonce:r.nonce,expiresAt:r.expiresAt});r.status='approved';};
 server.on('request',createV25App({engine:h.engine,services:h.services,origin,ownerVault:vault,unified,approvalRelay,migration,deviceOwners:{[device.deviceId]:[A]},deviceRegistry:createV24DeviceRegistry({stateFile:device.stateFile}),broadcastEnabled:true,signerReady:true,deviceApprovalRequired:true,now:()=>h.clock.now}));

 diag.phase('status');
 const status0=await request(origin,'/api/status');
 assert.equal(status0.status,200);
 assert.equal(status0.json.passkeyRequired,false);
 assert.equal(status0.json.ownerUnlock.mode,'PASSWORD_SESSION');
 assert.equal(status0.json.ownerUnlock.ttlMs,900000);

 diag.phase('prepare-activation');
 const view=await h.engine.prepareActivation(h.request,h.session);
 diag.phase('migration-issue');
 const issued=await migration.issue(view.id,{backupHash:createHash('sha256').update(backup).digest('hex')},h.session);
 await approvalRelay.request({deviceId:device.deviceId,plan:issued.plan,planHash:issued.planHash,nonce:issued.migration.nonce,expiresAt:issued.migration.expiresAt});
 approveLatest();
 const consent={migrationId:issued.migration.id,intentHash:digest(issued.migration),consentToServerCustody:true,scope:'INITIALIZE_ONLY_NO_TRANSACTION'};
 const migApproval=(await approvalRelay.read([...relayRows.keys()].at(-1))).approval;
 diag.phase('migration-commit-import-worker');
 const evidence=await migration.commit(issued.migration.id,{consent,deviceApproval:migApproval},h.session);
 diag.phase('post-commit-checks');
 assert.equal(evidence.authMode,AUTH_MODE_PASSWORD_V1);
 assert.equal(JSON.parse(fs.readFileSync(path.join(vaultDir,OWNER_KEY_VAULT_FILE),'utf8')).authMode,AUTH_MODE_PASSWORD_V1);

 assert.equal((await request(origin,'/api/owner-vault/session/options',{method:'POST',body:{}})).status,404);

 diag.phase('password-unlock');
 const unlocked=await request(origin,'/api/owner-vault/password/unlock',{method:'POST',body:{password}});
 assert.equal(unlocked.status,200,JSON.stringify(unlocked.json));
 assert.ok(unlocked.json.unlockToken);
 assert.equal(unlocked.json.ownerUnlock.unlocked,true);
 const unlockToken=unlocked.json.unlockToken,vaultToken=unlocked.json.token;

 assert.equal((await request(origin,'/api/owner-vault/password/unlock',{method:'POST',body:{password:'nope'}})).status,400);
 assert.equal((await request(origin,'/api/status')).json.ownerVault.authMode,AUTH_MODE_PASSWORD_V1);

 diag.phase('unified-options-and-authorize');
 const uOpts=await request(origin,'/api/workflows/'+encodeURIComponent(view.id)+'/unified/options',{method:'POST',body:{deviceId:device.deviceId},token:vaultToken});
 assert.equal(uOpts.status,200,JSON.stringify(uOpts.json));
 assert.equal(uOpts.json.unlockRequired,true);
 assert.equal(uOpts.json.passkeyRequired,false);
 const ctxId=uOpts.json.context.id,planHash=uOpts.json.context.planHash,deviceRequestId=uOpts.json.deviceRequestId;

 // Pre-VERIFYING rejections
 assert.equal((await request(origin,'/api/unified/'+ctxId+'/authorize',{method:'POST',body:{response:{id:'x'},deviceRequestId,planHash,approvedActions:[...APPROVED_ACTIONS]},token:vaultToken})).status,400);
 assert.equal((await request(origin,'/api/unified/'+ctxId+'/authorize',{method:'POST',body:{deviceRequestId,planHash,approvedActions:[...APPROVED_ACTIONS]},token:vaultToken})).status,400);

 approveLatest();
 const ok=await request(origin,'/api/unified/'+ctxId+'/authorize',{method:'POST',body:{unlockToken,deviceRequestId,planHash,approvedActions:[...APPROVED_ACTIONS]},token:vaultToken});
 assert.equal(ok.status,200,JSON.stringify(ok.json));
 assert.equal(ok.json.status,'READY_FOR_BROADCAST');
 assert.equal(h.sent.length,0);
 diag.phase('broadcast-and-lock');
 const route='/api/unified/'+ctxId+'/broadcast';
 const broadcast={planHash,transactionId:ok.json.signatureEvidence.transactionId,approveBroadcast:true};
 const invoke=body=>request(origin,route,{method:'POST',body,token:vaultToken});
 assert.equal((await invoke({...broadcast,approveBroadcast:false})).status,400);
 assert.equal((await invoke({...broadcast,transactionId:'f'.repeat(64)})).status,400);
 assert.equal(h.sent.length,0);
 const activated=await invoke(broadcast);
 assert.equal(activated.status,200,JSON.stringify(activated.json));
 assert.equal(activated.json.context.status,'AUTOMATION_ACTIVE');
 assert.equal(h.sent.length,2);
 assert.equal((await invoke(broadcast)).status,400);
 assert.equal(h.sent.length,2);
 assert.doesNotMatch(JSON.stringify(activated.json.context),/privateKey|signedOwnerTransaction|loginSignature/i);

 const locked=await request(origin,'/api/owner-vault/password/unlock',{method:'DELETE',body:{unlockToken},token:vaultToken});
 assert.equal(locked.status,200);
 assert.equal(locked.json.ownerUnlock.unlocked,false);
 assert.throws(()=>vault.requireUnlock(unlockToken),/expired|missing|UNLOCK/i);
}));

test('R5.36 HTTP: standalone InitializeOnly via /api/owner-migration/options without prepareActivation',{timeout:120000},async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'r536-standalone-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const cert=selfsigned.generate([{name:'commonName',value:'localhost'}],{keySize:2048,algorithm:'sha256'});
 const server=https.createServer({key:cert.private,cert:cert.cert});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>{server.closeAllConnections();server.close(r);}));
 const origin='https://localhost:'+server.address().port;
 const device=pairedDevice(dir);let h,vault;
 const deviceGate=createDeviceApprovalGate({registry:createV24DeviceRegistry({stateFile:device.stateFile}),deviceOwners:{[device.deviceId]:[A]},requireBinding:true,now:()=>h.clock.now});
 const acl=fakeAcl(),password=randomBytes(24).toString('base64url');
 const backup=ethers.encryptKeystoreJsonSync(new ethers.Wallet('0x'+KEY_A),password,{scrypt:{N:16384,r:8,p:1}});
 const backupFile=path.join(dir,'authorized-backup.json'),passwordFile=path.join(dir,'authorized-backup.password');
 fs.writeFileSync(backupFile,backup);fs.writeFileSync(passwordFile,password+'\n');acl.restrict(backupFile);acl.restrict(passwordFile);
 const backupSource=authorizedBackupSource({file:backupFile,passwordFile});
 h=harness({deviceGate,allowBroadcast:true,keyCustody:()=>vault&&vault.status().configured===false?vault.acquisitionStatus():null});t.after(()=>h.store.close());
 const vaultDir=path.join(dir,'vault');
 vault=createOwnerKeyVault({explicitMigration:true,dir:vaultDir,serverKey:randomBytes(32),rpId:'localhost',origin,counterStore:h.store.counterStore,acl,repoRoot:null,keySource:backupSource,now:()=>h.clock.now});
 const migration=createOwnerMigration({vault,engine:h.engine,services:h.services,store:h.store,deviceGate,origin,backupSource,acl,repoRoot:null,now:()=>h.clock.now});
 const relayRows=new Map();
 const approvalRelay={async request(body){const id=randomUUID();relayRows.set(id,{...body,id,workflowId:body.plan.id,status:'pending'});return {id};},async read(id){return relayRows.get(id);}};
 const approveLatest=()=>{const r=[...relayRows.values()].at(-1);assert.ok(r);r.approval=device.approve({plan:r.plan,planHash:r.planHash},{workflowId:r.workflowId,nonce:r.nonce,expiresAt:r.expiresAt});r.status='approved';};
 const deviceRegistry=createV24DeviceRegistry({stateFile:device.stateFile});
 server.on('request',createV25App({engine:h.engine,services:h.services,origin,ownerVault:vault,approvalRelay,migration,deviceOwners:{[device.deviceId]:[A]},deviceRegistry,signerReady:true,deviceApprovalRequired:true,now:()=>h.clock.now}));

 const ownerBase58=TronWeb.address.fromHex(A);
 const challenge=await request(origin,'/api/session/challenge',{method:'POST',body:{owner:ownerBase58}});
 assert.equal(challenge.status,200);
 const sig=Trx.signMessageV2(challenge.json.message,KEY_A);
 const session=await request(origin,'/api/session',{method:'POST',body:{id:challenge.json.id,signatures:[sig]}});
 assert.equal(session.status,200,JSON.stringify(session.json));
 const token=session.json.token;
 const backupHash=createHash('sha256').update(backup).digest('hex');

 const beforeIssue=await request(origin,'/api/owner-migration/handoff-status',{token});
 assert.equal(beforeIssue.status,200,JSON.stringify(beforeIssue.json));
 assert.equal(beforeIssue.json.turn,'WINDOWS_INIT_ONLY',JSON.stringify(beforeIssue.json));
 assert.match(beforeIssue.json.turnLabel,/Windows.*InitializeOnly/);
 assert.equal(beforeIssue.json.depositReady,true);
 assert.equal(beforeIssue.json.suggestedDeviceId,device.deviceId);
 assert.equal(beforeIssue.json.deviceApprovalRequired,true);

 const issued=await request(origin,'/api/owner-migration/options',{method:'POST',body:{deviceId:device.deviceId,backupHash},token});
 assert.equal(issued.status,200,JSON.stringify(issued.json));
 assert.equal(issued.json.standalone,true);
 assert.equal(issued.json.migration.scope,'INITIALIZE_ONLY_NO_TRANSACTION');
 assert.match(JSON.stringify(issued.json.plan.authorizationPlan),/STANDALONE|standalone|INITIALIZE_ONLY/);
 const storeRow=h.store.migration(issued.json.migration.id);
 assert.equal(storeRow.workflowId,STANDALONE_INITIALIZE_ONLY);

 const pendingTurn=await request(origin,'/api/owner-migration/handoff-status?deviceRequestId='+encodeURIComponent(issued.json.deviceRequestId),{token});
 assert.equal(pendingTurn.json.turn,'PHONE_APPROVE');
 assert.match(pendingTurn.json.turnLabel,/现在轮到手机/);
 assert.equal(pendingTurn.json.deviceApprovalStatus,'pending');

 approveLatest();
 const approvedTurn=await request(origin,'/api/owner-migration/handoff-status?deviceRequestId='+encodeURIComponent(issued.json.deviceRequestId),{token});
 assert.equal(approvedTurn.json.turn,'WINDOWS_COMMIT');
 assert.match(approvedTurn.json.turnLabel,/Windows.*KeyVault/);

 const consent={migrationId:issued.json.migration.id,intentHash:digest(issued.json.migration),consentToServerCustody:true,scope:'INITIALIZE_ONLY_NO_TRANSACTION'};
 const commit=await request(origin,'/api/owner-migration/'+issued.json.migration.id+'/commit',{method:'POST',body:{consent,deviceRequestId:issued.json.deviceRequestId},token});
 assert.equal(commit.status,200,JSON.stringify(commit.json));
 assert.equal(vault.status().configured,true);
 assert.equal(vault.status().authMode,AUTH_MODE_PASSWORD_V1);
 assert.ok(!fs.readFileSync(path.join(vaultDir,OWNER_KEY_VAULT_FILE),'utf8').includes(KEY_A));

 const doneTurn=await request(origin,'/api/owner-migration/handoff-status',{token});
 assert.equal(doneTurn.json.turn,'KEYVAULT_READY');
 assert.equal(doneTurn.json.vaultOwnerMatchesSession,true);
 assert.equal(doneTurn.json.vaultIntegrityVerified,true);
 assert.equal(doneTurn.json.vaultCryptographicIntegrityVerified,false);
});

import test from 'node:test';import assert from 'node:assert/strict';import https from 'node:https';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {randomBytes,randomUUID,sign} from 'node:crypto';
import selfsigned from 'selfsigned';import {createApp} from '../server/app.mjs';import {createV25App} from '../server/v25-workflow.mjs';
import {createV24ApprovalClient} from '../server/v24-approval-client.mjs';
import {harness,A,B,KEY_A,KEY_B} from '../../sync-node-tron/test-node/helpers/unified-workflow-harness.mjs';
import {pairedDevice} from '../../sync-node-tron/test-node/helpers/paired-device.mjs';
import {fakeAcl} from '../../sync-node-tron/test-node/helpers/fake-acl.mjs';
import {createDeviceApprovalGate,createV24DeviceRegistry} from '../../sync-node-tron/scripts/unified-workflow/device-approval.mjs';
import {createUnifiedAuthorization,APPROVED_ACTIONS} from '../../sync-node-tron/scripts/unified-workflow/unified-authorization.mjs';
import {createOwnerKeyVault,OWNER_KEY_VAULT_FILE} from '../../sync-node-tron/scripts/unified-workflow/owner-key-vault.mjs';
import {digest} from '../../sync-node-tron/scripts/unified-workflow/policy.mjs';
import {Trx,ethers} from '../../sync-node-tron/scripts/unified-workflow/tron-adapters.mjs';
import {isolateWorkflowArtifacts} from './helpers/workflow-artifacts.mjs';
isolateWorkflowArtifacts();

const PASSWORD='landing-credential-secret';
function writeKeystore(dir,key){
 const acl=fakeAcl(),file=path.join(dir,'authorized-backup.json'),passwordFile=path.join(dir,'authorized-backup.password');
 fs.writeFileSync(file,ethers.encryptKeystoreJsonSync(new ethers.Wallet('0x'+key),PASSWORD,{scrypt:{N:1024,r:8,p:1}}));
 fs.writeFileSync(passwordFile,PASSWORD+'\n');acl.restrict(file);acl.restrict(passwordFile);
 return {acl,source:{type:'authorized-v3-backup',file,passwordFile}};
}
async function listen(t){
 const cert=selfsigned.generate([{name:'commonName',value:'localhost'}],{keySize:2048,algorithm:'sha256',extensions:[{name:'subjectAltName',altNames:[{type:2,value:'localhost'}]}]});
 const start=app=>new Promise(resolve=>{const s=https.createServer({key:cert.private,cert:cert.cert},app);s.listen(0,'127.0.0.1',()=>resolve(s));t.after(()=>new Promise(r=>{s.closeAllConnections();s.close(r);}));});
 const call=(base,method,url,body,token,originHeader)=>new Promise((resolve,reject)=>{const q=https.request(new URL(url,base),{method,ca:cert.cert,headers:{origin:originHeader,'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})}},r=>{let text='';r.on('data',b=>text+=b);r.on('end',()=>resolve({status:r.statusCode,body:JSON.parse(text||'null')}));});q.on('error',reject);q.end(body?JSON.stringify(body):undefined);});
 return {cert,start,call};
}

test('V3 keystore binds to the approved plan without allowing legacy Passkey import',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v3-landing-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const device=pairedDevice(dir),adminToken=randomBytes(32).toString('base64url'),{acl,source}=writeKeystore(dir,KEY_A);
 const {cert,start,call}=await listen(t);
 const relay=await start(createApp({dir,adminToken,pollMs:1})),relayOrigin='https://localhost:'+relay.address().port;
 const web=await start(),origin='https://localhost:'+web.address().port;
 let h,vault;const deviceGate=createDeviceApprovalGate({registry:createV24DeviceRegistry({stateFile:device.stateFile}),deviceOwners:{[device.deviceId]:[A]},requireBinding:true,now:()=>h.clock.now});
 h=harness({deviceGate,allowBroadcast:true,keyCustody:()=>vault&&vault.status().configured===false?vault.acquisitionStatus():null});t.after(()=>h.store.close());
 const vaultDir=path.join(dir,'owner-key-vault'),vaultFile=path.join(vaultDir,OWNER_KEY_VAULT_FILE);
 vault=createOwnerKeyVault({keySource:source,dir:vaultDir,serverKey:randomBytes(32),rpId:'localhost',origin,counterStore:h.store.counterStore,acl,repoRoot:null});
 const unified=createUnifiedAuthorization({store:h.store,engine:h.engine,services:h.services,vault,deviceGate,origin});
 const bridge=createV24ApprovalClient({origin:relayOrigin,ca:cert.cert,adminToken});
 web.on('request',createV25App({engine:h.engine,services:h.services,origin,ownerVault:vault,unified,approvalRelay:bridge,deviceOwners:{[device.deviceId]:[A]},deviceRegistry:createV24DeviceRegistry({stateFile:device.stateFile}),broadcastEnabled:false,signerReady:true,deviceApprovalRequired:true}));
 const status=(await call(origin,'GET','/api/status',null,null,origin)).body;
 assert.equal(status.broadcastEnabled,false);assert.equal(status.ownerVault.keyAcquisition.supported,true);assert.equal(status.ownerVault.keyAcquisition.addressDeclared,A);
 assert.equal(JSON.stringify(status).includes(PASSWORD),false);assert.equal(JSON.stringify(status).includes(KEY_A),false);
 const challenge=(await call(origin,'POST','/api/session/challenge',{owner:A},null,origin)).body;
 const token=(await call(origin,'POST','/api/session',{id:challenge.id,signatures:[await Trx.signMessageV2(challenge.message,KEY_A)]},null,origin)).body.token;
 const view=(await call(origin,'POST','/api/workflows',h.request,token,origin)).body;
 assert.equal(view.state,'AWAITING_OWNER_APPROVAL');assert.equal(view.plan.keyCustody.addressDeclared,A);assert.equal(view.plan.keyCustody.sha256,status.ownerVault.keyAcquisition.sha256);
 const requested=await call(origin,'POST','/api/workflows/'+view.id+'/unified/options',{deviceId:device.deviceId},token,origin);assert.equal(requested.status,200);
 const o=requested.body;assert.equal(o.context.keystore.sha256,view.plan.keyCustody.sha256);assert.equal(o.context.keystoreHash,digest(o.context.keystore));
 const leaked=await call(origin,'POST','/api/unified/'+o.context.id+'/authorize',{response:{},deviceRequestId:o.deviceRequestId,planHash:view.planHash,approvedActions:[...APPROVED_ACTIONS],keyImport:{consentToServerCustody:true,password:PASSWORD}},token,origin);
 assert.equal(leaked.status,400);assert.equal(JSON.stringify(leaked.body).includes(PASSWORD),false);assert.equal(fs.existsSync(vaultFile),false);
 const registered=await call(origin,'POST','/api/unified/'+o.context.id+'/passkey/register',{response:{}},token,origin);
 assert.equal(registered.status,404);assert.equal(registered.body.code,'PASSKEY_DEPRECATED');
 const signed=payload=>{const data=Buffer.from(JSON.stringify(payload));return {deviceId:device.deviceId,payload:data.toString('base64'),signature:sign('sha256',data,device.privateKey).toString('base64')};};
 const envelope=action=>({deviceId:device.deviceId,action,timestamp:Date.now(),nonce:randomUUID()});
 const poll=await call(relayOrigin,'POST','/device/approval/poll',signed(envelope('/device/approval/poll')),null,origin);
 assert.equal(poll.body.approval.plan.keyCustody.sha256,view.plan.keyCustody.sha256);assert.equal(poll.body.approval.plan.keyCustody.addressDeclared,A);
 const deviceApproval=device.approve(view,{workflowId:view.id,nonce:o.context.nonce,expiresAt:o.context.expiresAt});
 assert.equal((await call(relayOrigin,'POST','/device/approval/result',signed({...envelope('/device/approval/result'),approvalId:o.deviceRequestId,approval:deviceApproval}),null,origin)).status,200);
 const authorized=await call(origin,'POST','/api/unified/'+o.context.id+'/authorize',{response:{},deviceRequestId:o.deviceRequestId,planHash:view.planHash,approvedActions:[...APPROVED_ACTIONS],keyImport:{consentToServerCustody:true}},token,origin);
 assert.equal(authorized.status,400);assert.match(authorized.body.detail,/Passkey assertions are not accepted/);
 assert.equal(JSON.stringify(authorized.body).includes(KEY_A),false);assert.equal(JSON.stringify(authorized.body).includes(PASSWORD),false);
 assert.equal(fs.existsSync(vaultFile),false);
 const broadcast=await call(origin,'POST','/api/unified/'+o.context.id+'/broadcast',{planHash:view.planHash,approveBroadcast:true},token,origin);
 assert.equal(broadcast.status,403);assert.equal(h.sent.length,0);
});

test('V3 keystore for another wallet pauses before a plan exists',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v3-landing-pause-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const {acl,source}=writeKeystore(dir,KEY_B);const {start,call}=await listen(t);const web=await start(),origin='https://localhost:'+web.address().port;
 const h=harness({keyCustody:()=>vault.acquisitionStatus()});t.after(()=>h.store.close());
 const vault=createOwnerKeyVault({keySource:source,dir:path.join(dir,'owner-key-vault'),serverKey:randomBytes(32),rpId:'localhost',origin,counterStore:h.store.counterStore,acl,repoRoot:null});
 web.on('request',createV25App({engine:h.engine,services:h.services,origin,ownerVault:vault,broadcastEnabled:false,signerReady:true}));
 const challenge=(await call(origin,'POST','/api/session/challenge',{owner:A},null,origin)).body;
 const token=(await call(origin,'POST','/api/session',{id:challenge.id,signatures:[await Trx.signMessageV2(challenge.message,KEY_A)]},null,origin)).body.token;
 const paused=await call(origin,'POST','/api/workflows',h.request,token,origin);
 assert.equal(paused.status,400);assert.match(paused.body.detail,/工作流已暂停/);assert.equal(JSON.stringify(paused.body).includes(PASSWORD),false);assert.equal(JSON.stringify(paused.body).includes(KEY_B),false);assert.equal(h.sent.length,0);
});

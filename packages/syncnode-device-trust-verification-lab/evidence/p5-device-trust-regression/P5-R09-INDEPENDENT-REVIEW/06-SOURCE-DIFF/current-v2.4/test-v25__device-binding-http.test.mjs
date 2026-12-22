import test from 'node:test';import assert from 'node:assert/strict';import https from 'node:https';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {randomBytes,randomUUID,sign} from 'node:crypto';
import selfsigned from 'selfsigned';import {createApp} from '../server/app.mjs';import {createV25App} from '../server/v25-workflow.mjs';
import {createV24ApprovalClient} from '../server/v24-approval-client.mjs';
import {persistDeviceOwners,startV24DeviceOwnerAutobind} from '../server/v24-device-owner-autobind.mjs';
import {harness,A,B,KEY_A,KEY_B} from '../../sync-node-tron/test-node/helpers/unified-workflow-harness.mjs';
import {pairedDevice} from '../../sync-node-tron/test-node/helpers/paired-device.mjs';
import {createDeviceApprovalGate,createV24DeviceRegistry,DEVICE_OWNER_BINDING_PURPOSE} from '../../sync-node-tron/scripts/unified-workflow/device-approval.mjs';
import {base58FromHex41} from '../../sync-node-tron/scripts/local-wallet-keyfile.mjs';
import {digest} from '../../sync-node-tron/scripts/unified-workflow/policy.mjs';
import {Trx} from '../../sync-node-tron/scripts/unified-workflow/tron-adapters.mjs';
import {isolateWorkflowArtifacts} from './helpers/workflow-artifacts.mjs';
isolateWorkflowArtifacts();

async function setup(t,{owners=[A],ownerVault=null}={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'device-binding-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const device=pairedDevice(dir),adminToken=randomBytes(32).toString('base64url');
 const cert=selfsigned.generate([{name:'commonName',value:'localhost'}],{keySize:2048,algorithm:'sha256',extensions:[{name:'subjectAltName',altNames:[{type:2,value:'localhost'}]}]});
 async function server(app){const s=https.createServer({key:cert.private,cert:cert.cert},app);await new Promise(r=>s.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>{s.closeAllConnections();s.close(r);}));return s;}
 const relay=await server(createApp({dir,adminToken,pollMs:1})),relayOrigin='https://localhost:'+relay.address().port;
 const web=await server(),origin='https://localhost:'+web.address().port;
 const call=(base,method,url,body,token)=>new Promise((resolve,reject)=>{const q=https.request(new URL(url,base),{method,ca:cert.cert,headers:{origin,'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})}},r=>{let text='';r.on('data',b=>text+=b);r.on('end',()=>resolve({status:r.statusCode,body:JSON.parse(text)}));});q.on('error',reject);q.end(body?JSON.stringify(body):undefined);});
 const walletA=base58FromHex41(A);
 const deviceOwners={[device.deviceId]:owners.map(o=>base58FromHex41(o))},unboundDevices=[];
 const configPath=path.join(dir,'v25.local.json');fs.writeFileSync(configPath,JSON.stringify({v24DeviceOwners:deviceOwners},null,4)+'\n');
 const ctl={skewMs:0,persistFails:false};
 const auditFile=path.join(dir,'device-owner-binding.jsonl');
 const registry=createV24DeviceRegistry({stateFile:device.stateFile});
 const deviceGate=createDeviceApprovalGate({registry,deviceOwners,requireBinding:true});
 const h=harness({deviceGate});t.after(()=>h.store.close());
 web.on('request',createV25App({engine:h.engine,services:h.services,origin,ownerVault,approvalRelay:createV24ApprovalClient({origin:relayOrigin,ca:cert.cert,adminToken}),
  deviceOwners,unboundDevices,deviceRegistry:registry,deviceGate,deviceBindingAuditFile:auditFile,now:()=>Date.now()+ctl.skewMs,
  persistDeviceOwners:(map,unbound)=>{if(ctl.persistFails)throw Error('disk full');persistDeviceOwners(configPath,map,unbound);}}));
 // The fixture chain serves one account and sessions re-read it per request: point it at the acting Owner.
 const chainAs=owner=>Object.assign(h.account,{address:owner,owner_permission:{...h.account.owner_permission,keys:[{address:owner,weight:1}]},active_permission:h.account.active_permission.map(p=>({...p,keys:[{address:owner,weight:1}]}))});
 const login=async(owner,key)=>{
  chainAs(owner);
  const c=(await call(origin,'POST','/api/session/challenge',{owner})).body;const r=await call(origin,'POST','/api/session',{id:c.id,signatures:[await Trx.signMessageV2(c.message,key)]});assert.equal(r.status,200,JSON.stringify(r.body));return r.body.token;};
 const signed=payload=>{const data=Buffer.from(JSON.stringify(payload));return {deviceId:device.deviceId,payload:data.toString('base64'),signature:sign('sha256',data,device.privateKey).toString('base64')};};
 const envelopeFor=action=>({deviceId:device.deviceId,action,timestamp:Date.now(),nonce:randomUUID()});
 const pollRelay=async()=>(await call(relayOrigin,'POST','/device/approval/poll',signed(envelopeFor('/device/approval/poll')))).body.approval;
 const phoneApproves=async row=>{
  const approval=device.approve({plan:row.plan,planHash:row.planHash},{workflowId:row.workflowId,nonce:row.nonce,expiresAt:row.expiresAt});
  const r=await call(relayOrigin,'POST','/device/approval/result',signed({...envelopeFor('/device/approval/result'),approvalId:row.id,approval}));
  assert.equal(r.status,200,JSON.stringify(r.body));return approval;
 };
 const auditEvents=()=>fs.existsSync(auditFile)?fs.readFileSync(auditFile,'utf8').trim().split('\n').map(l=>JSON.parse(l)):[];
 return {device,deviceOwners,unboundDevices,deviceGate,registry,configPath,auditFile,auditEvents,ctl,walletA,call,origin,login,chainAs,pollRelay,phoneApproves};
}
const ordinaryPlan=(owner,id)=>({id,walletAddress:owner,expiresAt:Date.now()+120000});
const approveOrdinary=(device,plan)=>device.approve({plan,planHash:digest(plan)},{workflowId:plan.id,expiresAt:plan.expiresAt});

test('device holder approval appends account B to a device bound to wallet A, once',{timeout:60000},async t=>{
 const s=await setup(t);const tokenB=await s.login(B,KEY_B);
 const options=await s.call(s.origin,'POST','/api/device-binding/options',{deviceId:s.device.deviceId},tokenB);
 assert.equal(options.status,200,JSON.stringify(options.body));assert.equal(options.body.ownerAddress,base58FromHex41(B));
 const row=await s.pollRelay();
 assert.equal(row.id,options.body.deviceRequestId);
 assert.equal(row.plan.purpose,DEVICE_OWNER_BINDING_PURPOSE);
 assert.equal(row.plan.ownerBase58,base58FromHex41(B));
 assert.equal(row.plan.deviceId,s.device.deviceId);
 const early=await s.call(s.origin,'POST','/api/device-binding/'+options.body.bindingId+'/commit',{deviceRequestId:row.id},tokenB);
 assert.equal(early.status,403);assert.equal(early.body.code,'DEVICE_APPROVAL_REQUIRED');
 const approval=await s.phoneApproves(row);
 // A binding approval must never stand in for an ordinary Owner-bound plan approval.
 await assert.rejects(s.deviceGate.verify(row.plan,approval),{code:'DEVICE_APPROVAL_REJECTED'});
 const tokenA=await s.login(A,KEY_A);
 const foreign=await s.call(s.origin,'POST','/api/device-binding/'+options.body.bindingId+'/commit',{deviceRequestId:row.id},tokenA);
 assert.equal(foreign.status,404);
 s.chainAs(B);
 const committed=await s.call(s.origin,'POST','/api/device-binding/'+options.body.bindingId+'/commit',{deviceRequestId:row.id},tokenB);
 assert.equal(committed.status,200,JSON.stringify(committed.body));assert.equal(committed.body.ownerCount,2);
 assert.deepEqual(s.deviceOwners[s.device.deviceId],[s.walletA,base58FromHex41(B)]);
 // Still refused once B is bound, so the refusal is the purpose check, not the missing binding.
 await assert.rejects(s.deviceGate.verify(row.plan,approval),{code:'DEVICE_APPROVAL_REJECTED'});
 assert.deepEqual(JSON.parse(fs.readFileSync(s.configPath,'utf8')).v24DeviceOwners[s.device.deviceId],[s.walletA,base58FromHex41(B)]);
 const audit=s.auditEvents();
 assert.deepEqual(audit.filter(e=>e.event==='device_owner_bound').map(e=>e.owner),[base58FromHex41(B)]);
 assert.deepEqual(audit.filter(e=>e.event==='device_binding_rejected').map(e=>[e.code,e.owner]),[['DEVICE_APPROVAL_REQUIRED',base58FromHex41(B)],['DEVICE_BINDING_UNKNOWN',s.walletA]]);
 assert.doesNotMatch(JSON.stringify(audit),/token|signature/i);
 const replay=await s.call(s.origin,'POST','/api/device-binding/'+options.body.bindingId+'/commit',{deviceRequestId:row.id},tokenB);
 assert.equal(replay.status,404);
 const again=await s.call(s.origin,'POST','/api/device-binding/options',{deviceId:s.device.deviceId},tokenB);
 assert.equal(again.status,409);assert.equal(again.body.code,'DEVICE_ALREADY_BOUND');
});

test('device binding rejects malformed, unpaired and mismatched requests without touching bindings',{timeout:60000},async t=>{
 const s=await setup(t);const tokenB=await s.login(B,KEY_B);
 const before=JSON.stringify(s.deviceOwners);
 for(const deviceId of [undefined,'',42,'ab'.repeat(31),'AB'.repeat(32)]){
  const r=await s.call(s.origin,'POST','/api/device-binding/options',{deviceId},tokenB);
  assert.equal(r.status,400,String(deviceId));assert.equal(r.body.code,'DEVICE_ID_INVALID');
 }
 const unpaired=await s.call(s.origin,'POST','/api/device-binding/options',{deviceId:'ef'.repeat(32)},tokenB);
 assert.equal(unpaired.status,404);assert.equal(unpaired.body.code,'DEVICE_NOT_PAIRED');
 assert.equal((await s.call(s.origin,'POST','/api/device-binding/options',{deviceId:s.device.deviceId,owner:A},tokenB)).status,400);
 assert.equal((await s.call(s.origin,'POST','/api/device-binding/options',{deviceId:s.device.deviceId})).status,401);
 const options=await s.call(s.origin,'POST','/api/device-binding/options',{deviceId:s.device.deviceId},tokenB);
 const row=await s.pollRelay();await s.phoneApproves(row);
 const wrongRequest=await s.call(s.origin,'POST','/api/device-binding/'+options.body.bindingId+'/commit',{deviceRequestId:randomUUID()},tokenB);
 assert.equal(wrongRequest.status,400);assert.equal(wrongRequest.body.code,'DEVICE_REQUEST_MISMATCH');
 assert.equal(JSON.stringify(s.deviceOwners),before);
 const audit=s.auditEvents();
 assert.ok(audit.every(e=>e.event==='device_binding_rejected'&&e.action==='bind'&&e.owner===base58FromHex41(B)));
 assert.deepEqual(audit.map(e=>e.code),[...Array(5).fill('DEVICE_ID_INVALID'),'DEVICE_NOT_PAIRED','DEVICE_REQUEST_MISMATCH']);
});

test('handoff-status reports DEVICE_BINDING_REQUIRED, not DONE, for an Owner without a bound device',{timeout:60000},async t=>{
 // Wallet A's KeyVault exists; R557 structural integrity requires vaultId + authMode + owner match.
 const ownerVault={status:()=>({configured:true,owner:A,authMode:'PASSWORD_V1',vaultId:'vault-a'})};
 const s=await setup(t,{ownerVault});
 const handoff=token=>s.call(s.origin,'GET','/api/owner-migration/handoff-status',undefined,token);
 const tokenB=await s.login(B,KEY_B);
 const unboundB=await handoff(tokenB);
 assert.equal(unboundB.status,200,JSON.stringify(unboundB.body));
 assert.equal(unboundB.body.turn,'DEVICE_BINDING_REQUIRED');
 assert.equal(unboundB.body.deviceBindingStatus,'DEVICE_BINDING_REQUIRED');
 assert.equal(unboundB.body.boundDeviceCount,0);
 assert.equal(unboundB.body.suggestedDeviceId,null);
 assert.equal(unboundB.body.deviceRequestId,null);
 assert.equal(unboundB.body.vaultOwnerMatchesSession,false);
 assert.equal(unboundB.body.vaultIntegrityVerified,false);
 assert.equal(unboundB.body.vaultCryptographicIntegrityVerified,false);
 const tokenA=await s.login(A,KEY_A);
 const ready=await handoff(tokenA);
 assert.equal(ready.body.turn,'KEYVAULT_READY');
 assert.equal(ready.body.deviceBindingStatus,'BOUND');
 assert.equal(ready.body.boundDeviceCount,1);
 assert.equal(ready.body.vaultOwnerMatchesSession,true);
 assert.equal(ready.body.vaultScope,'legacy-global');
 assert.equal(ready.body.vaultIntegrityVerified,true);
 assert.equal(ready.body.vaultCryptographicIntegrityVerified,false);
 assert.match(ready.body.turnLabel,/结构完整性已通过/);
 s.deviceOwners[s.device.deviceId].push(base58FromHex41(B));
 s.chainAs(B);
 const otherVault=await handoff(tokenB);
 // No accountVaults in this fixture → foreign global vault stays KEYVAULT_OTHER_OWNER.
 assert.equal(otherVault.body.turn,'KEYVAULT_OTHER_OWNER');
 assert.equal(otherVault.body.boundDeviceCount,1);
 assert.equal(otherVault.body.vaultOwnerMatchesSession,false);
 assert.equal(otherVault.body.unifiedUsesAccountVault,false);
 for(const body of [unboundB.body,ready.body,otherVault.body])assert.notEqual(body.turn,'DONE');
});

const unbindOptions=(s,token,deviceId=s.device.deviceId)=>s.call(s.origin,'POST','/api/device-binding/unbind/options',{deviceId},token);
const unbindCommit=(s,token,id,body)=>s.call(s.origin,'POST','/api/device-binding/unbind/'+id+'/commit',body,token);

test('an Owner unbinds its own device without the device, immediately and only for itself',{timeout:60000},async t=>{
 const s=await setup(t,{owners:[A,B]});const id=s.device.deviceId;
 const planA=ordinaryPlan(A,'wf-a'),planB=ordinaryPlan(B,'wf-b');
 const approvalA=approveOrdinary(s.device,planA),approvalB=approveOrdinary(s.device,planB);
 await s.deviceGate.verify(planB,approvalB);
 const tokenB=await s.login(B,KEY_B);
 const options=await unbindOptions(s,tokenB);
 assert.equal(options.status,200,JSON.stringify(options.body));
 assert.equal(options.body.deviceId,id);assert.equal(options.body.ownerAddress,base58FromHex41(B));
 assert.ok(options.body.effects.some(e=>e.includes('其他账户不受影响')));
 assert.ok(options.body.effects.some(e=>e.includes('不会因解绑而撤销')));
 assert.doesNotMatch(JSON.stringify(options.body),new RegExp(s.walletA));
 // The device is never asked: a lost or stolen phone must not be able to block its own revocation.
 assert.equal(await s.pollRelay(),null);
 const confirmWith={deviceId:id,ownerAddress:base58FromHex41(B),confirm:true};
 for(const body of [{...confirmWith,confirm:false},{deviceId:id,ownerAddress:base58FromHex41(B)},{...confirmWith,ownerAddress:s.walletA},{...confirmWith,deviceId:'ab'.repeat(32)}]){
  const r=await unbindCommit(s,tokenB,options.body.unbindId,body);
  assert.equal(r.status,400,JSON.stringify(body));assert.equal(r.body.code,'UNBIND_CONFIRMATION_REQUIRED');
 }
 const tokenA=await s.login(A,KEY_A);
 const foreign=await unbindCommit(s,tokenA,options.body.unbindId,confirmWith);
 assert.equal(foreign.status,404);assert.equal(foreign.body.code,'DEVICE_UNBIND_UNKNOWN');
 assert.deepEqual(s.deviceOwners[id],[s.walletA,base58FromHex41(B)]);
 s.chainAs(B);
 const committed=await unbindCommit(s,tokenB,options.body.unbindId,confirmWith);
 assert.equal(committed.status,200,JSON.stringify(committed.body));
 assert.deepEqual(committed.body,{unbound:true,deviceId:id,ownerAddress:base58FromHex41(B)});
 assert.deepEqual(s.deviceOwners[id],[s.walletA]);
 await assert.rejects(s.deviceGate.verify(planB,approvalB),{code:'DEVICE_OWNER_NOT_BOUND'});
 assert.equal((await s.deviceGate.verify(planA,approvalA)).deviceId,id);
 const replay=await unbindCommit(s,tokenB,options.body.unbindId,confirmWith);
 assert.equal(replay.status,404);assert.equal(replay.body.code,'DEVICE_UNBIND_UNKNOWN');
 const again=await unbindOptions(s,tokenB);
 assert.equal(again.status,404);assert.equal(again.body.code,'DEVICE_NOT_BOUND');
 const saved=JSON.parse(fs.readFileSync(s.configPath,'utf8'));
 assert.deepEqual(saved.v24DeviceOwners,{[id]:[s.walletA]});assert.deepEqual(saved.v24DeviceUnbound,[id]);
 const audit=s.auditEvents();
 assert.deepEqual(audit.filter(e=>e.event==='device_owner_unbound').map(e=>[e.deviceId,e.owner,e.remainingOwnerCount]),[[id,base58FromHex41(B),1]]);
 assert.deepEqual(audit.filter(e=>e.event==='device_binding_rejected').map(e=>e.code),[...Array(4).fill('UNBIND_CONFIRMATION_REQUIRED'),'DEVICE_UNBIND_UNKNOWN','DEVICE_UNBIND_UNKNOWN','DEVICE_NOT_BOUND']);
 assert.doesNotMatch(JSON.stringify(audit),/token|signature/i);
});

test('a second pending unbind for the same device and Owner cannot commit twice',{timeout:60000},async t=>{
 const s=await setup(t,{owners:[A,B]});const tokenB=await s.login(B,KEY_B);
 const first=await unbindOptions(s,tokenB),second=await unbindOptions(s,tokenB);
 const confirmWith={deviceId:s.device.deviceId,ownerAddress:base58FromHex41(B),confirm:true};
 assert.equal((await unbindCommit(s,tokenB,first.body.unbindId,confirmWith)).status,200);
 const late=await unbindCommit(s,tokenB,second.body.unbindId,confirmWith);
 assert.equal(late.status,409);assert.equal(late.body.code,'DEVICE_NOT_BOUND');
 assert.deepEqual(s.deviceOwners[s.device.deviceId],[s.walletA]);
});

test('unbinding requires a recent sign-in and leaves memory and config unchanged when saving fails',{timeout:60000},async t=>{
 const s=await setup(t,{owners:[A,B]});const id=s.device.deviceId;
 const confirmWith={deviceId:id,ownerAddress:base58FromHex41(B),confirm:true};
 let tokenB=await s.login(B,KEY_B);
 s.ctl.skewMs=301_000;
 const stale=await unbindOptions(s,tokenB);
 assert.equal(stale.status,401);assert.equal(stale.body.code,'REAUTH_REQUIRED');
 tokenB=await s.login(B,KEY_B);
 s.ctl.skewMs+=200_000;
 const options=await unbindOptions(s,tokenB);assert.equal(options.status,200);
 // The unbind request is still live; only the sign-in has aged past the window.
 s.ctl.skewMs+=150_000;
 const staleCommit=await unbindCommit(s,tokenB,options.body.unbindId,confirmWith);
 assert.equal(staleCommit.status,401);assert.equal(staleCommit.body.code,'REAUTH_REQUIRED');
 tokenB=await s.login(B,KEY_B);
 const configBefore=fs.readFileSync(s.configPath,'utf8'),ownersBefore=JSON.stringify(s.deviceOwners);
 const retry=await unbindOptions(s,tokenB);
 s.ctl.persistFails=true;
 const failed=await unbindCommit(s,tokenB,retry.body.unbindId,confirmWith);
 assert.equal(failed.status,500);assert.equal(failed.body.code,'DEVICE_BINDING_PERSIST_FAILED');
 assert.equal(JSON.stringify(s.deviceOwners),ownersBefore);assert.deepEqual(s.unboundDevices,[]);
 assert.equal(fs.readFileSync(s.configPath,'utf8'),configBefore);
 const planB=ordinaryPlan(B,'wf-b');
 assert.equal((await s.deviceGate.verify(planB,approveOrdinary(s.device,planB))).deviceId,id);
 assert.ok(s.auditEvents().some(e=>e.event==='device_owner_unbind_failed'&&e.owner===base58FromHex41(B)));
 assert.ok(!s.auditEvents().some(e=>e.event==='device_owner_unbound'));
 s.ctl.persistFails=false;
 const ok=await unbindCommit(s,tokenB,(await unbindOptions(s,tokenB)).body.unbindId,confirmWith);
 assert.equal(ok.status,200,JSON.stringify(ok.body));
});

test('after a restart the unbound device stays unbound and autobind does not rebind it',{timeout:60000},async t=>{
 const s=await setup(t,{owners:[A,B]});const id=s.device.deviceId;
 const tokenB=await s.login(B,KEY_B);
 assert.equal((await unbindCommit(s,tokenB,(await unbindOptions(s,tokenB)).body.unbindId,{deviceId:id,ownerAddress:base58FromHex41(B),confirm:true})).status,200);
 const tokenA=await s.login(A,KEY_A);
 assert.equal((await unbindCommit(s,tokenA,(await unbindOptions(s,tokenA)).body.unbindId,{deviceId:id,ownerAddress:s.walletA,confirm:true})).status,200);
 assert.equal(Object.hasOwn(s.deviceOwners,id),false);
 // Restart: rebuild the gate and autobind from the saved config only.
 const saved=JSON.parse(fs.readFileSync(s.configPath,'utf8'));
 assert.deepEqual(saved.v24DeviceOwners,{});assert.deepEqual(saved.v24DeviceUnbound,[id]);
 const gate=createDeviceApprovalGate({registry:s.registry,deviceOwners:saved.v24DeviceOwners,requireBinding:true});
 for(const owner of [A,B]){const plan=ordinaryPlan(owner,'wf-'+owner);await assert.rejects(gate.verify(plan,approveOrdinary(s.device,plan)),{code:'DEVICE_OWNER_NOT_BOUND'});}
 const logs=[];
 const ctl=startV24DeviceOwnerAutobind({stateFile:s.device.stateFile,deviceOwners:saved.v24DeviceOwners,unboundDevices:saved.v24DeviceUnbound,configPath:s.configPath,resolveOwnerHex41:()=>B,intervalMs:60_000,log:m=>logs.push(m)});
 ctl.flush();ctl.close();
 assert.deepEqual(saved.v24DeviceOwners,{});assert.deepEqual(logs,[]);
 assert.deepEqual(JSON.parse(fs.readFileSync(s.configPath,'utf8')).v24DeviceOwners,{});
});

test('unbind rejects malformed ids and devices bound only to other Owners without revealing them',{timeout:60000},async t=>{
 const s=await setup(t,{owners:[A]});const tokenB=await s.login(B,KEY_B);
 for(const deviceId of [null,'',7,'AB'.repeat(32)]){
  const r=await unbindOptions(s,tokenB,deviceId);assert.equal(r.status,400);assert.equal(r.body.code,'DEVICE_ID_INVALID');
 }
 const foreign=await unbindOptions(s,tokenB),unknown=await unbindOptions(s,tokenB,'ef'.repeat(32));
 assert.equal(foreign.status,404);assert.deepEqual(foreign.body,unknown.body);
 assert.equal((await s.call(s.origin,'POST','/api/device-binding/unbind/options',{deviceId:s.device.deviceId,owner:A},tokenB)).status,400);
 assert.equal((await s.call(s.origin,'POST','/api/device-binding/unbind/options',{deviceId:s.device.deviceId})).status,401);
 assert.deepEqual(s.deviceOwners,{[s.device.deviceId]:[s.walletA]});
});

test('G4 diagnostics distinguish paired relay devices from session Owner binding without listing other Owners',{timeout:60000},async t=>{
 const s=await setup(t,{owners:[A]});
 const tokenB=await s.login(B,KEY_B);
 const bare=await s.call(s.origin,'GET','/api/device-binding/diagnostics',undefined,tokenB);
 assert.equal(bare.status,200,JSON.stringify(bare.body));
 assert.equal(bare.body.deviceIdIsNotProofOfAuthority,true);
 assert.equal(bare.body.PRODUCTION_E2E_SUCCESS,false);
 assert.equal(bare.body.registry.pairedDeviceCount,1);
 assert.equal(bare.body.session.boundDeviceCount,0);
 assert.equal(bare.body.distinctions.serverPairedButNotBoundToSession,true);
 assert.equal(bare.body.candidate,null);
 assert.equal(bare.body.inventory.length,1);
 assert.equal(bare.body.inventory[0].boundToThisOwner,false);
 assert.equal(bare.body.inventory[0].hasAnyOwnerBinding,true);
 assert.equal(bare.body.keyVault.vaultIntegrityVerified,false);
 assert.doesNotMatch(JSON.stringify(bare.body),new RegExp(s.walletA.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));
 const withId=await s.call(s.origin,'GET','/api/device-binding/diagnostics?deviceId='+s.device.deviceId,undefined,tokenB);
 assert.equal(withId.status,200,JSON.stringify(withId.body));
 assert.equal(withId.body.candidate.pairedOnRelay,true);
 assert.equal(withId.body.candidate.boundToThisOwner,false);
 assert.equal(withId.body.candidate.hasAnyOwnerBinding,true);
 assert.equal(withId.body.candidate.credential.hasPublicKey,true);
 assert.equal(Object.hasOwn(withId.body.candidate,'owners'),false);
 const audit=s.auditEvents().filter(e=>e.event==='device_status_diagnostics');
 assert.ok(audit.length>=2);
 assert.doesNotMatch(JSON.stringify(audit),/token|signature/i);
 const bad=await s.call(s.origin,'GET','/api/device-binding/diagnostics?deviceId=short',undefined,tokenB);
 assert.equal(bad.status,400);assert.equal(bad.body.code,'DEVICE_ID_INVALID');
});

test('G5 preflight rejects unpaired ids without creating a binding request',{timeout:60000},async t=>{
 const s=await setup(t,{owners:[A]});
 const tokenB=await s.login(B,KEY_B);
 const forged=await s.call(s.origin,'POST','/api/device-binding/preflight',{deviceId:'00'.repeat(32)},tokenB);
 assert.equal(forged.status,200);
 assert.equal(forged.body.canStartBinding,false);
 assert.equal(forged.body.code,'DEVICE_NOT_PAIRED');
 assert.equal(forged.body.requiresDeviceHolderApproval,true);
 const ok=await s.call(s.origin,'POST','/api/device-binding/preflight',{deviceId:s.device.deviceId},tokenB);
 assert.equal(ok.status,200,JSON.stringify(ok.body));
 assert.equal(ok.body.canStartBinding,true);
 assert.equal(ok.body.code,null);
 assert.equal(ok.body.hasAnyOwnerBinding,true);
 assert.equal(ok.body.boundToThisOwner,false);
 // Preflight must not create relay side effects: options still works for B on the same chain.
 const options=await s.call(s.origin,'POST','/api/device-binding/options',{deviceId:s.device.deviceId},tokenB);
 assert.equal(options.status,200,JSON.stringify(options.body));
 // Already bound to A: session A cannot start another bind to same device.
 const tokenA=await s.login(A,KEY_A);
 const bound=await s.call(s.origin,'POST','/api/device-binding/preflight',{deviceId:s.device.deviceId},tokenA);
 assert.equal(bound.body.canStartBinding,false);
 assert.equal(bound.body.code,'DEVICE_ALREADY_BOUND');
 const audit=s.auditEvents().filter(e=>e.event==='device_binding_preflight');
 assert.ok(audit.length>=3);
 assert.doesNotMatch(JSON.stringify(audit),/token|signature/i);
});

test('R5.59 server trust: orphan bound+unpaired candidate → INCONSISTENT diagnostics and preflight/options reject',{timeout:60000},async t=>{
 const s=await setup(t,{owners:[A]});
 const orphan='388429ae2622048ca0688c8afd0e99af7f913b24585261cb48cfd7129fe39277';
 // Ledger binding without relay credential (TZGYY-style orphan).
 s.deviceOwners[orphan]=[s.walletA];
 const tokenA=await s.login(A,KEY_A);
 const diag=await s.call(s.origin,'GET','/api/device-binding/diagnostics?deviceId='+orphan,undefined,tokenA);
 assert.equal(diag.status,200,JSON.stringify(diag.body));
 assert.equal(diag.body.candidate.pairedOnRelay,false);
 assert.equal(diag.body.candidate.boundToThisOwner,true);
 assert.equal(diag.body.DEVICE_TRUST_STATUS,'INCONSISTENT');
 assert.equal(diag.body.deviceTrust.SERVER_ENFORCEMENT,true);
 assert.equal(diag.body.deviceTrust.orphanBound,true);
 assert.equal(diag.body.DEPOSIT_READY,false);
 const pre=await s.call(s.origin,'POST','/api/device-binding/preflight',{deviceId:orphan},tokenA);
 assert.equal(pre.status,200);
 assert.equal(pre.body.canStartBinding,false);
 assert.equal(pre.body.code,'DEVICE_TRUST_INCONSISTENT');
 assert.equal(pre.body.SERVER_ENFORCEMENT,true);
 const opt=await s.call(s.origin,'POST','/api/device-binding/options',{deviceId:orphan},tokenA);
 assert.equal(opt.status,409);
 assert.equal(opt.body.code,'DEVICE_TRUST_INCONSISTENT');
 assert.equal(opt.body.PRODUCTION_E2E_SUCCESS,false);
});

test('verifyBinding only accepts a binding plan signed by the device being bound',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'device-binding-gate-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const device=pairedDevice(dir);
 const gate=createDeviceApprovalGate({registry:createV24DeviceRegistry({stateFile:device.stateFile}),deviceOwners:{[device.deviceId]:[A]},requireBinding:true});
 const expiresAt=Date.now()+120000;
 const bindingPlan={id:'device-owner-binding:x',purpose:DEVICE_OWNER_BINDING_PURPOSE,walletAddress:B,ownerBase58:base58FromHex41(B),deviceId:device.deviceId,expiresAt};
 const sig=(plan,opts={})=>device.approve({plan,planHash:digest(plan)},{workflowId:plan.id,expiresAt,...opts});
 assert.equal((await gate.verifyBinding(bindingPlan,sig(bindingPlan))).deviceId,device.deviceId);
 const ordinary={id:'wf-1',walletAddress:B,expiresAt};
 await assert.rejects(gate.verifyBinding(ordinary,sig(ordinary)),{code:'DEVICE_APPROVAL_REJECTED'});
 await assert.rejects(gate.verify(ordinary,sig(ordinary)),{code:'DEVICE_OWNER_NOT_BOUND'});
 const otherDevicePlan={...bindingPlan,deviceId:'cd'.repeat(32)};
 await assert.rejects(gate.verifyBinding(otherDevicePlan,sig(otherDevicePlan)),{code:'DEVICE_APPROVAL_REJECTED'});
 const forged=sig(bindingPlan,{key:pairedDevice(fs.mkdtempSync(path.join(dir,'other-'))).privateKey});
 await assert.rejects(gate.verifyBinding(bindingPlan,forged),{code:'DEVICE_APPROVAL_REJECTED'});
 // Single deterministic past instant: the plan and its approval must agree, so only expiry can cause the rejection
 // (two separate Date.now() calls could straddle a millisecond and change planHash instead).
 const expiredAt=expiresAt-240000;
 const expiredPlan={...bindingPlan,expiresAt:expiredAt};
 await assert.rejects(gate.verifyBinding(expiredPlan,sig(expiredPlan,{expiresAt:expiredAt})),{code:'DEVICE_APPROVAL_REJECTED'});
});

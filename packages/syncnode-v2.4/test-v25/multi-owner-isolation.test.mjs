// S04: three synthetic Owners on one V2.5 instance — real relay, HTTPS, device keys and PASSWORD_V1 vaults.
import test from 'node:test';import assert from 'node:assert/strict';import https from 'node:https';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {randomBytes,randomUUID,sign} from 'node:crypto';
import selfsigned from 'selfsigned';import {createApp} from '../server/app.mjs';import {createV25App} from '../server/v25-workflow.mjs';
import {createV24ApprovalClient} from '../server/v24-approval-client.mjs';
import {createAccountKeyVaults} from '../server/account-key-vaults.mjs';
import {persistDeviceOwners} from '../server/v24-device-owner-autobind.mjs';
import {harness,A,B,KEY_A,KEY_B} from '../../sync-node-tron/test-node/helpers/unified-workflow-harness.mjs';
import {pairedDevice} from '../../sync-node-tron/test-node/helpers/paired-device.mjs';
import {fakeAcl} from '../../sync-node-tron/test-node/helpers/fake-acl.mjs';
import {createDeviceApprovalGate,createV24DeviceRegistry} from '../../sync-node-tron/scripts/unified-workflow/device-approval.mjs';
import {createOwnerKeyVault} from '../../sync-node-tron/scripts/unified-workflow/owner-key-vault.mjs';
import {deriveVaultOwner} from '../../sync-node-tron/scripts/unified-workflow/owner-vault-signer.mjs';
import {createVault} from '../../sync-node-tron/scripts/local-wallet-vault.mjs';
import {base58FromHex41,deriveOwnerHex41} from '../../sync-node-tron/scripts/local-wallet-keyfile.mjs';
import {digest,hexAddress} from '../../sync-node-tron/scripts/unified-workflow/policy.mjs';
import {Trx} from '../../sync-node-tron/scripts/unified-workflow/tron-adapters.mjs';
import {gateDecision} from '../automation/tron-wallet-adapter-v1.2/src/lane-gate.mjs';

const KEY_C='44'.repeat(32),C=deriveOwnerHex41(KEY_C);
const KEYS={[A]:KEY_A,[B]:KEY_B,[C]:KEY_C};
const PASSWORD={[A]:'legacy-password-A',[B]:'account-password-B'};
const STORE_ENV=['R546_SHORTCUTS_STORE','SYNCNODE_R548_STORE','SYNCNODE_ICTRL_ANNOUNCE_STORE'];

async function initializeVault(vault,key,password,origin){
 const owner=deriveVaultOwner(key).hex41;
 const context={id:'migration-'+randomUUID(),expiresAt:Date.now()+60000,ownerAddress:owner,authorizationPlanHash:'ab'.repeat(32),backupHash:'cd'.repeat(32)};
 const challenge={purpose:'SyncNode.V25.OwnerKeyMigration.InitializeOnly',ownerAddress:owner,migrationId:context.id,origin,expiresAt:context.expiresAt};
 await vault.initializeMigrationWithPassword(password,context,challenge,async()=>{},async p=>createVault({
  privateKeyHex:key,prfInput:Buffer.from(p.prfInput,'base64url'),prfOutput:Buffer.from(p.prfKey,'base64url'),
  recoveryKey:Buffer.from(p.recoveryKey,'base64url'),vaultId:p.vaultId,rpId:p.rpId,credentialId:p.credentialId,
  deriveOwner:deriveVaultOwner,expectedOwner:{hex41:owner},
 }));
}

async function lab(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'multi-owner-isolation-'));
 const savedEnv=Object.fromEntries(STORE_ENV.map(k=>[k,process.env[k]]));
 for(const k of STORE_ENV)process.env[k]=path.join(dir,k.toLowerCase()+'.json');
 const closers=[];
 t.after(async()=>{for(const c of closers.reverse())await c();for(const k of STORE_ENV){if(savedEnv[k]===undefined)delete process.env[k];else process.env[k]=savedEnv[k];}fs.rmSync(dir,{recursive:true,force:true});});
 const deviceDir=name=>{const d=path.join(dir,name);fs.mkdirSync(d);return d;};
 const X=pairedDevice(deviceDir('x')),Y=pairedDevice(deviceDir('y'));
 const stateFile=path.join(dir,'state.json'),devicesOf=f=>JSON.parse(fs.readFileSync(f,'utf8')).devices;
 fs.writeFileSync(stateFile,JSON.stringify({pairings:{},devices:{...devicesOf(X.stateFile),...devicesOf(Y.stateFile)},tasks:{},results:{},nonces:{}}));
 const adminToken=randomBytes(32).toString('base64url');
 const cert=selfsigned.generate([{name:'commonName',value:'localhost'}],{keySize:2048,algorithm:'sha256',extensions:[{name:'subjectAltName',altNames:[{type:2,value:'localhost'}]}]});
 async function server(app){const s=https.createServer({key:cert.private,cert:cert.cert},app);await new Promise(r=>s.listen(0,'127.0.0.1',r));closers.push(()=>new Promise(r=>{s.closeAllConnections();s.close(r);}));return s;}
 const relay=await server(createApp({dir,adminToken,pollMs:1})),relayOrigin='https://localhost:'+relay.address().port;
 const configPath=path.join(dir,'v25.local.json');
 fs.writeFileSync(configPath,JSON.stringify({v24DeviceOwners:{[X.deviceId]:[base58FromHex41(A)],[Y.deviceId]:[base58FromHex41(B)]}},null,1)+'\n');
 const serverKey=randomBytes(32),acl=fakeAcl(),auditFile=path.join(dir,'device-owner-binding.jsonl');
 const accounts={};
 for(const owner of [A,B,C])accounts[owner]={address:owner,owner_permission:{type:0,id:0,permission_name:'owner',threshold:1,keys:[{address:owner,weight:1}]},active_permission:[{type:2,id:2,permission_name:'active',threshold:1,operations:'7fff1fc0033e0000000000000000000000000000000000000000000000000000',keys:[{address:owner,weight:1}]}]};

 // One "process": everything that a restart would rebuild from disk.
 async function boot(){
  const cfg=JSON.parse(fs.readFileSync(configPath,'utf8'));
  const deviceOwners=cfg.v24DeviceOwners,unboundDevices=cfg.v24DeviceUnbound??[];
  const registry=createV24DeviceRegistry({stateFile});
  const deviceGate=createDeviceApprovalGate({registry,deviceOwners,requireBinding:true});
  const h=harness({deviceGate});closers.push(()=>h.store.close());
  h.chain.getAccount=async owner=>{const a=accounts[hexAddress(owner)];if(!a)throw Error('unknown fixture account');return structuredClone(a);};
  const web=await server(),origin='https://localhost:'+web.address().port;
  const legacyVault=createOwnerKeyVault({dir:path.join(dir,'legacy-vault'),serverKey,origin,rpId:'localhost',acl,repoRoot:null,explicitMigration:true});
  const accountVaults=createAccountKeyVaults({root:path.join(dir,'accounts'),serverKey,origin,rpId:'localhost',legacy:{vault:legacyVault},acl,repoRoot:null});
  closers.push(()=>{legacyVault.unlockSessions.close();for(const o of [A,B,C])accountVaults.get(o).vault.unlockSessions?.close();});
  web.on('request',createV25App({engine:h.engine,services:h.services,origin,ownerVault:legacyVault,accountVaults,
   approvalRelay:createV24ApprovalClient({origin:relayOrigin,ca:cert.cert,adminToken}),
   deviceOwners,unboundDevices,deviceRegistry:registry,deviceGate,deviceBindingAuditFile:auditFile,
   persistDeviceOwners:(map,unbound)=>persistDeviceOwners(configPath,map,unbound)}));
  // Both servers listen on 127.0.0.1; connecting by name would first try ::1 and can miss the IPv4 fallback under load.
  const call=(base,method,url,body,token)=>new Promise((resolve,reject)=>{const u=new URL(url,base);const q=https.request({hostname:'127.0.0.1',servername:'localhost',port:u.port,path:u.pathname+u.search,method,ca:cert.cert,headers:{origin,'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})}},r=>{let text='';r.on('data',b=>text+=b);r.on('end',()=>resolve({status:r.statusCode,body:text?JSON.parse(text):null,text}));});q.on('error',reject);q.end(body?JSON.stringify(body):undefined);});
  const api=(method,url,body,token)=>call(origin,method,url,body,token);
  const login=async owner=>{
   const c=(await api('POST','/api/session/challenge',{owner})).body;
   const r=await api('POST','/api/session',{id:c.id,signatures:[await Trx.signMessageV2(c.message,KEYS[owner])]});
   assert.equal(r.status,200,JSON.stringify(r.body));assert.equal(r.body.owner,owner);return r.body.token;
  };
  const envelope=(device,action)=>({deviceId:device.deviceId,action,timestamp:Date.now(),nonce:randomUUID()});
  const signed=(device,payload)=>{const data=Buffer.from(JSON.stringify(payload));return {deviceId:device.deviceId,payload:data.toString('base64'),signature:sign('sha256',data,device.privateKey).toString('base64')};};
  const poll=async device=>(await call(relayOrigin,'POST','/device/approval/poll',signed(device,envelope(device,'/device/approval/poll')))).body.approval;
  return {origin,api,login,poll,deviceOwners,deviceGate,legacyVault,accountVaults};
 }
 const auditEvents=()=>fs.existsSync(auditFile)?fs.readFileSync(auditFile,'utf8').trim().split('\n').map(l=>JSON.parse(l)):[];
 return {dir,X,Y,boot,auditEvents,configPath};
}

const ordinaryPlan=owner=>({id:randomUUID(),walletAddress:owner,expiresAt:Date.now()+120000});
const approveWith=(device,plan,extra={})=>device.approve({plan,planHash:digest(plan)},{workflowId:plan.id,expiresAt:plan.expiresAt,...extra});

test('S04 multi-Owner isolation: A, B and C share one instance without crossing accounts',{timeout:240000},async t=>{
 const L=await lab(t);
 let s=await L.boot();
 await initializeVault(s.legacyVault,KEY_A,PASSWORD[A],s.origin);
 await initializeVault(s.accountVaults.get(B).vault,KEY_B,PASSWORD[B],s.origin);
 const token={};
 // The tron-wallet-adapter page gate, fed the login-free lane read exactly as the browser receives it.
 const pageGate=async o=>{
  const {open,reason}=gateDecision({address:base58FromHex41(o),r52:{enabled:true},lanes:(await s.api('GET','/api/lanes?owner='+base58FromHex41(o))).body});
  return [open,reason];
 };

 await t.test('S04-01/04-08 concurrent sign-ins yield one independent session per account',async()=>{
  const owners=[A,B,C,A,B,C];
  const tokens=await Promise.all(owners.map(o=>s.login(o)));
  assert.equal(new Set(tokens).size,owners.length);
  [token[A],token[B],token[C]]=tokens;
  const statuses=await Promise.all(owners.map((o,i)=>s.api('GET','/api/account-vault/status?owner='+encodeURIComponent(A),undefined,tokens[i])));
  statuses.forEach((r,i)=>{assert.equal(r.status,200);assert.equal(r.body.owner,owners[i]);});
 });

 await t.test('S04-02 each account sees only its own KeyVault; the global vault stays with A',async()=>{
  const status=async o=>(await s.api('GET','/api/account-vault/status',undefined,token[o])).body;
  const [a,b,c]=await Promise.all([A,B,C].map(status));
  assert.deepEqual([a.configured,a.legacy],[true,true]);
  assert.deepEqual([b.configured,b.legacy],[true,false]);
  assert.deepEqual([c.configured,c.legacy],[false,false]);
  assert.notEqual(s.accountVaults.get(B).vault,s.legacyVault);
  assert.notEqual(s.accountVaults.get(C).vault,s.legacyVault);
  // A's password opens nothing for B or C: unlock always targets the caller's own vault.
  for(const o of [B,C]){
   const r=await s.api('POST','/api/account-vault/unlock',{password:PASSWORD[A]},token[o]);
   assert.equal(r.status,400,o);assert.equal(r.body.unlockToken,undefined);
  }
  assert.equal(s.legacyVault.unlockStatus(A).unlocked,false);
  const forged=await s.api('POST','/api/account-vault/unlock',{password:PASSWORD[B],owner:A},token[B]);
  assert.equal(forged.status,400);
  const bodies=JSON.stringify([a,b,c]);
  for(const key of Object.values(KEYS))assert.ok(!bodies.includes(key));
  for(const file of [path.join(L.dir,'legacy-vault','owner-key-vault.json'),path.join(s.accountVaults.get(B).dir,'owner-key-vault.json')]){
   const text=fs.readFileSync(file,'utf8');for(const key of Object.values(KEYS))assert.ok(!text.includes(key));
  }
 });

 await t.test('S04-06 status is judged per session Owner, never from the global vault',async()=>{
  const handoff=async o=>(await s.api('GET','/api/owner-migration/handoff-status',undefined,token[o])).body;
  const [a,b,c]=await Promise.all([A,B,C].map(handoff));
  assert.equal(a.turn,'KEYVAULT_READY');assert.equal(a.vaultOwnerMatchesSession,true);
  // R557-04: B has an independent account KeyVault — handoff must not dead-end on global KEYVAULT_OTHER_OWNER.
  assert.equal(b.turn,'KEYVAULT_READY');assert.equal(b.vaultOwnerMatchesSession,true);assert.equal(b.vaultScope,'account');
  assert.equal(c.turn,'DEVICE_BINDING_REQUIRED');assert.equal(c.boundDeviceCount,0);assert.equal(c.suggestedDeviceId,null);
  assert.equal(a.suggestedDeviceId,L.X.deviceId);assert.equal(b.suggestedDeviceId,L.Y.deviceId);
  assert.equal(a.vaultCryptographicIntegrityVerified,false);
  assert.equal(b.vaultCryptographicIntegrityVerified,false);
  assert.equal(c.vaultIntegrityVerified,false);
  // Login-free lane read returns the same lane sources per Owner, accepts Base58 or hex, and leaks nothing else.
  for(const [o,full] of [[A,a],[B,b],[C,c]]){
   for(const query of [base58FromHex41(o),o]){
    const lanes=await s.api('GET','/api/lanes?owner='+query);
    assert.equal(lanes.status,200,JSON.stringify(lanes.body));
    assert.deepEqual(lanes.body,{owner:base58FromHex41(o),turn:full.turn,boundDeviceCount:full.boundDeviceCount,
     DEVICE_TRUST_STATUS:full.DEVICE_TRUST_STATUS,vaultConfigured:full.vaultConfigured,depositReady:full.depositReady});
   }
  }
  for(const bad of ['/api/lanes','/api/lanes?owner=','/api/lanes?owner=TNotAnAddress','/api/lanes?owner='+base58FromHex41(A)+'&deviceId=x']){
   assert.equal((await s.api('GET',bad)).status,400,bad);
  }
  assert.deepEqual(await Promise.all([A,B,C].map(pageGate)),[[true,'OPEN'],[true,'OPEN'],[false,'DEVICE_BINDING_REQUIRED']]);
  const readiness=async o=>(await s.api('GET','/api/owner-migration/readiness',undefined,token[o])).body;
  const [ra,rb]=await Promise.all([A,B].map(readiness));
  assert.deepEqual([ra.owner,rb.owner],[A,B]);
  assert.equal(rb.canUnlock,false);assert.equal(rb.canOverwrite,false);
  // B cannot reach the global vault's revocation: it is checked against the session Owner.
  const revoke=await s.api('POST','/api/owner-key-vault/revoke/options',{},token[B]);
  assert.equal(revoke.status,400);
  assert.equal(s.legacyVault.status().configured,true);
 });

 await t.test('S04-03/04-05 a device approves only for its own Owners and an approval never transfers',async()=>{
  const planA=ordinaryPlan(A),planB=ordinaryPlan(B),planC=ordinaryPlan(C);
  await s.deviceGate.verify(planA,approveWith(L.X,planA));
  await s.deviceGate.verify(planB,approveWith(L.Y,planB));
  const notBound={code:'DEVICE_OWNER_NOT_BOUND'};
  await assert.rejects(s.deviceGate.verify(planA,approveWith(L.Y,planA)),notBound);
  await assert.rejects(s.deviceGate.verify(planB,approveWith(L.X,planB)),notBound);
  for(const d of [L.X,L.Y])await assert.rejects(s.deviceGate.verify(planC,approveWith(d,planC)),notBound);
  // A's approval presented for B's plan (same id and expiry) is refused, and so is a fresh approval
  // that still names A as Owner.
  const approvalA=approveWith(L.X,planA),twin={...planA,walletAddress:B};
  await assert.rejects(s.deviceGate.verify(twin,approvalA),{code:'PLAN_HASH_MISMATCH'});
  await assert.rejects(s.deviceGate.verify(twin,{...approvalA,ownerAddress:B}),{code:'PLAN_HASH_MISMATCH'});
  await assert.rejects(s.deviceGate.verify(twin,approveWith(L.X,twin,{ownerAddress:A})),{code:'DEVICE_APPROVAL_REJECTED'});
  await assert.rejects(s.deviceGate.verify(twin,approveWith(L.X,twin)),notBound);
  // A binding request reaches only the device it names.
  const options=await s.api('POST','/api/device-binding/options',{deviceId:L.X.deviceId},token[C]);
  assert.equal(options.status,200,JSON.stringify(options.body));
  assert.equal(await s.poll(L.Y),null);
  const row=await s.poll(L.X);
  assert.equal(row.id,options.body.deviceRequestId);
  assert.equal(row.plan.ownerBase58,base58FromHex41(C));
  // B cannot commit C's binding, even holding the approved request id.
  const foreign=await s.api('POST','/api/device-binding/'+options.body.bindingId+'/commit',{deviceRequestId:row.id},token[B]);
  assert.equal(foreign.status,404);
  assert.deepEqual(s.deviceOwners[L.X.deviceId],[base58FromHex41(A)]);
 });

 await t.test('S04-07 revoking one account leaves the others intact',async()=>{
  const unlockB=await s.api('POST','/api/account-vault/unlock',{password:PASSWORD[B]},token[B]);
  assert.equal(unlockB.status,200,JSON.stringify(unlockB.body));assert.equal(unlockB.body.owner,B);
  const closeA=await s.api('DELETE','/api/session',undefined,token[A]);
  assert.equal(closeA.status,200);
  assert.equal((await s.api('GET','/api/account-vault/status',undefined,token[A])).status,401);
  for(const o of [B,C])assert.equal((await s.api('GET','/api/account-vault/status',undefined,token[o])).status,200,o);
  assert.equal(s.accountVaults.get(B).vault.unlockStatus(B).unlocked,true);
  token[A]=await s.login(A);
  // A's own unlock token cannot revoke B's vault; B's revoke touches only B.
  const unlockA=await s.legacyVault.unlockPassword(PASSWORD[A]);
  const cross=await s.api('POST','/api/account-vault/revoke',{unlockToken:unlockA.unlockToken,confirm:true},token[B]);
  assert.equal(cross.status,400);assert.equal(s.accountVaults.get(B).vault.status().configured,true);
  s.legacyVault.lockPassword(unlockA.unlockToken);
  const unbind=await s.api('POST','/api/device-binding/unbind/options',{deviceId:L.X.deviceId},token[A]);
  assert.equal(unbind.status,200,JSON.stringify(unbind.body));
  const commit=await s.api('POST','/api/device-binding/unbind/'+unbind.body.unbindId+'/commit',{deviceId:L.X.deviceId,ownerAddress:unbind.body.ownerAddress,confirm:true},token[A]);
  assert.equal(commit.status,200,JSON.stringify(commit.body));
  const planB=ordinaryPlan(B);await s.deviceGate.verify(planB,approveWith(L.Y,planB));
  assert.deepEqual(s.deviceOwners[L.Y.deviceId],[base58FromHex41(B)]);
  assert.equal(s.legacyVault.status().configured,true);
  const handoffB=(await s.api('GET','/api/owner-migration/handoff-status',undefined,token[B])).body;
  assert.equal(handoffB.boundDeviceCount,1);
  const handoffA=(await s.api('GET','/api/owner-migration/handoff-status',undefined,token[A])).body;
  assert.equal(handoffA.turn,'DEVICE_BINDING_REQUIRED');
  // A keeps its configured KeyVault, so only the device-binding lane closes its page gate.
  assert.deepEqual(await Promise.all([A,B].map(pageGate)),[[false,'DEVICE_BINDING_REQUIRED'],[true,'OPEN']]);
  assert.equal((await s.api('GET','/api/lanes?owner='+A)).body.vaultConfigured,true);
 });

 await t.test('S04-08/04-10 concurrent rejected actions are audited to the account that made them',async()=>{
  const before=L.auditEvents().length;
  const attempts=[];
  for(let i=0;i<4;i++)for(const o of [A,B,C])attempts.push(s.api('POST','/api/device-binding/unbind/options',{deviceId:(o===B?L.X:L.Y).deviceId},token[o]).then(r=>({o,r})));
  for(const {o,r} of await Promise.all(attempts)){assert.equal(r.status,404,o);assert.equal(r.body.code,'DEVICE_NOT_BOUND');}
  const added=L.auditEvents().slice(before);
  assert.equal(added.length,12);
  for(const o of [A,B,C]){
   const mine=added.filter(e=>e.owner===base58FromHex41(o));
   assert.equal(mine.length,4,o);
   assert.ok(mine.every(e=>e.event==='device_binding_rejected'&&e.action==='unbind'&&e.deviceId===(o===B?L.X:L.Y).deviceId));
   assert.equal(new Set(mine.map(e=>e.sessionId)).size,1);
  }
  assert.equal(new Set(added.map(e=>e.sessionId)).size,3);
  const all=L.auditEvents();
  assert.deepEqual(all.filter(e=>e.event==='device_owner_unbound').map(e=>[e.owner,e.deviceId]),[[base58FromHex41(A),L.X.deviceId]]);
  assert.doesNotMatch(JSON.stringify(all),/token|signature|password/i);
  for(const key of Object.values(KEYS))assert.ok(!JSON.stringify(all).includes(key));
 });

 await t.test('S04-09 after a restart the same boundaries hold and old sessions are gone',async()=>{
  s=await L.boot();
  for(const o of [A,B,C])assert.equal((await s.api('GET','/api/account-vault/status',undefined,token[o])).status,401);
  const [ta,tb,tc]=await Promise.all([A,B,C].map(o=>s.login(o)));
  const [a,b,c]=await Promise.all([ta,tb,tc].map(tk=>s.api('GET','/api/account-vault/status',undefined,tk).then(r=>r.body)));
  assert.deepEqual([a.owner,a.configured,a.legacy],[A,true,true]);
  assert.deepEqual([b.owner,b.configured,b.legacy],[B,true,false]);
  assert.deepEqual([c.owner,c.configured],[C,false]);
  assert.equal(s.accountVaults.get(B).vault.unlockStatus(B).unlocked,false);
  assert.deepEqual(s.deviceOwners,{[L.Y.deviceId]:[base58FromHex41(B)]});
  const [ha,hb,hc]=await Promise.all([ta,tb,tc].map(tk=>s.api('GET','/api/owner-migration/handoff-status',undefined,tk).then(r=>r.body)));
  assert.deepEqual([ha.turn,hb.turn,hc.turn],['DEVICE_BINDING_REQUIRED','KEYVAULT_READY','DEVICE_BINDING_REQUIRED']);
  assert.equal(hb.vaultScope,'account');
  assert.deepEqual(await Promise.all([A,B,C].map(pageGate)),[[false,'DEVICE_BINDING_REQUIRED'],[true,'OPEN'],[false,'DEVICE_BINDING_REQUIRED']]);
  const planA=ordinaryPlan(A);
  await assert.rejects(s.deviceGate.verify(planA,approveWith(L.X,planA)),{code:'DEVICE_OWNER_NOT_BOUND'});
  const planB=ordinaryPlan(B);await s.deviceGate.verify(planB,approveWith(L.Y,planB));
  const unlockB=await s.api('POST','/api/account-vault/unlock',{password:PASSWORD[B]},tb);
  assert.equal(unlockB.body.owner,B);
  assert.equal((await s.api('POST','/api/account-vault/unlock',{password:PASSWORD[B]},tc)).status,400);
 });
});

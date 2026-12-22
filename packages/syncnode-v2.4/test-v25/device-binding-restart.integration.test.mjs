import test from 'node:test';import assert from 'node:assert/strict';import https from 'node:https';import http from 'node:http';import net from 'node:net';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {spawn} from 'node:child_process';import {fileURLToPath} from 'node:url';
import {randomBytes,randomUUID,sign} from 'node:crypto';
import selfsigned from 'selfsigned';import {createApp} from '../server/app.mjs';
import {A,B,KEY_A,KEY_B} from '../../sync-node-tron/test-node/helpers/unified-workflow-harness.mjs';
import {pairedDevice} from '../../sync-node-tron/test-node/helpers/paired-device.mjs';
import {createDeviceApprovalGate,createV24DeviceRegistry} from '../../sync-node-tron/scripts/unified-workflow/device-approval.mjs';
import {DEFAULT_ACTIVE_OPERATIONS} from '../../sync-node-tron/scripts/native-account-core.mjs';
import {base58FromHex41,defaultAcl} from '../../sync-node-tron/scripts/local-wallet-keyfile.mjs';
import {digest} from '../../sync-node-tron/scripts/unified-workflow/policy.mjs';
import {Trx} from '../../sync-node-tron/scripts/unified-workflow/tron-adapters.mjs';
import {isolateWorkflowArtifacts} from './helpers/workflow-artifacts.mjs';
isolateWorkflowArtifacts();

// Real `server/v25-main.mjs` processes in an isolated lab (own config, data, port, TLS; fake Nile; in-process V2.4 relay),
// killed hard between phases. Never touches the running wallet service or %LOCALAPPDATA%\SyncNode.
const MAIN=fileURLToPath(new URL('../server/v25-main.mjs',import.meta.url));
const NILE_GENESIS='0000000000000000d698d4192c56cb6be724a558448e2684802de4d6cd8690dc';
const freePort=()=>new Promise((resolve,reject)=>{const s=net.createServer();s.once('error',reject);s.listen(0,'127.0.0.1',()=>{const {port}=s.address();s.close(()=>resolve(port));});});
const readJson=file=>JSON.parse(fs.readFileSync(file,'utf8'));

async function lab(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'syncnode-s05-'));
 const children=new Set();
 t.after(async()=>{for(const c of children)c.kill('SIGKILL');await new Promise(r=>setTimeout(r,300));fs.rmSync(dir,{recursive:true,force:true});});
 const cert=selfsigned.generate([{name:'commonName',value:'localhost'}],{keySize:2048,algorithm:'sha256',extensions:[{name:'subjectAltName',altNames:[{type:2,value:'localhost'}]}]});
 const tlsKey=path.join(dir,'tls-key.pem'),tlsCert=path.join(dir,'tls-cert.pem');fs.writeFileSync(tlsKey,cert.private);fs.writeFileSync(tlsCert,cert.cert);
 // Two paired devices in one relay ledger: X starts bound to A, Y is fresh (autobind target).
 const relayDir=path.join(dir,'relay');fs.mkdirSync(relayDir);
 const X=pairedDevice(relayDir),yDir=path.join(dir,'y');fs.mkdirSync(yDir);const Y=pairedDevice(yDir);
 const ledger=readJson(X.stateFile);ledger.devices={...ledger.devices,...readJson(Y.stateFile).devices};fs.writeFileSync(X.stateFile,JSON.stringify(ledger));
 const adminToken=randomBytes(32).toString('base64url'),adminTokenFile=path.join(dir,'relay-admin-token');
 fs.writeFileSync(adminTokenFile,adminToken);defaultAcl().restrict(adminTokenFile);
 const listen=async(server)=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>{server.closeAllConnections?.();server.close(r);}));return server.address().port;};
 const relayPort=await listen(https.createServer({key:cert.private,cert:cert.cert},createApp({dir:relayDir,adminToken,pollMs:1})));
 const relayOrigin='https://localhost:'+relayPort;
 // Fake Nile: genesis for the chain-id check and a plain single-key account for whichever address is asked.
 const nilePort=await listen(http.createServer((req,res)=>{let raw='';req.on('data',c=>raw+=c);req.on('end',()=>{
  const body=raw?JSON.parse(raw):{};const route=req.url.replace(/^\//,'');let out=null;
  if(route==='wallet/getblockbynum')out={blockID:body.num===0?NILE_GENESIS:body.num.toString(16).padStart(16,'0')+'1122334455667788'+'0'.repeat(32)};
  if(route==='wallet/getaccount'){const a=body.address;out={address:a,owner_permission:{type:0,id:0,permission_name:'owner',threshold:1,keys:[{address:a,weight:1}]},active_permission:[{type:2,id:2,permission_name:'active',threshold:1,operations:DEFAULT_ACTIVE_OPERATIONS,keys:[{address:a,weight:1}]}]};}
  if(!out){res.writeHead(404).end('{}');return;}
  res.writeHead(200,{'content-type':'application/json'}).end(JSON.stringify(out));
 });}));
 const port=await freePort(),origin='https://localhost:'+port;
 const dataDir=path.join(dir,'data'),vaultDir=path.join(dir,'vault');
 const configPath=path.join(dir,'v25.local.json');
 const baseConfig={
  dataDir,origin,listenPort:port,tlsKey,tlsCert,signerDir:path.join(dir,'signer'),
  v24StateFile:X.stateFile,v24DeviceOwners:{[X.deviceId]:[base58FromHex41(A)]},autoBindOwner:base58FromHex41(A),r52:true,
  v24ApprovalRelay:{origin:relayOrigin,caFile:tlsCert,adminTokenFile},
  ownerKeyVault:{dir:path.join(vaultDir,'keys'),serverKeyFile:path.join(vaultDir,'server.key'),keystoreDropDir:path.join(vaultDir,'drop'),
   authorizedBackupFile:path.join(vaultDir,'backup','authorized-backup.json'),authorizedBackupPasswordFile:path.join(vaultDir,'backup','authorized-backup.password')},
 };
 fs.writeFileSync(configPath,JSON.stringify(baseConfig,null,4)+'\n');
 const env={...process.env,V25_CONFIG:configPath,NILE_FULL_HOST:'http://127.0.0.1:'+nilePort,V25_ALLOW_BROADCAST:'false',
  R536_EVIDENCE_DIR:path.join(dir,'r536-evidence'),R536_E2E_EVIDENCE_FILE:path.join(dir,'r536-evidence','PRODUCTION_E2E_SUCCESS.json')};
 for(const key of ['NILE_URL','SYNCNODE_WALLET_SESSION_DB','SYNCNODE_UNIFIED_AUTH','V25_BIND'])delete env[key];

 /** Start v25-main; resolves once it listens, or with the exit code if it refuses to start. */
 const start=()=>new Promise((resolve,reject)=>{
  const child=spawn(process.execPath,[MAIN],{env,cwd:path.dirname(MAIN),stdio:['ignore','pipe','pipe'],windowsHide:true});children.add(child);
  let out='';const onData=b=>{out+=b;if(out.includes('SyncNode V2.5 HTTPS ready'))resolve({child,output:()=>out,exited:null});};
  child.stdout.on('data',onData);child.stderr.on('data',b=>{out+=b;});
  child.on('exit',code=>{children.delete(child);resolve({child,output:()=>out,exited:code});});
  child.on('error',reject);
  setTimeout(()=>reject(Error('v25-main did not start in time:\n'+out)),90_000).unref();
 });
 const kill=async proc=>{if(proc.child.exitCode!==null)return;const gone=new Promise(r=>proc.child.once('exit',r));proc.child.kill('SIGKILL');await gone;};

 const call=(base,method,url,body,token)=>new Promise((resolve,reject)=>{const q=https.request(new URL(url,base),{method,ca:cert.cert,headers:{origin,'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})}},r=>{let text='';r.on('data',b=>text+=b);r.on('end',()=>{let parsed=null;try{parsed=JSON.parse(text);}catch{parsed=text;}resolve({status:r.statusCode,body:parsed});});});q.on('error',reject);q.end(body?JSON.stringify(body):undefined);});
 const api=(method,url,body,token)=>call(origin,method,url,body,token);
 const login=async(owner,key)=>{
  const c=(await api('POST','/api/session/challenge',{owner})).body;
  const r=await api('POST','/api/session',{id:c.id,signatures:[await Trx.signMessageV2(c.message,key)]});
  assert.equal(r.status,200,JSON.stringify(r.body));return r.body.token;
 };
 const envelope=(device,action)=>({deviceId:device.deviceId,action,timestamp:Date.now(),nonce:randomUUID()});
 const signed=(device,payload)=>{const data=Buffer.from(JSON.stringify(payload));return {deviceId:device.deviceId,payload:data.toString('base64'),signature:sign('sha256',data,device.privateKey).toString('base64')};};
 const poll=async device=>(await call(relayOrigin,'POST','/device/approval/poll',signed(device,envelope(device,'/device/approval/poll')))).body.approval;
 const phoneApproves=async(device,row)=>{
  const approval=device.approve({plan:row.plan,planHash:row.planHash},{workflowId:row.workflowId,nonce:row.nonce,expiresAt:row.expiresAt});
  const r=await call(relayOrigin,'POST','/device/approval/result',signed(device,{...envelope(device,'/device/approval/result'),approvalId:row.id,approval}));
  assert.equal(r.status,200,JSON.stringify(r.body));
 };
 const auditFile=path.join(dataDir,'device-owner-binding.jsonl');
 const audit=()=>fs.existsSync(auditFile)?fs.readFileSync(auditFile,'utf8').trim().split('\n').map(l=>JSON.parse(l)):[];
 return {dir,X,Y,configPath,baseConfig,start,kill,api,login,poll,phoneApproves,audit,config:()=>readJson(configPath)};
}

const until=async(check,what,ms=10_000)=>{const end=Date.now()+ms;for(;;){const v=check();if(v)return v;if(Date.now()>end)throw Error('Timed out waiting for '+what);await new Promise(r=>setTimeout(r,200));}};
const started=async s=>{const proc=await s.start();assert.equal(proc.exited,null,proc.output());return proc;};
const ordinaryPlan=(owner,id)=>({id,walletAddress:owner,expiresAt:Date.now()+120000});

test('S05: bindings, unbinds and tombstones survive hard kills; uncommitted requests and sessions do not',{timeout:420_000},async t=>{
 const s=await lab(t);const X=s.X.deviceId,Y=s.Y.deviceId,a58=base58FromHex41(A),b58=base58FromHex41(B);
 const bind=(token,deviceId)=>s.api('POST','/api/device-binding/options',{deviceId},token);
 const commitBind=(token,id,deviceRequestId)=>s.api('POST','/api/device-binding/'+id+'/commit',{deviceRequestId},token);
 const unbind=(token,deviceId)=>s.api('POST','/api/device-binding/unbind/options',{deviceId},token);
 const commitUnbind=(token,id,deviceId,ownerAddress)=>s.api('POST','/api/device-binding/unbind/'+id+'/commit',{deviceId,ownerAddress,confirm:true},token);

 // ---- process 1: autobind live, one committed binding, two uncommitted requests, then a hard kill.
 let proc=await started(s);
 await until(()=>s.config().v24DeviceOwners[Y]?.[0]===a58,'autobind of fresh device Y');
 const tokenB1=await s.login(B,KEY_B);
 const bx=await bind(tokenB1,X);assert.equal(bx.status,200,JSON.stringify(bx.body));
 const rowX=await s.poll(s.X);await s.phoneApproves(s.X,rowX);
 assert.equal((await commitBind(tokenB1,bx.body.bindingId,rowX.id)).status,200);
 const by=await bind(tokenB1,Y);assert.equal(by.status,200,JSON.stringify(by.body));
 const rowY=await s.poll(s.Y);await s.phoneApproves(s.Y,rowY);
 const tokenA1=await s.login(A,KEY_A);
 const ua=await unbind(tokenA1,X);assert.equal(ua.status,200,JSON.stringify(ua.body));
 await s.kill(proc);

 // ---- process 2: committed binding kept; everything uncommitted and every session is gone.
 assert.deepEqual(s.config().v24DeviceOwners,{[X]:[a58,b58],[Y]:[a58]});
 proc=await started(s);
 assert.equal((await unbind(tokenB1,X)).status,401);
 assert.equal((await unbind(tokenA1,X)).status,401);
 const tokenB2=await s.login(B,KEY_B),tokenA2=await s.login(A,KEY_A);
 const staleBind=await commitBind(tokenB2,by.body.bindingId,rowY.id);
 assert.equal(staleBind.status,404);assert.equal(staleBind.body.code,'DEVICE_BINDING_UNKNOWN');
 const staleUnbind=await commitUnbind(tokenA2,ua.body.unbindId,X,a58);
 assert.equal(staleUnbind.status,404);assert.equal(staleUnbind.body.code,'DEVICE_UNBIND_UNKNOWN');
 const again=await bind(tokenB2,X);assert.equal(again.status,409);assert.equal(again.body.code,'DEVICE_ALREADY_BOUND');
 assert.deepEqual(s.config().v24DeviceOwners,{[X]:[a58,b58],[Y]:[a58]});
 const ub=await unbind(tokenB2,X);assert.equal((await commitUnbind(tokenB2,ub.body.unbindId,X,b58)).status,200);
 assert.deepEqual(s.config().v24DeviceOwners,{[X]:[a58],[Y]:[a58]});
 const ua2=await unbind(tokenA2,X);assert.equal((await commitUnbind(tokenA2,ua2.body.unbindId,X,a58)).status,200);
 await s.kill(proc);
 // A crash between writing the temp file and the rename leaves a stray, over-privileged temp behind.
 fs.writeFileSync(s.configPath+'.tmp',JSON.stringify({...s.config(),v24DeviceOwners:{[X]:[b58],[Y]:[b58]},v24DeviceUnbound:[]},null,4));

 // ---- process 3: revocation, tombstone and isolation hold; autobind and stale approvals cannot restore X.
 const saved=s.config();
 assert.deepEqual(saved.v24DeviceOwners,{[Y]:[a58]});assert.deepEqual(saved.v24DeviceUnbound,[X]);
 proc=await started(s);
 await new Promise(r=>setTimeout(r,4500));
 assert.deepEqual(s.config().v24DeviceOwners,{[Y]:[a58]},'autobind must not rebind tombstoned X; stray temp must not be loaded');
 assert.deepEqual(s.config().v24DeviceUnbound,[X]);
 const tokenB3=await s.login(B,KEY_B),tokenA3=await s.login(A,KEY_A);
 for(const token of [tokenA3,tokenB3]){const r=await unbind(token,X);assert.equal(r.status,404);assert.equal(r.body.code,'DEVICE_NOT_BOUND');}
 const ybyB=await unbind(tokenB3,Y);assert.equal(ybyB.status,404,'B never gained Y');
 const fresh=await bind(tokenB3,X);assert.equal(fresh.status,200);
 const replayed=await commitBind(tokenB3,fresh.body.bindingId,rowX.id);
 assert.equal(replayed.status,400);assert.equal(replayed.body.code,'DEVICE_REQUEST_MISMATCH');
 const unapproved=await commitBind(tokenB3,fresh.body.bindingId,fresh.body.deviceRequestId);
 assert.equal(unapproved.status,403);assert.equal(unapproved.body.code,'DEVICE_APPROVAL_REQUIRED');
 assert.deepEqual(s.config().v24DeviceOwners,{[Y]:[a58]});
 await s.kill(proc);

 // The gate v25-main builds from this config: no approval for X counts for anyone; Y only for A.
 const gate=createDeviceApprovalGate({registry:createV24DeviceRegistry({stateFile:s.X.stateFile}),deviceOwners:s.config().v24DeviceOwners,requireBinding:true});
 const sig=(device,plan)=>device.approve({plan,planHash:digest(plan)},{workflowId:plan.id,expiresAt:plan.expiresAt});
 for(const owner of [A,B]){const plan=ordinaryPlan(owner,'wf-x-'+owner);await assert.rejects(gate.verify(plan,sig(s.X,plan)),{code:'DEVICE_OWNER_NOT_BOUND'});}
 const yA=ordinaryPlan(A,'wf-y-a'),yB=ordinaryPlan(B,'wf-y-b');
 assert.equal((await gate.verify(yA,sig(s.Y,yA))).deviceId,Y);
 await assert.rejects(gate.verify(yB,sig(s.Y,yB)),{code:'DEVICE_OWNER_NOT_BOUND'});

 // Audit spans all three processes and carries no credentials.
 const audit=s.audit();
 assert.deepEqual(audit.filter(e=>e.event==='device_owner_bound').map(e=>[e.deviceId,e.owner]),[[X,b58]]);
 assert.deepEqual(audit.filter(e=>e.event==='device_owner_unbound').map(e=>[e.deviceId,e.owner,e.remainingOwnerCount]),[[X,b58,1],[X,a58,0]]);
 assert.deepEqual(audit.filter(e=>e.event==='device_binding_rejected').map(e=>e.code),
  ['DEVICE_BINDING_UNKNOWN','DEVICE_UNBIND_UNKNOWN','DEVICE_ALREADY_BOUND','DEVICE_NOT_BOUND','DEVICE_NOT_BOUND','DEVICE_NOT_BOUND','DEVICE_REQUEST_MISMATCH','DEVICE_APPROVAL_REQUIRED']);
 const text=JSON.stringify(audit);
 assert.doesNotMatch(text,/token|signature|password|privateKey/i);
 for(const token of [tokenA1,tokenB1,tokenA2,tokenB2,tokenA3,tokenB3])assert.equal(text.includes(token),false);
});

test('S05: v25-main refuses to start on malformed binding configuration',{timeout:300_000},async t=>{
 const s=await lab(t);const X=s.X.deviceId,a58=base58FromHex41(A);
 const cases={
  'invalid JSON':'{"v24DeviceOwners":',
  'tombstones not a list':{...s.baseConfig,v24DeviceUnbound:X},
  'tombstone not a device id':{...s.baseConfig,v24DeviceUnbound:['abc']},
  'empty Owner list':{...s.baseConfig,v24DeviceOwners:{[X]:[]}},
  'invalid Owner address':{...s.baseConfig,v24DeviceOwners:{[X]:['not-an-address']}},
  'unknown key':{...s.baseConfig,v24DeviceOwnerz:{[X]:[a58]}},
 };
 for(const [name,content] of Object.entries(cases)){
  fs.writeFileSync(s.configPath,typeof content==='string'?content:JSON.stringify(content,null,4));
  const proc=await s.start();
  assert.notEqual(proc.exited,null,name+': must not start\n'+proc.output());
  assert.notEqual(proc.exited,0,name);
  assert.doesNotMatch(proc.output(),/HTTPS ready/,name);
 }
 // Control: the same lab starts once the configuration is valid again, so the refusals above were the config.
 fs.writeFileSync(s.configPath,JSON.stringify(s.baseConfig,null,4));
 await s.kill(await started(s));
});

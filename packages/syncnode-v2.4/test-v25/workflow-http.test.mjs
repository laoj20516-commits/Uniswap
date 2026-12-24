import test from 'node:test';import assert from 'node:assert/strict';import https from 'node:https';
import fs from 'node:fs';import {createV25App} from '../server/v25-workflow.mjs';
import selfsigned from 'selfsigned';
import os from 'node:os';import path from 'node:path';
import {harness,A,B,S,KEY_A} from '../../sync-node-tron/test-node/helpers/unified-workflow-harness.mjs';
import {pairedDevice} from '../../sync-node-tron/test-node/helpers/paired-device.mjs';
import {createDeviceApprovalGate,createV24DeviceRegistry} from '../../sync-node-tron/scripts/unified-workflow/device-approval.mjs';
import {ethers,Trx,TronWeb} from '../../sync-node-tron/scripts/unified-workflow/tron-adapters.mjs';
import {randomBytes} from 'node:crypto';
import {p256Passkey} from '../../sync-node-tron/test-node/helpers/p256-passkey.mjs';
import {createOwnerVaultService} from '../../sync-node-tron/scripts/unified-workflow/owner-vault-service.mjs';
import {deriveVaultOwner} from '../../sync-node-tron/scripts/unified-workflow/owner-vault-signer.mjs';
import {createVault} from '../../sync-node-tron/scripts/local-wallet-vault.mjs';
import {openWalletSessionLedger} from '../server/wallet-session-ledger.mjs';
import {createApp} from '../server/app.mjs';
import {createServer} from 'node:http';
import {createWalletConnectPairService} from '../automation/r566/walletconnect-server-pair.mjs';
import {NILE_CAIP2} from '../automation/r566/walletconnect-session.mjs';
import {isolateWorkflowArtifacts} from './helpers/workflow-artifacts.mjs';
isolateWorkflowArtifacts();

async function serve(t,{engine,services,login=true,...options}){
 const origin='https://localhost:8785';
 const cert=selfsigned.generate([{name:'commonName',value:'localhost'}],{keySize:2048,algorithm:'sha256',extensions:[{name:'subjectAltName',altNames:[{type:2,value:'localhost'}]}]});
 const server=https.createServer({key:cert.private,cert:cert.cert},createV25App({engine,services,origin,signerReady:true,...options}));await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>{server.closeAllConnections();server.close(r);}));
 const call=(method,url,body,token)=>new Promise((resolve,reject)=>{const q=https.request({hostname:'localhost',port:server.address().port,path:url,method,ca:cert.cert,headers:{origin,'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})}},r=>{let raw='';r.on('data',c=>raw+=c);r.on('end',()=>resolve({status:r.statusCode,body:r.headers['content-type']?.includes('application/json')?JSON.parse(raw):raw}));});q.on('error',reject);q.end(body?JSON.stringify(body):undefined);});
 if(!login)return {call};
 const challenge=(await call('POST','/api/session/challenge',{owner:A})).body;
 const session=await call('POST','/api/session',{id:challenge.id,signatures:[await Trx.signMessageV2(challenge.message,KEY_A)]});
 return {call,token:session.body.token};
}

test('reports a legacy vault but blocks deprecated Passkey session routes',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v25-http-vault-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const device=pairedDevice(dir),clock={};
 const h=harness({deviceGate:createDeviceApprovalGate({registry:createV24DeviceRegistry({stateFile:device.stateFile}),now:()=>clock.ref.now,deviceOwners:{[device.deviceId]:[A]}})});clock.ref=h.clock;t.after(()=>h.store.close());
 const passkey=p256Passkey(),prfInput=randomBytes(32),trusted={vaultId:'owner-vault-http',rpId:'localhost',credentialId:passkey.credentialId};
 const envelope=createVault({privateKeyHex:KEY_A,prfInput,prfOutput:passkey.prf(prfInput),recoveryKey:randomBytes(32),...trusted,deriveOwner:deriveVaultOwner,expectedOwner:deriveVaultOwner(KEY_A)});
 const ownerVault=createOwnerVaultService({envelope,trusted,credential:{publicKey:passkey.publicKeyCose},owner:A,origin:'https://localhost:8785'});
 const {call}=await serve(t,{engine:h.engine,services:h.services,broadcastEnabled:true,deviceApprovalRequired:true,ownerVault,login:false});
 assert.deepEqual((await call('GET','/api/status')).body.ownerVault,{configured:true,owner:TronWeb.address.fromHex(A),rpId:'localhost',keyImport:false,authMode:null,passkeyRequired:false,rewrapRequired:false,ownerUnlock:null});
 for(const route of ['/api/owner-vault/session/options','/api/owner-vault/session']){
  const old=await call('POST',route,{});
  assert.equal(old.status,404);
  assert.equal(old.body.code,'PASSKEY_DEPRECATED');
 }
 assert.equal(h.sent.length,0);
});
test('should answer 404 on Owner vault routes when no vault is configured',async t=>{
 const h=harness();t.after(()=>h.store.close());
 const {call}=await serve(t,{engine:h.engine,services:h.services,login:false});
 assert.equal((await call('GET','/api/status')).body.ownerVault,null);
 assert.equal((await call('POST','/api/owner-vault/session/options',{})).status,404);
});

test('should refuse activation over HTTPS without a paired-device approval when the device gate is enabled',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v25-http-device-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const device=pairedDevice(dir),clock={};
 const h=harness({deviceGate:createDeviceApprovalGate({registry:createV24DeviceRegistry({stateFile:device.stateFile}),now:()=>clock.ref.now})});clock.ref=h.clock;t.after(()=>h.store.close());
 const {call,token}=await serve(t,{engine:h.engine,services:h.services,broadcastEnabled:true,deviceApprovalRequired:true});
 assert.equal((await call('GET','/api/status')).body.deviceApprovalRequired,true);
 const prepared=(await call('POST','/api/workflows',h.request,token)).body;const approval=await h.approve(prepared);
 for(const dryRun of [true,false]){
  const refused=await call('POST','/api/workflows/'+prepared.id+'/activate',{approval,signedOwnerTransaction:h.signedOwner(prepared),dryRun},token);
  assert.equal(refused.status,400);assert.match(refused.body.detail,/Paired device approval required/);
 }
 assert.equal(h.sent.length,0);
 const deviceApproval=device.approve(prepared);
 assert.equal((await call('POST','/api/workflows/'+prepared.id+'/activate',{approval,deviceApproval},token)).body.dryRun,true);
 const active=await call('POST','/api/workflows/'+prepared.id+'/activate',{approval,signedOwnerTransaction:h.signedOwner(prepared),deviceApproval,dryRun:false},token);
 assert.equal(active.status,200);assert.equal(active.body.state,'STANDING_ACTIVE');assert.equal(h.sent.length,2);
});
test('should report the device gate as not required by default',async t=>{
 const h=harness();t.after(()=>h.store.close());
 const {call}=await serve(t,{engine:h.engine,services:h.services});
 assert.equal((await call('GET','/api/status')).body.deviceApprovalRequired,false);
});

test('HTTPS owner session, origin checks, replay defense and default dry-run workflow integration',async t=>{
 const h=harness();t.after(()=>h.store.close());const origin='https://localhost:8785';
 const cert=selfsigned.generate([{name:'commonName',value:'localhost'}],{keySize:2048,algorithm:'sha256',extensions:[{name:'subjectAltName',altNames:[{type:2,value:'localhost'}]}]});
 const server=https.createServer({key:cert.private,cert:cert.cert},createV25App({engine:h.engine,services:h.services,origin,signerReady:true}));await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>{server.closeAllConnections();server.close(r);}));
 const call=(method,url,body,token,site=origin)=>new Promise((resolve,reject)=>{const q=https.request({hostname:'localhost',port:server.address().port,path:url,method,ca:cert.cert,headers:{origin:site,'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})}},r=>{let raw='';r.on('data',c=>raw+=c);r.on('end',()=>resolve({status:r.statusCode,headers:r.headers,body:r.headers['content-type']?.includes('application/json')?JSON.parse(raw):raw}));});q.on('error',reject);q.end(body?JSON.stringify(body):undefined);});
 assert.equal((await call('POST','/api/workflows',h.request)).status,401);
 assert.equal((await call('POST','/api/session/challenge',{owner:A},null,'https://evil.example')).status,403);
 const challenge=(await call('POST','/api/session/challenge',{owner:A})).body;
 const pending=await call('GET','/api/session/challenge?owner='+encodeURIComponent(A));
 assert.equal(pending.status,200);assert.equal(pending.body.id,challenge.id);assert.equal(pending.body.message,challenge.message);
 const login={id:challenge.id,signatures:[await Trx.signMessageV2(challenge.message,KEY_A)]};
 const session=await call('POST','/api/session',login);assert.equal(session.status,200);const token=session.body.token;
 const minted=await call('GET','/api/session/challenge?owner='+encodeURIComponent(A));assert.equal(minted.status,200);assert.notEqual(minted.body.id,challenge.id);
 assert.equal((await call('POST','/api/session',login)).status,401);
 // GET alias issues the same challenge (Base58 or hex Owner), uncached, and it opens a session exactly like POST.
 for(const owner of [TronWeb.address.fromHex(A),A]){
  const issued=await call('GET','/api/session/challenge?owner='+owner,null,null,'https://evil.example');
  assert.equal(issued.status,200);assert.equal(issued.headers['cache-control'],'no-store');
  assert.deepEqual(Object.keys(issued.body).sort(),Object.keys(challenge).sort());
  assert.match(issued.body.message,new RegExp('Owner: '+A));
  const viaGet=await call('POST','/api/session',{id:issued.body.id,signatures:[await Trx.signMessageV2(issued.body.message,KEY_A)]});
  assert.equal(viaGet.status,200);assert.equal((await call('DELETE','/api/session',null,viaGet.body.token)).status,200);
 }
 for(const bad of ['','?owner=','?owner=TNotAnAddress','?owner='+A+'&owner='+A,'?owner='+A+'&extra=1']){
  assert.equal((await call('GET','/api/session/challenge'+bad)).status,400,bad);
 }
 assert.equal((await call('GET','/api/account')).status,401);
 const account=await call('GET','/api/account',null,token);assert.equal(account.status,200);
 assert.equal(account.body.owner,TronWeb.address.fromHex(A));assert.equal(account.body.ownerPermission.threshold,1);assert.deepEqual(account.body.ownerPermission.keys,[{address:TronWeb.address.fromHex(A),weight:1}]);
 assert.equal(account.body.activePermissions.length,1);assert.equal(account.body.signer.hasOtherAuthority,false);assert.equal(account.body.ready,true);
 assert.deepEqual([account.body.plannedPermission.action,account.body.plannedPermission.permissionId,account.body.plannedPermission.name],['ADD',3,'business']);
 assert.deepEqual(account.body.plannedPermission.contractTypes,[31]);assert.deepEqual(account.body.plannedPermission.keys,[{address:TronWeb.address.fromHex(S),weight:1}]);assert.equal(h.sent.length,0);
 const prepared=await call('POST','/api/workflows',h.request,token);assert.equal(prepared.status,200);assert.equal(prepared.body.state,'AWAITING_OWNER_APPROVAL');
 const activation=await call('POST','/api/workflows/'+prepared.body.id+'/activate',{approval:await h.approve(prepared.body)},token);assert.equal(activation.body.dryRun,true);assert.equal(h.sent.length,0);
 assert.equal((await call('POST','/api/workflows/'+prepared.body.id+'/activate',{approval:await h.approve(prepared.body),signedOwnerTransaction:h.signedOwner(prepared.body),dryRun:false},token)).status,403);assert.equal(h.sent.length,0);
 const secret=await call('POST','/api/workflows/'+prepared.body.id+'/activate',{privateKey:'SYNTHETIC_SECRET_MARKER'},token);assert.equal(secret.status,400);assert.doesNotMatch(JSON.stringify(secret.body),/SYNTHETIC_SECRET_MARKER/);
 const page=await call('GET','/workflow/');assert.equal(page.status,200);assert.match(page.body,/统一授权与执行/);
 const directives=new Map(page.headers['content-security-policy'].split(';').map(value=>{const [key,...sources]=value.trim().split(/\s+/);return [key,sources];}));
 for(const source of ["'self'",'https://*.trongrid.io','https://*.nileex.io','wss://relay.walletconnect.com'])assert.ok(directives.get('connect-src').includes(source));
 assert.deepEqual(directives.get('script-src'),["'self'",'blob:',"'wasm-unsafe-eval'"]);
 const retired=await call('POST','/api/workflows/'+prepared.body.id+'/retire',{},token);assert.equal(retired.body.state,'FAILED');
 assert.equal((await call('DELETE','/api/session',null,token)).status,200);assert.equal((await call('GET','/api/workflows/'+prepared.body.id,null,token)).status,401);
 const challenge2=(await call('POST','/api/session/challenge',{owner:A})).body;
 const session2=await call('POST','/api/session',{id:challenge2.id,signatures:[await Trx.signMessageV2(challenge2.message,KEY_A)]});assert.equal(session2.status,200);
 h.account.owner_permission.keys=[{address:B,weight:1}];
 const rotated=await call('GET','/api/workflows/'+prepared.body.id,null,session2.body.token);assert.equal(rotated.status,401);assert.match(rotated.body.error,/Owner authority changed/);
});

test('R5.64 live endpoints mount on V2.5 and default to closed',async t=>{
 const h=harness();t.after(()=>h.store.close());
 const {call}=await serve(t,{engine:h.engine,services:h.services,login:false});
 assert.deepEqual((await call('GET','/api/r564/live/status')).body,{
  ok:true,network:'nile',configured:false,running:false,broadcastEnabled:false,PRODUCTION_E2E_SUCCESS:false,
 });
 const result=await call('POST','/api/r564/live/run',{});
 assert.equal(result.status,403);
 assert.equal(result.body.code,'BROADCAST_DISABLED');
 assert.equal(h.sent.length,0);
});

test('R5.64 live and legacy paths require the V2.5 Owner session and explicit approval',async t=>{
 const h=harness();t.after(()=>h.store.close());
 const {call,token}=await serve(t,{
  engine:h.engine,services:h.services,broadcastEnabled:true,
  liveNile:{chain:h.chain,spenderSigner:h.signer},
 });
 const status=await call('GET','/api/r564/live/status');
 assert.equal(status.body.configured,true);
 for(const route of ['/api/r564/live/run','/api/r563/managed/run']){
  assert.equal((await call('POST',route,{})).status,401);
  const result=await call('POST',route,{approveBroadcast:true},token);
  assert.equal(result.status,403);
  assert.equal(result.body.code,'OPERATOR_CONFIRM_REQUIRED');
 }
 const result=await call('POST','/api/r564/live/run',{
  network:'nile',owner:B,spender:S,amount:'1',approveBroadcast:'I_CONFIRM_NILE_APPROVE_TRANSFERFROM',
  confirmOwner:B,confirmSpender:S,confirmRecipient:B,confirmAmount:'1',
 },token);
 assert.equal(result.status,403);
 assert.equal(result.body.code,'OWNER_MISMATCH');
 assert.equal(h.sent.length,0);
});

test('R5.64 completes the HTTP workflow with a WalletConnect Nile session and confirmed block evidence',async t=>{
 const h=harness();t.after(()=>h.store.close());
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'r564-http-'));
 const address=TronWeb.address.fromHex(A),requests=[];
 let loginError;
 const walletConnectPairs=createWalletConnectPairService({
  origin:'https://localhost:8785',connectTimeoutMs:500,
  connect:async()=>({
   uri:'wc:a1b2c3d4@2?relay-protocol=irn&symKey=0123',
   approval:async()=>({topic:'fixture',expiry:Math.floor(Date.now()/1000)+3600,namespaces:{tron:{accounts:[NILE_CAIP2+':'+address],methods:['tron_signMessage','tron_signTransaction']}}}),
   client:{request:async request=>{
    if(loginError&&request.request.method==='tron_signMessage')throw loginError;
    requests.push(request);
    if(request.request.method==='tron_signMessage')return {signature:await Trx.signMessageV2(request.request.params.message,KEY_A)};
    const tx=request.request.params.transaction.transaction;
    const signature=new ethers.SigningKey('0x'+KEY_A).sign('0x'+tx.txID).serialized.slice(2);
    return {result:{transaction:{...tx,signature:[signature]}}};
   }},
  }),
 });
 const paired=await walletConnectPairs.createPair();
 await walletConnectPairs.waitUntilConnected(paired.pairId);
 let blockAvailable=false;
 const chain={
  ...h.chain,view:async()=>h.sent.length===1?1n:0n,
  http:async (endpoint,body)=>{
   const reply=await h.chain.http(endpoint,body);
   return endpoint==='walletsolidity/getblockbynum'&&!blockAvailable?{...reply,transactions:[]}:reply;
  },
 };
 const ledgerFile=path.join(dir,'sessions.sqlite');
 const ledger=openWalletSessionLedger(ledgerFile,{writer:true});
 const relayLedger=openWalletSessionLedger(ledgerFile);
 const admin='x'.repeat(32);
 const relay=createServer(createApp({dir:path.join(dir,'relay'),adminToken:admin,walletSessionLedger:relayLedger}));
 await new Promise(resolve=>relay.listen(0,'127.0.0.1',resolve));
 t.after(()=>{relay.closeAllConnections();relay.close();relayLedger.close();ledger.close();fs.rmSync(dir,{recursive:true,force:true});});
 const relayUrl='http://127.0.0.1:'+relay.address().port+'/admin/wallet-sessions/'+A;
 const mainnet='tron:0x2b6653dc';
 const networkUrl='http://127.0.0.1:'+relay.address().port+'/admin/wallet-network-sessions?network=';
 const scopes=async network=>(await fetch(networkUrl+encodeURIComponent(network),{headers:{authorization:'Bearer '+admin}})).json();
 const observedUntil=Date.now()+300_000;
 const scope={chain:mainnet,address,expiresAt:observedUntil,methods:['tron_signMessage'],events:[]};
 ledger.observeNetwork(mainnet,'same-pair',scope,Date.now());
 assert.equal((await fetch(networkUrl+mainnet)).status,401);
 assert.deepEqual((await scopes(mainnet)).sessions,[{network:mainnet,address,expiresAt:observedUntil,methods:['tron_signMessage'],events:[]}]);
 assert.deepEqual((await scopes(NILE_CAIP2)).sessions,[]);
 ledger.observeNetwork(NILE_CAIP2,'same-pair',{...scope,chain:NILE_CAIP2},Date.now());
 ledger.observeNetwork(mainnet,'same-pair',null,Date.now());
 assert.deepEqual((await scopes(mainnet)).sessions,[]);
 assert.equal((await scopes(NILE_CAIP2)).sessions.length,1);
 const {call}=await serve(t,{
  engine:h.engine,services:h.services,broadcastEnabled:true,walletConnectPairs,walletSessionLedger:ledger,login:false,
  liveNile:{chain,spenderSigner:h.signer,evidenceDir:dir},
 });
 const sdk=await call('GET','/api/walletconnect/config');
 assert.equal(sdk.body.sdk.ready,true);
 const pipeline=(await call('GET','/api/v25/desktop-pipeline')).body;
 assert.equal(pipeline.gates.walletSession,false);
 assert.equal(pipeline.walletConnect.sessionApproval.chain,NILE_CAIP2);
 assert.deepEqual(pipeline.walletConnect.sessionApproval.methods,['tron_signMessage','tron_signTransaction']);
 assert.deepEqual(pipeline.walletConnect.sessionApproval.events,[]);
 assert.equal(pipeline.steps.find(step=>step.id==='desktop_independent_execute').state,'blocked');
 assert.equal(pipeline.steps.find(step=>step.id==='phone_offline').state,'blocked');
 const challenge=(await call('POST','/api/session/challenge',{owner:A})).body;
 const pairRoute='/api/walletconnect/pair/'+paired.pairId;
 const capabilities=await call('GET',pairRoute);
 assert.deepEqual(capabilities.body.permissions,{readAddress:true,requestMessageSignature:true,requestTransactionSignature:true});
 assert.equal((await call('POST',pairRoute+'/sign-message',{message:'unexpected'})).status,403);
 assert.equal((await call('POST',pairRoute+'/sign-transaction',{transaction:{}})).status,401);
 loginError=Object.assign(Error('User rejected'),{code:5000});
 const denied=await call('POST',pairRoute+'/sign-message',{message:challenge.message});
 assert.equal(denied.status,409);
 assert.equal(denied.body.error,'WALLETCONNECT_SIGN_REJECTED');
 loginError=Error('Request timed out');
 const timedOut=await call('POST',pairRoute+'/sign-message',{message:challenge.message});
 assert.equal(timedOut.status,504);
 assert.equal(timedOut.body.error,'WALLETCONNECT_SIGN_TIMEOUT');
 loginError=null;
 const signedLogin=await call('POST',pairRoute+'/sign-message',{message:challenge.message});
 assert.equal(signedLogin.status,200);
 const signatures=[signedLogin.body.signature];
 const login=await call('POST','/api/session',{id:challenge.id,signatures,pairId:paired.pairId});
 assert.equal(login.status,200,JSON.stringify(login.body));
 const {token}=login.body;
 const evidence=(await call('GET','/api/session/evidence',null,token)).body;
 assert.equal(evidence.walletConnect.approvalVerified,true);
 assert.equal(evidence.phoneEvidence.passwordVerified,null);
 assert.notEqual(evidence.signatureHashes[0],signatures[0]);
 assert.equal((await fetch(relayUrl)).status,401);
 const relayEvidence=await fetch(relayUrl,{headers:{authorization:'Bearer '+admin}}).then(r=>r.json());
 assert.deepEqual(relayEvidence.sessions,[evidence]);
 const request={
  network:'nile',owner:A,spender:S,recipient:A,amount:'1',approveBroadcast:'I_CONFIRM_NILE_APPROVE_TRANSFERFROM',
  confirmOwner:A,confirmSpender:S,confirmRecipient:A,confirmAmount:'1',
 };
 const unconfirmed=await call('POST','/api/r564/live/run',request,token);
 assert.equal(unconfirmed.status,409);
 assert.equal(unconfirmed.body.code,'RECEIPT_FAILED');
 assert.equal(h.sent.length,1);
 blockAvailable=true;
 const run=await call('POST','/api/r564/live/run',request,token);
 assert.equal(run.status,200,JSON.stringify(run.body));
 assert.equal(run.body.PRODUCTION_E2E_SUCCESS,true);
 assert.deepEqual(requests.map(item=>item.request.method),['tron_signMessage','tron_signTransaction']);
 assert.ok(requests.every(item=>item.chainId===NILE_CAIP2));
 assert.equal(h.sent.length,2);
 const pack=JSON.parse(fs.readFileSync(run.body.evidenceFile,'utf8'));
 assert.equal(pack.approveReceipt.blockNumber,11);
 assert.equal(pack.transferReceipt.blockNumber,11);
 const evidenceRoute='/api/r564/live/evidence?spender='+S+'&amount=1';
 const verified=await call('GET',evidenceRoute,null,token);
 assert.equal(verified.status,200);
 assert.equal(verified.body.transferTxid,run.body.transferTxid);
 assert.equal(verified.body.evidenceFile,undefined);
 const replay=await call('POST','/api/r563/managed/run',request,token);
 assert.equal(replay.body.resumed,true);
 fs.unlinkSync(run.body.evidenceFile);
 assert.equal((await call('GET',evidenceRoute,null,token)).status,409);
 const invalid=await call('POST','/api/r564/live/run',request,token);
 assert.equal(invalid.status,409);
 assert.equal(invalid.body.code,'EVIDENCE_NOT_VERIFIED');
 assert.equal((await call('DELETE','/api/session',null,token)).status,200);
 const revoked=await fetch(relayUrl,{headers:{authorization:'Bearer '+admin}}).then(r=>r.json());
 assert.deepEqual(revoked.sessions,[]);
 assert.equal(h.sent.length,2);
});

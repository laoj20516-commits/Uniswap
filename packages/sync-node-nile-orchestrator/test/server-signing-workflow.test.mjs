import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import { fixture, OWNER, TO, TEST_KEY } from './fixture.mjs';
import { ServerAccountSigner, environmentSigningBackend } from '../src/server-account-signer.mjs';
import { ServerSigningWorkflow } from '../src/server-signing-workflow.mjs';
import { createSigningHttpServer } from '../src/server-signing-http.mjs';
import { SimulationRelay } from '../src/simulation-relay.mjs';

function setup(t,{autoSubmit=false,permission=false,relayOptions={},pollMs}={}){
 const f=fixture(),directory=fs.mkdtempSync(path.join(os.tmpdir(),'syncnode-server-workflow-'));
 const policy={network:'nile',account:OWNER,recipients:[TO],maxTrxSun:100,maxUsdtUnits:1000000,maxFeeSun:10000000,reservedFeeSun:1000000,maxSignatures:10,expiresAt:f.clock.now+300000,...(permission?{permissionTarget:f.target}:{})};
 const backend=environmentSigningBackend({account:OWNER,env:{KEY:TEST_KEY},variable:'KEY'});
 let signer,relay,workflow;
 const close=()=>{workflow.close();relay.close();signer.close();};
 const open=()=>{
  signer=new ServerAccountSigner({directory:path.join(directory,'signer'),node:f.node,backend,policy,now:()=>f.clock.now});
  relay=new SimulationRelay({directory:path.join(directory,'relay'),node:f.node,now:()=>f.clock.now,...relayOptions});
  workflow=new ServerSigningWorkflow({directory:path.join(directory,'workflow'),node:f.node,signer,relay,policy,now:()=>f.clock.now,autoSubmit,...(pollMs?{pollMs}:{})});
 };open();t.after(()=>{close();fs.rmSync(directory,{recursive:true,force:true});});
 return {...f,policy,close,open,relayJournal:path.join(directory,'relay','nile-transfer-trial.jsonl'),get workflow(){return workflow;},get relay(){return relay;}};
}
const until=async(predicate,timeoutMs=3000)=>{const end=Date.now()+timeoutMs;while(!predicate()){if(Date.now()>end)throw Error('Timed out waiting for condition');await new Promise(resolve=>setTimeout(resolve,10));}};
const payment={requestId:'request-0001',asset:'TRX',to:TO,amount:'1'};
test('request builds and signs but only page confirmation submits, then solid readback verifies',async t=>{
 const f=setup(t),v=await f.workflow.request(payment),r=v.requests[0];
 assert.equal(r.state,'signed');assert.equal(f.node.submitCount,0);assert.deepEqual(r.signers,[OWNER]);
 assert.equal('signed' in r,false);assert.ok(r.evidenceId);
 await assert.rejects(f.workflow.confirm({requestId:payment.requestId,txID:r.txID,confirmation:'yes'}),/confirmation/);
 await f.workflow.confirm({requestId:payment.requestId,txID:r.txID,confirmation:'BROADCAST '+r.txID});assert.equal(f.node.submitCount,1);
 await f.workflow.confirm({requestId:payment.requestId,txID:r.txID,confirmation:'BROADCAST '+r.txID});assert.equal(f.node.submitCount,1);
 const result=await f.workflow.reconcile({requestId:payment.requestId});assert.equal(result.requests[0].relay.state,'verified');
});
test('restart recovers evidence without rebuild or resign; payment changes under same ID rejected',async t=>{
 const f=setup(t),r=(await f.workflow.request(payment)).requests[0];f.close();f.open();
 f.node.build=()=>{throw Error('must not rebuild');};
 assert.equal((await f.workflow.request(payment)).requests[0].evidenceId,r.evidenceId);
 await assert.rejects(f.workflow.request({...payment,amount:'2'}),/payment differs/);assert.equal(f.node.submitCount,0);
});
test('browser cannot send keys/raw transactions, exceed policy or sign with insufficient TRX',async t=>{
 const f=setup(t);
 await assert.rejects(f.workflow.request({...payment,privateKey:'rejected'}),/fields/);
 await assert.rejects(f.workflow.request({...payment,amount:'101'}),/policy/);
 await assert.rejects(f.workflow.request({...payment,to:OWNER}),/whitelisted/);
 f.node.account=async()=>({balance:0});await assert.rejects(f.workflow.request(payment),/Insufficient/);
 assert.equal(f.node.submitCount,0);
});
test('HTTP blocks missing token, wrong origin and raw transaction requests; provides same-origin workflow',async t=>{
 const f=setup(t),server=createSigningHttpServer({workflow:f.workflow,port:0});server.listen(0,'127.0.0.1');await once(server,'listening');
 t.after(()=>new Promise(resolve=>{server.closeAllConnections();server.close(resolve);}));
 const origin=`http://127.0.0.1:${server.address().port}`;
 const page=await fetch(origin),html=await page.text();assert.equal(page.status,200);
 const token=html.match(/const token='([a-f0-9]+)'/)[1];
 assert.equal((await fetch(origin+'/api/state')).status,403);
 const headers={'x-signing-token':token,'content-type':'application/json',origin};
 assert.equal((await fetch(origin+'/api/request',{method:'POST',headers:{...headers,origin:'https://evil.example'},body:JSON.stringify(payment)})).status,403);
 assert.equal((await fetch(origin+'/api/request',{method:'POST',headers,body:JSON.stringify({...payment,tx:{}})})).status,400);
 const result=await fetch(origin+'/api/request',{method:'POST',headers,body:JSON.stringify(payment)});assert.equal(result.status,200);
 const r=(await result.json()).requests[0];assert.equal(r.state,'signed');assert.equal(f.node.submitCount,0);
 assert.equal((await fetch(origin+'/api/confirm',{method:'POST',headers,body:JSON.stringify({requestId:payment.requestId,txID:r.txID,confirmation:'BROADCAST '+r.txID})})).status,200);
 assert.equal(f.node.submitCount,1);
});

test('node construction cannot change the requested payment even within allowed policy',async t=>{
 const f=setup(t),build=f.node.build.bind(f.node);
 f.node.build=(type,value)=>build(type,{...value,amount:2});
 await assert.rejects(f.workflow.request(payment),/differs from proposal/);
 assert.equal(f.workflow.view().requests[0].evidenceId,undefined);assert.equal(f.node.submitCount,0);
});

const permissionRequest={requestId:'request-perm',asset:'PERMISSION'};
test('auto-submit signs and submits a pinned permission update without page confirmation',async t=>{
 const f=setup(t,{autoSubmit:true,permission:true}),r=(await f.workflow.request(permissionRequest)).requests[0];
 assert.equal(r.state,'submitted');assert.equal(r.expected.type,'AccountPermissionUpdateContract');assert.equal(f.node.submitCount,1);
 assert.equal(r.preflight.permissionFeeSun,100000000);assert.equal(r.preflight.requiredSun,String(100000000+f.policy.maxFeeSun));
 assert.equal(r.relay.attempts,1);
 const v=await f.workflow.reconcile({requestId:permissionRequest.requestId});assert.equal(v.requests[0].state,'verified');
 assert.equal((await f.node.account()).active_permission[0].operations,f.target.actives[0].operations);
});
test('permission requests need a policy target and take no recipient or amount',async t=>{
 const f=setup(t,{autoSubmit:true});
 await assert.rejects(f.workflow.request(permissionRequest),/Unsupported asset/);
 const g=setup(t,{autoSubmit:true,permission:true});
 await assert.rejects(g.workflow.request({...permissionRequest,to:TO}),/no recipient/);
 assert.equal(f.node.submitCount+g.node.submitCount,0);
});
test('permission fee preflight blocks both building and submission when TRX is short',async t=>{
 const f=setup(t,{permission:true}),account=f.node.account.bind(f.node);
 f.node.account=async()=>({...await account(),balance:100000000});
 await assert.rejects(f.workflow.request(permissionRequest),/Insufficient/);
 f.node.account=account;
 const r=(await f.workflow.request(permissionRequest)).requests[0];assert.equal(r.state,'signed');
 f.node.account=async()=>({...await account(),balance:100000000});
 await assert.rejects(f.workflow.confirm({requestId:r.requestId,txID:r.txID,confirmation:'BROADCAST '+r.txID}),/Insufficient/);
 assert.equal(f.node.submitCount,0);assert.equal(f.relay.status(r.txID),null);
});
test('chain builds each step only after the previous one is solid, then completes',async t=>{
 const f=setup(t,{autoSubmit:true,permission:true}),chainId='chain-0001';
 const steps=[{asset:'PERMISSION'},{asset:'TRX',to:TO,amount:'1'}];
 let v=await f.workflow.chain({chainId,steps});assert.equal(v.chains[0].state,'running');
 v=await f.workflow.advance({chainId});
 assert.equal(v.chains[0].current,1);assert.deepEqual(v.requests.map(r=>[r.requestId,r.state]),[['chain-0001-0','verified']]);
 assert.equal((await f.node.account()).active_permission[0].operations,f.target.actives[0].operations);
 v=await f.workflow.advance({chainId});
 assert.equal(v.chains[0].state,'completed');assert.equal(v.requests[1].state,'verified');assert.equal(f.node.submitCount,2);
 await assert.rejects(f.workflow.chain({chainId,steps:[{asset:'TRX',to:TO,amount:'2'}]}),/steps differ/);
});
test('lost relay acknowledgement is reconciled by readback and never resubmitted',async t=>{
 const f=setup(t,{autoSubmit:true,permission:true,relayOptions:{timeoutMs:20,simulatedAckDelayMs:60}});
 await f.workflow.chain({chainId:'chain-lost',steps:[{asset:'PERMISSION'}]});
 let v=await f.workflow.advance({chainId:'chain-lost'});
 const txID=v.requests[0].txID;
 const journal=fs.readFileSync(f.relayJournal,'utf8');
 const states=journal.trim().split('\n').map(line=>JSON.parse(line).state.entries[txID]).filter(Boolean);
 assert.deepEqual(states.slice(0,2).map(e=>[e.state,e.lastError??null]),[['queued',null],['submission-unknown',null]]);
 assert.match(states.find(e=>e.lastError)?.lastError??'',/timeout/);
 assert.equal(v.chains[0].state,'completed');assert.equal(v.requests[0].relay.attempts,1);assert.equal(f.node.submitCount,1);
 await new Promise(resolve=>setTimeout(resolve,80));
 v=await f.workflow.advance({chainId:'chain-lost'});assert.equal(v.requests[0].relay.attempts,1);assert.equal(f.node.submitCount,1);
});
test('chain stops without resending when a submitted step is not solid after expiry',async t=>{
 const f=setup(t,{autoSubmit:true,permission:true});f.node.transaction=async()=>({});
 await f.workflow.chain({chainId:'chain-stale',steps:[{asset:'PERMISSION'},{asset:'TRX',to:TO,amount:'1'}]});
 let v=await f.workflow.advance({chainId:'chain-stale'});assert.equal(v.chains[0].state,'running');
 f.clock.now+=60000+300001;
 v=await f.workflow.advance({chainId:'chain-stale'});
 assert.equal(v.chains[0].state,'stopped');assert.match(v.chains[0].reason,/never resent/);
 assert.equal(f.node.submitCount,1);assert.equal(v.requests.length,1);
});
test('chain timers drive steps automatically and close() cancels pending polls',async t=>{
 const f=setup(t,{autoSubmit:true,permission:true,pollMs:20});
 await f.workflow.chain({chainId:'chain-auto',steps:[{asset:'PERMISSION'},{asset:'TRX',to:TO,amount:'1'}]});
 await until(()=>f.workflow.view().chains[0].state==='completed');assert.equal(f.node.submitCount,2);
 const g=setup(t,{autoSubmit:true,permission:true,pollMs:20});let reads=0;g.node.transaction=async()=>{reads++;return {};};
 await g.workflow.chain({chainId:'chain-stop',steps:[{asset:'PERMISSION'}]});
 await until(()=>reads>=2);g.close();const seen=reads;
 await new Promise(resolve=>setTimeout(resolve,100));assert.equal(reads,seen);
});
test('chains require auto-submit, a single permission step, and an enabled relay',async t=>{
 const f=setup(t,{permission:true});
 await assert.rejects(f.workflow.chain({chainId:'chain-manual',steps:[{asset:'PERMISSION'}]}),/disabled/);
 const g=setup(t,{autoSubmit:true,permission:true});
 await assert.rejects(g.workflow.chain({chainId:'chain-double',steps:[{asset:'PERMISSION'},{asset:'PERMISSION'}]}),/At most one/);
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'syncnode-server-workflow-'));t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
 assert.throws(()=>new ServerSigningWorkflow({directory,node:g.node,signer:{},relay:{mode:'nile-sign-only'},policy:g.policy,autoSubmit:true}),/enabled relay/);
 assert.equal(f.node.submitCount+g.node.submitCount,0);
});

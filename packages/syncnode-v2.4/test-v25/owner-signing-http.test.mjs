import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {createV25App} from '../server/v25-workflow.mjs';
import {createOwnerSigningClient} from '../root-lab/owner-signing-client.mjs';
import {isolateWorkflowArtifacts} from './helpers/workflow-artifacts.mjs';
isolateWorkflowArtifacts();

test('restricted Root Lab route never accepts Owner APIs or caller chosen signing fields',async t=>{
 let seen;
 const gateway={signWithToken:async(id,body,token)=>{seen={id,body,token};if(token!=='x'.repeat(43)||Object.keys(body).some(k=>!['workflowId','planHash'].includes(k)))throw Error('rejected');return {requestId:'scoped'};}};
 const app=createV25App({engine:{},services:{},origin:'https://gateway.example',ownerSigningGateway:gateway});
 const server=http.createServer(app);await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>{server.closeAllConnections();server.close(r);}));
 const base='http://127.0.0.1:'+server.address().port;
 const request=(route,body,token='x'.repeat(43),origin='https://gateway.example')=>fetch(base+route,{method:'POST',headers:{origin,authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify(body)});
 assert.equal((await request('/api/root-lab/owner-signing/grant/sign',{workflowId:'wf',planHash:'a'.repeat(64)})).status,200);
 assert.equal(seen.id,'grant');assert.equal((await request('/api/root-lab/owner-signing/grant/sign',{privateKey:'forbidden'})).status,403);
 assert.equal((await request('/api/root-lab/owner-signing/grant/sign',{},'bad')).status,403);
 assert.equal((await request('/api/root-lab/owner-signing/grant/sign',{},'x'.repeat(43),'https://other.example')).status,403);
 assert.equal((await request('/api/owner-signing/grants/options',{})).status,401);
});
test('Root Lab client exposes only exact signPlan and uses the restricted token route',async()=>{
 let call;const client=createOwnerSigningClient({origin:'https://gateway.example',grantId:'grant',grantToken:'scoped-token',fetchImpl:async(url,options)=>{call={url:String(url),options};return {ok:true,json:async()=>({requestId:'scoped'})};}});
 assert.deepEqual(Object.keys(client),['signPlan']);await client.signPlan({workflowId:'wf',planHash:'a'.repeat(64)});
 assert.equal(call.url,'https://gateway.example/api/root-lab/owner-signing/grant/sign');assert.equal(call.options.redirect,'error');assert.equal(call.options.headers.authorization,'Bearer scoped-token');
 await assert.rejects(client.signPlan({workflowId:'wf',planHash:'arbitrary'}));
});

async function submissionHttp(t,enabled){
 const owner='41'+'11'.repeat(20),fingerprint='f'.repeat(64);const seen=[];
 const service={broadcast:async(id,body)=>{seen.push({method:'broadcast',id,body});return {state:'AWAITING_PROOF_APPROVAL'};},proof:async(id,body)=>{seen.push({method:'proof',id,body});return {state:'ACTIVE'};},execute:async()=>{seen.push({method:'execute'});return {status:'DRY_RUN'};},get:()=>({state:'ACTIVE'})};
 const approval={proof:'device-evidence'};
 const app=createV25App({engine:{},services:{verifyIdentity:async()=>({verified:true,ownerFingerprint:fingerprint}),ownerFingerprint:async()=>fingerprint},origin:'https://gateway.example',broadcastEnabled:enabled,ownerSigningSubmission:service,approvalRelay:{read:async()=>({status:'approved',approval})}});
 const server=http.createServer(app);await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>{server.closeAllConnections();server.close(r);}));
 const base='http://127.0.0.1:'+server.address().port;
 const call=(route,body,token)=>fetch(base+route,{method:'POST',headers:{origin:'https://gateway.example','content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});
 const challenge=await (await call('/api/session/challenge',{owner})).json();
 const {token}=await (await call('/api/session',{id:challenge.id,signatures:['synthetic']})).json();
 return {seen,approval,call:(route,body,auth=token)=>call('/api/owner-signing/submissions/request/'+route,body,auth)};
}
test('submission HTTP routes require Owner session and pass verified Relay evidence with exact confirmations',async t=>{
 const f=await submissionHttp(t,true),body={planHash:'a'.repeat(64),transactionId:'b'.repeat(64),approveBroadcast:true,deviceRequestId:'approved'};
 assert.equal((await f.call('broadcast',body)).status,200);assert.deepEqual(f.seen[0].body,{planHash:body.planHash,transactionId:body.transactionId,approveBroadcast:true,deviceApproval:f.approval});
 assert.equal((await f.call('proof',body)).status,200);assert.equal(f.seen[1].method,'proof');
 assert.equal((await f.call('broadcast',body,'x'.repeat(43))).status,401);
 assert.equal((await f.call('proof',{...body,privateKey:'forbidden'})).status,400);
});
test('runtime broadcast-off blocks permission, proof and live transfer routes before any operation',async t=>{
 const f=await submissionHttp(t,false),body={planHash:'a'.repeat(64),transactionId:'b'.repeat(64),approveBroadcast:true,deviceRequestId:'approved'};
 assert.equal((await f.call('broadcast',body)).status,403);assert.equal((await f.call('proof',body)).status,403);
 assert.equal((await f.call('execute',{dryRun:false})).status,403);assert.equal(f.seen.length,0);
 assert.equal((await f.call('execute',{dryRun:true})).status,200);assert.equal(f.seen.length,1);
});

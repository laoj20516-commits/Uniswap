import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {generateKeyPairSync,sign,randomUUID} from 'node:crypto';
import {createApp} from '../server/app.mjs';
import {digest} from '../../sync-node-tron/scripts/unified-workflow/policy.mjs';
import {deviceApprovalPayload} from '../../sync-node-tron/scripts/unified-workflow/device-approval.mjs';
const adminToken='a'.repeat(40),owner='41'+'12'.repeat(20);
async function fixture(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'relay-hardening-'));let clock=Date.now(),server;
 const start=async()=>{server=http.createServer(createApp({dir,adminToken,pollMs:0,now:()=>clock}));await new Promise(r=>server.listen(0,'127.0.0.1',r));};
 const stop=()=>new Promise(r=>{server.closeAllConnections();server.close(r);});
 await start();t.after(async()=>{await stop();fs.rmSync(dir,{recursive:true,force:true});});
 const call=async(route,body,admin=false)=>{const r=await fetch('http://127.0.0.1:'+server.address().port+route,{method:body===undefined?'GET':'POST',headers:{'content-type':'application/json',...(admin?{authorization:'Bearer '+adminToken}:{})},body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,body:await r.json()};};
 const enroll=async()=>{
  const keys=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),publicKey=keys.publicKey.export({format:'der',type:'spki'}).toString('base64');
  const wrap=p=>{const bytes=Buffer.from(JSON.stringify(p));return {payload:bytes.toString('base64'),signature:sign('sha256',bytes,keys.privateKey).toString('base64')};};
  const code=(await call('/admin/pairings',{},true)).body.code;
  const enrolled=await call('/enroll',{code,publicKey,...wrap({action:'enroll',code,publicKey})});assert.equal(enrolled.status,200);
  const deviceId=enrolled.body.deviceId;
  return {deviceId,envelope:(action,fields={})=>({deviceId,...wrap({deviceId,action,timestamp:clock,nonce:randomUUID(),...fields})}),approve:fields=>({...fields,signature:sign('sha256',Buffer.from(deviceApprovalPayload(fields)),keys.privateKey).toString('base64')})};
 };
 return {dir,call,enroll,tick:ms=>clock+=ms,clock:()=>clock,restart:async()=>{await stop();await start();}};
}
async function requestApproval(f,d,nonce=randomUUID()){
 const plan={id:randomUUID(),walletAddress:owner,expiresAt:f.clock()+120000};
 const body={deviceId:d.deviceId,plan,planHash:digest(plan),nonce,expiresAt:f.clock()+60000};
 const response=await f.call('/admin/device-approvals',body,true);assert.equal(response.status,200);
 return {body,row:response.body,approval:d.approve({deviceId:d.deviceId,ownerAddress:owner,workflowId:plan.id,planHash:body.planHash,nonce,expiresAt:body.expiresAt})};
}
test('bind approval signer to the envelope device, consume once concurrently and reject replay after restart',async t=>{
 const f=await fixture(t),a=await f.enroll(),b=await f.enroll(),r=await requestApproval(f,a);
 const other=b.approve({...r.approval,deviceId:b.deviceId});
 assert.equal((await f.call('/device/approval/result',a.envelope('/device/approval/result',{approvalId:r.row.id,approval:other}))).status,400);
 const submit=()=>f.call('/device/approval/result',a.envelope('/device/approval/result',{approvalId:r.row.id,approval:r.approval}));
 assert.deepEqual((await Promise.all([submit(),submit()])).map(x=>x.status).sort(),[200,400]);
 await f.restart();assert.equal((await submit()).status,400);
 assert.equal((await f.call('/admin/device-approvals',r.body,true)).status,400);
 const state=JSON.parse(fs.readFileSync(path.join(f.dir,'state.json'),'utf8'));
 assert.equal(state.approvals[r.row.id].status,'approved');assert.ok(state.audit.length>0);
 assert.ok(state.audit.every(e=>!('payload'in e)&&!('signature'in e)));
});
test('reject changed plans using the same device nonce and reject expired approval',async t=>{
 const f=await fixture(t),a=await f.enroll(),r=await requestApproval(f,a);
 const changed={...r.body.plan,id:randomUUID()};
 assert.equal((await f.call('/admin/device-approvals',{...r.body,plan:changed,planHash:digest(changed)},true)).status,400);
 f.tick(60001);
 assert.equal((await f.call('/device/approval/result',a.envelope('/device/approval/result',{approvalId:r.row.id,approval:r.approval}))).status,400);
});
test('should record expired approvals as expired on read and at restart, leaving live and approved rows alone',async t=>{
 const f=await fixture(t),a=await f.enroll();
 const done=await requestApproval(f,a);
 assert.equal((await f.call('/device/approval/result',a.envelope('/device/approval/result',{approvalId:done.row.id,approval:done.approval}))).status,200);
 const stale=await requestApproval(f,a);
 f.tick(60001);
 const live=await requestApproval(f,a);
 const read=(await f.call('/admin/device-approvals/'+stale.row.id,undefined,true)).body;
 assert.equal(read.status,'expired');assert.equal(read.expiredAt,f.clock());
 assert.equal((await f.call('/device/approval/result',a.envelope('/device/approval/result',{approvalId:stale.row.id,approval:stale.approval}))).status,400);
 assert.equal((await f.call('/device/approval/poll',a.envelope('/device/approval/poll'))).body.approval.id,live.row.id);
 const disk=()=>JSON.parse(fs.readFileSync(path.join(f.dir,'state.json'),'utf8')).approvals;
 assert.deepEqual([disk()[done.row.id].status,disk()[stale.row.id].status,disk()[live.row.id].status],['approved','expired','pending']);
 // Startup sweep: nothing reads the live row before restart, yet the ledger records its expiry.
 f.tick(60001);await f.restart();
 assert.equal(disk()[live.row.id].status,'expired');
 assert.equal(disk()[done.row.id].status,'approved');
 assert.equal((await f.call('/device/approval/poll',a.envelope('/device/approval/poll'))).body.approval,null);
});
test('reject extra task fields and expired tasks; preserve signed envelope nonce across restart',async t=>{
 const f=await fixture(t),a=await f.enroll();
 assert.equal((await f.call('/admin/tasks',{deviceId:a.deviceId,type:'DEVICE_INFO',command:'hidden'},true)).status,400);
 const task=(await f.call('/admin/tasks',{deviceId:a.deviceId,type:'DEVICE_INFO'},true)).body;
 const poll=a.envelope('/device/poll');assert.equal((await f.call('/device/poll',poll)).status,200);
 await f.restart();assert.equal((await f.call('/device/poll',poll)).status,409);
 f.tick(300001);assert.equal((await f.call('/device/poll',a.envelope('/device/poll'))).body.task,null);
 assert.equal((await f.call('/device/result',a.envelope('/device/result',{taskId:task.taskId,challenge:task.challenge,type:'DEVICE_INFO',info:{}}))).status,409);
});
test('a failed disk commit blocks all subsequent reads until recovery, without persisting acceptance',async t=>{
 const f=await fixture(t),a=await f.enroll(),r=await requestApproval(f,a);
 fs.mkdirSync(path.join(f.dir,'state.json.tmp'));
 const result=await f.call('/device/approval/result',a.envelope('/device/approval/result',{approvalId:r.row.id,approval:r.approval}));
 assert.equal(result.status,503);assert.equal((await f.call('/admin/device-approvals/'+r.row.id,undefined,true)).status,503);
 const disk=JSON.parse(fs.readFileSync(path.join(f.dir,'state.json'),'utf8'));assert.equal(disk.approvals[r.row.id].status,'pending');
 fs.rmdirSync(path.join(f.dir,'state.json.tmp'));await f.restart();
 assert.equal((await f.call('/admin/device-approvals/'+r.row.id,undefined,true)).body.status,'pending');
});

test('a stale second writer cannot overwrite a newer pairing or nonce ledger',async t=>{
 const f=await fixture(t);
 const stale=http.createServer(createApp({dir:f.dir,adminToken,pollMs:0}));await new Promise(r=>stale.listen(0,'127.0.0.1',r));
 t.after(()=>new Promise(r=>{stale.closeAllConnections();stale.close(r);}));
 await f.enroll();const before=fs.readFileSync(path.join(f.dir,'state.json'),'utf8');
 const response=await fetch('http://127.0.0.1:'+stale.address().port+'/admin/pairings',{method:'POST',headers:{authorization:'Bearer '+adminToken,'content-type':'application/json'},body:'{}'});
 assert.equal(response.status,503);assert.equal(fs.readFileSync(path.join(f.dir,'state.json'),'utf8'),before);
});
test('rejections are audited without request bodies; audit failure blocks the relay',async t=>{
 const f=await fixture(t);
 assert.equal((await f.call('/admin/tasks',{privateKey:'do-not-log'})).status,401);
 const journal=fs.readFileSync(path.join(f.dir,'rejections.jsonl'),'utf8');
 assert.match(journal,/request_rejected/);assert.doesNotMatch(journal,/privateKey|do-not-log/);
 fs.unlinkSync(path.join(f.dir,'rejections.jsonl'));fs.mkdirSync(path.join(f.dir,'rejections.jsonl'));
 assert.equal((await f.call('/admin/tasks',{})).status,503);
 assert.equal((await f.call('/admin/state',undefined,true)).status,503);
});

test('live process refuses legacy configuration before creating signers or reading key material',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'relay-startup-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const config=path.join(dir,'public.json');fs.writeFileSync(config,JSON.stringify({r52:false}));
 const {spawnSync}=await import('node:child_process');
 const run=spawnSync(process.execPath,[new URL('../server/v25-main.mjs',import.meta.url).pathname.replace(/^\/(?:([A-Za-z]):)/,'$1:')],{env:{...process.env,V25_CONFIG:config,V25_ALLOW_BROADCAST:'true'},encoding:'utf8'});
 assert.notEqual(run.status,0);assert.match(run.stderr,/Live broadcast requires R5.2 dual-channel authorization/);
 assert.deepEqual(fs.readdirSync(dir),['public.json']);
});

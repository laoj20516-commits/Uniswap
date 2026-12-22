/**
 * R5.36 #5 — finish signer proof if needed, then policy USDT transfer (Nile).
 * Requires V25_ALLOW_BROADCAST=true. Never forges DeviceApproval. E2E stays false until #6.
 */
import fs from 'node:fs';
import https from 'node:https';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {authorizedBackupSource,keyCustodyReport,loadAuthorizedMigrationBackup} from '../../sync-node-tron/scripts/unified-workflow/owner-backup-source.mjs';
import {defaultAcl,ensurePrivateDir,pathSafetyProblems} from '../../sync-node-tron/scripts/local-wallet-keyfile.mjs';
import {writePrivateFileExclusive} from '../../sync-node-tron/scripts/local-wallet-setup-vault.mjs';
import {dataPaths} from '../data-home/resolve.mjs';

const pkg=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const repoRoot=path.resolve(pkg,'../..');
const evidenceDir=path.resolve(process.env.R536_EVIDENCE||path.join(process.env.USERPROFILE,'SyncNodeEvidence','R536'));
if(pathSafetyProblems(evidenceDir,{repoRoot}).length)throw Error('evidence-dir unsafe');
ensurePrivateDir(evidenceDir,{acl:defaultAcl(),repoRoot});

const cfg=JSON.parse(fs.readFileSync(process.env.V25_CONFIG||dataPaths().v25Config,'utf8').replace(/^\uFEFF/,''));
const workflowOrigin=cfg.origin;
const ca=fs.readFileSync(path.join(pkg,'certs','cert.pem'));
const wfId=process.env.R536_WORKFLOW_ID||'8718f0c9-d12a-43a0-a8aa-98386d2cbda0';
const ctxId=process.env.R536_CONTEXT_ID||'eae806fd-fafe-4c00-9774-1b8e8ebcfec1';
const ownerBase58='TCbZ6avoQM3isTbw1AbyU5598aze5aibwd';
const recipient=process.env.R536_USDT_RECIPIENT||'TR1AvmM1APDtN5TA4FegpbUp657QUVWVwi';
const amount=process.env.R536_USDT_AMOUNT||'1';

const request=(route,{method='GET',body,token}={})=>new Promise((resolve,reject)=>{
 const u=new URL(route,'https://127.0.0.1:8785');
 const payload=body===undefined?undefined:JSON.stringify(body);
 const req=https.request({
  hostname:u.hostname,port:u.port||443,path:u.pathname+u.search,method,ca,servername:'localhost',
  headers:{accept:'application/json',origin:workflowOrigin,...(payload?{'content-type':'application/json','content-length':Buffer.byteLength(payload)}:{}),...(token?{authorization:'Bearer '+token}:{})},
 },res=>{
  let text='';res.on('data',b=>text+=b);res.on('end',()=>{
   let json=null;try{json=JSON.parse(text.replace(/^\uFEFF/,''));}catch{json={raw:text.slice(0,500)};}
   resolve({status:res.statusCode,json});
  });
 });
 req.on('error',reject);if(payload)req.write(payload);req.end();
});
const write=(name,pack)=>writePrivateFileExclusive({dir:evidenceDir,fileName:name,text:JSON.stringify(pack,null,2)+'\n',acl:defaultAcl(),repoRoot}).file;

const status0=await request('/api/status');
if(status0.json?.broadcastEnabled!==true){
 write(`r536-step5-blocked-${Date.now()}.json`,{event:'BROADCAST_DISABLED',PRODUCTION_E2E_SUCCESS:false});
 process.exit(2);
}

const v=cfg.ownerKeyVault||{};
const source=authorizedBackupSource({file:v.authorizedBackupFile,passwordFile:v.authorizedBackupPasswordFile});
const report=keyCustodyReport(source,{acl:defaultAcl(),repoRoot});
let material=loadAuthorizedMigrationBackup(source,{acl:defaultAcl(),repoRoot,sha256:report.sha256});
let unlock;
try{unlock=await request('/api/owner-vault/password/unlock',{method:'POST',body:{password:material.password}});}
finally{material.password='';material.keystore='';material=null;}
if(unlock.status!==200){write(`r536-step5-unlock-failed-${Date.now()}.json`,{event:'UNLOCK_FAILED',error:unlock.json});process.exit(1);}
const token=unlock.json.token;
const unlockToken=unlock.json.unlockToken;

let wf=await request('/api/workflows/'+encodeURIComponent(wfId),{token});
let ctx=await request('/api/unified/'+encodeURIComponent(ctxId),{token});
console.log(JSON.stringify({before:{wf:wf.json?.state,blocked:wf.json?.localBlockedReason,proof:wf.json?.proofTxId,ctx:ctx.json?.status}},null,2));

if(wf.json?.state!=='STANDING_ACTIVE'||!wf.json?.proofTxId){
 const cont=await request('/api/unified/'+encodeURIComponent(ctxId)+'/continue',{method:'POST',token,body:{approveContinuation:true}});
 console.log(JSON.stringify({continue:{http:cont.status,ctx:cont.json?.context?.status,wf:cont.json?.workflow?.state,proof:cont.json?.workflow?.proofTxId,error:cont.json?.error,detail:cont.json?.detail}},null,2));
 if(cont.status!==200){
  write(`r536-step5-continue-failed-${Date.now()}.json`,{event:'CONTINUE_FAILED',httpStatus:cont.status,error:cont.json,PRODUCTION_E2E_SUCCESS:false});
  process.exit(1);
 }
 wf=await request('/api/workflows/'+encodeURIComponent(wfId),{token});
 ctx=await request('/api/unified/'+encodeURIComponent(ctxId),{token});
}

// Promote UAC if proof done
ctx=await request('/api/unified/'+encodeURIComponent(ctxId),{token});
if(ctx.json?.status!=='AUTOMATION_ACTIVE'){
 // sync is side effect of GET in some paths; try get again after continue
 console.log(JSON.stringify({ctxAfterContinue:ctx.json?.status,policyHash:ctx.json?.policyHash},null,2));
}

if(wf.json?.state!=='STANDING_ACTIVE'||!wf.json?.proofTxId){
 write(`r536-step5-not-standing-${Date.now()}.json`,{event:'NOT_STANDING_ACTIVE',wf:wf.json?.state,proof:wf.json?.proofTxId,ctx:ctx.json?.status,PRODUCTION_E2E_SUCCESS:false});
 process.exit(1);
}

const policyHash=ctx.json?.policyHash;
if(ctx.json?.status!=='AUTOMATION_ACTIVE'||!policyHash){
 write(`r536-step5-uac-not-active-${Date.now()}.json`,{event:'UAC_NOT_ACTIVE',ctx:ctx.json?.status,wf:wf.json?.state,proof:wf.json?.proofTxId,PRODUCTION_E2E_SUCCESS:false});
 process.exit(1);
}

const exec=await request('/api/workflows/'+encodeURIComponent(wfId)+'/execute',{method:'POST',token,body:{
 dryRun:false,
 policyHash,
 transfer:{recipient,amount,feeLimitSun:100000000,requestId:randomUUID()},
}});
console.log(JSON.stringify({execute:{http:exec.status,status:exec.json?.status,txID:exec.json?.operation?.txID,error:exec.json?.error,detail:exec.json?.detail}},null,2));

if(exec.status!==200||exec.json?.status!=='COMPLETED'){
 write(`r536-step5-execute-failed-${Date.now()}.json`,{event:'EXECUTE_FAILED',httpStatus:exec.status,body:exec.json,PRODUCTION_E2E_SUCCESS:false});
 process.exit(1);
}

const txID=exec.json.operation?.txID||null;
const pack={
 capturedAt:new Date().toISOString(),
 event:'R536_STEP5_USDT_SUCCESS',
 OWNER_KEYVAULT_READY:true,
 PRODUCTION_E2E_SUCCESS:false,
 broadcastEnabled:true,
 workflowId:wfId,
 contextId:ctxId,
 proofTxId:wf.json?.proofTxId||null,
 permissionTxId:wf.json?.permissionTxId||'ad794978776407abcb48a6aa9392990572e8457ba4b525a90c3c0f0ba8ee658e',
 usdt:{
  status:'SUCCESS',
  txID,
  recipient,
  amount,
  token:'41eca9bc828a3005b9a3b909f2cc5c2a54794de05f',
  network:'nile',
 },
 ownerBase58,
 note:'Policy USDT transfer COMPLETED under standing Active #3. Full E2E pack is #6; PRODUCTION_E2E_SUCCESS remains false until then.',
};
const written=write(`r536-step5-usdt-${Date.now()}.json`,pack);
write('R536_STEP5_USDT.json',{
 capturedAt:pack.capturedAt,
 event:pack.event,
 OWNER_KEYVAULT_READY:true,
 PRODUCTION_E2E_SUCCESS:false,
 usdtTxId:txID,
 evidence:path.basename(written),
});
try{await request('/api/owner-vault/password/unlock',{method:'DELETE',body:{unlockToken},token});}catch{}
console.log(JSON.stringify({written,usdtTxId:txID,PRODUCTION_E2E_SUCCESS:false},null,2));

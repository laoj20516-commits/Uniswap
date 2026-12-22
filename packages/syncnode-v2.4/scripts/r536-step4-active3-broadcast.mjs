/**
 * R5.36 #4 — enable path for Nile Active #3 (AccountPermissionUpdate) under R5.35.
 * Requires: V25_ALLOW_BROADCAST=true, live vault, paired phone DeviceApproval.
 * Never sets PRODUCTION_E2E_SUCCESS. Does not forge DeviceApproval.
 *
 *   node scripts/r536-step4-active3-broadcast.mjs [--wait-ms 900000]
 */
import fs from 'node:fs';
import https from 'node:https';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {authorizedBackupSource,keyCustodyReport,loadAuthorizedMigrationBackup} from '../../sync-node-tron/scripts/unified-workflow/owner-backup-source.mjs';
import {createWalletCliAdapter} from '../automation/r535/src/wallet-cli-adapter.mjs';
import {defaultAcl,ensurePrivateDir,pathSafetyProblems} from '../../sync-node-tron/scripts/local-wallet-keyfile.mjs';
import {writePrivateFileExclusive} from '../../sync-node-tron/scripts/local-wallet-setup-vault.mjs';
import {resolveWalletCliBin} from '../tools/resolve.mjs';
import {dataPaths} from '../data-home/resolve.mjs';

const pkg=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const repoRoot=path.resolve(pkg,'../..');
const {values}=parseArgs({strict:true,options:{'wait-ms':{type:'string',default:'900000'},'device-id':{type:'string'},'recipient':{type:'string'}}});
const waitMs=Math.max(60_000,Number(values['wait-ms']||900_000));
const evidenceDir=path.resolve(process.env.R536_EVIDENCE||path.join(process.env.USERPROFILE,'SyncNodeEvidence','R536'));
if(pathSafetyProblems(evidenceDir,{repoRoot}).length)throw Error('evidence-dir unsafe');
ensurePrivateDir(evidenceDir,{acl:defaultAcl(),repoRoot});

const cfg=JSON.parse(fs.readFileSync(process.env.V25_CONFIG||dataPaths().v25Config,'utf8').replace(/^\uFEFF/,''));
const workflowOrigin=cfg.origin;
const connectOrigin=process.env.R536_ORIGIN||'https://127.0.0.1:8785';
const ownerBase58='TCbZ6avoQM3isTbw1AbyU5598aze5aibwd';
const deviceId=values['device-id']||'2b6abb33dac049c4f87e4d2b9f616893e8d1c282d2bf22eb4008af2731d927af';
const recipient=values.recipient||'TR1AvmM1APDtN5TA4FegpbUp657QUVWVwi'; // independent signer S (Nile)
const ca=fs.readFileSync(path.join(pkg,'certs','cert.pem'));
const toolsBin=resolveWalletCliBin();

function request(route,{method='GET',body,token}={}){
 return new Promise((resolve,reject)=>{
  const u=new URL(route,connectOrigin);
  const payload=body===undefined?undefined:JSON.stringify(body);
  const req=https.request({
   hostname:u.hostname,port:u.port||443,path:u.pathname+u.search,method,ca,servername:'localhost',
   headers:{
    accept:'application/json',origin:workflowOrigin,
    ...(payload?{'content-type':'application/json','content-length':Buffer.byteLength(payload)}:{}),
    ...(token?{authorization:'Bearer '+token}:{}),
   },
  },res=>{
   let text='';res.on('data',b=>text+=b);res.on('end',()=>{
    let json=null;try{json=JSON.parse(text.replace(/^\uFEFF/,''));}catch{json={raw:text.slice(0,300)};}
    resolve({status:res.statusCode,json});
   });
  });
  req.on('error',reject);if(payload)req.write(payload);req.end();
 });
}

function writeEvidence(fileName,pack){
 return writePrivateFileExclusive({dir:evidenceDir,fileName,text:JSON.stringify(pack,null,2)+'\n',acl:defaultAcl(),repoRoot}).file;
}

const status0=await request('/api/status');
if(status0.status!==200)throw Error('V2.5 status failed');
if(status0.json.broadcastEnabled!==true){
 const pack={capturedAt:new Date().toISOString(),event:'R536_STEP4_BLOCKED',reason:'BROADCAST_DISABLED',note:'Restart V2.5 with V25_ALLOW_BROADCAST=true (and V25_WALLET_CLI=true)',PRODUCTION_E2E_SUCCESS:false};
 writeEvidence(`r536-step4-blocked-${Date.now()}.json`,pack);
 console.log(JSON.stringify({blocked:true,...pack},null,2));
 process.exit(2);
}

const v=cfg.ownerKeyVault||{};
const source=authorizedBackupSource({file:v.authorizedBackupFile,passwordFile:v.authorizedBackupPasswordFile});
const report=keyCustodyReport(source,{acl:defaultAcl(),repoRoot});
if(report.problem)throw Error('custody: '+report.problem);
let material=loadAuthorizedMigrationBackup(source,{acl:defaultAcl(),repoRoot,sha256:report.sha256});
let unlock;
try{unlock=await request('/api/owner-vault/password/unlock',{method:'POST',body:{password:material.password}});}
finally{material.password='';material.keystore='';material=null;}
if(unlock.status!==200||!unlock.json?.token||!unlock.json?.unlockToken){
 writeEvidence(`r536-step4-unlock-failed-${Date.now()}.json`,{event:'UNLOCK_FAILED',httpStatus:unlock.status,error:unlock.json?.error,PRODUCTION_E2E_SUCCESS:false});
 process.exit(1);
}
const sessionToken=unlock.json.token;
const unlockToken=unlock.json.unlockToken;
const signerBase58=status0.json.signerDisplayAddress||status0.json.signerAddress;

async function prepareFresh(){
 const body={
  walletAddress:ownerBase58,
  signerAddress:signerBase58,
  policy:{
   token:'41eca9bc828a3005b9a3b909f2cc5c2a54794de05f',
   recipients:[recipient],
   maxPerTransaction:'1000000',
   maxTotal:'3000000',
   maxExecutions:3,
   maxFeeLimitSun:100000000,
   expiresAt:Date.now()+3_600_000,
  },
  proof:{recipient,amount:'1',feeLimitSun:100000000,requestId:randomUUID()},
 };
 let prepared=await request('/api/workflows',{method:'POST',token:sessionToken,body});
 if(prepared.status===200)return prepared.json;
 const detail=String(prepared.json?.detail||prepared.json?.error||'');
 if(!/active_owner|UNIQUE/i.test(detail)){
  writeEvidence(`r536-step4-prepare-failed-${Date.now()}.json`,{event:'PREPARE_FAILED',httpStatus:prepared.status,error:prepared.json,PRODUCTION_E2E_SUCCESS:false});
  process.exit(1);
 }
 // Retire any active Owner workflow slot then retry once.
 const known=process.env.R536_ACTIVE_WORKFLOW_ID||'';
 if(known){
  await request('/api/workflows/'+encodeURIComponent(known)+'/retire',{method:'POST',token:sessionToken,body:{}});
 }else{
  // Discover via local ledger (read-only) — ids only, no secrets.
  const Database=(await import('better-sqlite3')).default;
  const db=new Database(path.join(dataPaths().v25Ledger,'workflow-v25.sqlite'),{readonly:true,fileMustExist:true});
  const row=db.prepare('SELECT id FROM wf25_workflows WHERE active_owner IS NOT NULL LIMIT 1').get();
  db.close();
  if(!row?.id){
   writeEvidence(`r536-step4-prepare-failed-${Date.now()}.json`,{event:'PREPARE_FAILED',httpStatus:prepared.status,error:prepared.json,PRODUCTION_E2E_SUCCESS:false});
   process.exit(1);
  }
  const retired=await request('/api/workflows/'+encodeURIComponent(row.id)+'/retire',{method:'POST',token:sessionToken,body:{}});
  if(retired.status!==200){
   writeEvidence(`r536-step4-retire-failed-${Date.now()}.json`,{event:'RETIRE_FAILED',httpStatus:retired.status,error:retired.json,id:row.id,PRODUCTION_E2E_SUCCESS:false});
   process.exit(1);
  }
 }
 prepared=await request('/api/workflows',{method:'POST',token:sessionToken,body});
 if(prepared.status!==200){
  writeEvidence(`r536-step4-prepare-failed-${Date.now()}.json`,{event:'PREPARE_FAILED_RETRY',httpStatus:prepared.status,error:prepared.json,PRODUCTION_E2E_SUCCESS:false});
  process.exit(1);
 }
 return prepared.json;
}
const workflow=await prepareFresh();
const opts=await request('/api/workflows/'+encodeURIComponent(workflow.id)+'/unified/options',{method:'POST',token:sessionToken,body:{deviceId}});
if(opts.status!==200){
 writeEvidence(`r536-step4-options-failed-${Date.now()}.json`,{event:'UNIFIED_OPTIONS_FAILED',httpStatus:opts.status,error:opts.json,workflowId:workflow.id,PRODUCTION_E2E_SUCCESS:false});
 process.exit(1);
}
const deviceRequestId=opts.json.deviceRequestId;
const contextId=opts.json.context?.id||workflow.id;
const planHash=opts.json.context?.planHash||workflow.planHash;

writeEvidence(`r536-step4-awaiting-phone-${Date.now()}.json`,{
 capturedAt:new Date().toISOString(),
 event:'R536_STEP4_AWAITING_PHONE',
 OWNER_KEYVAULT_READY:true,
 PRODUCTION_E2E_SUCCESS:false,
 broadcastEnabled:true,
 workflowId:workflow.id,
 contextId,
 planHash,
 deviceId,
 deviceRequestId,
 ownerBase58,
 signerBase58,
 action:workflow.plan?.prepared?.action||null,
 permissionId:workflow.plan?.prepared?.permissionId||null,
 note:'Phone must poll+approve DeviceApproval on Safari PWA. Windows will authorize+broadcast after approval.',
});

console.log(JSON.stringify({
 phase:'AWAITING_PHONE',
 workflowId:workflow.id,
 deviceRequestId,
 deviceId:deviceId.slice(0,16)+'…',
 waitMs,
 hint:'Open Safari PWA → 立即拉取待批准计划 → 批准确切设备计划',
},null,2));

const deadline=Date.now()+waitMs;
let approved=false,deviceRow=null;
while(Date.now()<deadline){
 deviceRow=await request('/api/unified/'+encodeURIComponent(contextId)+'/device/'+encodeURIComponent(deviceRequestId),{token:sessionToken});
 if(deviceRow.status===200&&deviceRow.json?.approved===true){approved=true;break;}
 await new Promise(r=>setTimeout(r,4000));
}
if(!approved){
 writeEvidence(`r536-step4-phone-timeout-${Date.now()}.json`,{
  event:'R536_STEP4_PHONE_TIMEOUT',PRODUCTION_E2E_SUCCESS:false,workflowId:workflow.id,deviceRequestId,last:deviceRow?.json||null,
 });
 console.log(JSON.stringify({phase:'PHONE_TIMEOUT',workflowId:workflow.id,deviceRequestId},null,2));
 process.exit(3);
}

const auth=await request('/api/unified/'+encodeURIComponent(contextId)+'/authorize',{method:'POST',token:sessionToken,body:{
 unlockToken,deviceRequestId,planHash,approvedActions:['SESSION_LOGIN','OWNER_APPROVAL','OWNER_TRANSACTION'],
}});
if(auth.status!==200){
 writeEvidence(`r536-step4-authorize-failed-${Date.now()}.json`,{event:'AUTHORIZE_FAILED',httpStatus:auth.status,error:auth.json,PRODUCTION_E2E_SUCCESS:false});
 process.exit(1);
}

const txId=auth.json?.signatureEvidence?.transactionId||auth.json?.context?.signatureEvidence?.transactionId;
const broadcast=await request('/api/unified/'+encodeURIComponent(contextId)+'/broadcast',{method:'POST',token:sessionToken,body:{
 planHash,transactionId:txId,approveBroadcast:true,
}});
if(broadcast.status!==200){
 writeEvidence(`r536-step4-broadcast-failed-${Date.now()}.json`,{event:'BROADCAST_FAILED',httpStatus:broadcast.status,error:broadcast.json,PRODUCTION_E2E_SUCCESS:false});
 process.exit(1);
}

// Best-effort lock
try{await request('/api/owner-vault/password/unlock',{method:'DELETE',body:{unlockToken},token:sessionToken});}catch{}

let cliAssert=null,permissionShow=null;
try{
 const cli=createWalletCliAdapter({bin:toolsBin,network:'nile'});
 permissionShow=await cli.permissionShow(ownerBase58);
 cliAssert=cli.assertActiveIncludesSigner(permissionShow,{permissionId:3,signerAddress:signerBase58});
}catch(e){cliAssert={ok:false,code:e.code,message:String(e.message||e).slice(0,240)};}

const pack={
 capturedAt:new Date().toISOString(),
 event:'R536_STEP4_ACTIVE3_BROADCAST',
 OWNER_KEYVAULT_READY:true,
 PRODUCTION_E2E_SUCCESS:false,
 broadcastEnabled:true,
 ownerBase58,
 signerBase58,
 workflowId:workflow.id,
 contextId,
 planHash,
 deviceRequestId,
 authorizeStatus:auth.json?.status||auth.json?.context?.status||null,
 broadcastHttp:broadcast.status,
 workflowState:broadcast.json?.workflow?.state||broadcast.json?.context?.status||null,
 permissionTxId:broadcast.json?.workflow?.permissionTxId||broadcast.json?.workflow?.signerActivation?.permissionTxId||null,
 proofTxId:broadcast.json?.workflow?.proofTxId||null,
 walletCli:{assertActive3Signer:cliAssert,activeIds:(permissionShow?.data?.actives||[]).map(a=>a.id)},
 note:'Active #3 permission update broadcast attempted under R5.35. USDT E2E (#5) not claimed.',
};
const written=writeEvidence(`r536-step4-active3-${Date.now()}.json`,pack);
writeEvidence('R536_STEP4_ACTIVE3.json',{
 capturedAt:pack.capturedAt,
 event:pack.event,
 OWNER_KEYVAULT_READY:true,
 PRODUCTION_E2E_SUCCESS:false,
 signerInActive3:cliAssert?.ok===true,
 permissionTxId:pack.permissionTxId,
 evidence:path.basename(written),
});
console.log(JSON.stringify({
 phase:'DONE',
 written,
 signerInActive3:cliAssert?.ok===true,
 permissionTxId:pack.permissionTxId,
 PRODUCTION_E2E_SUCCESS:false,
},null,2));

/**
 * Snapshot R5.36 #2 V3 handoff evidence from a running V2.5 HTTPS origin.
 * Writes desensitized JSON outside the repo. Never claims PRODUCTION_E2E_SUCCESS.
 *
 *   node scripts/r536-v3-handoff-evidence.mjs --origin https://127.0.0.1:8785 --evidence-dir <abs dir outside repo>
 */
import fs from 'node:fs';
import https from 'node:https';
import path from 'node:path';
import {parseArgs} from 'node:util';
import {fileURLToPath} from 'node:url';
import {pathSafetyProblems,defaultAcl,ensurePrivateDir} from '../../sync-node-tron/scripts/local-wallet-keyfile.mjs';
import {writePrivateFileExclusive} from '../../sync-node-tron/scripts/local-wallet-setup-vault.mjs';

const pkg=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const repoRoot=path.resolve(pkg,'../..');
const {values}=parseArgs({strict:true,options:{origin:{type:'string'},'evidence-dir':{type:'string'},'ca-file':{type:'string'},'tls-servername':{type:'string'}}});
if(!values.origin||!values['evidence-dir'])throw Error('Require --origin and --evidence-dir');
const origin=new URL(values.origin);
if(origin.protocol!=='https:')throw Error('origin must be https');
const evidenceDir=path.resolve(values['evidence-dir']);
if(!path.isAbsolute(evidenceDir)||pathSafetyProblems(evidenceDir,{repoRoot}).length)throw Error('evidence-dir must be absolute and outside the repository');
ensurePrivateDir(evidenceDir,{acl:defaultAcl(),repoRoot});

const ca=fs.readFileSync(values['ca-file']||path.join(pkg,'certs/cert.pem'));
// Local certs/cert.pem is typically issued for localhost / 127.0.0.1 (Funnel may terminate TLS separately).
const loopback=['127.0.0.1','localhost'].includes(origin.hostname);
const servername=values['tls-servername']||(loopback?'localhost':origin.hostname);
const get=route=>new Promise((resolve,reject)=>{
 const u=new URL(route,origin);
 const req=https.request({hostname:u.hostname,port:u.port||443,path:u.pathname+u.search,method:'GET',ca,servername,headers:{accept:'application/json'}},res=>{
  let text='';res.on('data',b=>text+=b);res.on('end',()=>{
   let json=null;try{json=JSON.parse(text);}catch{}
   if(res.statusCode===200&&json)resolve(json);else reject(Error(`HTTP ${res.statusCode} ${json?.error||text.slice(0,120)}`));
  });
 });
 req.on('error',reject);req.end();
});

const handoff=await get('/api/r536/v3-handoff');
const status=await get('/api/r536/status');
const pack={
 capturedAt:new Date().toISOString(),
 origin:origin.origin,
 r536Status:{
  phase:status.phase,
  step1LiveDeps:status.step1LiveDeps,
  step2V3Handoff:status.step2V3Handoff,
  productionReady:status.productionReady,
  PRODUCTION_E2E_SUCCESS:status.PRODUCTION_E2E_SUCCESS,
  liveDeps:status.liveDeps,
  ownerVaultConfigured:status.ownerVaultConfigured,
  ownerVaultAuthMode:status.ownerVaultAuthMode,
 },
 v3Handoff:handoff,
 verdict:{
  OWNER_KEYVAULT_READY:handoff.OWNER_KEYVAULT_READY===true,
  PRODUCTION_E2E_SUCCESS:false,
  nileE2E:false,
  note:handoff.OWNER_KEYVAULT_READY
   ?'KeyVault READY evidence captured — continue R5.36 #3+ only after independent log review'
   :'Handoff incomplete — finish Deposit + InitializeOnly on live services',
 },
};

const fileName=`r536-v3-handoff-${Date.now()}.json`;
const written=writePrivateFileExclusive({dir:evidenceDir,fileName,text:JSON.stringify(pack,null,2)+'\n',acl:defaultAcl(),repoRoot}).file;
console.log(JSON.stringify({written,OWNER_KEYVAULT_READY:pack.verdict.OWNER_KEYVAULT_READY,PRODUCTION_E2E_SUCCESS:false},null,2));

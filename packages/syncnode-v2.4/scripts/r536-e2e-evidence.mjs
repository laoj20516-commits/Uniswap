/**
 * R5.36 #6 — assemble desensitized full E2E evidence from SyncNodeEvidence/R536 markers + live checks.
 *
 *   node scripts/r536-e2e-evidence.mjs --evidence-dir <abs dir outside repo>
 */
import fs from 'node:fs';
import https from 'node:https';
import path from 'node:path';
import {parseArgs} from 'node:util';
import {fileURLToPath} from 'node:url';
import {createWalletCliAdapter} from '../automation/r535/src/wallet-cli-adapter.mjs';
import {buildProductionE2eEvidence,isValidProductionE2eMarker} from '../automation/r535/src/e2e-evidence.mjs';
import {defaultAcl,ensurePrivateDir,pathSafetyProblems} from '../../sync-node-tron/scripts/local-wallet-keyfile.mjs';
import {writePrivateFileExclusive} from '../../sync-node-tron/scripts/local-wallet-setup-vault.mjs';
import {resolveWalletCliBin} from '../tools/resolve.mjs';

const pkg=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const repoRoot=path.resolve(pkg,'../..');
const {values}=parseArgs({strict:true,options:{
 'evidence-dir':{type:'string'},
 origin:{type:'string'},
 'check-only':{type:'boolean',default:false},
}});
const evidenceDir=path.resolve(values['evidence-dir']||path.join(process.env.USERPROFILE,'SyncNodeEvidence','R536'));
if(!path.isAbsolute(evidenceDir)||pathSafetyProblems(evidenceDir,{repoRoot}).length)throw Error('evidence-dir must be absolute and outside the repository');
ensurePrivateDir(evidenceDir,{acl:defaultAcl(),repoRoot});
const checkOnly=values['check-only']===true;

const readJson=name=>{
 const p=path.join(evidenceDir,name);
 if(!fs.existsSync(p))return null;
 return JSON.parse(fs.readFileSync(p,'utf8').replace(/^\uFEFF/,''));
};

const origin=values.origin||'https://127.0.0.1:8785';
const ca=fs.readFileSync(path.join(pkg,'certs','cert.pem'));
const get=route=>new Promise((resolve,reject)=>{
 const u=new URL(route,origin);
 const req=https.request({hostname:u.hostname,port:u.port||443,path:u.pathname,method:'GET',ca,servername:'localhost',headers:{accept:'application/json'}},res=>{
  let t='';res.on('data',b=>t+=b);res.on('end',()=>{try{resolve(JSON.parse(t.replace(/^\uFEFF/,'')));}catch(e){reject(e);}});
 });
 req.on('error',reject);req.end();
});

const status=await get('/api/r536/status');
const handoff=await get('/api/r536/v3-handoff');

const toolsBin=resolveWalletCliBin();
const owner=readJson('OWNER_KEYVAULT_READY.json')?.ownerBase58||'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd';
const signer=readJson('R536_STEP4_ACTIVE3_VERIFIED.json')?.signerBase58||'TR1AvmM1APDtN5TA4FegpbUp657QUVWVwi';
let chain={signerInActive3:false,activeIds:[],permissionShowOk:false};
try{
 const cli=createWalletCliAdapter({bin:toolsBin,network:'nile'});
 const show=await cli.permissionShow(owner);
 const assert=cli.assertActiveIncludesSigner(show,{permissionId:3,signerAddress:signer});
 chain={signerInActive3:assert.ok===true,activeIds:(show.data?.actives||[]).map(a=>a.id),permissionShowOk:true};
}catch(e){
 chain={signerInActive3:false,activeIds:[],permissionShowOk:false,error:e.code||String(e.message||e).slice(0,160)};
}

const pack=buildProductionE2eEvidence({
 ready:readJson('OWNER_KEYVAULT_READY.json'),
 step3:readJson('R536_STEP3_WALLET_CLI.json'),
 step4:readJson('R536_STEP4_ACTIVE3_VERIFIED.json'),
 step5:readJson('R536_STEP5_USDT.json')||readJson('r536-step5-usdt-1794786261182.json'),
 live:{
  OWNER_KEYVAULT_READY:handoff.OWNER_KEYVAULT_READY===true,
  authMode:handoff.authMode||status.ownerVaultAuthMode,
  broadcastEnabled:status.liveDeps?.broadcastEnabled===true,
  walletCli:status.liveDeps?.walletCli===true,
 },
 chain,
});

if(checkOnly){
 const valid=pack.PRODUCTION_E2E_SUCCESS===true&&isValidProductionE2eMarker(pack);
 console.log(JSON.stringify({
  checkOnly:true,
  PRODUCTION_E2E_SUCCESS:pack.PRODUCTION_E2E_SUCCESS===true,
  valid,
  gates:pack.gates,
  chain:pack.chain,
  note:pack.note,
 },null,2));
 process.exit(valid?0:1);
}

if(!pack.PRODUCTION_E2E_SUCCESS||!isValidProductionE2eMarker(pack)){
 const fail=path.join(evidenceDir,`r536-e2e-incomplete-${Date.now()}.json`);
 fs.writeFileSync(fail,JSON.stringify(pack,null,2)+'\n');
 console.log(JSON.stringify({written:fail,PRODUCTION_E2E_SUCCESS:false,gates:pack.gates,chain},null,2));
 process.exit(1);
}

const stamped=writePrivateFileExclusive({
 dir:evidenceDir,
 fileName:`r536-complete-e2e-${Date.now()}.json`,
 text:JSON.stringify(pack,null,2)+'\n',
 acl:defaultAcl(),
 repoRoot,
}).file;

// Marker consumed by /api/r536/status (overwrite only via delete+exclusive new write of fixed name).
const markerPath=path.join(evidenceDir,'PRODUCTION_E2E_SUCCESS.json');
if(fs.existsSync(markerPath))fs.unlinkSync(markerPath);
const marker=writePrivateFileExclusive({
 dir:evidenceDir,
 fileName:'PRODUCTION_E2E_SUCCESS.json',
 text:JSON.stringify({
  ...pack,
  evidence:path.basename(stamped),
  humanRelease:'R5.36 #6 explicit approval',
 },null,2)+'\n',
 acl:defaultAcl(),
 repoRoot,
}).file;

console.log(JSON.stringify({
 written:stamped,
 marker,
 PRODUCTION_E2E_SUCCESS:true,
 OWNER_KEYVAULT_READY:true,
 chain:pack.chain,
},null,2));

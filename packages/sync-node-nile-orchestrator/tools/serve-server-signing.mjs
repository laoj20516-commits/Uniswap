import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TronWeb } from 'tronweb';
import { KMSClient } from '@aws-sdk/client-kms';
import { environmentSigningBackend, ServerAccountSigner } from '../src/server-account-signer.mjs';
import { kmsSigningBackend } from '../src/kms-signing-backend.mjs';
import { ServerSigningWorkflow } from '../src/server-signing-workflow.mjs';
import { createSigningHttpServer } from '../src/server-signing-http.mjs';
import { NileTrialNode } from '../src/nile-transfer-trial.mjs';
import { MemoryNile } from '../src/simulation.mjs';
import { SimulationRelay, NileRelay } from '../src/simulation-relay.mjs';

const demo=process.argv.includes('--demo'),realBroadcast=process.argv.includes('--enable-nile-broadcast'),autoSubmit=process.argv.includes('--auto-submit');
if(demo&&realBroadcast)throw Error('Demo cannot enable real broadcast');
if(autoSubmit&&!demo&&!realBroadcast)throw Error('--auto-submit requires --enable-nile-broadcast or --demo');
const kmsIndex=process.argv.indexOf('--kms-key-id'),kmsKeyId=kmsIndex<0?null:process.argv[kmsIndex+1];
if(kmsIndex>=0&&(!kmsKeyId||kmsKeyId.startsWith('--')))throw Error('--kms-key-id requires a KMS key ID, ARN or alias');
if(demo&&kmsKeyId)throw Error('Demo uses the public test key; do not combine with --kms-key-id');
// Unattended real broadcast must not rely on key material held in process memory.
if(autoSubmit&&realBroadcast&&!kmsKeyId)throw Error('--auto-submit with --enable-nile-broadcast requires a non-exportable key: pass --kms-key-id');
let policy,node,backend;
if(demo){
 // Public disposable test vector, not a newly generated account. Never fund this address.
 const publicKey='1'.padStart(64,'0'),account=TronWeb.address.toHex(TronWeb.address.fromPrivateKey(publicKey)).toLowerCase();
 const owner={threshold:1,keys:[{address:account,weight:1}]};
 policy={network:'nile',account,recipients:['41'+'2'.repeat(40)],maxTrxSun:1000000,maxUsdtUnits:1000000,maxFeeSun:20000000,reservedFeeSun:1000000,maxSignatures:100,expiresAt:1893456000000,
  permissionTarget:{owner,actives:[{type:2,id:2,threshold:1,keys:[{address:account,weight:1}],operations:'02'+'00'.repeat(31)}]}};
 node=new MemoryNile({address:account,balance:1000000000,owner_permission:{threshold:1,keys:[{address:account,weight:1}]},active_permission:[{id:2,threshold:1,keys:[{address:account,weight:1}],operations:'03'+'00'.repeat(31)}]});
 backend=environmentSigningBackend({account,env:{DEMO_KEY:publicKey},variable:'DEMO_KEY'});
}else{
 const index=process.argv.indexOf('--policy');
 if(index<0||!process.argv[index+1])throw Error('Provide --policy <local policy.json> plus --kms-key-id (or inject SYNCNODE_NILE_SIGNER_KEY), or use --demo');
 const policyFile=path.resolve(process.argv[index+1]);
 if(!fs.existsSync(policyFile))throw Error(`Policy file not found: ${policyFile}. Create it with: node tools/kms-account.mjs --kms-key-id <key> --write ${process.argv[index+1]} --recipient <Nile address>`);
 policy=JSON.parse(fs.readFileSync(policyFile,'utf8'));
 // KMS region and credentials come from the standard AWS environment/profile chain, never from the policy file.
 backend=kmsKeyId?await kmsSigningBackend({account:policy.account,keyId:kmsKeyId,client:new KMSClient({})}):environmentSigningBackend({account:policy.account});
 node=new NileTrialNode();

}
const directory=fileURLToPath(new URL(demo?'../cache/server-signing-demo/':'../cache/server-signing-live/',import.meta.url));
let signer,relay,workflow;
const cleanup=()=>{try{workflow?.close();}finally{try{relay?.close();}finally{signer?.close();}}};
try{
 signer=new ServerAccountSigner({directory:path.join(directory,'signer'),node,backend,policy});
 relay=demo?new SimulationRelay({directory:path.join(directory,'relay'),node}):realBroadcast?new NileRelay({directory:path.join(directory,'relay'),node,enableRealBroadcast:true,allowedAccount:policy.account}):{mode:'nile-sign-only',status:()=>null,enqueue:()=>{throw Error('REAL_BROADCAST_DISABLED');},dispatch:()=>{throw Error('REAL_BROADCAST_DISABLED');},reconcile:()=>{throw Error('REAL_BROADCAST_DISABLED');},close:()=>{}};
 workflow=new ServerSigningWorkflow({directory:path.join(directory,'workflow'),node,signer,relay,policy,autoSubmit});
 const server=createSigningHttpServer({workflow,port:8768});
 server.on('error',error=>{cleanup();console.error(error.message);process.exitCode=1;});
 server.listen(8768,'127.0.0.1',()=>{
  if(autoSubmit)workflow.start();
  console.log(JSON.stringify({url:'http://127.0.0.1:8768/',mode:relay.mode,account:policy.account,keyCustody:backend.custody??(demo?'public-demo-key':'environment'),realBroadcastEnabled:!demo&&realBroadcast,autoSubmit,note:demo?'Public disposable demo account. Do not fund it. Simulation only.':autoSubmit?'Automatic submission: signed transactions are relayed without page confirmation.':'Per-transaction page confirmation required before relay submission.'},null,2));
 });
 // Keep-alive browser connections would otherwise hold server.close() open; journals release locks only via cleanup().
 let closing=false;
 const close=()=>{
  if(closing)return;closing=true;server.close();server.closeAllConnections();
  const attempt=left=>{try{cleanup();process.exit(0);}catch(error){if(left>0)setTimeout(()=>attempt(left-1),200);else{console.error(String(error));process.exit(1);}}};
  attempt(25);
 };
 process.on('SIGINT',close);process.on('SIGTERM',close);
}catch(error){cleanup();throw error;}


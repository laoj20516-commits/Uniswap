import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { CustodyVault } from '../src/custody-vault.mjs';
import { ServerAccountSigner } from '../src/server-account-signer.mjs';
import { ServerSigningWorkflow } from '../src/server-signing-workflow.mjs';
import { createSigningHttpServer } from '../src/server-signing-http.mjs';
import { NileTrialNode } from '../src/nile-transfer-trial.mjs';
import { MemoryNile } from '../src/simulation.mjs';
import { SimulationRelay, NileRelay } from '../src/simulation-relay.mjs';

const demo=process.argv.includes('--demo'),enabled=process.argv.includes('--enable-nile-broadcast');
if(demo&&enabled)throw Error('Demo cannot enable real broadcast');
const arg=name=>{const i=process.argv.indexOf(name);if(i<0||!process.argv[i+1])throw Error(`Missing ${name}`);return process.argv[i+1];};
let vault,signer,relay,workflow,temp;
const cleanup=()=>{try{workflow?.close();}finally{try{relay?.close();}finally{try{signer?.close();}finally{vault?.close();}}}};
try {
 let wallet,policy,node,accessToken;
 if(demo){
  temp=fs.mkdtempSync(path.join(os.tmpdir(),'syncnode-custody-demo-'));
  vault=new CustodyVault({directory:path.join(temp,'vault'),masterKey:randomBytes(32).toString('hex')});wallet=vault.createWallet({userId:'demo-user'});
  const account=wallet.account;
  policy={network:'nile',account,recipients:['41'+'2'.repeat(40)],maxTrxSun:1000000,maxUsdtUnits:1000000,maxFeeSun:20000000,reservedFeeSun:1000000,maxSignatures:20,expiresAt:Date.now()+3600000};
  node=new MemoryNile({address:account,balance:1000000000,owner_permission:{threshold:1,keys:[{address:account,weight:1}]},active_permission:[{id:2,threshold:1,keys:[{address:account,weight:1}],operations:'03'+'00'.repeat(31)}]});accessToken=null;
 }else{
  accessToken=process.env.SYNCNODE_CUSTODY_ACCESS_TOKEN;
  if(typeof accessToken!=='string'||!/^[a-fA-F0-9]{64}$/.test(accessToken))throw Error('Inject a 32-byte SYNCNODE_CUSTODY_ACCESS_TOKEN');
  vault=new CustodyVault({directory:fileURLToPath(new URL('../cache/custody/vault/',import.meta.url))});
  wallet=vault.describe({walletId:arg('--wallet'),userId:arg('--user')});
  policy=JSON.parse(fs.readFileSync(path.resolve(arg('--policy')),'utf8'));
  if(policy.account!==wallet.account&&policy.account!==wallet.base58)throw Error('Policy must match the selected custodial wallet');
  node=new NileTrialNode();
 }
 const directory=demo?path.join(temp,'state'):fileURLToPath(new URL(`../cache/custody/wallets/${wallet.id}/`,import.meta.url));
 signer=new ServerAccountSigner({directory:path.join(directory,'signer'),node,backend:vault.signingBackend({walletId:wallet.id,userId:wallet.userId}),policy});
 relay=demo?new SimulationRelay({directory:path.join(directory,'relay'),node}):enabled?new NileRelay({directory:path.join(directory,'relay'),node,allowedAccount:wallet.account,enableRealBroadcast:true}):{mode:'nile-sign-only',status:()=>null,enqueue:()=>{throw Error('REAL_BROADCAST_DISABLED');},dispatch:()=>{throw Error('REAL_BROADCAST_DISABLED');},reconcile:()=>{throw Error('REAL_BROADCAST_DISABLED');},close:()=>{}};
 workflow=new ServerSigningWorkflow({directory:path.join(directory,'workflow'),node,signer,relay,policy});
 const server=createSigningHttpServer({workflow,port:8769,accessToken});
 server.on('error',error=>{cleanup();console.error(error.message);process.exitCode=1;});
 server.listen(8769,'127.0.0.1',()=>console.log(JSON.stringify({url:'http://127.0.0.1:8769/',walletId:wallet.id,userId:wallet.userId,account:wallet.base58,mode:relay.mode,encryptedVault:true,loginRequired:!demo,realBroadcastEnabled:!demo&&enabled,note:demo?'Temporary demo wallet; do not fund. No real network or transactions.':'Local single-user custodial service; per-transaction submission confirmation required.'},null,2)));
 // Keep-alive browser connections would otherwise hold server.close() open; journals release locks only via cleanup().
 let closing=false;
 const close=()=>{
  if(closing)return;closing=true;server.close();server.closeAllConnections();
  const attempt=left=>{try{cleanup();process.exit(0);}catch(error){if(left>0)setTimeout(()=>attempt(left-1),200);else{console.error(String(error));process.exit(1);}}};
  attempt(25);
 };
 process.on('SIGINT',close);process.on('SIGTERM',close);
}catch(error){cleanup();throw error;}

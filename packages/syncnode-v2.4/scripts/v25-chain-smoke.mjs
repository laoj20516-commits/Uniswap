// Read-only V2.5 call-chain check against a running `npm.cmd run workflow:v25` (broadcast must be disabled).
import https from 'node:https';import fs from 'node:fs';import path from 'node:path';import {randomBytes,randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {createUnifiedWorkflow,createTronAdapters,getOrCreateIndependentSigner,createFileSigner,openWorkflowStore,NILE_USDT} from '../../sync-node-tron/scripts/unified-workflow/index.mjs';
import {Trx,TronWeb,ethers} from '../../sync-node-tron/scripts/unified-workflow/tron-adapters.mjs';
import {digest} from '../../sync-node-tron/scripts/unified-workflow/policy.mjs';
import {BUSINESS_OPERATIONS} from '../../sync-node-tron/scripts/native-permission-core.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const PUBLIC_NILE_ACCOUNT='TUEZSdKsoDHQMeZwihtdoBiN46zxhGWYdH';

if(!process.env.V25_CONFIG)throw Error('Set V25_CONFIG to the same public configuration used by workflow:v25');
const config=JSON.parse(fs.readFileSync(process.env.V25_CONFIG,'utf8').replace(/^\uFEFF/,''));
const origin=new URL(config.origin);const ca=fs.readFileSync(config.tlsCert||path.join(root,'certs/cert.pem'));
const probeOwner=process.argv[2]||PUBLIC_NILE_ACCOUNT;
const steps=[];const pass=(name,detail)=>{steps.push({name,status:'passed',...detail});console.log('PASS',name);};
const fail=(name,message)=>{steps.push({name,status:'failed',message});console.error('FAIL',name,message);process.exitCode=1;};
async function step(name,fn){try{pass(name,await fn());}catch(error){fail(name,error.message);}}
function request(route,{method='GET',body,headers={}}={}){
 return new Promise((resolve,reject)=>{
  const req=https.request({hostname:origin.hostname,port:origin.port||443,path:route,method,ca,headers:{...(body?{'content-type':'application/json'}:{}),...headers}},res=>{
   const chunks=[];res.on('data',c=>chunks.push(c));res.on('end',()=>{const text=Buffer.concat(chunks).toString('utf8');let json=null;try{json=JSON.parse(text);}catch{json=null;}resolve({status:res.statusCode,type:res.headers['content-type']||'',text,json});});
  });
  req.on('error',reject);if(body)req.write(JSON.stringify(body));req.end();
 });
}
const expect=(ok,message)=>{if(!ok)throw Error(message);};
const signerKeyFile=config.signerDir?path.join(config.signerDir,'syncnode-v25-signer.key'):config.signerKeyFile;
expect(fs.existsSync(signerKeyFile),'Independent signer key file missing; start workflow:v25 first');
const signer=config.signerDir?getOrCreateIndependentSigner(config.signerDir):createFileSigner({address:config.signerAddress,keyFile:config.signerKeyFile});
let status=null;

await step('https-status',async()=>{
 const r=await request('/api/status');expect(r.status===200,'status HTTP '+r.status);status=r.json;
 expect(status.version==='2.5'&&status.network==='nile'&&status.chainId===3448148188,'unexpected network');
 expect(status.evidenceMode==='NILE_RPC','server is not using the real TRON adapters');
 expect(status.broadcastEnabled===false,'broadcast must be disabled for this check');
 expect(status.signerReady===true,'signer not ready');
 return {evidenceMode:status.evidenceMode,broadcastEnabled:status.broadcastEnabled};
});
await step('server-uses-configured-local-signer',async()=>{
 expect(status?.signerAddress===signer.address,'server signer differs from configured key file');
 return {signerAddress:TronWeb.address.fromHex(signer.address)};
});
await step('local-signer-signature-recovers',async()=>{
 const sample=randomBytes(32).toString('hex');const signature=await signer.signDigest(sample);
 const recovered='41'+ethers.recoverAddress('0x'+sample,'0x'+signature).slice(2).toLowerCase();
 expect(recovered===signer.address,'recovered signer mismatch');return {sampleDigest:'random, local only'};
});
await step('workflow-page-assets',async()=>{
 const page=await request('/workflow/');expect(page.status===200&&page.type.includes('text/html'),'page HTTP '+page.status);
 expect(page.text.includes('id="execute"')&&page.text.includes('确认授权并执行'),'one-click button missing');
 for(const asset of ['app.mjs','tronlink.mjs','style.css']){const r=await request('/workflow/'+asset);expect(r.status===200,asset+' HTTP '+r.status);expect(asset.endsWith('.css')?r.type.includes('text/css'):r.type.includes('javascript'),asset+' content-type '+r.type);}
 return {assets:['index.html','app.mjs','tronlink.mjs','style.css']};
});
await step('mutations-require-exact-origin',async()=>{
 const r=await request('/api/session/challenge',{method:'POST',body:{owner:probeOwner}});expect(r.status===403,'missing Origin accepted: HTTP '+r.status);return {httpStatus:r.status};
});
await step('workflow-api-requires-wallet-session',async()=>{
 const r=await request('/api/workflows',{method:'POST',body:{},headers:{origin:config.origin}});expect(r.status===401,'unauthenticated workflow accepted: HTTP '+r.status);
 const account=await request('/api/account');expect(account.status===401,'unauthenticated account read accepted: HTTP '+account.status);
 return {workflowHttpStatus:r.status,accountHttpStatus:account.status};
});
await step('session-login-reaches-nile-account-read',async()=>{
 const fresh=ethers.Wallet.createRandom();const owner=TronWeb.address.fromPrivateKey(fresh.privateKey.slice(2));
 const c=await request('/api/session/challenge',{method:'POST',body:{owner},headers:{origin:config.origin}});
 expect(c.status===200&&c.json.message.includes(config.origin)&&c.json.message.includes('Nile (3448148188)'),'challenge HTTP '+c.status);
 const signature=await Trx.signMessageV2(c.json.message,fresh.privateKey.slice(2));
 const s=await request('/api/session',{method:'POST',body:{id:c.json.id,signatures:[signature]},headers:{origin:config.origin}});
 expect(s.status===400&&/account not found on chain/.test(s.json?.detail||''),'expected Nile to report the fresh account as unactivated, got HTTP '+s.status+' '+(s.json?.detail||s.json?.error));
 return {owner:'fresh in-memory key, never stored',httpStatus:s.status,nileAnswer:s.json.detail};
});
await step('account-permissions-with-real-adapters',async()=>{
 const a=await createTronAdapters({signer}).readAccount(probeOwner);
 expect(a.signer===signer.address&&a.target.keys.length===1&&a.target.keys[0].hex41===signer.address,'planned permission does not contain exactly S');
 expect(a.target.threshold===1&&a.target.operations===BUSINESS_OPERATIONS,'planned permission exceeds TriggerSmartContract');
 return {owner:probeOwner,ownerThreshold:a.snapshot.owner.threshold,ownerKeys:a.snapshot.owner.keys.length,activeIds:a.snapshot.actives.map(p=>p.id),plannedAction:a.action,plannedPermissionId:a.permissionId,signerHasOtherAuthority:a.signerHasOtherAuthority,ready:a.ready};
});
await step('engine-prepare-with-real-adapters',async()=>{
 const services=createTronAdapters({signer});const store=openWorkflowStore(':memory:');
 try{
  const engine=createUnifiedWorkflow({store,services,allowBroadcast:false});const owner=TronWeb.address.toHex(probeOwner).toLowerCase();
  const session={id:randomUUID(),owner,ownerFingerprint:await services.ownerFingerprint(owner),expiresAt:Date.now()+600000};
  const recipient=TronWeb.address.fromPrivateKey(ethers.Wallet.createRandom().privateKey.slice(2));
  const view=await engine.prepareActivation({walletAddress:probeOwner,signerAddress:TronWeb.address.fromHex(signer.address),policy:{token:NILE_USDT,recipients:[recipient],maxPerTransaction:'1000000',maxTotal:'3000000',maxExecutions:3,maxFeeLimitSun:100000000,expiresAt:Date.now()+3600000},proof:{recipient,amount:'1',feeLimitSun:100000000,requestId:randomUUID()}},session);
  expect(view.state==='AWAITING_OWNER_APPROVAL','state '+view.state);expect(view.signerActivation.status==='AWAITING_OWNER_APPROVAL'&&view.signerActivation.permissionVerified===false&&view.signerActivation.signerVerified===false,'activation flags advanced without chain evidence');
  const tx=view.plan.prepared.permissionTransaction;
  if(view.plan.prepared.action==='ADD')expect(/^[0-9a-f]{64}$/.test(tx?.txID||'')&&!tx.signature,'unsigned permission update missing');
  expect(view.planHash===digest(view.plan),'plan hash mismatch');
  return {owner:probeOwner,session:'constructed in-process for a read-only probe; not a wallet login',action:view.plan.prepared.action,permissionId:view.plan.prepared.permissionId,unsignedPermissionTxId:tx?.txID||null,events:view.events.map(e=>e.stage)};
 }finally{store.close();}
});

const report={mode:'NILE_READ_ONLY',origin:config.origin,realNileBroadcasts:0,transactionsSigned:0,steps,notCovered:['TronLink wallet login for address A','Owner approval and permission update broadcast','independent signer proof transfer','Android browser'],status:process.exitCode?'failed':'passed',checkedAt:new Date().toISOString()};
fs.mkdirSync(path.join(root,'reports'),{recursive:true});fs.writeFileSync(path.join(root,'reports/v25-chain-smoke.json'),JSON.stringify(report,null,2));
console.log('Report: reports/v25-chain-smoke.json',report.status);

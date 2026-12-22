import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import http from 'node:http';
import {ethers} from '../../sync-node-tron/scripts/unified-workflow/tron-adapters.mjs';
import {decrypt,inspect} from '../../sync-node-tron/scripts/unified-workflow/migration-v3.mjs';
import {migrationKeyPair,decryptMigrationPayload} from '../../sync-node-tron/scripts/unified-workflow/migration-transport.mjs';
import {createOwnerMigration} from '../../sync-node-tron/scripts/unified-workflow/owner-migration.mjs';
import {createDeviceApprovalGate,createV24DeviceRegistry} from '../../sync-node-tron/scripts/unified-workflow/device-approval.mjs';
import {hexAddress,STATES} from '../../sync-node-tron/scripts/unified-workflow/policy.mjs';
import {encryptMigration,backupDigest} from '../web/v25/migration.mjs';
import {createV25App} from '../server/v25-workflow.mjs';
import {isolateWorkflowArtifacts} from './helpers/workflow-artifacts.mjs';
isolateWorkflowArtifacts();

const target=hexAddress('TCbZ6avoQM3isTbw1AbyU5598aze5aibwd');
const origin='https://localhost:8785';
globalThis.window={isSecureContext:true};globalThis.location={origin};
const password=randomBytes(24).toString('base64url'),wallet=ethers.Wallet.createRandom();
const backup=ethers.encryptKeystoreJsonSync(wallet,password,{scrypt:{N:16384,r:8,p:1}});
const hash=text=>createHash('sha256').update(text).digest('hex');
function session(pair){return {id:'negative-transport-test',purpose:'SyncNode.V25.OwnerKeyMigration.InitializeOnly',origin,scope:'INITIALIZE_ONLY_NO_TRANSACTION',nonce:randomBytes(32).toString('base64url'),expiresAt:Date.now()+60000,ownerAddress:target,backupHash:hash(backup),serverPublicKey:pair.publicKey,recipientFingerprint:hash(JSON.stringify(pair.publicKey))};}

test('V3 frozen decrypt path derives an independently generated test wallet; no approval or PRF supplied',()=>{
 const r=decrypt(backup,password);
 try{assert.ok(r.address==='41'+wallet.address.slice(2).toLowerCase());assert.ok(r.key.length===32);}finally{r.key.fill(0);}
});
test('wrong backup password is rejected by frozen MAC verification',()=>assert.throws(()=>decrypt(backup,'incorrect')));
for(const [name,mutate] of [
 ['embedded plaintext password',k=>JSON.stringify({...k,password:'forbidden'})],
 ['raw key',()=>JSON.stringify({privateKey:'redacted'})],
 ['mnemonic',()=>JSON.stringify({mnemonic:'redacted'})],
 ['keyring',()=>JSON.stringify({data:'x',salt:'x',iv:'x'})],
 ['mixed crypto fields',k=>JSON.stringify({...k,Crypto:k.crypto})],
 ['unbounded KDF',k=>{k.crypto.kdfparams.n=2**30;return JSON.stringify(k);}],
 ['duplicate JSON key',()=>'{"version":3,"version":3}'],
 ['non-V3',k=>JSON.stringify({...k,version:4})],
])test('reject user input: '+name,()=>assert.throws(()=>inspect(mutate(JSON.parse(backup)))));
test('real WebCrypto upload round trip binds ciphertext to complete migration session',async()=>{
 const pair=migrationKeyPair(),s=session(pair),upload=await encryptMigration(s,backup,password);
 assert.ok(!JSON.stringify(upload).includes(password)&&!JSON.stringify(upload).includes(backup));
 const plain=decryptMigrationPayload(pair.privateKey,s,upload);
 try{const value=JSON.parse(plain.toString());assert.ok(value.keystore===backup&&value.password===password);}finally{plain.fill(0);}
 for(const patch of [{ownerAddress:'41'+'11'.repeat(20)},{backupHash:'0'.repeat(64)},{id:'another-session'}])assert.throws(()=>decryptMigrationPayload(pair.privateKey,{...s,...patch},upload));
 assert.throws(()=>decryptMigrationPayload(pair.privateKey,s,{...upload,password:'forbidden'}));
 const bytes=Buffer.from(upload.ciphertext,'base64url');bytes[0]^=1;
 assert.throws(()=>decryptMigrationPayload(pair.privateKey,s,{...upload,ciphertext:bytes.toString('base64url')}));
});
test('HTTP origin and expired sessions cannot produce a protected upload',async()=>{
 const pair=migrationKeyPair(),s=session(pair);
 await assert.rejects(encryptMigration({...s,origin:'https://different.invalid'},backup,password));
 await assert.rejects(encryptMigration({...s,expiresAt:Date.now()-1},backup,password));
 window.isSecureContext=false;
 try{await assert.rejects(encryptMigration(s,backup,password));}finally{window.isSecureContext=true;}
});
test('wrong Owner rejected before workflow, DeviceApproval, registration or worker access',async t=>{
 // No positive authorization implementations are present in this test.
 const migration=createOwnerMigration({vault:{status:()=>({explicitMigration:true})},deviceGate:{},services:{ownerFingerprint:async()=>{throw Error('must not read');}},engine:{},store:{},origin,expectedOwner:target,backupSource:{type:'authorized-v3-backup',file:'C:\\unused\\authorized-backup.json',passwordFile:'C:\\unused\\authorized-backup.password'}});
 t.after(()=>migration.close());
 assert.equal(migration.targetOwner,target);
 await assert.rejects(migration.issue('unused',{backupHash:await backupDigest(backup)},{owner:'41'+'11'.repeat(20)}));
 assert.equal(STATES.length,12);
});
test('isolated worker rejects a genuine encrypted test backup for the wrong derived Owner without Vault/PRF material',async()=>{
 const pair=migrationKeyPair(),s=session(pair),upload=await encryptMigration(s,backup,password);
 const worker=fileURLToPath(new URL('../../sync-node-tron/scripts/unified-workflow/owner-migration-worker.mjs',import.meta.url));
 const r=await new Promise((resolve,reject)=>{
  const child=spawn(process.execPath,[worker],{windowsHide:true,stdio:['pipe','pipe','pipe'],env:{PATH:process.env.PATH??'',NODE_ENV:'production'}});
  let out='',err='';const timer=setTimeout(()=>{child.kill();reject(Error('worker timeout'));},15000);
  child.on('error',reject);child.stdout.on('data',b=>out+=b);child.stderr.on('data',b=>err+=b);
  child.on('close',code=>{clearTimeout(timer);resolve({code,out,err});});
  child.stdin.end(JSON.stringify({privateKey:pair.privateKey,session:s,expectedOwner:target,upload,challenge:{ownerAddress:target}}));
 });
 assert.ok(r.code!==0);assert.equal(r.out,'{"error":"MIGRATION_IMPORT_REJECTED"}');assert.equal(r.err,'');
});
test('production controller refuses unauthenticated upload and reflects no submitted password on parser errors',async t=>{
 const app=createV25App({engine:{},services:{signerAddress:()=>null},origin});
 const server=http.createServer(app);await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>{server.closeAllConnections();server.close(r);}));
 const base='http://127.0.0.1:'+server.address().port;
 for(const suffix of ['/api/owner-migration/no-session/commit','/api/workflows/no-session/migration/options']){
  const r=await fetch(base+suffix,{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({password})});
  assert.equal(r.status,401);assert.ok(!(await r.text()).includes(password));
 }
 const r=await fetch(base+'/api/owner-migration/no-session/commit',{method:'POST',headers:{origin,'content-type':'application/json'},body:'{"password":"'+password+'",}'});
 assert.equal(r.status,400);assert.ok(!(await r.text()).includes(password));
 const forbidden=await fetch(base+'/api/owner-migration/no-session/commit',{method:'POST',headers:{origin:'https://other.invalid','content-type':'application/json'},body:'{}'});
 assert.equal(forbidden.status,403);
});

test('hex41 declared address is checked after frozen V3 decrypt',()=>{
 const k=JSON.parse(backup),address='41'+wallet.address.slice(2).toLowerCase();
 const r=decrypt(JSON.stringify({...k,address}),password);
 try{assert.ok(r.address===address);}finally{r.key.fill(0);}
 assert.throws(()=>decrypt(JSON.stringify({...k,address:target}),password));
});
test('InitializeOnly rejects legacy Passkey registration and incomplete authorization without initializing a Vault',async t=>{
 const fs=await import('node:fs');const os=await import('node:os');const path=await import('node:path');
 const {createOwnerKeyVault}=await import('../../sync-node-tron/scripts/unified-workflow/owner-key-vault.mjs');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'syncnode-mobile-negative-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const vault=createOwnerKeyVault({dir,serverKey:randomBytes(32),rpId:'localhost',origin,repoRoot:null,explicitMigration:true});
 const context={id:'rejected-credential',ownerAddress:target,expiresAt:Date.now()+60000};
 await assert.rejects(vault.importRegistrationOptions(context),{code:'PASSKEY_DEPRECATED'});
 await assert.rejects(vault.importRegister(context,{}),{code:'PASSKEY_DEPRECATED'});
 assert.equal(vault.status().configured,false);
 await assert.rejects(vault.initializeMigration({},context,{purpose:'SyncNode.V25.OwnerKeyMigration.InitializeOnly',ownerAddress:target,migrationId:context.id,origin,expiresAt:context.expiresAt},()=>{throw Error('must not reach unlock');},()=>{throw Error('must not spawn worker');}));
 assert.equal(vault.status().configured,false);assert.equal(fs.readdirSync(dir).length,0);
});

test('real DeviceApproval gate rejects missing proof and an unpaired device; no approval generated',async t=>{
 const fs=await import('node:fs');const os=await import('node:os');const path=await import('node:path');
 const {digest}=await import('../../sync-node-tron/scripts/unified-workflow/policy.mjs');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'syncnode-unpaired-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const stateFile=path.join(dir,'state.json');fs.writeFileSync(stateFile,JSON.stringify({devices:{}}));
 const deviceId='1'.repeat(64),expiresAt=Date.now()+60000;
 const gate=createDeviceApprovalGate({registry:createV24DeviceRegistry({stateFile}),deviceOwners:{[deviceId]:[target]},requireBinding:true});
 const plan={id:'unpaired',walletAddress:target,expiresAt};
 await assert.rejects(gate.verify(plan,{}));
 await assert.rejects(gate.verify(plan,{deviceId,ownerAddress:target,workflowId:plan.id,planHash:digest(plan),nonce:'a'.repeat(32),expiresAt}));
});

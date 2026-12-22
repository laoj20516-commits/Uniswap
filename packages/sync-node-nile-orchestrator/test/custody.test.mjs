import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { CustodyVault } from '../src/custody-vault.mjs';
import { verifySignature, seal } from '../src/transaction.mjs';
import { ServerAccountSigner } from '../src/server-account-signer.mjs';
import { ServerSigningWorkflow } from '../src/server-signing-workflow.mjs';
import { SimulationRelay } from '../src/simulation-relay.mjs';
import { MemoryNile } from '../src/simulation.mjs';
import { createSigningHttpServer } from '../src/server-signing-http.mjs';
import { TO } from './fixture.mjs';
function setup(t){
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'syncnode-vault-test-')),masterKey=randomBytes(32).toString('hex');
 const vault=new CustodyVault({directory,masterKey}),closers=[];
 t.after(()=>{for(const close of closers)close();vault.close();fs.rmSync(directory,{recursive:true,force:true});});
 const wallet=vault.createWallet({userId:'alice'});return{directory,masterKey,vault,wallet,onClose:fn=>closers.push(fn)};
}
test('encrypted custodial key survives reopen and produces valid signatures without exporting key',async t=>{
 const f=setup(t),file=path.join(f.directory,`${f.wallet.id}.json`),record=JSON.parse(fs.readFileSync(file));
 assert.equal(record.ciphertext.length,64);assert.equal('privateKey' in record,false);assert.equal('privateKey' in f.wallet,false);
 const reopened=new CustodyVault({directory:f.directory,masterKey:f.masterKey});t.after(()=>reopened.close());
 assert.deepEqual(reopened.describe({walletId:f.wallet.id,userId:'alice'}),f.wallet);
 const now=Date.now(),tx=seal({ref_block_bytes:'0064',ref_block_hash:'1234567812345678',timestamp:now,expiration:now+60000,contract:[{type:'TransferContract',parameter:{type_url:'type.googleapis.com/protocol.TransferContract',value:{owner_address:f.wallet.account,to_address:TO,amount:1}}}]});
 const backend=reopened.signingBackend({walletId:f.wallet.id,userId:'alice'}),signed=await backend.sign(tx);
 assert.deepEqual(verifySignature(signed,{threshold:1,keys:[{address:f.wallet.account,weight:1}]}),[f.wallet.account]);
 assert.throws(()=>reopened.signingBackend({walletId:f.wallet.id,userId:'bob'}),/unauthorized/);
});
test('wrong master key, modified ciphertext and changed owner metadata all fail authentication',t=>{
 const f=setup(t),file=path.join(f.directory,`${f.wallet.id}.json`),original=fs.readFileSync(file,'utf8');
 const other=new CustodyVault({directory:f.directory,masterKey:randomBytes(32).toString('hex')});t.after(()=>other.close());
 assert.throws(()=>other.describe({walletId:f.wallet.id,userId:'alice'}),/authentication failed/);
 const changed=JSON.parse(original);changed.ciphertext='00'.repeat(32);fs.writeFileSync(file,JSON.stringify(changed));
 assert.throws(()=>f.vault.describe({walletId:f.wallet.id,userId:'alice'}),/authentication failed/);
 const ownerChanged=JSON.parse(original);ownerChanged.metadata.userId='bob';fs.writeFileSync(file,JSON.stringify(ownerChanged));
 assert.throws(()=>f.vault.describe({walletId:f.wallet.id,userId:'bob'}),/authentication failed/);
});
test('vault rejects path traversal, weak master format, and operations after closing',t=>{
 const f=setup(t);
 assert.throws(()=>f.vault.describe({walletId:'../file',userId:'alice'}),/Invalid wallet/);
 assert.throws(()=>f.vault.createWallet({userId:'../bob'}),/Invalid custody/);
 assert.throws(()=>new CustodyVault({directory:f.directory,masterKey:'0'.repeat(64)}),/master/);
 f.vault.close();assert.throws(()=>f.vault.describe({walletId:f.wallet.id,userId:'alice'}),/authentication failed/);
});
test('custodial key works through policy signer, saved evidence and confirmed simulated relay',async t=>{
 const f=setup(t),now=Date.now(),account=f.wallet.account;
 const node=new MemoryNile({address:account,balance:100000000,owner_permission:{threshold:1,keys:[{address:account,weight:1}]},active_permission:[{id:2,threshold:1,keys:[{address:account,weight:1}],operations:'03'+'00'.repeat(31)}]},()=>now);
 const policy={network:'nile',account,recipients:[TO],maxTrxSun:100,maxUsdtUnits:1000000,maxFeeSun:10000000,reservedFeeSun:1000000,maxSignatures:2,expiresAt:now+300000};
 const signer=new ServerAccountSigner({directory:path.join(f.directory,'signer'),node,backend:f.vault.signingBackend({walletId:f.wallet.id,userId:'alice'}),policy,now:()=>now});
 const relay=new SimulationRelay({directory:path.join(f.directory,'relay'),node,now:()=>now});
 const workflow=new ServerSigningWorkflow({directory:path.join(f.directory,'workflow'),node,signer,relay,policy,now:()=>now});
 f.onClose(()=>{workflow.close();relay.close();signer.close();});
 const result=(await workflow.request({requestId:'custody-0001',asset:'TRX',to:TO,amount:'1'})).requests[0];
 assert.equal(result.state,'signed');assert.deepEqual(result.signers,[account]);assert.equal(node.submitCount,0);
 await workflow.confirm({requestId:result.requestId,txID:result.txID,confirmation:'BROADCAST '+result.txID});
 assert.equal((await workflow.reconcile({requestId:result.requestId})).requests[0].state,'verified');assert.equal(node.submitCount,1);
});
async function start(t,accessToken){
 let calls=0;const workflow={view:()=>({account:'public-only'}),request:async()=>{calls++;return{};}};
 const server=createSigningHttpServer({workflow,port:0,accessToken});server.listen(0,'127.0.0.1');await once(server,'listening');
 t.after(()=>new Promise(resolve=>{server.closeAllConnections();server.close(resolve);}));
 const origin=`http://127.0.0.1:${server.address().port}`,page=await(await fetch(origin)).text(),token=page.match(/const token='([a-f0-9]+)'/)[1];
 return{origin,page,headers:{'x-signing-token':token,'content-type':'application/json',origin},get calls(){return calls;}};
}
test('custody HTTP requires login; cookie is HttpOnly, sessions are isolated between user instances',async t=>{
 const key=randomBytes(32).toString('hex'),a=await start(t,key),b=await start(t,randomBytes(32).toString('hex'));
 assert.equal(a.page.includes(key),false);
 assert.equal((await fetch(a.origin+'/api/state',{headers:a.headers})).status,401);
 assert.equal((await fetch(a.origin+'/api/request',{method:'POST',headers:a.headers,body:'{}'})).status,401);assert.equal(a.calls,0);
 assert.equal((await fetch(a.origin+'/api/login',{method:'POST',headers:{...a.headers,origin:'https://evil.example'},body:JSON.stringify({accessToken:key})})).status,403);
 assert.equal((await fetch(a.origin+'/api/login',{method:'POST',headers:a.headers,body:JSON.stringify({accessToken:'wrong'})})).status,403);
 const login=await fetch(a.origin+'/api/login',{method:'POST',headers:a.headers,body:JSON.stringify({accessToken:key})});assert.equal(login.status,200);
 const cookie=login.headers.get('set-cookie');assert.match(cookie,/HttpOnly/);assert.match(cookie,/SameSite=Strict/);
 assert.equal((await fetch(a.origin+'/api/state',{headers:{...a.headers,cookie}})).status,200);
 assert.equal((await fetch(b.origin+'/api/state',{headers:{...b.headers,cookie}})).status,401);
});


test('custody login limits repeated guesses without invoking the signer',async t=>{
 const service=await start(t,randomBytes(32).toString('hex'));
 for(let attempt=0;attempt<10;attempt++)assert.equal((await fetch(service.origin+'/api/login',{method:'POST',headers:service.headers,body:JSON.stringify({accessToken:'wrong'})})).status,403);
 assert.equal((await fetch(service.origin+'/api/login',{method:'POST',headers:service.headers,body:JSON.stringify({accessToken:'wrong'})})).status,429);
 assert.equal(service.calls,0);
});

test('local administrative import preserves original address and rejects wrong expected account',async t=>{
 const f=setup(t);
 const {TEST_KEY,OWNER}=await import('./fixture.mjs');
 assert.throws(()=>f.vault.importFromEnvironment({userId:'alice',expectedAccount:TO,env:{KEY:TEST_KEY},variable:'KEY'}),/does not match/);
 const imported=f.vault.importFromEnvironment({userId:'alice',expectedAccount:OWNER,env:{KEY:TEST_KEY},variable:'KEY'});
 assert.equal(imported.account,OWNER);
 assert.equal(f.vault.describe({walletId:imported.id,userId:'alice'}).account,OWNER);
 assert.equal(fs.readFileSync(path.join(f.directory,`${imported.id}.json`),'utf8').includes(TEST_KEY),false);
 assert.throws(()=>f.vault.importFromEnvironment({userId:'alice',expectedAccount:OWNER,env:{}}),/Missing/);
});

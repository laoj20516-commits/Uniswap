import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {createRequire}from 'node:module';
import {createCipheriv,pbkdf2Sync,randomBytes}from 'node:crypto';
import {createAgentAutoUnlock,normalizeAutoUnlockPolicy}from '../scripts/local-wallet-agent-auto-unlock.mjs';
import {createWindowsDpapi}from '../scripts/local-wallet-agent-dpapi.mjs';
import {deriveOwnerHex41,base58FromHex41}from '../scripts/local-wallet-keyfile.mjs';
import {deriveTronlinkMasterKey}from '../scripts/local-wallet-tronlink-source.mjs';
import {fakeAcl}from './helpers/fake-acl.mjs';
import {startLocalWalletAgent}from '../scripts/local-wallet-agent-server.mjs';

const require=createRequire(import.meta.url),{ethers}=require('ethers');
const KEY='11'.repeat(32),OWNER_HEX=deriveOwnerHex41(KEY),OWNER=base58FromHex41(OWNER_HEX),PASSWORD=Buffer.from('synthetic-only-password');
const REGISTRY={registry:'41'+'33'.repeat(20),runtimeHash:'0x'+'ab'.repeat(32),controller:'41'+'44'.repeat(20),agentId:'0x'+'cd'.repeat(32),grantId:'7'};
const fakeDpapi=()=>createWindowsDpapi({protect:plain=>plain.toString('base64'),unprotect:b64=>Buffer.from(b64,'base64')});

function makeBlob(){
 const salt=randomBytes(32),iv=randomBytes(16),k=Buffer.from(deriveTronlinkMasterKey(PASSWORD),'utf8'),aes=pbkdf2Sync(k,salt,10000,32,'sha256');
 const cipher=createCipheriv('aes-256-gcm',aes,iv);const data=Buffer.concat([cipher.update(JSON.stringify({wallet:{addressDetails:{[OWNER]:{privateKey:KEY}}}})),cipher.final(),cipher.getAuthTag()]);
 k.fill(0);aes.fill(0);
 const ciphertextSha256=ethers.sha256(data).slice(2);
 return {format:'TRONLINK_KEYRING_V1',data,iv,salt,owner:{hex41:OWNER_HEX,base58:OWNER},ciphertextSha256,source:{profile:'Profile 1'}};
}

test('should reject a policy that does not pin mustAuthorize on chain',()=>{
 assert.throws(()=>normalizeAutoUnlockPolicy({kind:'syncnode-agent-auto-unlock-policy',version:1,enabled:true,mustAuthorizeOnChain:false,network:'nile',chainId:3448148188,owner:OWNER,registry:REGISTRY}),{code:'AUTO_UNLOCK_POLICY'});
 assert.throws(()=>normalizeAutoUnlockPolicy({kind:'syncnode-agent-auto-unlock-policy',version:1,enabled:true,mustAuthorizeOnChain:true,network:'nile',chainId:3448148188,owner:OWNER}),{code:'AUTO_UNLOCK_POLICY'});
});

test('should wrap K after password consent and restore only after chain preflight OK',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'agent-auto-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true,maxRetries:10}));
 const blob=makeBlob();let preflight=0;
 const auto=createAgentAutoUnlock({keyDir:dir,loadBlob:()=>blob,acl:fakeAcl(),dpapi:fakeDpapi(),repoRoot:null});
 assert.equal(auto.status(OWNER).configured,false);
 assert.throws(()=>auto.enable({owner:OWNER,password:PASSWORD,registry:REGISTRY,consent:false}),{code:'CONSENT'});
 const enabled=auto.enable({owner:OWNER,password:PASSWORD,registry:REGISTRY,consent:true});
 assert.equal(enabled.configured,true);assert.equal(enabled.mustAuthorizeOnChain,true);
 assert.equal(fs.readFileSync(path.join(dir,'agent-auto-unlock.dpapi.json'),'utf8').includes(KEY),false);
 assert.equal(fs.readFileSync(path.join(dir,'agent-auto-unlock.policy.json'),'utf8').includes('synthetic-only-password'),false);
 await assert.rejects(auto.restore({owner:OWNER,authorization:{preflight:async()=>{preflight++;throw Object.assign(Error('链上授权不允许：授权已吊销'),{code:'AUTHORIZATION'});}}}),{code:'AUTHORIZATION'});
 assert.equal(preflight,1);
 const key=await auto.restore({owner:OWNER,authorization:{preflight:async()=>{preflight++;return {status:'OK'};}}});
 assert.equal(preflight,2);assert.equal(key.toString('hex'),KEY);key.fill(0);
 await assert.rejects(auto.restore({owner:OWNER,authorization:null}),{code:'AUTHORIZATION_CONFIG'});
});

test('should not unwrap DPAPI when chain preflight refuses',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'agent-auto-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true,maxRetries:10}));
 const blob=makeBlob();let unwraps=0;const dpapi=createWindowsDpapi({protect:p=>p.toString('base64'),unprotect:b=>{unwraps++;return Buffer.from(b,'base64');}});
 const auto=createAgentAutoUnlock({keyDir:dir,loadBlob:()=>blob,acl:fakeAcl(),dpapi,repoRoot:null});
 auto.enable({owner:OWNER,password:PASSWORD,registry:REGISTRY,consent:true});
 await assert.rejects(auto.restore({owner:OWNER,authorization:{preflight:async()=>{throw Object.assign(Error('无法读取链上授权，拒绝签名'),{code:'AUTHORIZATION'});}}}),{code:'AUTHORIZATION'});
 assert.equal(unwraps,0);
 const key=await auto.restore({owner:OWNER,authorization:{preflight:async()=>({status:'OK'})}});
 assert.equal(unwraps,1);assert.equal(key.toString('hex'),KEY);key.fill(0);
 auto.disable({owner:OWNER,confirm:true});
 assert.equal(auto.status(OWNER).configured,false);
 assert.equal(fs.existsSync(path.join(dir,'agent-auto-unlock.policy.json')),false);
});

function httpHarness(t,{preflightOk=()=>true,authStatus=()=>0n}={}){
 const blob=makeBlob();let unlocks=0;
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'agent-http-auto-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true,maxRetries:10}));
 const auto=createAgentAutoUnlock({keyDir:dir,loadBlob:()=>blob,acl:fakeAcl(),dpapi:fakeDpapi(),repoRoot:null});
 const storage={
  profiles:()=>[{profile:'Profile 1'}],countChrome:()=>0,read:async()=>blob,save:()=>{},load:()=>blob,wallets:()=>[{owner:OWNER,profile:'Profile 1',autoUnlock:auto.status(OWNER).configured}],
  unlockKey:async()=>{unlocks++;return Buffer.from(KEY,'hex');},autoUnlock:()=>auto,
 };
 const signing={check:async()=>({txID:'synthetic',from:OWNER,to:'synthetic-B',amount:'1',network:'Nile'}),sign:async()=>({txID:'synthetic',signature:['synthetic']}),preflight:null};
 const chain={runtimeHash:async()=>REGISTRY.runtimeHash,view:async(_t,_i,method)=>{
  if(!preflightOk())throw Error('rpc down');
  if(method==='getGrant')return {owner:'0x'+OWNER_HEX.slice(2),controller:'0x'+REGISTRY.controller.slice(2),token:'0xeca9bc828a3005b9a3b909f2cc5c2a54794de05f',recipient:'0x'+'00'.repeat(20)};
  if(method==='authorizationStatus')return authStatus();
  throw Error(method);
 }};
 return {storage,signing,chain,unlocks:()=>unlocks,auto};
}

async function agentClient(t,opts){
 const h=httpHarness(t,opts);
 const agent=await startLocalWalletAgent({port:0,storage:h.storage,signing:h.signing,chain:h.chain,startupGate:null,openBrowser:()=>{},pollMs:60000,autoRestoreOnStart:false});
 t.after(()=>agent.close());
 let cookie='',csrf='';
 const call=async(p,body)=>{const r=await fetch(agent.origin+p,{method:body===undefined?'GET':'POST',headers:{...(cookie?{cookie}:{}),...(body===undefined?{}:{origin:agent.origin,'content-type':'application/json','x-csrf-token':csrf})},body:body===undefined?undefined:JSON.stringify(body)});const c=r.headers.getSetCookie?.()[0];if(c)cookie=c.split(';')[0];const out=await r.json();if(out.csrfToken)csrf=out.csrfToken;return {status:r.status,out};};
 await call('/api/session');
 return {call,h,agent};
}

test('HTTP: enabling auto-unlock pins registry; restore without password; refused grant never unlocks',async t=>{
 let ok=true;const {call,h}=await agentClient(t,{preflightOk:()=>ok});
 const unlocked=await call('/api/unlock',{owner:OWNER,password:'synthetic-only-password',enableAutoUnlock:true,consentAutoUnlock:true,registry:REGISTRY});
 assert.equal(unlocked.status,200);assert.equal(unlocked.out.autoUnlock.configured,true);assert.equal(unlocked.out.autoUnlock.canAutoUnlock,true);assert.equal(h.unlocks(),1);
 await call('/api/lock',{});
 assert.equal((await call('/api/session')).out.manualLockHold,true);
 assert.equal((await call('/api/session')).out.autoUnlock.state,'MANUAL_LOCK_HOLD');
 const req=await call('/api/connections/request',{origin:'https://dapp.example',nonce:'n'.repeat(32)});
 const g=await call('/api/connections/approve',{requestId:req.out.requestId,confirm:true});
 const lockedSign=await call('/api/rpc',{connectionId:g.out.connectionId,method:'signTransfer',params:{transaction:{txID:'synthetic'}}});
 assert.equal(lockedSign.out.code,'LOCKED');assert.match(lockedSign.out.error,/手动锁定/);
 const restored=await call('/api/auto-unlock',{owner:OWNER});
 assert.equal(restored.status,200);assert.equal(restored.out.locked,false);assert.equal(restored.out.manualLockHold,false);assert.equal(h.unlocks(),1);
 await call('/api/lock',{});ok=false;
 const refused=await call('/api/auto-unlock',{owner:OWNER});
 assert.equal(refused.out.code,'AUTHORIZATION');assert.equal((await call('/api/session')).out.locked,true);
 const passwordBlocked=await call('/api/unlock',{owner:OWNER,password:'synthetic-only-password'});
 assert.equal(passwordBlocked.out.code,'AUTHORIZATION');
});

test('HTTP: DPAPI package may be saved before chain grant; UI state is awaiting chain, not enabled',async t=>{
 const {call}=await agentClient(t,{authStatus:()=>1n}); // UNKNOWN_GRANT
 const unlocked=await call('/api/unlock',{owner:OWNER,password:'synthetic-only-password',enableAutoUnlock:true,consentAutoUnlock:true,registry:REGISTRY});
 assert.equal(unlocked.status,200);
 assert.equal(unlocked.out.autoUnlock.configured,true);
 assert.equal(unlocked.out.autoUnlock.chainAuthorized,false);
 assert.equal(unlocked.out.autoUnlock.canAutoUnlock,false);
 assert.equal(unlocked.out.autoUnlock.state,'CONFIGURED_AWAITING_CHAIN');
 const auto=await call('/api/auto-unlock',{owner:OWNER});
 assert.equal(auto.out.code,'AUTHORIZATION');
});

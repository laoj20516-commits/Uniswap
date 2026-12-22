import test from 'node:test';import assert from 'node:assert/strict';import {createRequire}from 'node:module';
import {AGENT_BIND,inspectAgentBind,inspectSignedAgentBind}from '../scripts/agent-bind-core.mjs';
import {createAgentBindChannel}from '../scripts/local-wallet-agent-bind.mjs';
import {startLocalWalletAgent}from '../scripts/local-wallet-agent-server.mjs';
import {deriveOwnerHex41,base58FromHex41}from '../scripts/local-wallet-keyfile.mjs';
const require=createRequire(import.meta.url),{ethers}=require('ethers'),{utils,TronWeb}=require('tronweb');
const NOW=1700000000000,KEY='11'.repeat(32),OTHER='22'.repeat(32),OWNER=deriveOwnerHex41(KEY),scope={...AGENT_BIND,ownerHex41:OWNER,owner:base58FromHex41(OWNER)};
function encode(t){const p=utils.transaction.txJsonToPb(t);t.raw_data_hex=utils.transaction.txPbToRawDataHex(p).toLowerCase();t.txID=ethers.sha256('0x'+t.raw_data_hex).slice(2);return t;}
function tx(review=scope){return encode({visible:false,raw_data:{contract:[{parameter:{value:{owner_address:review.ownerHex41,contract_address:review.registryHex41,data:review.calldata.slice(2)},type_url:'type.googleapis.com/protocol.TriggerSmartContract'},type:'TriggerSmartContract'}],ref_block_bytes:'0001',ref_block_hash:'11'.repeat(8),expiration:NOW+120000,timestamp:NOW,fee_limit:50000000}});}
const options={now:NOW,txCheck:utils.transaction.txCheck,scope};
function fixture(){let epoch=0,controller=ethers.ZeroAddress,loads=0,unlocks=0,signed=0,blocked=false,time=NOW,missing=false;let afterUnlock=null,lastKey;
 const chain={assertChain:async()=>{if(blocked)throw Error('offline');return 3448148188;},runtimeHash:async target=>target===scope.registryHex41?scope.registryRuntimeHash:scope.factoryRuntimeHash,
 getAccount:async()=>({address:OWNER,owner_permission:{threshold:1,keys:[{address:OWNER,weight:1}]}}),http:async endpoint=>endpoint==='wallet/getnowblock'?{block_header:{raw_data:{number:1}}}:{blockID:'00'.repeat(8)+'11'.repeat(8)+'00'.repeat(16)},
 buildTrigger:async()=>tx(),view:async(_t,_i,m)=>{
  if(m==='controllerOf')return controller;if(m==='epochOf')return BigInt(epoch);if(m==='isAccount')return true;if(m==='version')return 'SyncAccount v1.1-TRON';if(m==='threshold')return 1n;if(m==='getSigners')return [[scope.signerId],[2n],[1n]];
  if(m==='webAuthnPolicy')return [ethers.sha256(ethers.toUtf8Bytes('localhost')),[ethers.keccak256(ethers.toUtf8Bytes('http://localhost:8792'))]];throw Error('unexpected '+m);
 }};
 const storage={wallets:()=>missing?[]:[{owner:scope.owner}],load:()=>{loads++;return {synthetic:true};},unlockKey:async(_b,p,o)=>{unlocks++;assert.equal(o,OWNER);if(p.toString()!=='synthetic-password')throw Error('password refused');lastKey=Buffer.from(KEY,'hex');await afterUnlock?.();return lastKey;}};
 const realSigner=new TronWeb({fullHost:'http://127.0.0.1:1'}),signer={trx:{sign:async(...args)=>{signed++;return realSigner.trx.sign(...args);}}};
 const c=createAgentBindChannel({chain,storage,signer,now:()=>time,review:scope});
 return {c,chain,storage,signer,setEpoch:v=>epoch=v,setController:v=>controller=v,setTime:v=>time=v,setOffline:()=>blocked=true,setMissing:()=>missing=true,onUnlock:f=>afterUnlock=f,loads:()=>loads,unlocks:()=>unlocks,signed:()=>signed,lastKey:()=>lastKey,realSigner};
}
test('review pins accept only the exact fixed bind with zero attached value and 50 TRX cap',()=>{
 const d=inspectAgentBind(ethers,tx(),options);assert.equal(d.action,'SET_CONTROLLER');assert.equal(d.broadcast,false);assert.equal(d.grant,false);
 for(const mutate of [t=>t.raw_data.fee_limit++,t=>t.raw_data.contract[0].parameter.value.call_value=1,t=>t.raw_data.contract[0].parameter.value.token_id=1,t=>t.raw_data.contract[0].Permission_id=2,t=>t.raw_data.contract[0].parameter.value.contract_address='41'+'33'.repeat(20),t=>t.raw_data.contract[0].parameter.value.data='00',t=>t.raw_data.data='aa']){const t=tx();mutate(t);encode(t);assert.throws(()=>inspectAgentBind(ethers,t,options));}
 const tampered=tx();tampered.raw_data.contract[0].parameter.value.owner_address='41'+'99'.repeat(20);assert.throws(()=>inspectAgentBind(ethers,tampered,options),/protobuf/);
});
test('binding plan is source/session bound, requires consent, is single-use and never reads keys during prepare',async()=>{
 const f=fixture(),p=await f.c.prepare('one','KEYVAULT');assert.equal(f.loads(),0);assert.equal(f.signed(),0);
 await assert.rejects(f.c.signLocal('two',{planId:p.planId,password:Buffer.from('synthetic-password'),confirm:true}));
 await assert.rejects(f.c.verifyWallet('one',{planId:p.planId,confirm:true,signedTransaction:{}}));
 await assert.rejects(f.c.signLocal('one',{planId:p.planId,password:Buffer.from('synthetic-password'),confirm:false}));
 const password=Buffer.from('synthetic-password'),out=await f.c.signLocal('one',{planId:p.planId,password,confirm:true});assert.equal(out.broadcast,false);assert.equal(out.source,'KEYVAULT');assert.equal(out.signedTransaction.signature.length,1);assert.equal(f.signed(),1);assert.ok(password.every(x=>x===0));assert.ok(f.lastKey().every(x=>x===0));
 await assert.rejects(f.c.signLocal('one',{planId:p.planId,password:Buffer.from('synthetic-password'),confirm:true}));
});
test('TronLink signed transaction is checked without any local key read; wrong signer or changed body refused',async()=>{
 const f=fixture(),p=await f.c.prepare('one','TRONLINK'),signed=await f.realSigner.trx.sign(structuredClone(p.transaction),KEY);
 const out=await f.c.verifyWallet('one',{planId:p.planId,signedTransaction:signed,confirm:true});assert.equal(out.source,'TRONLINK');assert.equal(f.loads(),0);
 const p2=await f.c.prepare('one','TRONLINK');const wrong=structuredClone(signed);wrong.signature=[new ethers.SigningKey('0x'+OTHER).sign('0x'+wrong.txID).serialized.slice(2)];
 await assert.rejects(f.c.verifyWallet('one',{planId:p2.planId,signedTransaction:wrong,confirm:true}),/原账户A/);
});
test('nonzero epoch, changed controller, network failure or code pin mismatch stop before key access',async()=>{
 for(const change of [f=>f.setEpoch(1),f=>f.setController('0x'+'11'.repeat(20)),f=>f.setOffline(),f=>f.chain.runtimeHash=async()=>ethers.ZeroHash]){const f=fixture(),p=await f.c.prepare('one','KEYVAULT');change(f);await assert.rejects(f.c.signLocal('one',{planId:p.planId,password:Buffer.from('synthetic-password'),confirm:true}));assert.equal(f.loads(),0);assert.equal(f.signed(),0);}
});
test('missing imported vault shows setup requirement rather than falling back to ENV or relayer',async()=>{const f=fixture();f.setMissing();await assert.rejects(f.c.prepare('one','KEYVAULT'),/先完成本地配置/);assert.equal(f.loads(),0);});
test('cancel or lock during asynchronous key recovery suppresses signing and wipes the recovered key',async()=>{const f=fixture(),p=await f.c.prepare('one','KEYVAULT');f.onUnlock(()=>f.c.clear());await assert.rejects(f.c.signLocal('one',{planId:p.planId,password:Buffer.from('synthetic-password'),confirm:true}),/取消或锁定/);assert.equal(f.signed(),0);assert.ok(f.lastKey().every(x=>x===0));});
test('expired plans and five failed password attempts refuse further key recovery',async()=>{
 const f=fixture(),expired=await f.c.prepare('one','KEYVAULT');f.setTime(NOW+120001);await assert.rejects(f.c.signLocal('one',{planId:expired.planId,password:Buffer.from('synthetic-password'),confirm:true}));assert.equal(f.loads(),0);
 const g=fixture();for(let n=0;n<5;n++){const p=await g.c.prepare('one','KEYVAULT');await assert.rejects(g.c.signLocal('one',{planId:p.planId,password:Buffer.from('wrong'),confirm:true}));}const p=await g.c.prepare('one','KEYVAULT');await assert.rejects(g.c.signLocal('one',{planId:p.planId,password:Buffer.from('synthetic-password'),confirm:true}),/尝试过多/);assert.equal(g.unlocks(),5);
});
test('binding cannot be signed by the transfer route and production pins remain the reviewed real account',()=>{assert.equal(AGENT_BIND.owner,'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd');assert.notEqual(scope.ownerHex41,AGENT_BIND.ownerHex41);assert.throws(()=>inspectAgentBind(ethers,tx(),{now:NOW,txCheck:utils.transaction.txCheck}),/绑定A/);});
test('HTTP binding assets and preparation preserve CSRF and never trigger a real signature',async t=>{
 const f=fixture();const actualChain={...f.chain,getAccount:async()=>({address:AGENT_BIND.ownerHex41,owner_permission:{threshold:1,keys:[{address:AGENT_BIND.ownerHex41,weight:1}]}}),buildTrigger:async()=>tx(AGENT_BIND)};
 const storage={...f.storage,wallets:()=>[],profiles:()=>[]};const agent=await startLocalWalletAgent({port:0,storage,chain:actualChain,now:()=>NOW,openBrowser:()=>{},autoRestoreOnStart:false,pollMs:60000});t.after(()=>agent.close());
 const r=await fetch(agent.origin+'/api/session'),s=await r.json(),cookie=r.headers.getSetCookie()[0].split(';')[0];
 const call=async(body,headers={})=>{const response=await fetch(agent.origin+'/api/bind/prepare',{method:'POST',headers:{cookie,origin:agent.origin,'content-type':'application/json','x-csrf-token':s.csrfToken,...headers},body:JSON.stringify(body)});return {status:response.status,body:await response.json()};};
 assert.equal((await call({source:'TRONLINK'},{origin:'https://other.example'})).status,403);assert.equal((await call({source:'TRONLINK'},{'x-csrf-token':'bad'})).status,403);
 const prepared=await call({source:'TRONLINK'});assert.equal(prepared.status,200,JSON.stringify(prepared.body));assert.equal(prepared.body.display.owner,AGENT_BIND.owner);assert.equal(f.signed(),0);
 const page=await fetch(agent.origin+'/agent-bind');const html=await page.text();assert.ok(html.includes('密钥来源'));assert.ok(html.includes('KEYVAULT'));assert.ok(!page.headers.get('content-security-policy').includes("connect-src *"));
 for (const asset of ['/local-wallet-agent-bind-page.mjs','/agent-bind-core.mjs','/gov-core.mjs','/native-permission-core.mjs','/native-account-core.mjs','/wallet-execute-core.mjs']) {
  const a=await fetch(agent.origin+asset);assert.equal(a.status,200,asset);assert.match(a.headers.get('content-type')??'',/javascript/);
 }
});

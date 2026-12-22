import test from 'node:test';import assert from 'node:assert/strict';import {createRequire}from 'node:module';
import {normalizeAgentRegistryConfig,createAgentAuthorizationGate,AGENT_AUTHORIZATION_STATUS}from '../scripts/local-agent-registry.mjs';
import {createAgentSigning,AGENT_TOKEN}from '../scripts/local-wallet-agent-signing.mjs';
import {base58FromHex41,deriveOwnerHex41}from '../scripts/local-wallet-keyfile.mjs';
const require=createRequire(import.meta.url),{ethers}=require('ethers'),{utils}=require('tronweb');

const KEY='11'.repeat(32),OWNER=deriveOwnerHex41(KEY),B='41'+'22'.repeat(20),NOW=1700000000000;
const REGISTRY='41'+'33'.repeat(20),CONTROLLER='41'+'44'.repeat(20),CODE_HASH='0x'+'ab'.repeat(32),AGENT_ID='0x'+'cd'.repeat(32);
const evm=h=>'0x'+h.slice(2);
const rawConfig=(over={})=>({registry:base58FromHex41(REGISTRY),runtimeHash:CODE_HASH,controller:base58FromHex41(CONTROLLER),agentId:AGENT_ID,grantId:'7',...over});

function fakeChain({status=0n,controller=evm(CONTROLLER),recipient='0x'+'00'.repeat(20),codeHash=CODE_HASH,failView=false}={}){
 const calls=[];let codeReads=0;
 return {calls,codeReads:()=>codeReads,
  runtimeHash:async hex41=>{codeReads++;assert.equal(hex41,REGISTRY);return codeHash;},
  view:async(target,iface,method,params)=>{assert.equal(target,REGISTRY);calls.push({method,params});if(failView)throw Error('triggerconstantcontract: network error ECONNRESET');
   if(method==='getGrant')return {owner:evm(OWNER),controller,token:evm(AGENT_TOKEN),recipient};
   if(method==='authorizationStatus')return status;
   throw Error('unexpected '+method);}};
}

test('should return null when no registry config is given so the agent keeps its local-only policy',()=>{assert.equal(normalizeAgentRegistryConfig(undefined),null);assert.equal(normalizeAgentRegistryConfig(null),null);});

test('should normalize base58 / hex41 addresses and string / number grant ids to the same config',()=>{
 const a=normalizeAgentRegistryConfig(rawConfig()),b=normalizeAgentRegistryConfig(rawConfig({registry:REGISTRY,controller:'0x'+CONTROLLER,grantId:7,agentId:AGENT_ID.toUpperCase().replace('0X','0x')}));
 assert.deepEqual(a,b);assert.equal(a.grantId,7n);assert.equal(a.registryHex41,REGISTRY);
});

test('should reject malformed config deterministically instead of disabling the gate',()=>{
 for(const over of [{grantId:0},{grantId:'0'},{grantId:'07'},{grantId:-1},{grantId:1.5},{grantId:''},{grantId:undefined},{agentId:'0x'+'00'.repeat(32)},{agentId:'cd'.repeat(32)},{runtimeHash:'0x1234'},{registry:''},{registry:undefined},{controller:'TNotAnAddress'}]){
  assert.throws(()=>normalizeAgentRegistryConfig(rawConfig(over)),{code:'AUTHORIZATION_CONFIG'},JSON.stringify(over));
 }
 assert.throws(()=>normalizeAgentRegistryConfig([]),{code:'AUTHORIZATION_CONFIG'});
 assert.throws(()=>normalizeAgentRegistryConfig('x'),{code:'AUTHORIZATION_CONFIG'});
 assert.throws(()=>createAgentAuthorizationGate({chain:fakeChain(),config:null}),{code:'AUTHORIZATION_CONFIG'});
});

test('should allow a transfer only when the registry answers OK for exactly these parameters',async()=>{
 const chain=fakeChain(),gate=createAgentAuthorizationGate({chain,config:normalizeAgentRegistryConfig(rawConfig())});
 assert.deepEqual(await gate.check({ownerHex41:OWNER,tokenHex41:AGENT_TOKEN,recipientHex41:B,amount:1000000n}),{grantId:'7',status:'OK'});
 const call=chain.calls.find(c=>c.method==='authorizationStatus');
 assert.deepEqual(call.params,[7n,evm(OWNER),AGENT_ID,evm(AGENT_TOKEN),evm(B),1000000n]);
});

test('should refuse with a specific reason for every non-OK status',async()=>{
 for(let i=1;i<AGENT_AUTHORIZATION_STATUS.length;i++){
  const gate=createAgentAuthorizationGate({chain:fakeChain({status:BigInt(i)}),config:normalizeAgentRegistryConfig(rawConfig())});
  await assert.rejects(gate.check({ownerHex41:OWNER,tokenHex41:AGENT_TOKEN,recipientHex41:B,amount:1n}),e=>e.code==='AUTHORIZATION'&&e.message.startsWith('链上授权不允许：'),AGENT_AUTHORIZATION_STATUS[i]);
 }
 const unknown=createAgentAuthorizationGate({chain:fakeChain({status:99n}),config:normalizeAgentRegistryConfig(rawConfig())});
 await assert.rejects(unknown.check({ownerHex41:OWNER,tokenHex41:AGENT_TOKEN,recipientHex41:B,amount:1n}),{code:'AUTHORIZATION',message:/未知状态/});
});

test('should fail closed when the chain cannot be read, the code differs or the controller is not the pinned one',async()=>{
 const params={ownerHex41:OWNER,tokenHex41:AGENT_TOKEN,recipientHex41:B,amount:1n};
 const config=normalizeAgentRegistryConfig(rawConfig());
 await assert.rejects(createAgentAuthorizationGate({chain:fakeChain({failView:true}),config}).check(params),{code:'AUTHORIZATION',message:/无法读取链上授权/});
 await assert.rejects(createAgentAuthorizationGate({chain:fakeChain({codeHash:'0x'+'ee'.repeat(32)}),config}).check(params),{code:'AUTHORIZATION',message:/链上代码与配置不符/});
 await assert.rejects(createAgentAuthorizationGate({chain:fakeChain({codeHash:null}),config}).check(params),{code:'AUTHORIZATION',message:/链上代码与配置不符/});
 await assert.rejects(createAgentAuthorizationGate({chain:{...fakeChain(),runtimeHash:async()=>{throw Error('jsonrpc HTTP 503');}},config}).check(params),{code:'AUTHORIZATION',message:/无法读取链上授权/});
 await assert.rejects(createAgentAuthorizationGate({chain:fakeChain({controller:'0x'+'55'.repeat(20)}),config}).check(params),{code:'AUTHORIZATION',message:/不是由配置的控制者登记/});
 for(const amount of [0n,-1n,1]){await assert.rejects(createAgentAuthorizationGate({chain:fakeChain(),config}).check({...params,amount}),{code:'AUTHORIZATION',message:/金额无效/});}
});

test('should verify the registry code once per gate but re-read the grant on every check',async()=>{
 const chain=fakeChain(),gate=createAgentAuthorizationGate({chain,config:normalizeAgentRegistryConfig(rawConfig())});
 const params={ownerHex41:OWNER,tokenHex41:AGENT_TOKEN,recipientHex41:B,amount:1n};
 await gate.check(params);await gate.check(params);
 assert.equal(chain.codeReads(),1);
 assert.equal(chain.calls.filter(c=>c.method==='authorizationStatus').length,2);
});

test('should preflight the grant with its own token and a probe recipient when the grant is open',async()=>{
 const chain=fakeChain(),gate=createAgentAuthorizationGate({chain,config:normalizeAgentRegistryConfig(rawConfig())});
 assert.deepEqual(await gate.preflight(OWNER),{grantId:'7',status:'OK'});
 const call=chain.calls.find(c=>c.method==='authorizationStatus');
 assert.deepEqual(call.params,[7n,evm(OWNER),AGENT_ID,evm(AGENT_TOKEN),'0x'+'00'.repeat(19)+'01',1n]);
 const fixed=fakeChain({recipient:evm(B)});await createAgentAuthorizationGate({chain:fixed,config:normalizeAgentRegistryConfig(rawConfig())}).preflight(OWNER);
 assert.equal(fixed.calls.find(c=>c.method==='authorizationStatus').params[4],evm(B));
 await assert.rejects(createAgentAuthorizationGate({chain:fakeChain({status:7n}),config:normalizeAgentRegistryConfig(rawConfig())}).preflight(OWNER),{code:'AUTHORIZATION',message:/授权已吊销/});
});

function tx(){const iface=new ethers.Interface(['function transfer(address,uint256) returns(bool)']);const t={visible:false,raw_data:{contract:[{parameter:{value:{owner_address:OWNER,contract_address:AGENT_TOKEN,data:iface.encodeFunctionData('transfer',['0x'+B.slice(2),2500000n]).slice(2)},type_url:'type.googleapis.com/protocol.TriggerSmartContract'},type:'TriggerSmartContract'}],ref_block_bytes:'0001',ref_block_hash:'11'.repeat(8),expiration:NOW+120000,timestamp:NOW,fee_limit:100000000}};const pb=utils.transaction.txJsonToPb(t);t.raw_data_hex=utils.transaction.txPbToRawDataHex(pb).toLowerCase();t.txID=ethers.sha256('0x'+t.raw_data_hex).slice(2);return t;}
const nileChain={assertChain:async()=>3448148188,getAccount:async()=>({address:OWNER,owner_permission:{threshold:1,keys:[{address:OWNER,weight:1}]},active_permission:[{id:2,threshold:1,keys:[{address:OWNER,weight:1}]}]}),http:async endpoint=>endpoint==='wallet/getnowblock'?{block_header:{raw_data:{number:1}}}:{blockID:'00'.repeat(8)+'11'.repeat(8)+'00'.repeat(16)}};

test('should pass the decoded recipient and raw amount of the signed bytes to the gate',async()=>{
 const seen=[];const signing=createAgentSigning({chain:nileChain,now:()=>NOW,authorization:{check:async p=>{seen.push(p);return {grantId:'7',status:'OK'};},preflight:async()=>({})}});
 const display=await signing.check(tx(),OWNER);
 assert.deepEqual(seen,[{ownerHex41:OWNER,tokenHex41:AGENT_TOKEN,recipientHex41:B,amount:2500000n}]);
 assert.equal(display.chainGrantId,'7');assert.equal(display.amount,'2.5');assert.equal(typeof signing.preflight,'function');
});

test('should refuse signing when the gate refuses and keep the old policy when no gate is configured',async()=>{
 const refusing=createAgentSigning({chain:nileChain,now:()=>NOW,authorization:{check:async()=>{throw Object.assign(Error('链上授权不允许：授权已过期'),{code:'AUTHORIZATION'});},preflight:async()=>({})}});
 await assert.rejects(refusing.check(tx(),OWNER),{code:'AUTHORIZATION'});
 const plain=createAgentSigning({chain:nileChain,now:()=>NOW});
 assert.equal(plain.preflight,null);assert.equal('chainGrantId' in await plain.check(tx(),OWNER),false);
});

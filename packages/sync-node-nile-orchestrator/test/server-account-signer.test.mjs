import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ServerAccountSigner, environmentSigningBackend } from '../src/server-account-signer.mjs';
import { fixture, OWNER, TO, TEST_KEY } from './fixture.mjs';
import { seal } from '../src/transaction.mjs';
import { NILE_USDT_HEX, transferData } from '../src/nile-usdt.mjs';

async function setup(t,override={}) {
 const f=fixture(),directory=fs.mkdtempSync(path.join(os.tmpdir(),'syncnode-server-signer-'));
 const policy={network:'nile',account:OWNER,recipients:[TO],maxTrxSun:100,maxUsdtUnits:1000000,maxFeeSun:10000000,reservedFeeSun:1000000,maxSignatures:2,expiresAt:f.clock.now+300000,...override};
 const backend=environmentSigningBackend({account:OWNER,env:{TEST_KEY},variable:'TEST_KEY'});
 let calls=0;const sign=backend.sign;backend.sign=async tx=>{calls++;return sign(tx);};
 let signer;const open=()=>signer=new ServerAccountSigner({directory,node:f.node,backend,policy,now:()=>f.clock.now});open();
 t.after(()=>{signer.close();fs.rmSync(directory,{recursive:true,force:true});});
 const tx=await f.node.build('TransferContract',{owner_address:OWNER,to_address:TO,amount:1});
 return {...f,directory,policy,backend,tx,open,get signer(){return signer;},get calls(){return calls;}};
}
test('server signer signs offline, persists evidence, deduplicates after restart without key on disk',async t=>{
 const f=await setup(t),request={requestId:'request-0001',tx:f.tx};
 const result=await f.signer.sign(request);assert.equal(result.state,'signed');assert.deepEqual(result.signers,[OWNER]);
 assert.equal(result.broadcastEnabled,false);assert.equal(result.signed.txID,f.tx.txID);
 f.signer.close();f.open();assert.equal((await f.signer.sign(request)).evidenceId,result.evidenceId);assert.equal(f.calls,1);
 assert.equal(fs.readFileSync(path.join(f.directory,'nile-transfer-trial.jsonl'),'utf8').includes(TEST_KEY),false);
 assert.equal(f.node.submitCount,0);
});
test('server signer refuses excess amounts, unknown recipients, permission updates and signed inputs',async t=>{
 const f=await setup(t);
 const make=async(to,amount)=>f.node.build('TransferContract',{owner_address:OWNER,to_address:to,amount});
 await assert.rejects(f.signer.sign({requestId:'request-0001',tx:await make(TO,101)}),/amount/);
 await assert.rejects(f.signer.sign({requestId:'request-0001',tx:await make(OWNER,1)}),/whitelisted/);
 const tx=structuredClone(f.tx);tx.raw_data.contract[0].type='AccountPermissionUpdateContract';
 await assert.rejects(f.signer.sign({requestId:'request-0001',tx}),/not enabled/);
 const vote=structuredClone(f.tx);vote.raw_data.contract[0].type='VoteWitnessContract';
 await assert.rejects(f.signer.sign({requestId:'request-0001',tx:vote}),/Contract type/);
 await assert.rejects(f.signer.sign({requestId:'request-0001',tx:await f.wallet.sign(f.tx)}),/Unsigned/);assert.equal(f.calls,0);
});
test('pinned tightening permission update is signed without confirmation, once per policy',async t=>{
 const f0=fixture(),f=await setup(t,{permissionTarget:f0.target});
 const build=target=>f.node.build('AccountPermissionUpdateContract',{owner_address:OWNER,...target});
 const result=await f.signer.sign({requestId:'request-perm',tx:await build(f0.target)});
 assert.equal(result.state,'signed');assert.deepEqual(result.signers,[OWNER]);assert.equal(result.expected.type,'AccountPermissionUpdateContract');
 assert.equal(result.broadcastEnabled,false);assert.equal(f.node.submitCount,0);
 f.clock.now+=1000;
 await assert.rejects(f.signer.sign({requestId:'request-again',tx:await build(f0.target)}),/already reserved/);
 assert.equal(f.calls,1);
});
test('permission update differing from the pinned target is refused before backend signing',async t=>{
 const f0=fixture(),f=await setup(t,{permissionTarget:f0.target});
 const build=target=>f.node.build('AccountPermissionUpdateContract',{owner_address:OWNER,...target});
 const wider=structuredClone(f0.target);wider.actives[0].operations='07'+'00'.repeat(31);
 await assert.rejects(f.signer.sign({requestId:'request-wide',tx:await build(wider)}),/differs from proposal/);
 const newOwner=structuredClone(f0.target);newOwner.owner.keys=[{address:TO,weight:1}];
 await assert.rejects(f.signer.sign({requestId:'request-owner',tx:await build(newOwner)}),/differs from proposal/);
 assert.equal(f.calls,0);
});
test('policy target that expands or replaces the owner is refused at signing time',async t=>{
 const f0=fixture();
 const expanding=structuredClone(f0.target);expanding.actives[0].operations='07'+'00'.repeat(31);
 const f=await setup(t,{permissionTarget:expanding});
 const tx=await f.node.build('AccountPermissionUpdateContract',{owner_address:OWNER,...expanding});
 await assert.rejects(f.signer.sign({requestId:'request-expand',tx}),/expansion/);
 const owner=structuredClone(f0.target);owner.owner.keys=[{address:TO,weight:1}];
 const g=await setup(t,{permissionTarget:owner});
 await assert.rejects(g.signer.sign({requestId:'request-owner',tx:await g.node.build('AccountPermissionUpdateContract',{owner_address:OWNER,...owner})}),/Owner\/witness/);
 assert.equal(f.calls+g.calls,0);
});
test('server signer enforces durable quota, request identity and transaction deduplication',async t=>{
 const f=await setup(t,{maxSignatures:1});await f.signer.sign({requestId:'request-0001',tx:f.tx});
 const changed=await f.node.build('TransferContract',{owner_address:OWNER,to_address:TO,amount:2});
 await assert.rejects(f.signer.sign({requestId:'request-0001',tx:changed}),/content differs/);
 f.signer.close();f.open();await assert.rejects(f.signer.sign({requestId:'request-0002',tx:changed}),/quota/);assert.equal(f.calls,1);
});
test('backend failure remains reserved across restart and is never automatically signed again',async t=>{
 const f=await setup(t);f.backend.sign=async()=>{throw Error('sensitive backend message');};
 await assert.rejects(f.signer.sign({requestId:'request-0001',tx:f.tx}),/reservation retained/);
 f.signer.close();f.open();await assert.rejects(f.signer.sign({requestId:'request-0001',tx:f.tx}),/outcome unknown/);
});
test('Nile identity and expiry are checked before backend signing',async t=>{
 const f=await setup(t);f.node.identity=async()=> 'mainnet';
 await assert.rejects(f.signer.sign({requestId:'request-0001',tx:f.tx}),/network/);assert.equal(f.calls,0);
 f.clock.now+=400000;await assert.rejects(f.signer.sign({requestId:'request-0001',tx:f.tx}),/expired/);
});
test('only canonical pinned USDT transfer with capped fee is signed',async t=>{
 const f=await setup(t);
 const tx=seal({...f.tx.raw_data,fee_limit:9000000,contract:[{type:'TriggerSmartContract',parameter:{type_url:'type.googleapis.com/protocol.TriggerSmartContract',value:{owner_address:OWNER,contract_address:NILE_USDT_HEX,data:transferData(TO,1000000),call_value:0}}}]});
 assert.equal((await f.signer.sign({requestId:'request-usdt',tx})).state,'signed');assert.equal(f.node.submitCount,0);
 const excessive=seal({...tx.raw_data,fee_limit:10000000});
 await assert.rejects(f.signer.sign({requestId:'request-more',tx:excessive}),/fee limit/);
});
test('backend environment must match independent configured account',()=>{
 assert.throws(()=>environmentSigningBackend({account:TO,env:{KEY:TEST_KEY},variable:'KEY'}),/Independent/);
 assert.throws(()=>environmentSigningBackend({account:OWNER,env:{}}),/Missing/);
});

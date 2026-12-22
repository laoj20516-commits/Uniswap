import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { SimulationRelay, NileRelay, relayConfirmation, dispatchConfirmation } from '../src/simulation-relay.mjs';
import { NileTrialNode } from '../src/nile-transfer-trial.mjs';
import { NileNode } from '../src/nile.mjs';
import { fixture, OWNER, TO } from './fixture.mjs';
import { hash, copy, NILE_GENESIS, NILE_ORIGIN } from '../src/policy.mjs';
async function setup(t){
 const f=fixture(),directory=fs.mkdtempSync(path.join(os.tmpdir(),'syncnode-relay-'));
 const expected={type:'TransferContract',value:{owner_address:OWNER,to_address:TO,amount:1}};
 const tx=await f.wallet.sign(await f.node.build(expected.type,expected.value));
 let relay;const open=()=>relay=new SimulationRelay({directory,node:f.node,now:()=>f.clock.now,timeoutMs:20});open();
 t.after(()=>{relay.close();fs.rmSync(directory,{recursive:true,force:true});});
 return {...f,directory,expected,tx,open,get relay(){return relay;},confirmation:`RELAY ${tx.txID} ${hash(expected)}`};
}
test('explicit confirmation, content and signature validation precede durable enqueue',async t=>{
 const f=await setup(t);
 await assert.rejects(f.relay.enqueue({...f,confirmation:'yes'}),/confirmation/);
 await assert.rejects(f.relay.enqueue({...f,expected:{...f.expected,value:{...f.expected.value,amount:2}}}),/confirmation/);
 const tx=structuredClone(f.tx);tx.raw_data.contract[0].parameter.value.amount=2;
 await assert.rejects(f.relay.enqueue({...f,tx}),/differs|mismatch/);
 const unsigned=structuredClone(f.tx);delete unsigned.signature;
 await assert.rejects(f.relay.enqueue({...f,tx:unsigned}),/signature/);
 assert.equal(Object.keys(f.relay.status().entries).length,0);
});
test('deduplicates and persists queue across restart; dispatch once and solid readback',async t=>{
 const f=await setup(t);await f.relay.enqueue(f);await f.relay.enqueue(f);
 f.relay.close();f.open();assert.equal(f.relay.status(f.tx.txID).state,'queued');
 assert.equal((await f.relay.dispatch(f.tx.txID)).state,'pending');
 await f.relay.dispatch(f.tx.txID);assert.equal(f.node.submitCount,1);
 assert.equal((await f.relay.reconcile(f.tx.txID)).state,'verified');
 f.relay.close();f.open();assert.equal(f.relay.status(f.tx.txID).state,'verified');
});
test('timeout after dispatch persists unknown state; restart reconciles without resending',async t=>{
 const f=await setup(t);await f.relay.enqueue(f);
 // Simulate lost acknowledgement by stalling the receipt read, then recover the node.
 await f.relay.dispatch(f.tx.txID);const receipt=f.node.receipt;
 f.node.receipt=()=>new Promise(()=>{});
 const result=await f.relay.reconcile(f.tx.txID);assert.match(result.lastError,/timeout/);
 f.relay.close();f.open();f.node.receipt=receipt;
 assert.equal((await f.relay.reconcile(f.tx.txID)).state,'verified');assert.equal(f.node.submitCount,1);
});
test('expired queue is never submitted and real transports are rejected',async t=>{
 const f=await setup(t);await f.relay.enqueue(f);f.clock.now+=120000;
 await assert.rejects(f.relay.dispatch(f.tx.txID),/expiry/);assert.equal(f.node.submitCount,0);
 assert.throws(()=>new SimulationRelay({directory:f.directory,node:{broadcast(){throw Error('must not call');}}}),/SIMULATION_ONLY/);
});

test('lost submission acknowledgement never causes automatic retry after restart',async t=>{
 const f=await setup(t);await f.relay.enqueue(f);f.relay.close();
 const delayed=new SimulationRelay({directory:f.directory,node:f.node,now:()=>f.clock.now,timeoutMs:5,simulatedAckDelayMs:40});
 try {
  const result=await delayed.dispatch(f.tx.txID);assert.equal(result.state,'submission-unknown');assert.equal(result.attempts,1);
 }finally{delayed.close();}
 f.open();assert.equal((await f.relay.dispatch(f.tx.txID)).state,'submission-unknown');
 assert.equal((await f.relay.reconcile(f.tx.txID)).state,'verified');assert.equal(f.node.submitCount,1);
});

// Emulates only the fixed Nile endpoints NileTrialNode calls; any other URL fails the test.
function fakeNile(account,{onBroadcast}={}) {
 const urls=[],broadcasts=[];let landed=null;
 const routes={
  'walletsolidity/getblockbynum':()=>({blockID:NILE_GENESIS}),
  'walletsolidity/getaccount':()=>copy(account),
  'wallet/broadcasttransaction':body=>{broadcasts.push(body);landed=body;return onBroadcast?onBroadcast(body):{result:true,txid:body.txID};},
  'walletsolidity/gettransactionbyid':({value})=>landed?.txID===value?{...copy(landed),ret:[{contractRet:'SUCCESS'}]}:{},
  'walletsolidity/gettransactioninfobyid':({value})=>landed?.txID===value?{id:value,blockNumber:101,fee:1000}:{},
  'walletsolidity/getnowblock':()=>({block_header:{raw_data:{number:200}}}),
 };
 const fetchImpl=async(url,init)=>{
  urls.push(url);assert.ok(url.startsWith(`${NILE_ORIGIN}/`),url);
  const route=routes[url.slice(NILE_ORIGIN.length+1)];assert.ok(route,`unexpected Nile route ${url}`);
  return new Response(JSON.stringify(await route(JSON.parse(init.body))),{headers:{'content-type':'application/json'}});
 };
 return {fetchImpl,urls,broadcasts};
}
async function nileSetup(t,{onBroadcast,allowedAccount=OWNER}={}) {
 const f=fixture(),directory=fs.mkdtempSync(path.join(os.tmpdir(),'syncnode-nile-relay-'));
 const expected={type:'TransferContract',value:{owner_address:OWNER,to_address:TO,amount:1}};
 const tx=await f.wallet.sign(await f.node.build(expected.type,expected.value));
 const nile=fakeNile(f.account,{onBroadcast});
 let relay=null;
 const open=()=>relay=new NileRelay({directory,node:new NileTrialNode({fetchImpl:nile.fetchImpl}),enableRealBroadcast:true,allowedAccount,now:()=>f.clock.now,timeoutMs:50});
 t.after(()=>{relay?.close();fs.rmSync(directory,{recursive:true,force:true});});
 return {...f,...nile,directory,expected,tx,open,get relay(){return relay;},confirmation:relayConfirmation(tx.txID,expected)};
}

test('NileRelay cannot exist without the explicit flag, the fixed Nile node and a pinned account',async t=>{
 const f=await nileSetup(t);const node=new NileTrialNode({fetchImpl:f.fetchImpl});
 assert.throws(()=>new NileRelay({directory:f.directory,node,allowedAccount:OWNER}),/REAL_BROADCAST_DISABLED/);
 assert.throws(()=>new NileRelay({directory:f.directory,node,enableRealBroadcast:'yes',allowedAccount:OWNER}),/REAL_BROADCAST_DISABLED/);
 assert.throws(()=>new NileRelay({directory:f.directory,node:f.node,enableRealBroadcast:true,allowedAccount:OWNER}),/NileTrialNode/);
 assert.throws(()=>new NileRelay({directory:f.directory,node:new NileNode({fetchImpl:f.fetchImpl}),enableRealBroadcast:true,allowedAccount:OWNER}),/NileTrialNode/);
 assert.throws(()=>new NileRelay({directory:f.directory,node,enableRealBroadcast:true}),/pinned account/);
 assert.throws(()=>new SimulationRelay({directory:f.directory,node}),/SIMULATION_ONLY/);
 assert.equal(f.broadcasts.length,0);
});

test('NileRelay needs RELAY and BROADCAST confirmations, submits once to the fixed node and verifies by solid readback',async t=>{
 const f=await nileSetup(t);f.open();
 await assert.rejects(f.relay.enqueue({...f,confirmation:`RELAY ${f.tx.txID}`}),/confirmation/);
 assert.equal((await f.relay.enqueue(f)).state,'queued');
 await assert.rejects(f.relay.dispatch(f.tx.txID),/broadcast confirmation/);
 await assert.rejects(f.relay.dispatch(f.tx.txID,'BROADCAST yes'),/broadcast confirmation/);
 assert.equal(f.broadcasts.length,0);
 assert.equal((await f.relay.dispatch(f.tx.txID,dispatchConfirmation(f.tx.txID))).state,'pending');
 assert.equal((await f.relay.dispatch(f.tx.txID,dispatchConfirmation(f.tx.txID))).state,'pending');
 assert.equal(f.broadcasts.length,1);assert.deepEqual(f.broadcasts[0].signature,f.tx.signature);
 assert.equal((await f.relay.reconcile(f.tx.txID)).state,'verified');
 assert.equal(f.urls.filter(u=>u.endsWith('/wallet/broadcasttransaction')).length,1);
});

test('NileRelay persists an unknown outcome when the broadcast response is lost and never resends after restart',async t=>{
 const f=await nileSetup(t,{onBroadcast:()=>{throw Error('socket hang up');}});f.open();
 await f.relay.enqueue(f);
 const lost=await f.relay.dispatch(f.tx.txID,dispatchConfirmation(f.tx.txID));
 assert.equal(lost.state,'submission-unknown');assert.equal(lost.attempts,1);assert.match(lost.lastError,/Nile|socket|HTTP|Error/);
 f.relay.close();f.open();
 assert.equal((await f.relay.dispatch(f.tx.txID,dispatchConfirmation(f.tx.txID))).state,'submission-unknown');
 assert.equal((await f.relay.reconcile(f.tx.txID)).state,'verified');
 assert.equal(f.broadcasts.length,1);
});

test('NileRelay rejects transactions from any account other than the pinned one',async t=>{
 const f=await nileSetup(t,{allowedAccount:TO});f.open();
 await assert.rejects(f.relay.enqueue(f),/relay account/);
 assert.equal(Object.keys(f.relay.status().entries).length,0);
});

test('a simulation journal can never be reopened as a real relay',async t=>{
 const f=await nileSetup(t);
 const sim=new SimulationRelay({directory:f.directory,node:f.node,now:()=>f.clock.now});
 try{await sim.enqueue(f);}finally{sim.close();}
 assert.throws(()=>f.open(),/simulation mode/);
});

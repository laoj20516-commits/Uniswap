import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NileTransferTrial, TrialJournal } from '../src/nile-transfer-trial.mjs';
import { fixture, OWNER, TO } from './fixture.mjs';
import { copy } from '../src/policy.mjs';
import {seal,relayConfirmation} from '../src/transaction.mjs';
import {NILE_USDT_HEX,NILE_USDT_CODE_SHA256,addressWord,transferData,TRANSFER_TOPIC} from '../src/nile-usdt.mjs';
import {requestReviewedTrialSignature} from '../src/wallet/trial-signing.mjs';

function setup(t, enableBroadcast = false) {
  const f=fixture(); let submitted=null, calls=0,current=copy(f.account);
  f.node.parameters=async()=>({chainParameter:[{key:'getTransactionFee',value:1000},{key:'getEnergyFee',value:100},{key:'getUpdateAccountPermissionFee',value:100000000}]});
  f.node.account=async owner=>owner===TO?{address:TO,type:'Normal',balance:1}:copy(current);
  f.node.solidAccount=async()=>copy(current);
  f.node.tokenState=async()=>({codeSha256:NILE_USDT_CODE_SHA256,balanceOf:'100000000'});
  f.node.simulateUsdt=async()=>({energyUsed:1000,returnData:['0'.repeat(64)]});
  f.node.buildUsdt=async(owner,to,amount,limit)=>{const tx=await f.node.build('TriggerSmartContract',{owner_address:owner,contract_address:NILE_USDT_HEX,data:transferData(to,amount),call_value:0});return seal({...tx.raw_data,fee_limit:limit});};
  f.node.submitTrial=async tx=>{calls++;submitted=copy(tx);const c=tx.raw_data.contract[0];if(c.type==='AccountPermissionUpdateContract'){current.owner_permission=copy(c.parameter.value.owner);current.active_permission=copy(c.parameter.value.actives);}return {result:true,txid:tx.txID};};
  f.node.transaction=async id=>submitted?.txID===id?{...copy(submitted),ret:[{contractRet:'SUCCESS'}]}:{};
  f.node.receipt=async id=>submitted?.txID===id?{id,blockNumber:100,fee:1000,...(submitted.raw_data.contract[0].type==='TriggerSmartContract'?{log:[{address:NILE_USDT_HEX.slice(2),topics:[TRANSFER_TOPIC,addressWord(OWNER),addressWord(TO)],data:BigInt(1000000).toString(16).padStart(64,'0')}]}:{})}:{};
  const base=fileURLToPath(new URL('../cache/',import.meta.url));fs.mkdirSync(base,{recursive:true});
  const dir=fs.mkdtempSync(path.join(base,'trial-test-'));let journal=new TrialJournal(dir);
  const make=()=>new NileTransferTrial({node:f.node,journal,enableBroadcast,now:()=>f.clock.now});
  let trial=make();
  t.after(()=>{journal.close();assert.ok(dir.startsWith(path.join(base,'trial-test-')));fs.rmSync(dir,{recursive:true,force:true});});
  return {...f,dir,trial,params:{account:OWNER,to:TO,amountSun:'1000000',feeBudgetSun:'1000000',requestId:'trial-0001'},
    count:()=>calls,reopen:()=>{journal.close();journal=new TrialJournal(dir);trial=make();return trial;}};
}
async function signed(f) {
  const p=await f.trial.prepare(f.params);
  const intent=await f.trial.beginSign(`SIGN ${p.tx.txID}`);
  const tx=await f.wallet.sign(intent.tx);await f.trial.acceptSigned(tx);return p.tx.txID;
}
test('opt-in trial requires separate confirmations, verifies signature, submits once and reads solid receipt',async t=>{
  const f=setup(t,true);const id=await signed(f);
  assert.equal(f.trial.status().realSignatureVerified,true);assert.equal(f.count(),0);
  await assert.rejects(f.trial.broadcast('yes'),/Explicit/);
  await f.trial.broadcast(`BROADCAST ${id}`);assert.equal(f.count(),1);
  assert.equal(f.trial.status().realBroadcastVerified,false);
  const result=await f.trial.reconcile();assert.equal(result.state,'verified');assert.equal(result.realBroadcastVerified,true);
  assert.equal(result.actualFeeSun,1000);assert.equal(result.signed,undefined);
  await assert.rejects(f.trial.broadcast(`BROADCAST ${id}`),/unavailable/);assert.equal(f.count(),1);
});
test('relay hand-off needs the proposal-bound confirmation, never submits, and blocks cancel until resolved',async t=>{
  const f=setup(t);const id=await signed(f);
  const s=f.trial.status();assert.equal(s.relayConfirmation,relayConfirmation(id,s.expected));
  await assert.rejects(f.trial.relayCandidate(`RELAY ${id}`),/confirmation/);
  const candidate=await f.trial.relayCandidate(s.relayConfirmation);
  assert.equal(candidate.tx.txID,id);assert.equal(candidate.tx.signature.length,1);assert.equal(f.count(),0);
  await assert.rejects(f.trial.markRelayed('0'.repeat(64)),/No matching/);
  assert.equal((await f.trial.markRelayed(id)).state,'relayed');
  assert.equal((await f.trial.markRelayed(id)).state,'relayed');
  assert.equal(f.trial.status().relayConfirmation,undefined);
  await assert.rejects(f.trial.cancel(),/Cannot cancel/);
  await assert.rejects(f.trial.prepare({...f.params,requestId:'trial-0002'}),/unresolved/);
  assert.equal(f.reopen().status().state,'relayed');
});
test('a relayed transaction is verified by the trial readback once it lands',async t=>{
  const f=setup(t);const id=await signed(f);
  const candidate=await f.trial.relayCandidate(f.trial.status().relayConfirmation);await f.trial.markRelayed(id);
  assert.equal((await f.trial.reconcile()).state,'relayed');
  await f.node.submitTrial(candidate.tx);
  const result=await f.trial.reconcile();assert.equal(result.state,'verified');assert.equal(result.realBroadcastVerified,true);assert.equal(result.actualFeeSun,1000);
});
test('a relayed transaction absent from the solid chain well past expiry becomes expired and unblocks a new preview',async t=>{
  const f=setup(t);const id=await signed(f);
  await f.trial.relayCandidate(f.trial.status().relayConfirmation);await f.trial.markRelayed(id);
  const expiration=f.trial.status().tx.raw_data.expiration;
  f.clock.now=expiration+60000;assert.equal((await f.trial.reconcile()).state,'relayed');
  f.clock.now=expiration+300001;assert.equal((await f.trial.reconcile()).state,'expired');
  assert.equal((await f.trial.prepare({...f.params,requestId:'trial-0002'})).state,'preview');
  assert.equal(f.count(),0);
});
test('trial broadcast defaults to disabled even with a valid signature',async t=>{
  const f=setup(t);const id=await signed(f);await assert.rejects(f.trial.broadcast(`BROADCAST ${id}`),/disabled/);assert.equal(f.count(),0);
});
test('durable unknown outcome blocks resubmission after restart',async t=>{
  const f=setup(t,true);const id=await signed(f);let calls=0;
  f.node.submitTrial=async()=>{calls++;throw Error('timeout');};
  await assert.rejects(f.trial.broadcast(`BROADCAST ${id}`),/timeout/);
  const restored=f.reopen();assert.equal(restored.status().state,'submission-unknown');
  await assert.rejects(restored.broadcast(`BROADCAST ${id}`),/unavailable/);
  await assert.rejects(restored.prepare({...f.params,requestId:'trial-0002'}),/unresolved/);
  assert.equal((await restored.reconcile()).state,'submission-unknown');assert.equal(calls,1);
});
test('durable journal prevents a second process and refuses corrupted records',async t=>{
  const f=setup(t);await f.trial.prepare(f.params);
  assert.throws(()=>new TrialJournal(f.dir),/EEXIST/);
  const file=path.join(f.dir,'nile-transfer-trial.jsonl');fs.appendFileSync(file,'incomplete');
  assert.throws(()=>f.reopen(),/Incomplete/);
});
test('budget failure and unactivated recipient stop before signing or broadcasting',async t=>{
  const f=setup(t,true);await assert.rejects(f.trial.prepare({...f.params,feeBudgetSun:'1'}),/budget/);
  const read=f.node.account;f.node.account=async a=>a===TO?{}:read(a);
  await assert.rejects(f.trial.prepare(f.params),/activated/);assert.equal(f.count(),0);
});
test('changed signed body and permission race cannot reach broadcast',async t=>{
  const f=setup(t,true);const p=await f.trial.prepare(f.params);const {tx}=await f.trial.beginSign(`SIGN ${p.tx.txID}`);
  tx.raw_data.contract[0].parameter.value.amount=2;
  await assert.rejects(f.trial.acceptSigned(await f.wallet.sign(tx)),/differs/);assert.equal(f.count(),0);
  await f.trial.cancel();await assert.rejects(f.trial.prepare(f.params),/already used/);
});
test('expired signed transaction cannot broadcast after restart',async t=>{
  const f=setup(t,true);const id=await signed(f);f.clock.now+=60001;const restored=f.reopen();
  await assert.rejects(restored.broadcast(`BROADCAST ${id}`),/expiry/);assert.equal(f.count(),0);
});

test('pinned 1 USDT constructs transfer only, binds fee_limit and accepts false return only with exact solid Transfer',async t=>{
  const f=setup(t,true);f.params={...f.params,asset:'NILE_USDT',feeBudgetSun:'200000000'};
  const id=await signed(f);const p=f.trial.status();
  assert.equal(p.expected.value.contract_address,NILE_USDT_HEX);assert.equal(p.expected.value.data,transferData(TO,'1000000'));
  assert.equal(p.tx.raw_data.fee_limit,199000000);assert.equal(p.preflight.simulation.returnData[0],'0'.repeat(64));
  await f.trial.broadcast(`BROADCAST ${id}`);assert.equal((await f.trial.reconcile()).state,'verified');
});
test('USDT missing or wrong Transfer events never verify even when execution succeeds',async t=>{
  const f=setup(t,true);f.params={...f.params,asset:'NILE_USDT',feeBudgetSun:'200000000'};
  const id=await signed(f);await f.trial.broadcast(`BROADCAST ${id}`);
  const receipt=f.node.receipt;
  f.node.receipt=async id=>({...await receipt(id),log:[]});await assert.rejects(f.trial.reconcile(),/exactly one/);
  f.node.receipt=async id=>{const r=await receipt(id);r.log[0].topics[2]=addressWord(OWNER);return r;};
  await assert.rejects(f.trial.reconcile(),/differs/);assert.equal(f.trial.status().realBroadcastVerified,false);
});
test('USDT wrong bytecode, insufficient token balance and amounts other than 1 are refused',async t=>{
  const f=setup(t);const p={...f.params,asset:'NILE_USDT',feeBudgetSun:'200000000'};
  await assert.rejects(f.trial.prepare({...p,amountSun:'1'}),/exactly 1/);
  f.node.tokenState=async()=>({codeSha256:'0'.repeat(64),balanceOf:'100000000'});
  await assert.rejects(f.trial.prepare(p),/pinned/);
  f.node.tokenState=async()=>({codeSha256:NILE_USDT_CODE_SHA256,balanceOf:'999999'});
  await assert.rejects(f.trial.prepare(p),/balance/);assert.equal(f.count(),0);
});
test('permission changes preserve owner and keys, require a real restriction, and block transfer until solid',async t=>{
  const f=setup(t,true);const p={...f.params,asset:'PERMISSION',feeBudgetSun:'200000000',target:f.target};
  await assert.rejects(f.trial.prepare({...p,target:{owner:f.account.owner_permission,actives:f.account.active_permission}}),/No permission change/);
  const preview=await f.trial.prepare(p);assert.equal(preview.expected.type,'AccountPermissionUpdateContract');
  const tx=await f.trial.beginSign(`SIGN ${preview.tx.txID}`);await f.trial.acceptSigned(await f.wallet.sign(tx.tx));
  await f.trial.broadcast(`BROADCAST ${preview.tx.txID}`);
  await assert.rejects(f.trial.prepare({...f.params,requestId:'trial-next'}),/unresolved/);
  const verified=await f.trial.reconcile();assert.equal(verified.state,'verified');assert.equal(verified.permissionAcceptance.txID,preview.tx.txID);
  const next=await f.trial.prepare({...f.params,requestId:'trial-next',asset:'NILE_USDT',feeBudgetSun:'200000000'});
  assert.equal(next.feeBudgetSun,199999000);assert.equal(next.spentFeeSun,1000);
});
test('self-transfer must be explicit; inspected account is read-only and a zero TRX balance blocks paid trials',async t=>{
  const f=setup(t);const same={...f.params,to:OWNER};
  await assert.rejects(f.trial.prepare(same),/Self-transfer/);
  const account=await f.trial.inspectAccount(OWNER);assert.equal(account.readOnly,true);assert.equal(f.trial.status().state,'idle');
  f.node.account=async a=>({...(a===TO?{address:TO}:f.account),balance:0});
  await assert.rejects(f.trial.prepare(f.params),/available 0 SUN/);assert.equal(f.count(),0);
});

test('restored previews remain bound to the startup-authorized account before signing',async t=>{
  const f=setup(t,true);const preview=await f.trial.prepare(f.params);const id=preview.tx.txID;
  const journal={load:()=>copy(preview),save:()=>{throw Error('Should not save');}};
  const constrained=new NileTransferTrial({node:f.node,journal,enableBroadcast:true,now:()=>f.clock.now,allowedAccount:TO});
  await assert.rejects(constrained.inspectAccount(OWNER),/authorized local account/);
  await assert.rejects(constrained.beginSign(`SIGN ${id}`),/authorized local account/);
  // The original flow remains unaffected; no submit has been attempted.
  assert.equal(f.trial.status().tx.txID,id);assert.equal(f.count(),0);
});

function signingApi(trial){return async(route,data)=>{
  if(route==='state')return trial.status();if(route==='sign-intent')return trial.beginSign(data.confirmation);
  if(route==='signed')return trial.acceptSigned(data.tx);if(route==='sign-failed')return trial.failSigning(data.txID,data.reason);
  throw Error('Unexpected API route: '+route);
};}
test('reviewed button flow requests one wallet signature, verifies it and never broadcasts automatically',async t=>{
  const f=setup(t,true);const p=await f.trial.prepare(f.params);
  const result=await requestReviewedTrialSignature({wallet:f.wallet,api:signingApi(f.trial),reviewedTransactionId:p.tx.txID});
  assert.equal(result.state,'signed');assert.equal(result.realSignatureVerified,true);assert.equal(f.wallet.calls,1);assert.equal(f.count(),0);
  await assert.rejects(requestReviewedTrialSignature({wallet:f.wallet,api:signingApi(f.trial),reviewedTransactionId:p.tx.txID}));assert.equal(f.wallet.calls,1);
});
test('wallet rejection records a stopped signature, permits cancellation and does not retry',async t=>{
  const f=setup(t);const p=await f.trial.prepare(f.params);let calls=0;f.wallet.sign=async()=>{calls++;throw Error('Confirmation declined by user');};
  await assert.rejects(requestReviewedTrialSignature({wallet:f.wallet,api:signingApi(f.trial),reviewedTransactionId:p.tx.txID}),/declined/);
  assert.equal(f.trial.status().state,'stopped');assert.equal(f.trial.status().realSignatureVerified,false);assert.equal(calls,1);assert.equal(f.count(),0);
  assert.equal((await f.trial.cancel()).state,'cancelled');
});
test('trial sign confirmation rejects evidence and resource proposal strings',async t=>{
  const f=setup(t);const p=await f.trial.prepare(f.params);
  await assert.rejects(f.trial.beginSign(`EVIDENCE message ${'ab'.repeat(32)}`),/Explicit transaction sign confirmation/);
  await assert.rejects(f.trial.beginSign(`RESOURCE-SIGN freeze ${p.tx.txID}`),/Explicit transaction sign confirmation/);
  assert.equal(f.trial.status().state,'preview');assert.equal(f.wallet.calls,0);assert.equal(f.count(),0);
});
test('stale preview consent and account switches cannot be accepted as verified signatures',async t=>{
  const f=setup(t);const p=await f.trial.prepare(f.params);
  await assert.rejects(requestReviewedTrialSignature({wallet:f.wallet,api:signingApi(f.trial),reviewedTransactionId:'0'.repeat(64)}),/预览/);assert.equal(f.wallet.calls,0);
  const original=f.wallet.sign;f.wallet.sign=async tx=>{const signed=await original(tx);f.wallet.context=async()=>({network:'nile',account:TO});return signed;};
  await assert.rejects(requestReviewedTrialSignature({wallet:f.wallet,api:signingApi(f.trial),reviewedTransactionId:p.tx.txID}),/发生变化/);
  assert.equal(f.trial.status().state,'stopped');assert.equal(f.count(),0);
});

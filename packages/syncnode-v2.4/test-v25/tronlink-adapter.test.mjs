import test from 'node:test';import assert from 'node:assert/strict';
import {connectTronLink} from '../web/v25/tronlink.mjs';
const genesis='0000000000000000d698d4192c56cb6be724a558448e2684802de4d6cd8690dc';
function fixture(){const wallet={defaultAddress:{base58:'TEST-OWNER'},trx:{getBlock:async()=>({blockID:genesis}),signMessageV2:async()=> 'signature',sign:async tx=>tx}};return{tronLink:{request:async()=>({code:200})},tronWeb:wallet};}
test('provider may inject after connection; network and wallet drift are checked',async()=>{
 const scope=fixture();const wallet=scope.tronWeb;delete scope.tronWeb;scope.tronLink.request=async()=>{scope.tronWeb=wallet;return{code:'200'};};
 const adapter=await connectTronLink(scope);assert.equal(adapter.owner,'TEST-OWNER');assert.equal(await adapter.signMessage('test'),'signature');
 wallet.defaultAddress.base58='OTHER';await assert.rejects(()=>adapter.signMessage('test'),/切换/);
 const wrong=fixture();wrong.tronWeb.trx.getBlock=async()=>({blockID:'0'.repeat(64)});await assert.rejects(()=>connectTronLink(wrong),/Nile/);
 for(const empty of [undefined,'']){const locked=fixture();locked.tronLink.request=async()=>empty;await assert.rejects(()=>connectTronLink(locked),/已锁定/);}
 const queued=fixture();queued.tronLink.request=async()=>({code:4000});await assert.rejects(()=>connectTronLink(queued),/待处理/);
 const steps=[];await connectTronLink(fixture(),{onStep:text=>steps.push(text)});assert.equal(steps.length,2);assert.match(steps[0],/请求连接.*解锁或连接窗口/);assert.match(steps[1],/TEST-OWNER.*创世块/);
 const modern=fixture();let legacyCalls=0;modern.tronLink.request=async()=>{legacyCalls++;return '';};const modernWallet=modern.tronWeb;delete modern.tronWeb;
 modern.tron={request:async({method})=>{assert.equal(method,'eth_requestAccounts');modern.tron.tronWeb=modernWallet;return['TEST-OWNER'];}};
 assert.equal((await connectTronLink(modern)).owner,'TEST-OWNER');assert.equal(legacyCalls,0);
 const denied=fixture();denied.tron={request:async()=>{throw Object.assign(Error('User rejected the request.'),{code:4001});}};await assert.rejects(()=>connectTronLink(denied),/拒绝（4001）/);
 const drift=fixture();drift.tron={request:async()=>['OTHER-OWNER'],tronWeb:drift.tronWeb};await assert.rejects(()=>connectTronLink(drift),/不一致/);
 const rejected=fixture();rejected.tronLink.request=async()=>({code:4001,message:'User rejected'});await assert.rejects(()=>connectTronLink(rejected),/拒绝（4001）/);
});

test('uses the discovered provider and releases its account and network listeners',async()=>{
 const scope=fixture(), events=new Map();
 scope.tron={request:async()=>assert.fail('ambiguous global provider')};
 const announced={
  request:async()=>['TEST-OWNER'],
  tronWeb:scope.tronWeb,
  on:(name,fn)=>events.set(name,fn),
  removeListener:(name,fn)=>{assert.equal(events.get(name),fn);events.delete(name);},
 };
 const adapter=await connectTronLink(scope,{announced});
 let updates=0;
 const stop=adapter.observeChanges(()=>updates++);
 events.get('chainChanged')();
 assert.equal(updates,1);
 await assert.rejects(()=>adapter.signTransaction({}),/切换/);
 stop();
 assert.equal(events.size,0);
 const probe=fixture();
 probe.tronWeb.trx.getBlock=async()=>({blockID:'f'+genesis.slice(1)});
 await assert.rejects(()=>connectTronLink(probe),/Nile/);
});

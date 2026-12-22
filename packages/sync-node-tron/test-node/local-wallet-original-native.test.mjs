import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {generateKeyPairSync,createHash,sign} from 'node:crypto';
import {createOriginalNativeUnlockManager,createWindowsOriginalPasskeyTransport,nativeLaunchOptions,nativeProcessFailure,verifyOriginalNativeAssertion,saveOriginalNativeEnvelope,readOriginalNativeEnvelope,ORIGINAL_NATIVE_ORIGIN,TRONLINK_PLATFORM_RP_ID} from '../scripts/local-wallet-original-native.mjs';
import {parseOriginalTronlinkEnvelope} from '../scripts/local-wallet-tronlink-original-envelope.mjs';
import {parseKeyringValue,TRONLINK_EXTENSION_ID} from '../scripts/local-wallet-tronlink-source.mjs';
import {buildTronlinkSnapshotRecord} from '../scripts/local-wallet-tronlink-import.mjs';
import {authorizeLocalWalletPost} from '../scripts/local-wallet-routes.mjs';
import {fakeAcl} from './helpers/fake-acl.mjs';
const fixture=JSON.parse(fs.readFileSync(new URL('./fixtures/tronlink-4.11.2-original-envelope.synthetic.json',import.meta.url),'utf8'));
const hash=v=>createHash('sha256').update(v).digest(),b64=v=>Buffer.from(v).toString('base64url');
function context(t){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'tl-native-channel-')),acl=fakeAcl();
  t.after(()=>fs.rmSync(root,{recursive:true,force:true,maxRetries:10}));
  const pair=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),values={...fixture.originalValues,passkey_credential_public_key:pair.publicKey.export({format:'der',type:'spki'}).toString('hex')};
  const envelope=parseOriginalTronlinkEnvelope(values),snapshotFile=path.join(root,'keyring.json');
  fs.writeFileSync(snapshotFile,JSON.stringify(buildTronlinkSnapshotRecord({blob:parseKeyringValue(values.keyring),ownerHex41:fixture.synthetic.ownerHex41,profile:'Profile 1'})));acl.restrict(snapshotFile);
  const saved=saveOriginalNativeEnvelope({envelope,snapshotFile,acl});let clock=1000,used=0;
  const state={locked:true,generation:0},runtime={publicStatus:()=>({...state}),unlockWithMasterKey:async(k,method)=>{assert.equal(k.toString(),fixture.synthetic.masterKeyHexUtf8);assert.equal(method,'ORIGINAL_NATIVE_PASSKEY');used++;state.locked=false;return {locked:false,owner:fixture.synthetic.ownerBase58,session:{token:'synthetic-token'},targetAccount:'MATCH'};}};
  let count=0;
  const response=(request,options={})=>{
    const cd=Buffer.from(JSON.stringify({type:'webauthn.get',challenge:request.challenge,origin:ORIGINAL_NATIVE_ORIGIN,crossOrigin:false,...options.client}));
    const ctr=Buffer.alloc(4);ctr.writeUInt32BE(options.counter??++count);
    const ad=Buffer.concat([hash(options.rp??TRONLINK_PLATFORM_RP_ID),Buffer.from([options.flags??5]),ctr]);
    const signature=sign('sha256',Buffer.concat([ad,hash(cd)]),pair.privateKey);if(options.badSignature)signature[10]^=1;
    return {credentialId:options.credentialId??b64(Buffer.from(envelope.credentialIdHex,'hex')),authenticatorData:b64(ad),signature:b64(signature),userHandle:options.handle??b64(Buffer.from(fixture.synthetic.userHandleHex,'hex')),clientDataJSON:b64(cd)};
  };
  const f={root,acl,envelope,saved,snapshotFile,state,runtime,response,advance:n=>{clock+=n;},calls:()=>used};
  f.make=(authenticate=async request=>response(request))=>createOriginalNativeUnlockManager({file:saved.file,ownerHex41:fixture.synthetic.ownerHex41,sourceVersion:envelope.keyring.ciphertextSha256,runtime,acl,nowMs:()=>clock,transport:{platform:'win32',authenticate}});
  return f;
}

test('original native request verifies actual native origin, original RP/credential, UV signature and unwraps same K',async t=>{
  const f=context(t),m=f.make();assert.equal(m.status().configured,true);const out=await m.unlock();assert.equal(out.locked,false);assert.equal(f.calls(),1);
  assert.equal(JSON.stringify(out).includes(fixture.synthetic.userHandleHex),false);assert.equal(JSON.stringify(out).includes(fixture.synthetic.masterKeyHexUtf8),false);
  const text=fs.readFileSync(f.saved.file,'utf8');for(const secret of [fixture.synthetic.userHandleHex,fixture.synthetic.masterKeyHexUtf8,fixture.synthetic.privateKeyHex])assert.equal(text.includes(secret),false);
});
for(const [name,options]of Object.entries({challenge:{client:{challenge:'wrong'}},origin:{client:{origin:'chrome-extension://'+TRONLINK_EXTENSION_ID}},rp:{rp:'localhost'},UV:{flags:1},UP:{flags:4},flags:{flags:21},signature:{badSignature:true},credential:{credentialId:b64(Buffer.alloc(32,99))},handle:{handle:b64(Buffer.alloc(32,99))}})){
  test(`native channel rejects incorrect ${name} before enabling signer`,async t=>{const f=context(t),m=f.make(async r=>f.response(r,options));await assert.rejects(m.unlock());assert.equal(f.calls(),0);assert.equal(f.state.locked,true);});
}
test('pending authorization can be cancelled and cannot resurrect a locked wallet',async t=>{
  const f=context(t);let finish;const m=f.make(r=>new Promise(resolve=>{finish=()=>resolve(f.response(r));}));
  const pending=m.unlock();assert.equal(m.status().state,'AUTHENTICATING');m.cancel();finish();await assert.rejects(pending,{code:'NATIVE_CANCELLED'});assert.equal(f.calls(),0);
});
test('lock generation changes and timeout during native UI both invalidate an otherwise valid assertion',async t=>{
  const f=context(t);let m=f.make(async r=>{f.state.generation++;return f.response(r);});await assert.rejects(m.unlock(),{code:'NATIVE_CANCELLED'});
  m=f.make(async r=>{f.advance(90001);return f.response(r);});await assert.rejects(m.unlock(),{code:'NATIVE_CANCELLED'});assert.equal(f.calls(),0);
});
test('native request is single-flight and old assertions fail on a new challenge',async t=>{
  const f=context(t);let finish,old;const m=f.make(r=>new Promise(resolve=>{old=f.response(r);finish=()=>resolve(old);}));
  const pending=m.unlock();await assert.rejects(m.unlock(),{code:'NATIVE_BUSY'});finish();await pending;
  f.state.locked=true;f.state.generation++;const replay=f.make(async()=>({...old}));await assert.rejects(replay.unlock(),{code:'NATIVE_CLIENT'});assert.equal(f.calls(),1);
});
test('sidecar source replacement is rejected and import never overwrites an existing different binding',async t=>{
  const f=context(t);const raw=fs.readFileSync(f.saved.file,'utf8');const m=f.make(async r=>{const record=JSON.parse(raw);record.values.passkey_tronlink_salt='ff'.repeat(32);fs.writeFileSync(f.saved.file,JSON.stringify(record));return f.response(r);});
  await assert.rejects(m.unlock(),{code:'ORIGINAL_CHANGED'});assert.equal(f.calls(),0);
  assert.throws(()=>saveOriginalNativeEnvelope({envelope:f.envelope,snapshotFile:f.snapshotFile,acl:f.acl}),{code:'FILE_EXISTS'});
});
test('rate limiting and missing/mismatched sidecar fail closed without accessing credentials',async t=>{
  const f=context(t),m=f.make(async()=>{throw Error('synthetic failure');});for(let i=0;i<5;i++)await assert.rejects(m.unlock());await assert.rejects(m.unlock(),{code:'NATIVE_RATE_LIMIT'});
  const r=JSON.parse(fs.readFileSync(f.saved.file,'utf8'));r.ownerHex41='41'+'00'.repeat(20);fs.writeFileSync(f.saved.file,JSON.stringify(r));
  assert.equal(m.status().configured,false);assert.throws(()=>readOriginalNativeEnvelope({file:f.saved.file,ownerHex41:fixture.synthetic.ownerHex41,sourceVersion:f.envelope.keyring.ciphertextSha256,acl:f.acl}),{code:'ORIGINAL_BINDING'});
});
test('native route is pre-login but still uses the fixed native ceremony rather than accepting assertions from the page',()=>{
  assert.doesNotThrow(()=>authorizeLocalWalletPost({pathname:'/local-wallet/original-passkey/unlock',session:null}));
  const server=fs.readFileSync(new URL('../scripts/nile-passkey-server.mjs',import.meta.url),'utf8');const start=server.indexOf("case '/local-wallet/original-passkey/unlock':");const handler=server.slice(start,server.indexOf("case ",start+6));
  assert.match(handler,/Object.keys\(body\).length/);assert.match(handler,/originalNativeUnlock.unlock\(\)/);assert.doesNotMatch(handler,/body\.response|body\.userHandle|body\.challenge/);
});


test('a missing optional native program fails closed without breaking other wallet initialization',async()=>{
  const transport=createWindowsOriginalPasskeyTransport({platform:'win32',sourceFile:path.join(os.tmpdir(),'nonexistent-syncnode-source-'+Date.now()+'.cs')});
  assert.equal(transport.sourceAvailable,false);await assert.rejects(transport.probe(),{code:'NATIVE_SOURCE'});
});


test('only the read-only probe is hidden; interactive authorization and neutral UI smoke must be visible',()=>{
  assert.equal(nativeLaunchOptions([]).windowsHide,false);
  assert.equal(nativeLaunchOptions(['--ui-smoke']).windowsHide,false);
  assert.equal(nativeLaunchOptions(['--probe']).windowsHide,true);
  assert.throws(()=>nativeLaunchOptions(['--credential','arbitrary']),{code:'NATIVE_ARGUMENTS'});
});
test('native timeout identifies the last safe stage without exposing captured stdout or arbitrary stderr',()=>{
  const e=nativeProcessFailure({killed:true},'STAGE_UI_SHOWN\nsynthetic-sensitive-marker');
  assert.equal(e.code,'NATIVE_TIMEOUT');assert.equal(e.stage,'UI_SHOWN');assert.match(e.message,/等待本人确认/);assert.doesNotMatch(e.message,/sensitive-marker/);
  const system=nativeProcessFailure({killed:true},'STAGE_UI_SHOWN\nSTAGE_USER_APPROVED\nSTAGE_AUTHENTICATOR_STARTED\n');
  assert.equal(system.stage,'AUTHENTICATOR_STARTED');assert.match(system.message,/等待系统验证/);
});
test('native rejection and cancellation codes survive stage diagnostics, while unknown text is discarded',()=>{
  const rejected=nativeProcessFailure({},'STAGE_UI_SHOWN\nSTAGE_AUTHENTICATOR_STARTED\nSTAGE_AUTHENTICATOR_RETURNED\nNATIVE_REJECTED_80090016');
  assert.equal(rejected.code,'NATIVE_REJECTED_80090016');assert.equal(rejected.stage,'AUTHENTICATOR_RETURNED');assert.match(rejected.message,/80090016/);
  const cancelled=nativeProcessFailure({},'untrusted text',{aborted:true});assert.equal(cancelled.code,'CANCELLED');assert.doesNotMatch(cancelled.message,/untrusted/);
  assert.equal(nativeProcessFailure({},'USER_HANDLE_UNAVAILABLE').code,'USER_HANDLE_UNAVAILABLE');
});
test('failed native launch records safe diagnostics and permits a clean retry without changing owner or source',async t=>{
  const f=context(t);let calls=0;
  const m=f.make(async request=>{if(calls++===0)throw nativeProcessFailure({killed:true},'STAGE_UI_SHOWN');return f.response(request);});
  await assert.rejects(m.unlock(),{code:'NATIVE_TIMEOUT'});assert.deepEqual(m.status().lastFailure,{code:'NATIVE_TIMEOUT',stage:'UI_SHOWN'});assert.equal(f.state.locked,true);assert.equal(f.calls(),0);
  await m.unlock();assert.equal(m.status().lastFailure,null);assert.equal(f.calls(),1);
});


test('native client RP constant agrees with the platform RP used by the verifier',()=>{
  const source=fs.readFileSync(new URL('../scripts/native/SyncNodeOriginalPasskey.cs',import.meta.url),'utf8');
  const literal=source.match(/public const string RpId = "([^"]+)";/)?.[1];
  assert.equal(TRONLINK_PLATFORM_RP_ID,'chrome-extension://'+TRONLINK_EXTENSION_ID);
  assert.equal(literal,TRONLINK_PLATFORM_RP_ID);
  assert.equal(ORIGINAL_NATIVE_ORIGIN,'syncnode-native://original-tronlink');
});

test('scheme-prefixed platform RP hash passes a valid signed assertion',t=>{
  const f=context(t),request={challenge:'synthetic-platform-rp-challenge'};
  const response=f.response(request,{rp:TRONLINK_PLATFORM_RP_ID});
  const verified=verifyOriginalNativeAssertion(response,{challenge:request.challenge,envelope:f.envelope});
  try {assert.equal(verified.handle.toString('hex'),fixture.synthetic.userHandleHex);}
  finally {verified.handle.fill(0);}
});

for(const rp of [TRONLINK_EXTENSION_ID,'localhost']){
  test('rejects signed assertion for a non-platform RP hash: '+rp,t=>{
    const f=context(t),request={challenge:'synthetic-platform-rp-negative'};
    const response=f.response(request,{rp});
    assert.throws(()=>verifyOriginalNativeAssertion(response,{challenge:request.challenge,envelope:f.envelope}),{code:'NATIVE_RP'});
    assert.equal(f.state.locked,true);assert.equal(f.calls(),0);
  });
}


test('unchanged status polls reuse envelope ACL validation until the observation cache expires',t=>{
 const f=context(t),inspect=f.acl.inspect.bind(f.acl);let checks=0;f.acl.inspect=p=>{checks++;return inspect(p);};const m=f.make();
 assert.equal(m.status().configured,true);assert.equal(m.status().configured,true);assert.equal(m.status().configured,true);assert.equal(checks,1);
 f.advance(30000);assert.equal(m.status().configured,true);assert.equal(checks,2);
});

test('content changes invalidate cached status even when file size and mtime are restored',t=>{
 const f=context(t),m=f.make();assert.equal(m.status().configured,true);const stat=fs.statSync(f.saved.file);
 const original=fs.readFileSync(f.saved.file,'utf8'),changed=original.replace('"version":1','"version":2');assert.notEqual(changed,original);assert.equal(changed.length,original.length);
 fs.writeFileSync(f.saved.file,changed);fs.utimesSync(f.saved.file,stat.atime,stat.mtime);
 assert.equal(m.status().configured,false);
 fs.writeFileSync(f.saved.file,original);assert.equal(m.status().configured,true);
});

test('a cached healthy status never bypasses current ACL checks when unlocking',async t=>{
 const f=context(t);let authenticated=0;const m=f.make(async request=>{authenticated++;return f.response(request);});assert.equal(m.status().configured,true);
 f.acl.inspect=()=>({problems:['synthetic ACL changed']});
 assert.equal(m.status().configured,true,'observation may remain cached, but cannot authorize');
 await assert.rejects(m.unlock(),{code:'ORIGINAL_ACL'});assert.equal(authenticated,0);assert.equal(f.calls(),0);assert.equal(f.state.locked,true);
});

test('unlock rechecks ACL before authentication and again before accepting the original envelope',async t=>{
 const f=context(t),inspect=f.acl.inspect.bind(f.acl);let checks=0;f.acl.inspect=p=>{checks++;return inspect(p);};
 const m=f.make(async request=>{const response=f.response(request);f.acl.inspect=()=>{checks++;return {problems:['synthetic ACL changed during authorization']};};return response;});
 await assert.rejects(m.unlock(),{code:'ORIGINAL_ACL'});assert.equal(checks,2);assert.equal(f.calls(),0);assert.equal(f.state.locked,true);
});

test('removed envelope cannot remain configured through cached status',t=>{
 const f=context(t),m=f.make();assert.equal(m.status().configured,true);fs.unlinkSync(f.saved.file);assert.equal(m.status().configured,false);
});

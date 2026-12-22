import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash, createCipheriv, pbkdf2Sync, randomBytes, generateKeyPairSync, sign } from 'node:crypto';
import { deriveTronlinkMasterKey, decryptKeyringWithMasterKey, parseKeyringValue } from '../scripts/local-wallet-tronlink-source.mjs';
import { createTronlinkPasskeyManager, deriveTronlinkWrappingKey, wrapTronlinkMasterKey, unwrapTronlinkMasterKey } from '../scripts/local-wallet-tronlink-passkey.mjs';
import { createTronlinkUnlockRuntime } from '../scripts/local-wallet-tronlink-runtime.mjs';
import { buildTronlinkSnapshotRecord } from '../scripts/local-wallet-tronlink-import.mjs';
import { deriveOwnerHex41, base58FromHex41 } from '../scripts/local-wallet-keyfile.mjs';
import { createLocalWalletAuth } from '../scripts/local-wallet-auth.mjs';
import { openLocalWalletStore } from '../scripts/local-wallet-store.mjs';
import { openSponsorStore } from '../scripts/resource-sponsor-store.mjs';
import { authorizeLocalWalletPost } from '../scripts/local-wallet-routes.mjs';
import { fakeAcl } from './helpers/fake-acl.mjs';
const PASSWORD='synthetic-test-password'; const KEY='11'.repeat(32);
const A=deriveOwnerHex41(KEY), A58=base58FromHex41(A), ORIGIN='http://localhost:8793';
const hash=(v)=>createHash('sha256').update(v).digest();
const b64=(v)=>Buffer.from(v).toString('base64url');
// Minimal CBOR encoder for an actual ES256 "none" attestation; verification is the production SimpleWebAuthn code.
function cbor(v) {
  function head(major,n) { if(n<24)return Buffer.from([(major<<5)|n]); if(n<256)return Buffer.from([(major<<5)|24,n]); const b=Buffer.alloc(3);b[0]=(major<<5)|25;b.writeUInt16BE(n,1);return b; }
  if(Buffer.isBuffer(v)) return Buffer.concat([head(2,v.length),v]);
  if(typeof v==='string'){const b=Buffer.from(v);return Buffer.concat([head(3,b.length),b]);}
  if(Number.isInteger(v))return v>=0?head(0,v):head(1,-v-1);
  if(v instanceof Map)return Buffer.concat([head(5,v.size),...[...v].flatMap(([k,val])=>[cbor(k),cbor(val)])]);
  throw Error('unsupported test CBOR');
}
function authenticator() {
  const {privateKey,publicKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
  const jwk=publicKey.export({format:'jwk'}), id=b64(randomBytes(24)); let handle; let counter=0;
  return {
    id, get handle(){return handle;},
    register(options) {
      handle=options.user.id;
      const cose=cbor(new Map([[1,2],[3,-7],[-1,1],[-2,Buffer.from(jwk.x,'base64url')],[-3,Buffer.from(jwk.y,'base64url')]]));
      const cid=Buffer.from(id,'base64url'), len=Buffer.alloc(2);len.writeUInt16BE(cid.length);
      const data=Buffer.concat([hash('localhost'),Buffer.from([0x45]),Buffer.alloc(4),Buffer.alloc(16),len,cid,cose]);
      return {id,rawId:id,type:'public-key',response:{clientDataJSON:b64(JSON.stringify({type:'webauthn.create',challenge:options.challenge,origin:ORIGIN,crossOrigin:false})),attestationObject:b64(cbor(new Map([['fmt','none'],['authData',data],['attStmt',new Map()]])))},clientExtensionResults:{}};
    },
    assertion(options,{origin=ORIGIN,uv=true,wrongRp=false,wrongSignature=false,userHandle=handle,challenge=options.challenge}={}) {
      counter++; const count=Buffer.alloc(4);count.writeUInt32BE(counter);
      const data=Buffer.concat([hash(wrongRp?'other.localhost':'localhost'),Buffer.from([uv?5:1]),count]);
      const client=Buffer.from(JSON.stringify({type:'webauthn.get',challenge,origin,crossOrigin:false}));
      const sig=sign('sha256',Buffer.concat([data,hash(client)]),privateKey); if(wrongSignature)sig[10]^=1;
      return {id,rawId:id,type:'public-key',response:{authenticatorData:b64(data),clientDataJSON:b64(client),signature:b64(sig),userHandle},clientExtensionResults:{}};
    },
  };
}
function fixture(t) {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'syncnode-tl-passkey-')), acl=fakeAcl();
  const sponsor=openSponsorStore({file:path.join(root,'test.sqlite')});
  const store=openLocalWalletStore({db:sponsor.db,tx:w=>sponsor.tx(w)});
  const owner={hex41:A,base58:A58}; const auth=createLocalWalletAuth({store,owner,origin:ORIGIN,rpID:'localhost'});
  const k=deriveTronlinkMasterKey(Buffer.from(PASSWORD));
  const salt=randomBytes(32),iv=randomBytes(16),aes=pbkdf2Sync(k,salt,10000,32,'sha256');
  const cipher=createCipheriv('aes-256-gcm',aes,iv);
  const data=Buffer.concat([cipher.update(JSON.stringify({w:{addressDetails:{[A58]:{privateKey:KEY}}}})),cipher.final(),cipher.getAuthTag()]);
  const blob=parseKeyringValue(JSON.stringify({data:data.toString('base64'),iv:iv.toString('base64'),salt:salt.toString('base64')}));
  const snap=path.join(root,'keyring.json');fs.writeFileSync(snap,JSON.stringify(buildTronlinkSnapshotRecord({blob,ownerHex41:A,profile:'Profile 1'})));
  const file=path.join(root,'keys','keyring.passkey.json'); const runtimes=[]; let now=Date.now();
  const getAccount=async()=>({address:A,owner_permission:{threshold:1,keys:[{address:A,weight:1}]}});
  const make=(extra={})=>{
    const runtime=createTronlinkUnlockRuntime({keyringFile:snap,owner,store,auth,getAccount,toAddress:raw=>({hex41:raw,base58:base58FromHex41(raw)}),expectedSourceVersion:blob.ciphertextSha256,unlockTtlMs:600000,watchIntervalMs:600000,...extra});
    const manager=createTronlinkPasskeyManager({file,ownerHex41:A,sourceVersion:blob.ciphertextSha256,rpID:'localhost',origin:ORIGIN,runtime,acl,nowMs:()=>now});
    runtimes.push(runtime);return {runtime,manager};
  };
  t.after(()=>{for(const r of runtimes)r.dispose();sponsor.close();k.fill(0);aes.fill(0);fs.rmSync(root,{recursive:true,force:true,maxRetries:10});});
  const ctx={...make(),make,file,snap,k,store,auth,root,acl,advance:n=>{now+=n;},authenticator:authenticator()};
  ctx.enroll=async()=>{
    await ctx.runtime.unlock(Buffer.from(PASSWORD));
    const {options}=await ctx.manager.registerOptions();
    assert.equal(options.authenticatorSelection.residentKey,'required');assert.equal(options.extensions?.prf,undefined);
    const bind=await ctx.manager.registerVerify(ctx.authenticator.register(options));
    return ctx.manager.bindVerify(ctx.authenticator.assertion(bind.options));
  };
  return ctx;
}

test('K and W use the specified hex-UTF8 and raw concatenation encoding',()=>{
  const pw=Buffer.from('password'),k=deriveTronlinkMasterKey(pw),handle=Buffer.alloc(32,1),salt=Buffer.alloc(32,2);
  assert.equal(k.toString(),hash('password<trlk>').toString('hex'));
  assert.equal(deriveTronlinkWrappingKey(handle,salt).toString(),hash(Buffer.concat([handle,salt])).toString('hex'));
  const vault=wrapTronlinkMasterKey(k,handle,salt);
  assert.deepEqual(unwrapTronlinkMasterKey(vault,handle,salt),k);
  assert.throws(()=>unwrapTronlinkMasterKey(vault,Buffer.alloc(32,3),salt),{code:'DECRYPT_FAILED'});
});

test('real WebAuthn registration -> K wrap -> process restart -> passkey unlock -> same A, with password fallback',async t=>{
  const f=fixture(t);assert.equal(f.manager.status().enabled,false);assert.equal(f.runtime.getSigner(),null);
  await assert.rejects(f.manager.registerOptions(),{code:'PASSWORD_REQUIRED'});
  await f.enroll();assert.equal(f.manager.status().enabled,true);
  const stored=fs.readFileSync(f.file,'utf8');
  for(const secret of [PASSWORD,KEY,f.k.toString(),f.authenticator.handle])assert.equal(stored.includes(secret),false);
  assert.equal(stored.includes('prf'),false);
  f.runtime.dispose();const fresh=f.make();assert.equal(fresh.runtime.getSigner(),null);
  const {options}=fresh.manager.unlockOptions();const out=await fresh.manager.unlockVerify(f.authenticator.assertion(options));
  assert.equal(out.owner,A58);assert.equal(out.targetAccount,'MATCH');assert.equal(out.locked,false);
  assert.equal(fresh.runtime.publicStatus().unlockMethod,'PASSKEY');assert.equal(fresh.runtime.getSigner().owner.hex41,A);
  await fresh.runtime.withMasterKey(async k=>assert.deepEqual(k,f.k));
  fresh.runtime.lock();assert.equal(fresh.runtime.getSigner(),null);
  await fresh.runtime.unlock(Buffer.from(PASSWORD));assert.equal(fresh.runtime.publicStatus().unlockMethod,'PASSWORD');
});

for(const [label,mutation] of Object.entries({origin:{origin:'https://evil.test'},UV:{uv:false},rpId:{wrongRp:true},signature:{wrongSignature:true},challenge:{challenge:b64(randomBytes(32))},handle:{userHandle:b64(randomBytes(32))},missingHandle:{userHandle:null}})) {
  test(`passkey unlock rejects wrong ${label} without enabling signer`,async t=>{
    const f=fixture(t);await f.enroll();f.runtime.lock();const {options}=f.manager.unlockOptions();
    await assert.rejects(f.manager.unlockVerify(f.authenticator.assertion(options,mutation)));
    assert.equal(f.runtime.getSigner(),null);await f.runtime.unlock(Buffer.from(PASSWORD));
    assert.ok(f.runtime.getSigner());
  });
}

test('challenge replay/expiry and cross-purpose assertion never unlock',async t=>{
  const f=fixture(t);await f.enroll();f.runtime.lock();
  let {options}=f.manager.unlockOptions();const response=f.authenticator.assertion(options);
  await f.manager.unlockVerify(structuredClone(response));f.runtime.lock();
  await assert.rejects(f.manager.unlockVerify(response),{code:'PASSKEY_CHALLENGE'});
  ({options}=f.manager.unlockOptions());f.advance(300001);
  await assert.rejects(f.manager.unlockVerify(f.authenticator.assertion(options)),{code:'PASSKEY_CHALLENGE'});
  assert.equal(f.runtime.getSigner(),null);
});

test('changed source / corrupted ciphertext / unknown fields fail closed; password recovery remains independent',async t=>{
  const f=fixture(t);await f.enroll();f.runtime.lock();const original=fs.readFileSync(f.file,'utf8');
  const r=JSON.parse(original);r.sourceVersion='0'.repeat(64);fs.writeFileSync(f.file,JSON.stringify(r));
  assert.equal(f.manager.status().problem,'PASSKEY_BINDING');assert.throws(()=>f.manager.unlockOptions());
  fs.writeFileSync(f.file,original);const q=JSON.parse(original);q.userHandle=f.authenticator.handle;fs.writeFileSync(f.file,JSON.stringify(q));
  assert.equal(f.manager.status().problem,'PASSKEY_FORMAT');
  fs.writeFileSync(f.file,original);const u=JSON.parse(original);let data=Buffer.from(u.passkey_vault.data,'base64');data[0]^=1;u.passkey_vault.data=data.toString('base64');fs.writeFileSync(f.file,JSON.stringify(u));
  const {options}=f.manager.unlockOptions();await assert.rejects(f.manager.unlockVerify(f.authenticator.assertion(options)));
  assert.equal(f.runtime.getSigner(),null);await f.runtime.unlock(Buffer.from(PASSWORD));assert.ok(f.runtime.getSigner());
});

test('enrollment requires password proof, cannot overwrite, and lock invalidates pending bind',async t=>{
  const f=fixture(t);await f.runtime.unlock(Buffer.from(PASSWORD));
  const {options}=await f.manager.registerOptions();const binding=await f.manager.registerVerify(f.authenticator.register(options));
  f.runtime.lock();await assert.rejects(f.manager.bindVerify(f.authenticator.assertion(binding.options)));
  assert.equal(fs.existsSync(f.file),false);
  await f.enroll();await assert.rejects(f.manager.registerOptions(),{code:'PASSKEY_EXISTS'});
  f.runtime.lock();const unlock=f.manager.unlockOptions();await f.manager.unlockVerify(f.authenticator.assertion(unlock.options));
  await assert.rejects(f.manager.registerOptions(),{code:'PASSWORD_REQUIRED'});
});

test('locking while owner lookup is pending cannot resurrect an in-flight unlock',async t=>{
  const f=fixture(t);let release;let entered;const reached=new Promise(r=>{entered=r;});
  const fresh=f.make({getAccount:async()=>{entered();await new Promise(r=>{release=r;});return {address:A,owner_permission:{threshold:1,keys:[{address:A,weight:1}]}};}});
  const unlocking=fresh.runtime.unlock(Buffer.from(PASSWORD));await reached;fresh.runtime.lock();release();
  // refreshOwnerPermission does another lookup; unblock it as well.
  const timer=setInterval(()=>release?.(),1);
  try{await assert.rejects(unlocking,{code:'UNLOCK_CANCELLED'});}finally{clearInterval(timer);}
  assert.equal(fresh.runtime.getSigner(),null);
});

test('passkey enrollment routes require session + CSRF while unlock remains public challenge-gated',()=>{
  for(const suffix of ['register/options','register/verify','bind/verify','cancel']){
    assert.throws(()=>authorizeLocalWalletPost({pathname:'/local-wallet/passkey/'+suffix,session:null,requireCsrf:()=>{}}),/需要登录/);
    assert.throws(()=>authorizeLocalWalletPost({pathname:'/local-wallet/passkey/'+suffix,session:{},requireCsrf:()=>{throw Error('csrf');}}),/csrf/);
  }
  for(const suffix of ['unlock/options','unlock/verify'])assert.doesNotThrow(()=>authorizeLocalWalletPost({pathname:'/local-wallet/passkey/'+suffix,session:null}));
});



test('a cancelled browser unlock can immediately request a fresh challenge', async t => {
  const f=fixture(t); await f.enroll(); f.runtime.lock();
  const first=f.manager.unlockOptions(); const second=f.manager.unlockOptions();
  assert.notEqual(first.options.challenge,second.options.challenge);
  const out=await f.manager.unlockVerify(f.authenticator.assertion(second.options));
  assert.equal(out.locked,false); assert.equal(out.owner,A58);
});

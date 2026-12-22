import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { deriveOriginalTronlinkWrappingKey, parseOriginalTronlinkEnvelope, unwrapOriginalTronlinkMasterKey,
  unlockOriginalTronlinkOwner, wrapOriginalTronlinkMasterKey, loadOriginalTronlinkEnvelope,
  originalCredentialReuseCapability, ORIGINAL_TRONLINK_ENCODING } from '../scripts/local-wallet-tronlink-original-envelope.mjs';
import { deriveTronlinkWrappingKey } from '../scripts/local-wallet-tronlink-passkey.mjs';
import { fakeAcl } from './helpers/fake-acl.mjs';
const require=createRequire(import.meta.url);const {ClassicLevel}=require('classic-level');
const fixture=JSON.parse(fs.readFileSync(new URL('./fixtures/tronlink-4.11.2-original-envelope.synthetic.json',import.meta.url),'utf8'));
const v=fixture.synthetic;const parse=()=>parseOriginalTronlinkEnvelope(structuredClone(fixture.originalValues));

test('original 4.11.2 source oracle is synthetic and records two-way original-code crypto checks, not credential authentication',()=>{
  assert.equal(fixture.syntheticOnly,true);assert.equal(fixture.extensionVersion,'4.11.2');
  assert.equal(fixture.checks.originalToSyncNode,true);assert.equal(fixture.checks.syncNodeToOriginal,true);
  assert.equal(fixture.originalCredentialAuthenticated,false);assert.equal(fixture.realWalletRead,false);
  for(const hash of Object.values(fixture.sourceHashes))assert.match(hash,/^[0-9a-f]{64}$/);
});
test('original W hashes HEX TEXT concatenation and deliberately differs from the existing raw-byte SyncNode format',()=>{
  const expected=createHash('sha256').update(v.userHandleHex+v.saltHex,'utf8').digest('hex');
  assert.equal(deriveOriginalTronlinkWrappingKey(v.userHandleHex,v.saltHex).toString(),expected);
  assert.notDeepEqual(deriveOriginalTronlinkWrappingKey(v.userHandleHex,v.saltHex),deriveTronlinkWrappingKey(Buffer.from(v.userHandleHex,'hex'),Buffer.from(v.saltHex,'hex')));
});
test('original extension-generated envelope unwraps to its exact K and original EOA private key',()=>{
  const e=parse();assert.equal(e.encoding,ORIGINAL_TRONLINK_ENCODING);
  const k=unwrapOriginalTronlinkMasterKey(e,v.userHandleHex);
  try{assert.equal(k.toString(),v.masterKeyHexUtf8);}finally{k.fill(0);}
  const owner=unlockOriginalTronlinkOwner(e,v.userHandleHex,{ownerHex41:v.ownerHex41});
  assert.equal(owner.privateKeyHex,v.privateKeyHex);assert.equal(owner.owner.base58,v.ownerBase58);
});
test('raw Chrome JSON-serialized strings and explicit exports resolve to the same original envelope',()=>{
  const values=structuredClone(fixture.originalValues);
  for(const key of Object.keys(values))values[key]=JSON.stringify(values[key]);
  const e=parseOriginalTronlinkEnvelope(values);const k=unwrapOriginalTronlinkMasterKey(e,v.userHandleHex);
  try{assert.equal(k.toString(),v.masterKeyHexUtf8);}finally{k.fill(0);}
});
for(const name of ['handle','salt','ciphertext'])test(`original ${name} tampering is rejected without a key`,()=>{
  const values=structuredClone(fixture.originalValues);let handle=v.userHandleHex;
  if(name==='handle')handle='ff'.repeat(32);
  if(name==='salt')values.passkey_tronlink_salt='ff'.repeat(32);
  if(name==='ciphertext'){const r=JSON.parse(values.passkey_vault);const b=Buffer.from(r.data,'base64');b[0]^=1;r.data=b.toString('base64');values.passkey_vault=JSON.stringify(r);}
  assert.throws(()=>unwrapOriginalTronlinkMasterKey(parseOriginalTronlinkEnvelope(values),handle),{code:'DECRYPT_FAILED'});
});
test('wrong owner, unknown fields, invalid salt, invalid public key and mixed format are rejected',()=>{
  assert.throws(()=>unlockOriginalTronlinkOwner(parse(),v.userHandleHex,{ownerHex41:'41'+'22'.repeat(20)}),{code:'OWNER_NOT_FOUND'});
  const extra={...fixture.originalValues,userHandle:v.userHandleHex};assert.throws(()=>parseOriginalTronlinkEnvelope(extra),{code:'ORIGINAL_FORMAT'});
  const badSalt={...fixture.originalValues,passkey_tronlink_salt:'04'};assert.throws(()=>parseOriginalTronlinkEnvelope(badSalt),{code:'ORIGINAL_FORMAT'});
  const badPk={...fixture.originalValues,passkey_credential_public_key:'ff'.repeat(32)};assert.throws(()=>parseOriginalTronlinkEnvelope(badPk),{code:'ORIGINAL_PUBLIC_KEY'});
  assert.throws(()=>unwrapOriginalTronlinkMasterKey({...parse(),encoding:'sha256-raw-userHandle-raw-salt-hex-v1'},v.userHandleHex),{code:'ORIGINAL_FORMAT'});
});
test('original-format wrapping stays separate and is randomized without writing to the extension',()=>{
  const k=Buffer.from(v.masterKeyHexUtf8,'ascii');
  try{
    const a=wrapOriginalTronlinkMasterKey(k,v.userHandleHex,v.saltHex),b=wrapOriginalTronlinkMasterKey(k,v.userHandleHex,v.saltHex);assert.notEqual(a,b);
    const values={...fixture.originalValues,passkey_vault:a};const restored=unwrapOriginalTronlinkMasterKey(parseOriginalTronlinkEnvelope(values),v.userHandleHex);
    try{assert.deepEqual(restored,k);}finally{restored.fill(0);}
  }finally{k.fill(0);}
});
test('original credential reuse fails closed rather than mislabelling a newly created localhost credential',()=>{
  const cap=originalCredentialReuseCapability();assert.equal(cap.status,'BLOCKED');assert.equal(cap.code,'OFFICIAL_BRIDGE_UNAVAILABLE');
  assert.equal(cap.rpID,'ibnejdfjmmkpcnlpebklmnkoeoihofec');assert.equal(cap.newCredentialIsReuse,false);
});

test('explicit loader reads only a consistent copied synthetic database and leaves the source unchanged',async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'tl-original-envelope-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true,maxRetries:10}));
  const dir=path.join(root,'Profile 1','Local Extension Settings','ibnejdfjmmkpcnlpebklmnkoeoihofec');fs.mkdirSync(dir,{recursive:true});
  const db=new ClassicLevel(dir,{keyEncoding:'utf8',valueEncoding:'utf8'});await db.open();
  for(const [key,value]of Object.entries(fixture.originalValues))await db.put(key,JSON.stringify(value));
  await db.put('unrelated-sensitive-test-marker','must not be returned');await db.close();
  const before=fs.readdirSync(dir).map(n=>[n,createHash('sha256').update(fs.readFileSync(path.join(dir,n))).digest('hex')]);
  await assert.rejects(loadOriginalTronlinkEnvelope({userDataDir:root,profile:'Profile 1',acl:fakeAcl(),countChrome:()=>1,tmpParent:root}),{code:'CHROME_RUNNING'});
  const e=await loadOriginalTronlinkEnvelope({userDataDir:root,profile:'Profile 1',acl:fakeAcl(),countChrome:()=>0,tmpParent:root});
  const after=fs.readdirSync(dir).map(n=>[n,createHash('sha256').update(fs.readFileSync(path.join(dir,n))).digest('hex')]);assert.deepEqual(after,before);
  assert.equal(JSON.stringify(e).includes('must not be returned'),false);assert.equal(fs.readdirSync(root).some(n=>n.startsWith('lw-tronlink-')),false);
  const k=unwrapOriginalTronlinkMasterKey(e,v.userHandleHex);try{assert.equal(k.toString(),v.masterKeyHexUtf8);}finally{k.fill(0);}
});

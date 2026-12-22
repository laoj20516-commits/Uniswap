import test from 'node:test';
import assert from 'node:assert/strict';
import {pbkdf2Sync,createDecipheriv,randomBytes} from 'node:crypto';
import {createTestWallet,decryptTestWallet,publicIdentityOf,KDF_ITERATIONS} from '../src/lab.mjs';
import {inspect} from '../../../../../../packages/sync-node-tron/scripts/unified-workflow/migration-v3.mjs';
const password=randomBytes(24).toString('base64url');
const record=createTestWallet(password);

test('R5.3 exactly matches independent PBKDF2-SHA256 210000/AES-256-GCM decryption',()=>{
 assert.equal(KDF_ITERATIONS,210000);
 const key=pbkdf2Sync(password,Buffer.from(record.salt,'base64'),210000,32,'sha256');
 let partial,final,plain,recovered;
 try{
  const d=createDecipheriv('aes-256-gcm',key,Buffer.from(record.iv,'base64'));
  d.setAuthTag(Buffer.from(record.authTag,'base64'));
  partial=d.update(Buffer.from(record.ciphertext,'base64'));final=d.final();plain=Buffer.concat([partial,final]);
  recovered=decryptTestWallet(record,password);
  assert.ok(recovered.equals(plain));assert.equal(publicIdentityOf(recovered),record.publicIdentity);
 }finally{for(const b of [key,partial,final,plain,recovered])b?.fill(0);}
});
test('known-password roundtrip preserves the generated test identity',()=>{
 const recovered=decryptTestWallet(record,password);
 try{assert.equal(publicIdentityOf(recovered),record.publicIdentity);}finally{recovered.fill(0);}
});
test('wrong password fails without returning unauthenticated plaintext',()=>assert.throws(()=>decryptTestWallet(record,'incorrect'),{code:'DECRYPT_FAILED'}));
for(const field of ['salt','iv','ciphertext','authTag'])test('authenticated decryption rejects changed '+field,()=>{
 const bytes=Buffer.from(record[field],'base64');bytes[0]^=1;
 assert.throws(()=>decryptTestWallet({...record,[field]:bytes.toString('base64')},password),{code:'DECRYPT_FAILED'});
});
for(const [name,patch] of [
 ['iterations',{iterations:210001}],['KDF',{kdf:'scrypt'}],['format',{format:'v3'}],['purpose',{purpose:'REAL_WALLET'}],
 ['short salt',{salt:Buffer.alloc(15).toString('base64')}],['short IV',{iv:Buffer.alloc(11).toString('base64')}],
 ['short tag',{authTag:Buffer.alloc(15).toString('base64')}],['oversized ciphertext',{ciphertext:Buffer.alloc(1025).toString('base64')}],
 ['noncanonical base64',{salt:record.salt+' '}]
])test('reject mismatched format before derivation: '+name,()=>assert.throws(()=>decryptTestWallet({...record,...patch},password),{code:'FORMAT_UNKNOWN'}));
test('reject empty or oversized password',()=>{
 for(const p of ['', 'a'.repeat(1025),'密'.repeat(342)])assert.throws(()=>decryptTestWallet(record,p),{code:'PASSWORD'});
});
test('formal V3 inspector refuses the R5.3 self-built format',()=>assert.throws(()=>inspect(JSON.stringify(record))));
test('R5.3 refuses a V3 record instead of guessing its encryption parameters',()=>assert.throws(()=>decryptTestWallet({version:3,crypto:{cipher:'aes-128-ctr'}},password),{code:'FORMAT_UNKNOWN'}));

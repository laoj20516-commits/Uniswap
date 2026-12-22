import test from 'node:test';
import assert from 'node:assert/strict';
import {validateV3InMemory} from '../v3-memory-validator.mjs';

test('path-3 inspect rejects plaintext privateKey field',()=>{
 const bad=JSON.stringify({
  version:3,
  privateKey:'aa'.repeat(32),
  crypto:{
   cipher:'aes-128-ctr',
   ciphertext:'ab'.repeat(32),
   cipherparams:{iv:'cd'.repeat(16)},
   mac:'ef'.repeat(32),
   kdf:'scrypt',
   kdfparams:{dklen:32,n:65536,r:8,p:1,salt:'11'.repeat(16)},
  },
 });
 assert.throws(()=>validateV3InMemory(bad),{message:'KEYSTORE_PLAINTEXT_FIELD'});
});

test('valid scrypt v3 shape yields digest without logging body',()=>{
 const good=JSON.stringify({
  version:3,
  address:'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd',
  crypto:{
   cipher:'aes-128-ctr',
   ciphertext:'ab'.repeat(32),
   cipherparams:{iv:'cd'.repeat(16)},
   mac:'ef'.repeat(32),
   kdf:'scrypt',
   kdfparams:{dklen:32,n:65536,r:8,p:1,salt:'11'.repeat(16)},
  },
 });
 const r=validateV3InMemory(good,{expectedOwnerBase58:'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd'});
 assert.equal(r.ok,true);
 assert.equal(r.version,3);
 assert.match(r.digestSha256,/^[0-9a-f]{64}$/);
});

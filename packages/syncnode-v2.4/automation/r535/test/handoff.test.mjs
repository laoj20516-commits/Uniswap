import test from 'node:test';
import assert from 'node:assert/strict';
import {
 createReceiver,encryptForReceiver,decryptAtReceiver,
 createProductionReceiver,encryptProductionDeposit,decryptProductionDeposit,DEPOSIT_TRANSPORT_INFO,
} from '../src/handoff.mjs';

test('ECDH encrypted roundtrip (demo-compat)',()=>{
 const r=createReceiver(),v={hello:'world'};
 assert.deepEqual(decryptAtReceiver(r.privateKey,encryptForReceiver(r.publicKey,'s1',v)),v);
});

test('ciphertext tamper rejected (demo-compat)',()=>{
 const r=createReceiver(),p=encryptForReceiver(r.publicKey,'s1',{x:1});
 p.tag='AAAAAAAAAAAAAAAAAAAAAA';
 assert.throws(()=>decryptAtReceiver(r.privateKey,p));
});

test('wrong receiver rejected (demo-compat)',()=>{
 const a=createReceiver(),b=createReceiver(),p=encryptForReceiver(a.publicKey,'s1',{x:1});
 assert.throws(()=>decryptAtReceiver(b.privateKey,p));
});

test('production Deposit transport roundtrip (keystore+password)',()=>{
 const recv=createProductionReceiver();
 const session={
  id:'dep-1',purpose:'SyncNode.V25.OwnerBackup.Deposit',deviceId:'d1',ownerAddress:'41'+'b'.repeat(40),
  nonce:Buffer.alloc(32,7).toString('base64url'),expiresAt:Date.now()+120000,
  serverPublicKey:recv.publicKey,recipientFingerprint:'f',
 };
 const upload=encryptProductionDeposit(recv.publicKey,session,{keystore:'{"version":3,"crypto":{}}',password:'v3-password'});
 const plain=decryptProductionDeposit(recv.privateKey,session,upload);
 const parsed=JSON.parse(plain.toString('utf8'));
 plain.fill(0);
 assert.equal(parsed.password,'v3-password');
 assert.ok(parsed.keystore.includes('"version":3'));
 assert.equal(DEPOSIT_TRANSPORT_INFO,'SyncNode.V25.OwnerBackup.Deposit.v1');
});

test('production Deposit rejects wrong receiver key',()=>{
 const a=createProductionReceiver(),b=createProductionReceiver();
 const session={
  id:'dep-2',purpose:'SyncNode.V25.OwnerBackup.Deposit',deviceId:'d1',ownerAddress:'41'+'c'.repeat(40),
  nonce:Buffer.alloc(32,9).toString('base64url'),expiresAt:Date.now()+120000,
  serverPublicKey:a.publicKey,recipientFingerprint:'f',
 };
 const upload=encryptProductionDeposit(a.publicKey,session,{keystore:'{}',password:'x'});
 assert.throws(()=>decryptProductionDeposit(b.privateKey,session,upload));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {migrationKeyPair,decryptDepositPayload} from '../../../../sync-node-tron/scripts/unified-workflow/migration-transport.mjs';
import {createHandoffTask,applyEvent} from '../handoff-state.mjs';
import {encryptAuthorizedV3Envelope,commitEncryptedDeposit} from '../ecdh-deposit-client.mjs';

const v3=JSON.stringify({
 version:3,
 crypto:{
  cipher:'aes-128-ctr',
  ciphertext:'ab'.repeat(32),
  cipherparams:{iv:'cd'.repeat(16)},
  mac:'ef'.repeat(32),
  kdf:'scrypt',
  kdfparams:{dklen:32,n:65536,r:8,p:1,salt:'11'.repeat(16)},
 },
});

function toValidated(){
 const task=createHandoffTask();
 applyEvent(task,'DEVICE_AUTHORIZED',{deviceId:'ab'.repeat(32)});
 applyEvent(task,'OWNER_VERIFIED',{ownerBase58:'TOwner'});
 applyEvent(task,'TRONLINK_LAUNCHED');
 applyEvent(task,'EXPORT_PAGE_READY');
 applyEvent(task,'OWNER_EXPORT_CONFIRMED');
 applyEvent(task,'V3_RECEIVED');
 applyEvent(task,'V3_VALIDATED');
 return task;
}

test('encryptAuthorizedV3Envelope round-trips via production Deposit transport',()=>{
 const kp=migrationKeyPair();
 const session={nonce:Buffer.from('n'.repeat(16)).toString('base64url'),deviceId:'ab'.repeat(32)};
 const task=toValidated();
 const {upload}=encryptAuthorizedV3Envelope({
  serverPublicKey:kp.publicKey,
  session,
  keystoreUtf8:v3,
  password:'test-password-not-logged',
  task,
 });
 assert.equal(task.status,'ECDH_DEPOSIT_COMPLETE');
 const plainBuf=decryptDepositPayload(kp.privateKey,session,upload);
 const plain=JSON.parse(Buffer.from(plainBuf).toString('utf8'));
 assert.equal(plain.keystore,v3);
 assert.equal(plain.password,'test-password-not-logged');
});

test('commitEncryptedDeposit marks DEPOSIT_VERIFIED on 2xx',async()=>{
 const task=toValidated();
 applyEvent(task,'ECDH_DEPOSIT_COMPLETE');
 const fetchImpl=async()=>({ok:true,status:200,json:async()=>({ok:true})});
 await commitEncryptedDeposit({
  origin:'https://127.0.0.1:8785',
  upload:{publicKey:'x',iv:'y',ciphertext:'z'},
  sessionId:'s1',
  fetchImpl,
  task,
 });
 assert.equal(task.status,'DEPOSIT_VERIFIED');
});

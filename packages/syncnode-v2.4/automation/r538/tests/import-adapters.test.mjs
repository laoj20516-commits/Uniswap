import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {deriveOwnerHex41} from '../../../../sync-node-tron/scripts/local-wallet-keyfile.mjs';
import {tronlinkV3Keystore} from '../../../../sync-node-tron/test-node/helpers/tronlink-v3-fixture.mjs';
import {
 migrationKeyPair,
 decryptDepositPayload,
 decryptPrivateKeyDepositPayload,
} from '../../../../sync-node-tron/scripts/unified-workflow/migration-transport.mjs';
import {ingestPrivateKeyMaterial,verifyPrivateKeyOwner,createPrivateKeyAdapter} from '../private-key-adapter.mjs';
import {inspectV3Keystore,ingestV3Keystore,verifyV3Owner,createV3KeystoreAdapter} from '../v3-keystore-adapter.mjs';
import {sealEcdhDeposit} from '../ecdh-deposit-adapter.mjs';
import {verifyOwnerIdentity} from '../owner-verification.mjs';
import {IMPORT_MODE} from '../migration-state-machine.mjs';

const require=createRequire(import.meta.url);
const {ethers}=require('ethers');

test('private-key adapter derives address and matches wallet A',()=>{
 const w=ethers.Wallet.createRandom();
 const hex=w.privateKey.slice(2).toLowerCase();
 const expected=deriveOwnerHex41(hex);
 const recovered=ingestPrivateKeyMaterial(hex);
 try{
  assert.equal(recovered.address,expected);
  assert.equal(recovered.requiresKeystorePassword,false);
  const v=verifyPrivateKeyOwner(recovered,expected);
  assert.equal(v.match,true);
  assert.equal(verifyOwnerIdentity(recovered,expected).match,true);
  assert.throws(()=>verifyPrivateKeyOwner(recovered,'41'+'11'.repeat(20)),{code:'OWNER_MISMATCH'});
 }finally{
  recovered.wipe();
 }
});

test('v3 adapter requires password; MAC path matches wallet A',()=>{
 const w=ethers.Wallet.createRandom();
 const hex=w.privateKey.slice(2).toLowerCase();
 const password='pw-not-logged';
 const keystore=tronlinkV3Keystore(hex,password,{n:1024});
 const inspected=inspectV3Keystore(keystore);
 assert.equal(inspected.requiresKeystorePassword,true);
 assert.throws(()=>ingestV3Keystore(keystore,''),{code:'KEYSTORE_PASSWORD_REQUIRED'});
 const recovered=ingestV3Keystore(keystore,password);
 try{
  assert.equal(recovered.address,deriveOwnerHex41(hex));
  assert.equal(recovered.macVerified,true);
  assert.equal(verifyV3Owner(recovered,recovered.address).match,true);
  assert.equal(createV3KeystoreAdapter().importMode,IMPORT_MODE.V3_KEYSTORE);
 }finally{
  recovered.wipe();
 }
});

test('ECDH seal: private-key and v3 use distinct transports',()=>{
 const kp=migrationKeyPair();
 const session={nonce:Buffer.from('n'.repeat(16)).toString('base64url'),deviceId:'ab'.repeat(32)};
 const w=ethers.Wallet.createRandom();
 const hex=w.privateKey.slice(2).toLowerCase();
 const password='pw';
 const keystore=tronlinkV3Keystore(hex,password,{n:1024});

 const pkSeal=sealEcdhDeposit({
  serverPublicKey:kp.publicKey,
  session,
  importMode:IMPORT_MODE.PRIVATE_KEY,
  material:{privateKeyHex:hex},
  taskId:'t1',
 });
 const plainPk=JSON.parse(Buffer.from(decryptPrivateKeyDepositPayload(kp.privateKey,session,pkSeal.upload)).toString('utf8'));
 assert.equal(plainPk.type,'PRIVATE_KEY');
 assert.equal(plainPk.privateKeyHex,hex);
 assert.equal(typeof plainPk.backupPassword,'string');
 assert.ok(plainPk.backupPassword.length>=40);

 const v3Seal=sealEcdhDeposit({
  serverPublicKey:kp.publicKey,
  session,
  importMode:IMPORT_MODE.V3_KEYSTORE,
  material:{keystore,password},
 });
 const plainV3=JSON.parse(Buffer.from(decryptDepositPayload(kp.privateKey,session,v3Seal.upload)).toString('utf8'));
 assert.equal(plainV3.keystore,keystore);
 assert.equal(plainV3.password,password);
 assert.equal(createPrivateKeyAdapter().importMode,IMPORT_MODE.PRIVATE_KEY);
});

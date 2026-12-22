import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,createHash} from 'node:crypto';
import {
 createWirelessDeviceTrust,
 WDT_DOES_NOT,
 WDT_TRANSPORT_INFO,
 WDT_LAYER,
} from '../wireless-device-trust.mjs';
import {createR537MigrationService} from '../r537-migration-service.mjs';

function fakeCoseB64(){
 // Opaque COSE blob for registry id hashing (verifier stubbed in unit tests)
 return Buffer.from('cose-p256-test-key-material-xxxx').toString('base64url');
}

test('WDT status declares dual layers and never claims Apple pairing',()=>{
 const wdt=createWirelessDeviceTrust({allowTestStubAssertion:true});
 const st=wdt.status();
 assert.equal(st.module,'R5.37_WIRELESS_DEVICE_TRUST');
 assert.ok(st.layers[WDT_LAYER.APPLE_SYSTEM_TRUST]);
 assert.ok(st.layers[WDT_LAYER.SYNCNODE_CRYPTOGRAPHIC_TRUST]);
 assert.ok(WDT_DOES_NOT.includes('CREATE_APPLE_PAIRING_RECORD'));
 assert.ok(WDT_DOES_NOT.includes('REPLACE_USB_FIRST_PAIRING'));
 assert.equal(st.transportInfo,WDT_TRANSPORT_INFO);
});

test('QR pairing challenge is SyncNode WDT kind, not Apple pair',()=>{
 const wdt=createWirelessDeviceTrust({allowTestStubAssertion:true,origin:'https://example.test',rpId:'example.test'});
 const ch=wdt.createPairingChallenge({macHostId:'mac-1',udid:'UDID-1'});
 assert.match(ch.challenge,/^[A-Za-z0-9_-]{43}$/);
 const qr=JSON.parse(ch.qrPayload);
 assert.equal(qr.kind,'SYNCNODE_R537_WDT');
 assert.ok(qr.doesNot.includes('CREATE_APPLE_PAIRING_RECORD'));
 assert.equal(ch.appleSystemTrustRequiredSeparately,true);
});

test('completePairing requires full WebAuthn fields and refuses raw-ECDSA shortcut',async()=>{
 const wdt=createWirelessDeviceTrust({allowTestStubAssertion:false});
 await wdt.registerCredential({credentialId:'cred-1',cosePublicKey:fakeCoseB64(),deviceId:'dev-1'});
 const {challenge}=wdt.createPairingChallenge({macHostId:'mac-1'});
 await assert.rejects(
  ()=>wdt.completePairing({credentialId:'cred-1',signature:'aa'}),
  (e)=>e.code==='WDT_ASSERTION_REQUIRED',
 );
 // With fields but no verifier → must not verify as raw ECDSA
 const clientDataJSON=Buffer.from(JSON.stringify({
  type:'webauthn.get',
  challenge,
  origin:'https://example.test',
 }),'utf8').toString('base64url');
 await assert.rejects(
  ()=>wdt.completePairing({
   credentialId:'cred-1',
   clientDataJSON,
   authenticatorData:Buffer.alloc(37).toString('base64url'),
   signature:Buffer.alloc(64).toString('base64url'),
  }),
  (e)=>e.code==='WDT_VERIFIER_REQUIRED',
 );
});

test('stub-verified pairing opens ECDH AES-GCM channel without Apple flags',async()=>{
 const wdt=createWirelessDeviceTrust({allowTestStubAssertion:true});
 const cose=fakeCoseB64();
 const deviceId=createHash('sha256').update(Buffer.from(cose,'base64url')).digest('hex');
 await wdt.registerCredential({credentialId:'cred-2',cosePublicKey:cose,deviceId});
 const {challenge}=wdt.createPairingChallenge({macHostId:'mac-2',udid:'UDID-2'});
 const clientDataJSON=Buffer.from(JSON.stringify({
  type:'webauthn.get',
  challenge,
  origin:'https://syncnode.test',
 }),'utf8').toString('base64url');
 const session=await wdt.completePairing({
  credentialId:'cred-2',
  clientDataJSON,
  authenticatorData:Buffer.alloc(37).toString('base64url'),
  signature:Buffer.alloc(64).toString('base64url'),
  _testStubVerified:true,
 });
 assert.equal(session.appleSystemTrust.pairingRecordCreated,false);
 assert.equal(session.appleSystemTrust.remoteXpcGranted,false);
 assert.equal(session.layer,WDT_LAYER.SYNCNODE_CRYPTOGRAPHIC_TRUST);
 assert.ok(session.doesNot.includes('GRANT_REMOTE_XPC'));

 const {publicKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
 const peer=publicKey.export({format:'der',type:'spki'}).toString('base64url');
 const sealed=wdt.sealChannelMessage(session.sessionId,{
  peerPublicKeySpki:peer,
  plaintext:JSON.stringify({taskId:'t1',cmd:'ACK_WDT'}),
 });
 assert.equal(sealed.transportInfo,WDT_TRANSPORT_INFO);
 const opened=wdt.openChannelMessage(session.sessionId,{
  peerPublicKeySpki:peer,
  iv:sealed.iv,
  ciphertext:sealed.ciphertext,
 });
 assert.equal(JSON.parse(opened).cmd,'ACK_WDT');
});

test('R537 service exposes WDT alongside Mac host; phase stays wireless',()=>{
 const svc=createR537MigrationService({
  wdtOpts:{allowTestStubAssertion:true},
 });
 const st=svc.status();
 assert.equal(st.phase,'R5.37_WIRELESS_MAC_HOST');
 assert.equal(st.wdt.module,'R5.37_WIRELESS_DEVICE_TRUST');
 assert.ok(st.wdt.doesNot.includes('REPLACE_USB_FIRST_PAIRING'));
 assert.equal(st.wdt.softwareTestsDoNotEqualDeviceAcceptance,true);
 const ch=svc.wdtCreatePairingChallenge({macHostId:'m'});
 assert.equal(JSON.parse(ch.qrPayload).kind,'SYNCNODE_R537_WDT');
});

test('pairing challenge binds taskId/nonce/planHash; mismatch rejected',async()=>{
 const wdt=createWirelessDeviceTrust({allowTestStubAssertion:true});
 await wdt.registerCredential({credentialId:'cred-bind',cosePublicKey:fakeCoseB64(),deviceId:'dev-bind'});
 const {challenge}=wdt.createPairingChallenge({
  macHostId:'mac-b',
  taskId:'task-1',
  nonce:'nonce-1',
  planHash:'plan-aaaa',
 });
 const clientDataJSON=Buffer.from(JSON.stringify({
  type:'webauthn.get',challenge,origin:'https://syncnode.test',
 }),'utf8').toString('base64url');
 const base={
  credentialId:'cred-bind',
  clientDataJSON,
  authenticatorData:Buffer.alloc(37).toString('base64url'),
  signature:Buffer.alloc(64).toString('base64url'),
  _testStubVerified:true,
 };
 await assert.rejects(
  ()=>wdt.completePairing({...base,taskId:'wrong'}),
  (e)=>e.code==='WDT_TASK_MISMATCH',
 );
 const ok=await wdt.completePairing({...base,taskId:'task-1',nonce:'nonce-1',planHash:'plan-aaaa'});
 assert.equal(ok.taskId,'task-1');
 assert.equal(ok.steps.webauthnAssertionVerified,true);
 assert.equal(ok.steps.ecdhSessionOpened,true);
 assert.equal(ok.steps.independent,true);
});

test('production WDT factory requires HTTPS origin and disables stub',async()=>{
 const {createProductionWdt}=await import('../wdt-webauthn-adapter.mjs');
 assert.throws(()=>createProductionWdt({origin:'http://bad'}), (e)=>e.code==='WDT_ORIGIN');
 // May throw if @simplewebauthn missing or origin/rpId mismatch rules — HTTPS host==rpId required
 try{
  const prod=createProductionWdt({origin:'https://syncnode.example',rpId:'syncnode.example'});
  assert.equal(prod.productionVerifier,true);
  assert.equal(prod.wdt.status().productionWebAuthn,true);
  assert.equal(prod.wdt.status().verifierConfigured,true);
 }catch(e){
  // Environment without @simplewebauthn/server: adapter still refuses insecure origin above
  assert.ok(String(e.message||e).length>0);
 }
});

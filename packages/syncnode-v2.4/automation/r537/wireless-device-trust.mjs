/**
 * R5.37 Wireless Device Trust (WDT) — SyncNode cryptographic trust layer.
 *
 * Layer 2 only: P-256 / WebAuthn assertion + ECDH + HKDF + AES-256-GCM.
 * Does NOT create Apple Pairing Record, authorize Xcode wireless debug,
 * or grant RemoteXPC / WDA / XCTest. Those remain Apple System Trust (Layer 1).
 *
 * WebAuthn assertions are verified as full authenticatorData + clientDataJSON
 * + challenge + origin + RP ID + signature — never as raw ECDSA over arbitrary bytes.
 * Passkeys do not export Secure Enclave private keys.
 */
import {
 createHash,
 randomBytes,
 generateKeyPairSync,
 createPublicKey,
 createPrivateKey,
 diffieHellman,
 hkdfSync,
 createCipheriv,
 createDecipheriv,
} from 'node:crypto';
import {canonical} from '../../../sync-node-tron/scripts/unified-workflow/policy.mjs';
import {drainAuthenticatedDecipher} from '../../../sync-node-tron/scripts/local-wallet-vault.mjs';

export const WDT_TRANSPORT_INFO='SyncNode.R537.WirelessDeviceTrust.v1';
export const WDT_LAYER=Object.freeze({
 APPLE_SYSTEM_TRUST:'APPLE_SYSTEM_TRUST',
 SYNCNODE_CRYPTOGRAPHIC_TRUST:'SYNCNODE_CRYPTOGRAPHIC_TRUST',
});

/** Explicit non-goals — keep in status payloads and docs. */
export const WDT_DOES_NOT=Object.freeze([
 'CREATE_APPLE_PAIRING_RECORD',
 'AUTHORIZE_XCODE_WIRELESS_DEBUG',
 'GRANT_REMOTE_XPC',
 'START_WDA_OR_XCTEST',
 'EXPORT_SECURE_ENCLAVE_PRIVATE_KEY',
 'REPLACE_USB_FIRST_PAIRING',
 // iOS 27+ first wireless pair is Apple Device Hub (Pair Nearby Device), not WDT
 'SUBSTITUTE_FOR_DEVICE_HUB_PAIR_NEARBY',
]);

const DEFAULT_TTL_MS=5*60*1000;

function b64url(buf){
 return Buffer.from(buf).toString('base64url');
}
function hash(value){
 return createHash('sha256').update(value).digest('hex');
}
function challenge43(){
 return randomBytes(32).toString('base64url');
}

function parseClientChallenge(clientDataJSON){
 let parsed;
 try{parsed=JSON.parse(Buffer.from(clientDataJSON,'base64url').toString('utf8'));}
 catch{throw Object.assign(Error('WebAuthn clientDataJSON is not valid'),{code:'WDT_CLIENT_DATA'});}
 if(!parsed||typeof parsed.challenge!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(parsed.challenge)){
  throw Object.assign(Error('WebAuthn challenge is missing'),{code:'WDT_CHALLENGE'});
 }
 return {challenge:parsed.challenge,origin:parsed.origin,type:parsed.type};
}

/**
 * @param {object} [opts]
 * @param {string} [opts.origin] exact HTTPS origin (required when verifying WebAuthn)
 * @param {string} [opts.rpId]
 * @param {{assertion?:Function,registration?:Function}} [opts.webauthn] injected verifier (prefer @simplewebauthn/server wrapper)
 * @param {()=>number} [opts.now]
 * @param {number} [opts.ttlMs]
 */
export function createWirelessDeviceTrust(opts={}){
 const now=typeof opts.now==='function'?opts.now:Date.now;
 const ttlMs=typeof opts.ttlMs==='number'?opts.ttlMs:DEFAULT_TTL_MS;
 const origin=opts.origin||null;
 const rpId=opts.rpId||null;
 const webauthn=opts.webauthn||null;

 /** @type {Map<string, object>} credentialId → record */
 const credentials=new Map();
 /** @type {Map<string, object>} challenge → pending pairing */
 const pairings=new Map();
 /** @type {Map<string, object>} sessionId → ECDH channel */
 const sessions=new Map();

 function purge(){
  const t=now();
  for(const [c,p] of pairings)if(p.expiresAt<=t||p.consumedAt)pairings.delete(c);
  for(const [id,s] of sessions)if(s.expiresAt<=t)sessions.delete(id);
 }

 /**
  * Register a credential after WebAuthn create (server already verified attestation),
  * or pass through webauthn.registration when provided with attestation fields.
  */
 async function registerCredential(body={}){
  purge();
  if(body.attestationObject&&webauthn?.registration){
   const enrolled=await webauthn.registration({
    credentialId:body.credentialId,
    clientDataJSON:body.clientDataJSON,
    attestationObject:body.attestationObject,
    expectedChallenge:body.expectedChallenge||parseClientChallenge(body.clientDataJSON).challenge,
   });
   const rec={
    credentialId:enrolled.credentialId,
    deviceId:enrolled.deviceId,
    cosePublicKey:enrolled.cosePublicKey,
    signCount:enrolled.signCount||0,
    origin:enrolled.origin||origin,
    rpId:enrolled.rpId||rpId,
    registeredAt:new Date(now()).toISOString(),
    layer:WDT_LAYER.SYNCNODE_CRYPTOGRAPHIC_TRUST,
   };
   credentials.set(rec.credentialId,rec);
   return publicCredential(rec);
  }
  const credentialId=body.credentialId;
  const cosePublicKey=body.cosePublicKey;
  if(typeof credentialId!=='string'||!credentialId){
   throw Object.assign(Error('credentialId required'),{code:'WDT_CREDENTIAL_ID'});
  }
  if(typeof cosePublicKey!=='string'||!cosePublicKey){
   throw Object.assign(Error('cosePublicKey required (base64url COSE)'),{code:'WDT_COSE_KEY'});
  }
  const deviceId=body.deviceId||hash(Buffer.from(cosePublicKey,'base64url'));
  const rec={
   credentialId,
   deviceId,
   cosePublicKey,
   signCount:Number(body.signCount||0),
   origin:body.origin||origin,
   rpId:body.rpId||rpId,
   registeredAt:new Date(now()).toISOString(),
   layer:WDT_LAYER.SYNCNODE_CRYPTOGRAPHIC_TRUST,
  };
  credentials.set(credentialId,rec);
  return publicCredential(rec);
 }

 function publicCredential(rec){
  return {
   credentialId:rec.credentialId,
   deviceId:rec.deviceId,
   signCount:rec.signCount,
   origin:rec.origin,
   rpId:rec.rpId,
   registeredAt:rec.registeredAt,
   layer:rec.layer,
  };
 }

 /**
  * Mac host requests a one-time QR challenge for iPhone to scan.
  * QR binds SyncNode task trust — NOT Apple pairing.
  */
 function createPairingChallenge(body={}){
  purge();
  const macHostId=typeof body.macHostId==='string'?body.macHostId:null;
  if(!macHostId)throw Object.assign(Error('macHostId required'),{code:'WDT_MAC_HOST'});
  const challenge=challenge43();
  const t=now();
  const taskId=body.taskId?String(body.taskId):null;
  const taskNonce=body.nonce?String(body.nonce):null;
  const planHash=body.planHash?String(body.planHash):null;
  const row={
   challenge,
   macHostId,
   udid:body.udid?String(body.udid):null,
   taskId,
   taskNonce,
   planHash,
   purpose:'R537_WDT_PAIRING',
   createdAt:new Date(t).toISOString(),
   expiresAt:t+ttlMs,
   consumedAt:null,
  };
  pairings.set(challenge,row);
  // Payload for QR: SyncNode WDT only — scanners must not treat as Apple pair
  const qrPayload=JSON.stringify({
   v:1,
   kind:'SYNCNODE_R537_WDT',
   challenge,
   macHostId,
   taskId,
   nonce:taskNonce,
   planHash,
   origin:origin||null,
   rpId:rpId||null,
   note:'Not Apple USB pairing / not Xcode Connect via network',
   doesNot:WDT_DOES_NOT,
  });
  return {
   challenge,
   taskId,
   nonce:taskNonce,
   planHash,
   expiresAt:row.expiresAt,
   qrPayload,
   qrDisplayHint:'Scan in SyncNode PWA to authorize wireless task channel (not Apple pairing)',
   layer:WDT_LAYER.SYNCNODE_CRYPTOGRAPHIC_TRUST,
   appleSystemTrustRequiredSeparately:true,
  };
 }

 /**
  * Complete pairing with a full WebAuthn assertion (not raw ECDSA).
  */
 async function completePairing(body={}){
  purge();
  const assertion=body.webauthn||body.assertion||body;
  const {
   credentialId,
   clientDataJSON,
   authenticatorData,
   signature,
   userHandle,
  }=assertion;
  if(!credentialId||!clientDataJSON||!authenticatorData||!signature){
   throw Object.assign(Error('Full WebAuthn assertion required (credentialId, clientDataJSON, authenticatorData, signature)'),{code:'WDT_ASSERTION_REQUIRED'});
  }
  const {challenge}=parseClientChallenge(clientDataJSON);
  const pending=pairings.get(challenge);
  if(!pending||pending.consumedAt||pending.expiresAt<=now()){
   throw Object.assign(Error('Pairing challenge expired or unknown'),{code:'WDT_CHALLENGE_INVALID'});
  }
  const credential=credentials.get(credentialId);
  if(!credential){
   throw Object.assign(Error('Credential not registered in WDT'),{code:'WDT_CREDENTIAL_UNKNOWN'});
  }
  // Bind device/task/nonce/planHash when the challenge was issued with them
  if(pending.taskId&&body.taskId&&String(body.taskId)!==pending.taskId){
   throw Object.assign(Error('taskId does not match pairing challenge'),{code:'WDT_TASK_MISMATCH'});
  }
  if(pending.taskNonce&&body.nonce&&String(body.nonce)!==pending.taskNonce){
   throw Object.assign(Error('nonce does not match pairing challenge'),{code:'WDT_NONCE_MISMATCH'});
  }
  if(pending.planHash&&body.planHash&&String(body.planHash)!==pending.planHash){
   throw Object.assign(Error('planHash does not match pairing challenge'),{code:'WDT_PLAN_MISMATCH'});
  }
  if(body.expectedCredentialId&&body.expectedCredentialId!==credentialId){
   throw Object.assign(Error('credentialId does not match expected device'),{code:'WDT_CREDENTIAL_MISMATCH'});
  }

  if(webauthn?.assertion){
   const checked=await webauthn.assertion({
    credential,
    clientDataJSON,
    authenticatorData,
    signature,
    userHandle,
    expectedChallenge:challenge,
   });
   credential.signCount=checked.signCount;
  }else if(opts.allowTestStubAssertion===true&&body._testStubVerified===true){
   // Unit tests only — production must inject webauthn.assertion
   credential.signCount=(credential.signCount||0)+1;
  }else{
   throw Object.assign(Error('WebAuthn verifier not configured — cannot treat assertion as raw ECDSA'),{code:'WDT_VERIFIER_REQUIRED'});
  }

  pending.consumedAt=now(); // one-time challenge consume (independent of ECDH)
  // ECDH is a separate step after WebAuthn — do not treat assertion signature as ECDH private key
  const {publicKey,privateKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
  const sessionId=randomBytes(16).toString('base64url');
  const nonce=randomBytes(32).toString('base64url');
  const t=now();
  const session={
   sessionId,
   nonce,
   taskNonce:pending.taskNonce,
   planHash:pending.planHash,
   macHostId:pending.macHostId,
   udid:pending.udid,
   taskId:pending.taskId,
   deviceId:credential.deviceId,
   credentialId:credential.credentialId,
   serverPrivateKeyPkcs8:privateKey.export({format:'der',type:'pkcs8'}).toString('base64url'),
   serverPublicKeySpki:publicKey.export({format:'der',type:'spki'}).toString('base64url'),
   createdAt:new Date(t).toISOString(),
   expiresAt:t+ttlMs,
   layer:WDT_LAYER.SYNCNODE_CRYPTOGRAPHIC_TRUST,
   applePairingCreated:false,
   remoteXpcGranted:false,
  };
  sessions.set(sessionId,session);
  return {
   sessionId,
   nonce,
   taskId:pending.taskId,
   taskNonce:pending.taskNonce,
   planHash:pending.planHash,
   serverPublicKey:session.serverPublicKeySpki,
   transportInfo:WDT_TRANSPORT_INFO,
   deviceId:credential.deviceId,
   credentialId:credential.credentialId,
   macHostId:pending.macHostId,
   expiresAt:session.expiresAt,
   layer:WDT_LAYER.SYNCNODE_CRYPTOGRAPHIC_TRUST,
   steps:{webauthnAssertionVerified:true,ecdhSessionOpened:true,independent:true},
   appleSystemTrust:{
    pairingRecordCreated:false,
    xcodeWirelessAuthorized:false,
    remoteXpcGranted:false,
    note:'WDT session is SyncNode-only; Apple USB-first pair + Connect via network still required for Appium/WDA',
   },
   doesNot:WDT_DOES_NOT,
  };
 }

 /**
  * Encrypt a small control message on an established WDT session (after client ECDH).
  * Client sends peer publicKey + envelope; server can also seal with peer SPKI.
  */
 function sealChannelMessage(sessionId,{peerPublicKeySpki,plaintext,aadExtra=null}={}){
  purge();
  const session=sessions.get(sessionId);
  if(!session||session.expiresAt<=now()){
   throw Object.assign(Error('WDT session expired'),{code:'WDT_SESSION_EXPIRED'});
  }
  if(typeof peerPublicKeySpki!=='string'||typeof plaintext!=='string'){
   throw Object.assign(Error('peerPublicKeySpki and plaintext required'),{code:'WDT_SEAL'});
  }
  const peer=createPublicKey({key:Buffer.from(peerPublicKeySpki,'base64url'),format:'der',type:'spki'});
  if(peer.asymmetricKeyType!=='ec'||peer.asymmetricKeyDetails.namedCurve!=='prime256v1'){
   throw Object.assign(Error('P-256 peer required'),{code:'WDT_PEER'});
  }
  const secret=diffieHellman({
   privateKey:createPrivateKey({key:Buffer.from(session.serverPrivateKeyPkcs8,'base64url'),format:'der',type:'pkcs8'}),
   publicKey:peer,
  });
  let key;
  try{
   key=Buffer.from(hkdfSync('sha256',secret,Buffer.from(session.nonce,'base64url'),Buffer.from(WDT_TRANSPORT_INFO),32));
   const aadObj={sessionId:session.sessionId,nonce:session.nonce,deviceId:session.deviceId,macHostId:session.macHostId,...(aadExtra&&typeof aadExtra==='object'?aadExtra:{})};
   const iv=randomBytes(12);
   const c=createCipheriv('aes-256-gcm',key,iv);
   c.setAAD(Buffer.from(canonical(aadObj)));
   const plain=Buffer.from(plaintext,'utf8');
   const body=Buffer.concat([c.update(plain),c.final(),c.getAuthTag()]);
   plain.fill(0);
   return {
    sessionId,
    publicKey:session.serverPublicKeySpki,
    iv:iv.toString('base64url'),
    ciphertext:body.toString('base64url'),
    transportInfo:WDT_TRANSPORT_INFO,
   };
  }finally{
   secret.fill(0);
   key?.fill(0);
  }
 }

 function openChannelMessage(sessionId,{peerPublicKeySpki,iv,ciphertext,aadExtra=null}={}){
  purge();
  const session=sessions.get(sessionId);
  if(!session||session.expiresAt<=now()){
   throw Object.assign(Error('WDT session expired'),{code:'WDT_SESSION_EXPIRED'});
  }
  const peer=createPublicKey({key:Buffer.from(peerPublicKeySpki,'base64url'),format:'der',type:'spki'});
  const secret=diffieHellman({
   privateKey:createPrivateKey({key:Buffer.from(session.serverPrivateKeyPkcs8,'base64url'),format:'der',type:'pkcs8'}),
   publicKey:peer,
  });
  let key;
  try{
   key=Buffer.from(hkdfSync('sha256',secret,Buffer.from(session.nonce,'base64url'),Buffer.from(WDT_TRANSPORT_INFO),32));
   const aadObj={sessionId:session.sessionId,nonce:session.nonce,deviceId:session.deviceId,macHostId:session.macHostId,...(aadExtra&&typeof aadExtra==='object'?aadExtra:{})};
   const body=Buffer.from(ciphertext,'base64url');
   const d=createDecipheriv('aes-256-gcm',key,Buffer.from(iv,'base64url'));
   d.setAAD(Buffer.from(canonical(aadObj)));
   d.setAuthTag(body.subarray(-16));
   return drainAuthenticatedDecipher(d,body.subarray(0,-16)).toString('utf8');
  }finally{
   secret.fill(0);
   key?.fill(0);
  }
 }

 function status(){
  purge();
  return {
   module:'R5.37_WIRELESS_DEVICE_TRUST',
   phaseBaseline:'R5.37_WIRELESS_MAC_HOST',
   layers:{
    [WDT_LAYER.APPLE_SYSTEM_TRUST]:'USB-once pair + Connect via network + RemoteXPC + WDA (Apple-managed)',
    [WDT_LAYER.SYNCNODE_CRYPTOGRAPHIC_TRUST]:'WebAuthn P-256 + ECDH + AES-GCM (SyncNode-managed)',
   },
   credentials:credentials.size,
   pendingPairings:[...pairings.values()].filter(p=>!p.consumedAt).length,
   sessions:sessions.size,
   doesNot:WDT_DOES_NOT,
   transportInfo:WDT_TRANSPORT_INFO,
   origin,
   rpId,
   verifierConfigured:Boolean(webauthn?.assertion),
   productionWebAuthn:Boolean(webauthn?.assertion)&&opts.allowTestStubAssertion!==true,
   softwareTestsDoNotEqualDeviceAcceptance:true,
  };
 }

 return {
  registerCredential,
  createPairingChallenge,
  completePairing,
  sealChannelMessage,
  openChannelMessage,
  status,
  listCredentials:()=>{purge();return [...credentials.values()].map(publicCredential);},
  WDT_DOES_NOT,
  WDT_TRANSPORT_INFO,
  _pairings:pairings,
  _sessions:sessions,
  _credentials:credentials,
 };
}

/**
 * R5.35 handoff layer.
 *
 * Production path (required): V2.5 `migration-transport.mjs` —
 *   SPKI P-256 ECDH + HKDF(DEPOSIT_TRANSPORT_INFO) + AES-256-GCM, AAD = canonical(session).
 * Demo-compat path: starter raw-key ECDH used only by local crypto unit tests / demo.
 * Do not use the demo-compat packet format on the production Deposit HTTP API.
 */
import {createECDH,randomBytes,hkdfSync,createCipheriv,createDecipheriv,createHash} from 'node:crypto';
import {
 migrationKeyPair,
 encryptDepositPayload,
 decryptDepositPayload,
 DEPOSIT_TRANSPORT_INFO,
} from '../../../../sync-node-tron/scripts/unified-workflow/migration-transport.mjs';

const b64=b=>Buffer.from(b).toString('base64url');
const unb64=s=>Buffer.from(s,'base64url');

export {migrationKeyPair,encryptDepositPayload,decryptDepositPayload,DEPOSIT_TRANSPORT_INFO};

/** Production receiver keypair (SPKI / PKCS8 base64url) — same as Deposit session. */
export function createProductionReceiver(){return migrationKeyPair();}

/** Production encrypt: keystore + password for Deposit commit. */
export function encryptProductionDeposit(serverPublicKey,session,{keystore,password}){
 return encryptDepositPayload(serverPublicKey,session,{keystore,password});
}

export function decryptProductionDeposit(receiverPrivateKey,session,upload){
 return decryptDepositPayload(receiverPrivateKey,session,upload);
}

export function validateV3Shape(v){
 const c=v?.crypto??v?.Crypto;
 if(!v||v.version!==3||!c||!c.cipher||!c.kdf||!c.mac||!c.ciphertext)throw Error('INVALID_V3_SHAPE');
 return {version:3,address:v.address??null,sha256:createHash('sha256').update(JSON.stringify(v)).digest('hex')};
}

// --- Demo-compat (starter) crypto: unit-test / demo only ---
export function createReceiver(){
 const e=createECDH('prime256v1');e.generateKeys();
 return {privateKey:b64(e.getPrivateKey()),publicKey:b64(e.getPublicKey()),mode:'DEMO_COMPAT'};
}
function demoKey(shared,session){return Buffer.from(hkdfSync('sha256',shared,Buffer.from(session),Buffer.from('SyncNode-R535-V3-Handoff-v1'),32));}
export function encryptForReceiver(receiverPublicKey,sessionId,v3){
 const e=createECDH('prime256v1');e.generateKeys();
 const secret=e.computeSecret(unb64(receiverPublicKey));
 const iv=randomBytes(12);
 const cipher=createCipheriv('aes-256-gcm',demoKey(secret,sessionId),iv);
 cipher.setAAD(Buffer.from(sessionId));
 const ciphertext=Buffer.concat([cipher.update(JSON.stringify(v3),'utf8'),cipher.final()]);
 return {version:1,mode:'DEMO_COMPAT',sessionId,ephemeralPublicKey:b64(e.getPublicKey()),iv:b64(iv),ciphertext:b64(ciphertext),tag:b64(cipher.getAuthTag())};
}
export function decryptAtReceiver(receiverPrivateKey,packet){
 if(packet.version!==1||!packet.sessionId)throw Error('INVALID_PACKET');
 const e=createECDH('prime256v1');e.setPrivateKey(unb64(receiverPrivateKey));
 const secret=e.computeSecret(unb64(packet.ephemeralPublicKey));
 const decipher=createDecipheriv('aes-256-gcm',demoKey(secret,packet.sessionId),unb64(packet.iv));
 decipher.setAAD(Buffer.from(packet.sessionId));decipher.setAuthTag(unb64(packet.tag));
 return JSON.parse(Buffer.concat([decipher.update(unb64(packet.ciphertext)),decipher.final()]).toString('utf8'));
}

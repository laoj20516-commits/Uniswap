import fs from 'node:fs';
import {createHash,createPublicKey,verify} from 'node:crypto';
import {canonical,digest,hexAddress,onlyKeys} from './policy.mjs';

// A DeviceApproval proves the paired phone user approved one exact plan. It is never an Owner signature:
// it is a P-256 device signature, while TRON Owner authority is checked separately against secp256k1 Owner keys.
export const DEVICE_APPROVAL_DOMAIN='SyncNode.V25.DeviceApproval';
const DEVICE_APPROVAL_FIELDS=['deviceId','ownerAddress','workflowId','planHash','nonce','expiresAt','signature'];
const reject=(code,message)=>Object.assign(Error(message),{code});
export const deviceApprovalPayload=({deviceId,ownerAddress,workflowId,planHash,nonce,expiresAt})=>canonical({domain:DEVICE_APPROVAL_DOMAIN,deviceId,ownerAddress,...(workflowId?{workflowId}:{}),planHash,nonce,expiresAt});

// Same identity and signature scheme as the V2.4 relay (server/app.mjs): Android Keystore P-256, deviceId = sha256(SPKI DER).
function pairedKey(publicKey){
 try{
  const der=Buffer.from(publicKey,'base64');const key=createPublicKey({key:der,format:'der',type:'spki'});
  if(key.asymmetricKeyType!=='ec'||key.asymmetricKeyDetails.namedCurve!=='prime256v1')return null;
  return {key,deviceId:createHash('sha256').update(der).digest('hex')};
 }catch{return null;}
}

export const DEVICE_APPROVAL_ACCEPTANCE_PURPOSE='DEVICE_APPROVAL_ACCEPTANCE';
// Appends one Owner to one paired device. Only verifyBinding() accepts it; every Owner-bound gate rejects it
// for normal plans, and verifyBinding() rejects every other purpose.
export const DEVICE_OWNER_BINDING_PURPOSE='DEVICE_OWNER_BINDING';

function assertBindingPlan(plan,approval){
 if(plan?.purpose!==DEVICE_OWNER_BINDING_PURPOSE)throw reject('DEVICE_APPROVAL_REJECTED','Device Owner binding plan required');
 if(typeof plan.deviceId!=='string'||!/^[0-9a-f]{64}$/.test(plan.deviceId)||approval?.deviceId!==plan.deviceId)throw reject('DEVICE_APPROVAL_REJECTED','Binding approval must come from the device being bound');
}

function readRelayLedger(stateFile,read,log){
 let db;try{db=JSON.parse(read(stateFile).replace(/^\uFEFF/,''));}catch(error){log('[v25] V2.4 device registry unreadable: '+error.message);return null;}
 return db&&typeof db==='object'&&!Array.isArray(db)?db:null;
}

// Read-only view of the V2.4 relay ledger: pairing stays in V2.4. Re-read on every check so an unpaired device stops being trusted.
export function createV24DeviceRegistry({stateFile,read=file=>fs.readFileSync(file,'utf8'),log=console.error}){
 if(typeof stateFile!=='string'||!stateFile)throw Error('V2.4 relay state file required');
 const load=()=>readRelayLedger(stateFile,read,log);
 return {
  publicKeyOf(deviceId){
   if(typeof deviceId!=='string'||! /^[0-9a-f]{64}$/.test(deviceId))return null;
   const db=load();const devices=db&&typeof db.devices==='object'&&!Array.isArray(db.devices)?db.devices:null;
   const device=devices&&Object.hasOwn(devices,deviceId)?devices[deviceId]:null;
   return device?.deviceId===deviceId&&typeof device.publicKey==='string'?device.publicKey:null;
  },
  /** Paired devices newest-first (P-256 preferred for Safari Deposit / InitializeOnly). */
  listDevices(){
   const db=load();const devices=db&&typeof db.devices==='object'&&!Array.isArray(db.devices)?db.devices:null;
   if(!devices)return [];
   return Object.values(devices)
    .filter(d=>d&&typeof d.deviceId==='string'&&/^[0-9a-f]{64}$/.test(d.deviceId))
    .map(d=>({deviceId:d.deviceId,deviceType:d.deviceType==='webauthn'?'webauthn':'p256',registeredAt:Number.isSafeInteger(d.registeredAt)?d.registeredAt:0,lastSeen:Number.isSafeInteger(d.lastSeen)?d.lastSeen:null,hasPublicKey:typeof d.publicKey==='string'}))
    .sort((a,b)=>b.registeredAt-a.registeredAt||(a.deviceType==='p256'?-1:1));
  },
  webauthnRecordOf(deviceId){
   if(typeof deviceId!=='string'||! /^[0-9a-f]{64}$/.test(deviceId))return null;
   const db=load();const devices=db&&typeof db.devices==='object'&&!Array.isArray(db.devices)?db.devices:null;
   const device=devices&&Object.hasOwn(devices,deviceId)?devices[deviceId]:null;
   if(!device||device.deviceId!==deviceId||device.deviceType!=='webauthn'||typeof device.credentialId!=='string'||typeof device.cosePublicKey!=='string')return null;
   return {deviceId:device.deviceId,credentialId:device.credentialId,cosePublicKey:device.cosePublicKey,signCount:device.signCount};
  },
  approvalChallengeOf(approvalId){
   if(typeof approvalId!=='string'||!approvalId)return null;
   const db=load();const challenges=db&&typeof db.webauthnChallenges==='object'&&!Array.isArray(db.webauthnChallenges)?db.webauthnChallenges:null;
   if(!challenges)return null;
   for(const [challenge,row] of Object.entries(challenges)){
    if(row?.purpose==='approval'&&row.approvalId===approvalId)return {challenge,deviceId:row.deviceId,planHash:row.planHash,nonce:row.nonce,expiresAt:row.expiresAt,consumedAt:row.consumedAt??null};
   }
   return null;
  },
 };
}

// V2.5 re-check of a relay-accepted WebAuthn DeviceApproval. The relay already verified the assertion and
// consumed the one-time challenge; this gate binds that durable evidence to the exact plan and Owner.
export function createWebAuthnBoundApprovalVerifier({registry,now=Date.now,maxLifetimeMs=900000,deviceOwners=null,requireBinding=false}){
 if(typeof registry?.webauthnRecordOf!=='function'||typeof registry?.approvalChallengeOf!=='function')throw Error('WebAuthn device registry required');
 const binding=ownerBinding(deviceOwners);
 if(requireBinding&&!binding)throw Error('R5.2 requires explicit device to Owner bindings');
 return {async verifyBoundApproval(plan,approval,verificationTime=now(),{ownerBindingRequest=false}={}){
  if(ownerBindingRequest)assertBindingPlan(plan,approval);
  else if(binding&&plan?.purpose===DEVICE_OWNER_BINDING_PURPOSE)throw reject('DEVICE_APPROVAL_REJECTED','Device Owner binding approval cannot authorize other plans');
  try{onlyKeys(approval,['protocol','deviceId','ownerAddress','workflowId','planHash','nonce','expiresAt','credentialId','purpose','approvalId','challengeConsumed','receivedAt']);}
  catch{throw reject('DEVICE_APPROVAL_REJECTED','Malformed WebAuthn device approval');}
  if(approval.protocol!=='webauthn')throw reject('DEVICE_APPROVAL_REJECTED','WebAuthn device approval protocol required');
  if(approval.challengeConsumed!==true)throw reject('DEVICE_APPROVAL_REJECTED','WebAuthn challenge was not consumed');
  if(typeof approval.approvalId!=='string'||!approval.approvalId)throw reject('DEVICE_APPROVAL_REJECTED','WebAuthn approval id required');
  if(typeof approval.credentialId!=='string'||!approval.credentialId)throw reject('DEVICE_APPROVAL_REJECTED','WebAuthn credential id required');
  if(approval.planHash!==digest(plan))throw reject('PLAN_HASH_MISMATCH','Device approval does not bind this plan');
  if(approval.workflowId!==plan.id)throw reject('WORKFLOW_MISMATCH','Device approval does not bind this workflow');
  const planPurpose=typeof plan.purpose==='string'?plan.purpose:null;
  const approvalPurpose=approval.purpose===undefined||approval.purpose===null?null:approval.purpose;
  if(approvalPurpose!==planPurpose)throw reject('DEVICE_APPROVAL_REJECTED','Device approval purpose does not match the plan');
  // Acceptance proves the phone channel only. R5.2 / KeyVault / production plans need a fresh bound approval.
  if(requireBinding&&(planPurpose===DEVICE_APPROVAL_ACCEPTANCE_PURPOSE||approvalPurpose===DEVICE_APPROVAL_ACCEPTANCE_PURPOSE))throw reject('DEVICE_APPROVAL_REJECTED','Device acceptance cannot authorize Owner KeyVault migration or production plans');
  let owner=null;try{owner=hexAddress(approval.ownerAddress);}catch{owner=null;}
  if(owner!==plan.walletAddress)throw reject('DEVICE_APPROVAL_REJECTED','Device approval owner differs from the plan');
  const at=verificationTime;
  if(!Number.isSafeInteger(approval.expiresAt)||approval.expiresAt<=at||approval.expiresAt>at+maxLifetimeMs||approval.expiresAt>plan.expiresAt)throw reject('DEVICE_APPROVAL_REJECTED','Device approval expired or outlives the plan');
  if(typeof approval.nonce!=='string'||! /^[A-Za-z0-9_-]{16,128}$/.test(approval.nonce))throw reject('DEVICE_APPROVAL_REJECTED','Invalid device approval nonce');
  if(!ownerBindingRequest&&binding&&!binding.allows(approval.deviceId,owner))throw reject('DEVICE_OWNER_NOT_BOUND','Device is not bound to this Owner');
  const device=registry.webauthnRecordOf(approval.deviceId);
  if(!device||device.credentialId!==approval.credentialId)throw reject('DEVICE_APPROVAL_REJECTED','WebAuthn device is not paired or credential mismatch');
  const challenge=registry.approvalChallengeOf(approval.approvalId);
  if(!challenge||challenge.deviceId!==approval.deviceId||challenge.planHash!==approval.planHash||challenge.nonce!==approval.nonce||challenge.expiresAt!==approval.expiresAt||!Number.isSafeInteger(challenge.consumedAt))throw reject('DEVICE_APPROVAL_REJECTED','WebAuthn challenge evidence missing or not consumed');
  if(typeof approval.receivedAt==='number'&&Number.isSafeInteger(approval.receivedAt)&&approval.receivedAt!==challenge.consumedAt)throw reject('DEVICE_APPROVAL_REJECTED','WebAuthn approval receipt does not match challenge consumption');
  return {deviceId:device.deviceId,nonce:approval.nonce,expiresAt:approval.expiresAt,verifiedAt:at,protocol:'webauthn',approvalId:approval.approvalId,credentialId:device.credentialId};
 }};
}

// Optional binding {deviceId:[ownerAddress,...]}: when configured, a paired device may only approve plans of its listed Owners.
function ownerBinding(deviceOwners){
 if(deviceOwners==null)return null;
 if(typeof deviceOwners!=='object'||Array.isArray(deviceOwners))throw Error('deviceOwners must map device IDs to Owner address lists');
 for(const [deviceId,owners] of Object.entries(deviceOwners)){
  if(!/^[0-9a-f]{64}$/.test(deviceId)||!Array.isArray(owners)||owners.length===0){
   throw Error('deviceOwners must map device IDs to non-empty Owner address lists');
  }
  try{for(const address of owners)hexAddress(address);}catch{
   throw Error('deviceOwners contains an invalid Owner address');
  }
 }
 // Live lookup so autobind can add devices without rebuilding the gate.
 return {
  allows(deviceId,ownerHex){
   if(typeof deviceId!=='string'||!/^[0-9a-f]{64}$/.test(deviceId))return false;
   const owners=Object.hasOwn(deviceOwners,deviceId)?deviceOwners[deviceId]:null;
   if(!Array.isArray(owners)||!owners.length)return false;
   for(const raw of owners){try{if(hexAddress(raw)===ownerHex)return true;}catch{/* skip */}}
   return false;
  },
 };
}

export function createDeviceApprovalGate({registry,now=Date.now,maxLifetimeMs=900000,deviceOwners=null,requireBinding=false,webauthn=null}){
 if(typeof registry?.publicKeyOf!=='function')throw Error('Paired device registry required');
 const binding=ownerBinding(deviceOwners);
 if(requireBinding&&!binding)throw Error('R5.2 requires explicit device to Owner bindings');
 async function check(plan,approval,verificationTime,ownerBindingRequest){
  if(ownerBindingRequest)assertBindingPlan(plan,approval);
  else if(binding&&plan?.purpose===DEVICE_OWNER_BINDING_PURPOSE)throw reject('DEVICE_APPROVAL_REJECTED','Device Owner binding approval cannot authorize other plans');
  if(approval?.protocol==='webauthn'){
   if(typeof webauthn?.verifyBoundApproval!=='function')throw reject('DEVICE_APPROVAL_REJECTED','WebAuthn device approval verifier is not configured');
   return webauthn.verifyBoundApproval(plan,approval,verificationTime,{ownerBindingRequest});
  }
  try{onlyKeys(approval,DEVICE_APPROVAL_FIELDS);}catch{throw reject('DEVICE_APPROVAL_REJECTED','Malformed device approval');}
  if(approval.planHash!==digest(plan))throw reject('PLAN_HASH_MISMATCH','Device approval does not bind this plan');
  if((requireBinding||approval.workflowId!==undefined)&&approval.workflowId!==plan.id)throw reject('WORKFLOW_MISMATCH','Device approval does not bind this workflow');
  let owner=null;try{owner=hexAddress(approval.ownerAddress);}catch{owner=null;}
  if(owner!==plan.walletAddress)throw reject('DEVICE_APPROVAL_REJECTED','Device approval owner differs from the plan');
  // A durable custody grant can recheck its originally verified signature at acceptance time,
  // while still reading the current device registry and Owner binding on every call.
  const at=verificationTime;
  if(!Number.isSafeInteger(approval.expiresAt)||approval.expiresAt<=at||approval.expiresAt>at+maxLifetimeMs||approval.expiresAt>plan.expiresAt)throw reject('DEVICE_APPROVAL_REJECTED','Device approval expired or outlives the plan');
  if(typeof approval.nonce!=='string'||! /^[A-Za-z0-9_-]{16,128}$/.test(approval.nonce))throw reject('DEVICE_APPROVAL_REJECTED','Invalid device approval nonce');
  if(!ownerBindingRequest&&binding&&!binding.allows(approval.deviceId,owner))throw reject('DEVICE_OWNER_NOT_BOUND','Device is not bound to this Owner');
  const publicKey=registry.publicKeyOf(approval.deviceId);if(!publicKey)throw reject('DEVICE_APPROVAL_REJECTED','Device is not paired with the V2.4 relay');
  const paired=pairedKey(publicKey);if(!paired||paired.deviceId!==approval.deviceId)throw reject('DEVICE_APPROVAL_REJECTED','Paired device record is not a consistent P-256 key');
  let valid=false;
  try{valid=typeof approval.signature==='string'&&/^[A-Za-z0-9+/]+={0,2}$/.test(approval.signature)&&verify('sha256',Buffer.from(deviceApprovalPayload(approval),'utf8'),paired.key,Buffer.from(approval.signature,'base64'));}catch{valid=false;}
  if(!valid)throw reject('DEVICE_APPROVAL_REJECTED','Device approval signature invalid');
  return {deviceId:paired.deviceId,nonce:approval.nonce,expiresAt:approval.expiresAt,verifiedAt:at};
 }
 return {
  verify:(plan,approval,verificationTime=now())=>check(plan,approval,verificationTime,false),
  // Skips only the device→Owner lookup, because that binding is what this approval creates.
  verifyBinding:(plan,approval,verificationTime=now())=>check(plan,approval,verificationTime,true),
 };
}

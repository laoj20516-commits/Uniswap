import {createRequire} from 'node:module';
import {randomBytes} from 'node:crypto';
import {envelopePrfInput,PRF_BYTES,wipe} from '../local-wallet-vault-format.mjs';
import {createVaultOwnerSigner} from './owner-vault-signer.mjs';
import {digest,hexAddress} from './policy.mjs';

const require=createRequire(import.meta.url);
const {generateAuthenticationOptions,verifyAuthenticationResponse}=require('@simplewebauthn/server');
const reject=(code,message)=>Object.assign(Error(message),{code});
const b64url=bytes=>Buffer.from(bytes).toString('base64url');
const B64URL=/^[A-Za-z0-9_-]+$/;

function rpIdServes(rpId,origin){const host=new URL(origin).hostname;return host===rpId||host.endsWith('.'+rpId);}

// Passkey gate in front of the Path B vault. A browser "success" is never trusted: the assertion is verified against the
// vault credential's stored public key on a single-use challenge bound to one purpose (this session challenge, or one exact
// plan), and only then is the PRF output used to decrypt A's key. A wrong PRF fails AES-GCM, so authentication and
// decryption must both come from the vault's own credential. The PRF output reaches this server by explicit choice (R5.1).
// `prfKey` turns the passkey PRF output into the vault's unwrapping input (the Owner KeyVault mixes in its server key here).
export function createOwnerVaultService({envelope,trusted,credential,owner,origin,now=Date.now,challengeTtlMs=300000,maxPending=100,counterStore=null,
 webauthn={generateAuthenticationOptions,verifyAuthenticationResponse},signer=createVaultOwnerSigner({envelope,trusted}),prfKey=prf=>prf}){
 const ownerHex41=hexAddress(owner);
 if(!trusted?.vaultId||!trusted.rpId||!trusted.credentialId)throw Error('Owner vault trusted binding (vaultId, rpId, credentialId) required');
 if(envelope?.vaultId!==trusted.vaultId||envelope.binding?.rpId!==trusted.rpId||envelope.binding?.credentialId!==trusted.credentialId)throw Error('Owner vault envelope binding differs from the trusted configuration');
 if(envelope.owner?.hex41!==ownerHex41)throw Error('Owner vault does not record the configured Owner');
 if(!rpIdServes(trusted.rpId,origin))throw Error('Owner vault rpId does not serve this origin');
 if(!(credential?.publicKey instanceof Uint8Array)||!credential.publicKey.length)throw Error('Owner vault credential public key required');
 const prfInput=b64url(envelopePrfInput(envelope)),challenges=new Map();let counter=Math.max(Number.isSafeInteger(credential.counter)?credential.counter:0,counterStore?.get(trusted.credentialId)||0);
 let verifying=false;

 async function options(binding){
  for(const [id,c]of challenges)if(c.expiresAt<=now())challenges.delete(id);
  if(challenges.size>=maxPending)throw reject('OWNER_VAULT_BUSY','Too many pending Owner vault challenges');
  const generated=await webauthn.generateAuthenticationOptions({rpID:trusted.rpId,challenge:randomBytes(32),userVerification:'required',allowCredentials:[{id:trusted.credentialId,transports:credential.transports}]});
  challenges.set(generated.challenge,{...binding,expiresAt:Math.min(binding.expiresAt??Infinity,now()+challengeTtlMs)});
  return {...generated,extensions:{prf:{eval:{first:prfInput}}}};
 }

 async function verified(response,purpose,matches){
  let challenge=null;
  try{challenge=JSON.parse(Buffer.from(String(response?.response?.clientDataJSON),'base64url').toString('utf8')).challenge;}catch{challenge=null;}
  const pending=typeof challenge==='string'?challenges.get(challenge):null;
  if(pending)challenges.delete(challenge);
  if(!pending||pending.purpose!==purpose||pending.expiresAt<=now()||!matches(pending))throw reject('OWNER_VAULT_CHALLENGE_REJECTED','Owner vault challenge missing, expired, consumed or bound to another request');
  if(response.id!==trusted.credentialId)throw reject('OWNER_VAULT_CREDENTIAL_REJECTED','Assertion is not from the Owner vault credential');
  let result=null;
  try{result=await webauthn.verifyAuthenticationResponse({response,expectedChallenge:challenge,expectedOrigin:origin,expectedRPID:trusted.rpId,requireUserVerification:true,credential:{id:trusted.credentialId,publicKey:credential.publicKey,counter,transports:credential.transports}});}catch{result=null;}
  if(result?.verified!==true)throw reject('OWNER_VAULT_ASSERTION_REJECTED','Owner vault passkey assertion rejected');
  const next=result.authenticationInfo.newCounter;
  counterStore?.advance(trusted.credentialId,counter,next);counter=next;
  const first=response.clientExtensionResults?.prf?.results?.first;
  const prfOutput=typeof first==='string'&&B64URL.test(first)?Buffer.from(first,'base64url'):null;
  if(prfOutput?.length!==PRF_BYTES)throw reject('OWNER_VAULT_PRF_MISSING','Passkey did not return the vault PRF output');
  return {pending,prfOutput};
 }
 async function withPrf(response,purpose,matches,use){
  if(verifying)throw reject('OWNER_VAULT_BUSY','Another passkey verification is in progress');
  verifying=true;let output,key;
  try{const {pending,prfOutput}=await verified(response,purpose,matches);output=prfOutput;key=prfKey(prfOutput);return await use(pending,key);}finally{if(output)wipe(output);if(key&&key!==output)wipe(key);verifying=false;}
 }

 return {
  status:()=>({configured:true,owner:ownerHex41,rpId:trusted.rpId,credentialId:trusted.credentialId}),
  custodyOptions:binding=>options({purpose:'CONTINUOUS_CUSTODY',bindingHash:digest(binding),expiresAt:binding.expiresAt}),
  sealCustody:(response,binding,protect)=>withPrf(response,'CONTINUOUS_CUSTODY',p=>p.bindingHash===digest(binding),async(_pending,key)=>{
   // Verify the returned PRF unlocks A before granting unattended custody.
   signer.verifyKey(ownerHex41,key);
   return protect(key);
  }),
  unifiedOptions:(context,plan)=>{if(hexAddress(plan.walletAddress)!==ownerHex41||context.ownerAddress!==ownerHex41||context.planHash!==digest(plan)||!Number.isSafeInteger(context.expiresAt)||context.expiresAt<=now())throw Error('Unified vault plan mismatch');return options({purpose:'UNIFIED',uacId:context.id,ownerAddress:ownerHex41,workflowId:plan.id,planHash:context.planHash,nonce:context.nonce,expiresAt:context.expiresAt});},
  unified:(response,context,plan,message,beforeUnlock)=>withPrf(response,'UNIFIED',p=>p.uacId===context.id&&p.ownerAddress===context.ownerAddress&&p.ownerAddress===ownerHex41&&p.workflowId===plan.id&&p.planHash===digest(plan)&&p.nonce===context.nonce&&p.expiresAt===context.expiresAt,async(_pending,prf)=>{await beforeUnlock();return signer.signUnified(plan,message,{origin,owner:ownerHex41},prf);}),
  sessionOptions:({id,message})=>options({purpose:'SESSION',id,message}),
  signSession:response=>withPrf(response,'SESSION',()=>true,async(pending,prf)=>({id:pending.id,signature:await signer.signSessionMessage(pending.message,{origin,owner:ownerHex41},prf)})),
  authorizeOptions:(workflowId,plan)=>{if(hexAddress(plan.walletAddress)!==ownerHex41)throw reject('OWNER_VAULT_OWNER_MISMATCH','Owner vault does not hold this plan\'s wallet');return options({purpose:'AUTHORIZE',workflowId,planHash:digest(plan)});},
  authorize:(response,workflowId,plan)=>withPrf(response,'AUTHORIZE',p=>p.workflowId===workflowId&&p.planHash===digest(plan),(_pending,prf)=>signer.authorizeOwnerUpdate(plan,prf)),
  revokeOptions:()=>options({purpose:'REVOKE'}),
  confirmRevocation:response=>withPrf(response,'REVOKE',()=>true,async()=>true),
 };
}

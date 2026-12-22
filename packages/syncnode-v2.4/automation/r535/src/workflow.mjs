import {validateV3Shape,decryptAtReceiver,decryptProductionDeposit} from './handoff.mjs';
import {hexAddress} from '../../../../sync-node-tron/scripts/unified-workflow/policy.mjs';

/**
 * Orchestration façade over production adapters.
 * Does not invent READY/SUCCESS without adapter evidence.
 */

export async function receiveAndInitialize({packet,receiverPrivateKey,session,adapters,material=null}){
 if(!session?.owner&&!session?.ownerAddress)throw Error('AUTHORIZATION_REQUIRED');
 if(!session?.planHash||!session?.approved)throw Error('AUTHORIZATION_REQUIRED');
 if(packet&&packet.sessionId&&session.id&&packet.sessionId!==session.id)throw Error('SESSION_MISMATCH');
 if(!await adapters.verifyDeviceApproval(session))throw Error('DEVICE_APPROVAL_REQUIRED');

 let v3Material=material;
 if(!v3Material&&packet){
  if(packet.mode==='DEMO_COMPAT'||packet.ephemeralPublicKey&&packet.tag){
   // Starter demo packet — not production Deposit.
   const v3=decryptAtReceiver(receiverPrivateKey,packet);
   validateV3Shape(v3);
   v3Material={keystore:JSON.stringify(v3),password:session.password};
  }else if(receiverPrivateKey&&packet.publicKey&&packet.ciphertext){
   const plain=decryptProductionDeposit(receiverPrivateKey,session.depositSession??session,packet);
   const parsed=JSON.parse(Buffer.isBuffer(plain)?plain.toString('utf8'):plain);
   v3Material={keystore:parsed.keystore,password:parsed.password};
   if(Buffer.isBuffer(plain))plain.fill(0);
  }
 }
 if(!v3Material?.keystore||!v3Material?.password)throw Error('V3_MATERIAL_REQUIRED');

 const shape=validateV3Shape(typeof v3Material.keystore==='string'?JSON.parse(v3Material.keystore):v3Material.keystore);
 let recovered;
 try{
  recovered=await adapters.decryptAndVerifyV3(v3Material);
  if(!recovered.macVerified||recovered.address!==hexAddress(session.owner??session.ownerAddress))throw Error('OWNER_MISMATCH_OR_MAC_INVALID');
  if(!await adapters.verifyOwnerChallenge(recovered,session))throw Error('OWNER_PROOF_REQUIRED');
  const evidence=await adapters.initializeVault(recovered,session);
  if(!evidence?.readbackVerified)throw Error('VAULT_READBACK_FAILED');
  return {
   status:'OWNER_KEYVAULT_READY',
   owner:hexAddress(session.owner??session.ownerAddress),
   v3Digest:shape.sha256,
   readbackVerified:true,
   authMode:evidence.authMode??'PASSWORD_V1',
   via:evidence.via??null,
   productionReady:adapters.meta?.productionReady===true,
  };
 }finally{
  recovered?.wipe?.();
  if(typeof v3Material.password==='string')v3Material.password='';
 }
}

/**
 * Owner permission update after PASSWORD_V1 unlock → SignPort.
 * Distinct from executeApprovedUsdt (Independent Signer S).
 */
export async function signOwnerPermissionAfterUnlock({unlockToken,workflowId=null,plan,adapters}){
 if(!adapters?.signOwnerPermissionWithUnlock)throw Error('ADAPTER_MISSING');
 if(typeof unlockToken!=='string'||!unlockToken)throw Error('UNLOCK_REQUIRED');
 if(!plan)throw Error('PLAN_REQUIRED');
 const out=await adapters.signOwnerPermissionWithUnlock({unlockToken,workflowId,plan});
 if(out?.signEngine&&out.signEngine!=='tronlink-core'&&out.signEngine!=='ethers'){
  throw Error('UNEXPECTED_SIGN_ENGINE');
 }
 return {
  status:'OWNER_SIGNED',
  channel:'OWNER_KEYVAULT_SIGNPORT',
  signEngine:out.signEngine||'tronlink-core',
  unlockBound:out.unlockBound===true,
  approval:out.approval??null,
  signedOwnerTransaction:out.signedOwnerTransaction??null,
  workflowId:out.workflowId??workflowId,
 };
}

export async function executeApprovedUsdt({session,adapters}){
 if(!session?.approved||!session?.planHash)throw Error('AUTHORIZATION_REQUIRED');
 if(!await adapters.verifyDeviceApproval(session))throw Error('DEVICE_APPROVAL_REQUIRED');
 const plan=await adapters.getCanonicalPlan(session);
 plan._session=session;
 if(plan.planHash!==session.planHash||plan.owner!==hexAddress(session.owner??session.ownerAddress)||plan.network!=='nile')throw Error('PLAN_MISMATCH');
 if(!await adapters.verifyActivePermission(plan))throw Error('ACTIVE_PERMISSION_MISSING');
 if(!await adapters.validatePolicy(plan))throw Error('POLICY_REJECTED');
 const tx=await adapters.buildUsdtTransfer({...plan,transfer:session.transfer,workflowId:session.workflowId});
 if(!await adapters.verifyUnsignedTransaction(tx,plan))throw Error('TX_MISMATCH');
 const signed=await adapters.signWithAuthorizedSigner(tx,plan);
 if(signed?.replacesKeyVault===true||signed?.replacesExtensionCli===true)throw Error('BOUNDARY');
 const receipt=await adapters.broadcastAndWait(signed,{...plan,_session:session,workflowId:session.workflowId});
 if(receipt?.result==='DRY_RUN'){
  return {status:'DRY_RUN',txID:null,planHash:plan.planHash,broadcast:false,claimedSuccess:false,productionReady:false,detail:'Broadcast disabled; standing policy dry-run only',signChannel:signed.signChannel||'INDEPENDENT_SIGNER_S'};
 }
 if(receipt?.result!=='SUCCESS'||!receipt?.txID)throw Error('TRANSACTION_NOT_CONFIRMED');
 if(!await adapters.verifyTransferEvent(receipt,plan))throw Error('TRANSFER_EVENT_MISMATCH');
 return {status:'SUCCESS',txID:receipt.txID,planHash:plan.planHash,broadcast:true,claimedSuccess:receipt.claimedSuccess===true,signChannel:signed.signChannel||'INDEPENDENT_SIGNER_S',signEngine:signed.signEngine||'tronlink-core'};
}

/** Build a desensitized audit object — never include private keys, passwords, or V3 plaintext. */
export function auditEvidence(parts){
 return {
  owner:parts.owner??null,
  authMode:parts.authMode??'PASSWORD_V1',
  passkeyRequired:false,
  v3Digest:parts.v3Digest??null,
  vaultStatus:parts.vaultStatus??null,
  permissionUpdate:parts.permissionUpdate??null,
  active3:parts.active3??null,
  usdtTx:parts.usdtTx??null,
  status:parts.status??null,
  time:parts.time??new Date().toISOString(),
 };
}

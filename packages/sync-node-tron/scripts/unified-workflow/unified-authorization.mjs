import {randomUUID,randomBytes} from 'node:crypto';
import {clone,digest,walletSessionMessage,keystorePlanBinding,hexAddress} from './policy.mjs';

export const APPROVED_ACTIONS=Object.freeze(['SESSION_LOGIN','OWNER_APPROVAL','OWNER_TRANSACTION']);
export const executionPolicyOf=plan=>({ownerAddress:plan.walletAddress,signerAddress:plan.signerAddress,network:'TRON_NILE',permissionId:plan.prepared.permissionId,allowedContracts:[plan.policy.token],allowedSelectors:['a9059cbb'],allowedRecipients:plan.policy.recipients,tokenContracts:[plan.policy.token],maxSingleAmount:plan.policy.maxPerTransaction,maxTotalAmount:plan.policy.maxTotal,maxExecutions:plan.policy.maxExecutions,maxFeeLimitSun:plan.policy.maxFeeLimitSun,expiration:plan.policy.expiresAt,version:52});
/**
 * R5.2 durable authorization journal.
 * R557-08: optional resolveVault(plan) selects the KeyVault for plan.walletAddress (account isolation).
 * Omitting resolveVault keeps legacy single-vault behavior.
 */
export function createUnifiedAuthorization({store,engine,services,vault,deviceGate,origin,now=Date.now,resolveVault=null}){
 if(!store||!engine||!services||!vault||!deviceGate)throw Error('R5.2 requires both authorization channels and an Owner vault');
 const events=(c,stage)=>[...c.events,{stage,at:now()}];
 function vaultFor(plan){
  if(typeof resolveVault!=='function')return vault;
  let selected;
  try{selected=resolveVault(plan);}
  catch(error){throw Object.assign(Error(error?.message||'KeyVault resolution failed'),{code:error?.code||'ACCOUNT_VAULT_REQUIRED',cause:error});}
  if(!selected||typeof selected.status!=='function')throw Object.assign(Error('No KeyVault for this plan Owner'),{code:'ACCOUNT_VAULT_REQUIRED'});
  return selected;
 }
 function assertVaultOwnsPlan(active,plan){
  const held=active.status();
  if(held.configured===true){
   let owner=null;
   try{owner=held.owner?hexAddress(held.owner):null;}catch{owner=null;}
   let planOwner=null;
   try{planOwner=hexAddress(plan.walletAddress);}catch{planOwner=null;}
   if(!owner||!planOwner||owner!==planOwner){
    throw Object.assign(Error('Configured vault Owner mismatch'),{code:'OWNER_VAULT_OWNER_MISMATCH'});
   }
  }
  return held;
 }
 function checked(id,session){const c=store.context(id);if(!c)throw Error('Unknown unified authorization');const v=engine.get(c.workflowId,session);if(v.revokedAt||v.planHash!==c.planHash||digest(executionPolicyOf(v.plan))!==c.policyHash||session.ownerFingerprint!==digest(v.plan.prepared.snapshot.owner)||session.revokedAt||session.expiresAt<=now())throw Error('Unified authorization revoked or changed');return {c,v};}
 function fresh(c){if(c.expiresAt<=now()||c.revokedAt)throw Error('Unified authorization expired or revoked');}
 function publicContext(c){const {signed,deviceApproval,loginMessage,...out}=c;if(!c.consumedAt&&['AWAITING_APPROVAL','VERIFYING','SIGNATURES_VERIFYING','READY_FOR_BROADCAST'].includes(c.status)&&c.expiresAt<=now())out.status='EXPIRED';if(c.status==='AUTOMATION_ACTIVE'&&c.executionPolicy.expiration<=now())out.status='POLICY_EXPIRED';return clone(out);}
 return {
  usesAccountVaultResolver:typeof resolveVault==='function',
  get(id,session){const {c}=checked(id,session);return publicContext(c);},
  async options(workflowId,session){
   const v=engine.get(workflowId,session);if(v.state!=='AWAITING_OWNER_APPROVAL'||v.initializationApproved||v.revokedAt||now()>=v.plan.expiresAt)throw Error('Plan is not awaiting a fresh complete authorization');
   if(v.plan.prepared.action!=='ADD'||v.plan.prepared.permissionId!==3)throw Error('R5.2 initialization requires the explicit Active #3 ADD plan');
   const active=vaultFor(v.plan);
   const held=assertVaultOwnsPlan(active,v.plan),importing=held.configured===false;
   if(importing&&held.explicitMigration)throw Error('Complete the separately authorized Owner KeyVault initialization before confirming this plan');
   if(!importing&&held.owner!==v.plan.walletAddress)throw Error('Configured vault Owner mismatch');
   if(!importing&&held.rewrapRequired)throw Object.assign(Error('Legacy PRF vault requires re-InitializeOnly under R5.35 PASSWORD_V1'),{code:'REWRAP_REQUIRED'});
   const keystoreBound=()=>{const keystore=keystorePlanBinding(v.plan);if(!keystore)throw Object.assign(Error('已批准的计划没有绑定官方 V3 Keystore'),{code:'KEY_CUSTODY_UNBOUND'});return {keystore,keystoreHash:digest(keystore)};};
   const existing=store.context(workflowId);if(existing){fresh(existing);if(existing.planHash!==v.planHash||(existing.keyImport&&existing.keystoreHash!==keystoreBound().keystoreHash))throw Error('Unified authorization revoked or changed');if(existing.status!=='AWAITING_APPROVAL')throw Error('Authorization already exists; inspect its status');return {context:publicContext(existing),authMode:'PASSWORD_V1',unlockRequired:true,passkeyRequired:false,...(existing.keyImport?{keyImport:true}:{})};}
   const p=v.plan.prepared.target,executionPolicy=executionPolicyOf(v.plan);
   const c={id:randomUUID(),workflowId,ownerAddress:v.plan.walletAddress,signerAddress:v.plan.signerAddress,network:'TRON_NILE',authorizationVersion:52,permission:{id:3,name:p.name,threshold:p.threshold,keys:p.keys.map(k=>({address:k.hex41,weight:k.weight})),operations:p.operations},permissionId:3,planHash:v.planHash,executionPolicy,policyHash:digest(executionPolicy),approvedActions:[...APPROVED_ACTIONS],nonce:randomBytes(32).toString('base64url'),deviceApprovalId:null,passkeyCredentialId:null,passkeyVerified:false,passwordUnlockRequired:true,expiresAt:Math.min(v.plan.expiresAt,now()+300000),consumedAt:null,status:'AWAITING_APPROVAL',events:[{stage:'PLAN_CREATED',at:now()},{stage:'AWAITING_APPROVAL',at:now()}],...(importing?{keyImport:{required:true},...keystoreBound()}:{})};
   // Protocol version is 52; every newly approved policy gets its own immutable authorization revision.
   c.authorizationRevision=c.id;
   store.createContext(c);return {context:publicContext(c),authMode:'PASSWORD_V1',unlockRequired:true,passkeyRequired:false,...(importing?{keyImport:true}:{})};
  },
  /** @deprecated R5.35 — Passkey registration removed. */
  async registerPasskey(){throw Object.assign(Error('R5.35 does not register Passkeys for unified authorization'),{code:'PASSKEY_DEPRECATED'});},
  async authorize(id,{unlockToken,response,deviceApproval,approvedActions,planHash,keyImport},session){
   let {c,v}=checked(id,session);fresh(c);
   if(planHash!==c.planHash||digest(approvedActions)!==digest(APPROVED_ACTIONS))throw Error('Explicit approval of all three actions and this exact plan is required');
   if(c.keyImport&&c.keystoreHash!==digest(keystorePlanBinding(v.plan)??{}))throw Object.assign(Error('Explicit approval of all three actions and this exact plan is required'),{code:'PLAN_HASH_MISMATCH'});
   if(Boolean(c.keyImport)!==(keyImport!==undefined))throw Error(c.keyImport?'This authorization requires the explicit key migration':'Key migration is only accepted while the Owner KeyVault is empty');
   // R5.35: unlockToken + DeviceApproval; Passkey-only bodies rejected.
   if(response!==undefined&&unlockToken===undefined)throw Object.assign(Error('Passkey assertions are not accepted under R5.35; unlock with the V3 Keystore password first'),{code:'PASSKEY_DEPRECATED'});
   if(typeof unlockToken!=='string'||!unlockToken)throw Object.assign(Error('unlockToken required'),{code:'UNLOCK_REQUIRED'});
   if(c.keyImport)throw Object.assign(Error('Complete separate PASSWORD_V1 InitializeOnly before unified authorize'),{code:'SEPARATE_MIGRATION_REQUIRED'});
   if(deviceApproval?.workflowId!==c.workflowId||deviceApproval.nonce!==c.nonce)throw Error('Both channels must bind the same workflow and authorization nonce');
   if(deviceApproval.expiresAt!==c.expiresAt)throw Error('Both channels must bind the same authorization expiration');
   await deviceGate.verify(v.plan,deviceApproval);
   store.changeContext(c.id,['AWAITING_APPROVAL'],'VERIFYING',{events:events(c,'APPROVAL_VERIFIED')});
   try{
    const loginMessage=walletSessionMessage({origin,owner:c.ownerAddress,nonce:c.id,expiresAt:c.expiresAt});
    let nonceConsumed=false;
    const beforeUnlock=async()=>{
     const current=checked(id,session);fresh(current.c);await deviceGate.verify(current.v.plan,deviceApproval);
     if(!nonceConsumed){store.consumeDeviceNonce(deviceApproval.deviceId,deviceApproval.nonce,c.workflowId);nonceConsumed=true;}
    };
    const active=vaultFor(v.plan);
    assertVaultOwnsPlan(active,v.plan);
    const signed=await active.unifiedWithUnlock(unlockToken,c,v.plan,loginMessage,beforeUnlock);
    c=store.context(id);
    c=store.changeContext(id,['VERIFYING'],'SIGNATURES_VERIFYING',{events:[...events(c,'VAULT_UNLOCKED'),{stage:'UAC_CREATED',at:now()},{stage:'SESSION_SIGNED',at:now()},{stage:'OWNER_APPROVAL_SIGNED',at:now()},{stage:'OWNER_TRANSACTION_SIGNED',at:now()}]});
    const identity=await services.verifyIdentity(c.ownerAddress,loginMessage,[signed.loginSignature]);
    if(identity?.verified!==true||identity.ownerFingerprint!==session.ownerFingerprint)throw Error('Unified Session Login authority rejected');
    if(await services.verifyApproval(v.plan,signed.approval)!==true)throw Error('Unified Owner Approval rejected');
    await services.validateOwnerTransaction(v.plan,signed.signedOwnerTransaction);
    fresh(checked(id,session).c);await deviceGate.verify(v.plan,deviceApproval);
    c=store.changeContext(id,['SIGNATURES_VERIFYING'],'READY_FOR_BROADCAST',{signed:clone(signed),deviceApproval:clone(deviceApproval),loginMessage,passkeyVerified:false,passwordUnlockVerified:true,deviceApprovalId:digest(deviceApproval),signatureEvidence:{sessionVerified:true,approvalVerified:true,transactionVerified:true,transactionId:signed.signedOwnerTransaction.txID},events:[...events(c,'SIGNATURES_VERIFIED'),{stage:'READY_FOR_BROADCAST',at:now()}]});
    return publicContext(c);
   }catch(error){const current=store.context(id);if(['VERIFYING','SIGNATURES_VERIFYING'].includes(current.status))store.changeContext(id,[current.status],'FAILED',{failure:'UNIFIED_AUTHORIZATION_FAILED',events:events(current,'FAILED')});const code=typeof error?.code==='string'&&/^[A-Z0-9_]{1,64}$/.test(error.code)?error.code:'UNIFIED_AUTHORIZATION_FAILED';throw Object.assign(Error(`Unified authorization failed (${code}); no automatic retry or broadcast`),{cause:error,code});}
  },
  async broadcast(id,{planHash,transactionId,approveBroadcast},session){
   let {c,v}=checked(id,session);
   if(approveBroadcast!==true||planHash!==c.planHash||transactionId!==c.signatureEvidence?.transactionId)throw Error('Separate exact transaction broadcast approval required');
   if(c.status!=='READY_FOR_BROADCAST')throw Error('Authorization already consumed; reconcile existing chain operations without resubmitting');
   fresh(c);await deviceGate.verify(v.plan,c.deviceApproval);
   c=store.changeContext(id,['READY_FOR_BROADCAST'],'SUBMITTING',{consumedAt:now(),broadcastApproval:{planHash,transactionId,at:now(),sessionId:session.id},events:events(c,'BROADCAST_APPROVED')});
   try{
    const result=await engine.activateIndependentSigner(c.workflowId,{approval:c.signed.approval,signedOwnerTransaction:c.signed.signedOwnerTransaction,deviceApproval:c.deviceApproval,dryRun:false},session);
    const active=result.signerActivation?.signerVerified===true&&result.proofTxId;
    store.changeContext(id,['SUBMITTING'],active?'AUTOMATION_ACTIVE':result.state==='FAILED'?'FAILED':'CHAIN_PENDING',{chainState:result.state,events:[...events(c,'CHAIN_RESULT_RECORDED'),...(active?[{stage:'ONCHAIN_VERIFIED',at:now()},{stage:'SIGNER_PERMISSION_VERIFIED',at:now()},{stage:'AUTOMATION_ACTIVE',at:now()}]:[])]});
    return {context:publicContext(store.context(id)),workflow:result};
   }catch(error){store.changeContext(id,['SUBMITTING'],'RECONCILIATION_REQUIRED',{failure:'SUBMISSION_RESULT_REQUIRES_RECONCILIATION',events:events(c,'RECONCILIATION_REQUIRED')});throw Error('Submission requires reconciliation; authorization will not sign or broadcast again');}
  },
  sync(id,session){const {c,v}=checked(id,session);if(['CHAIN_PENDING','RECONCILIATION_REQUIRED','SUBMITTING'].includes(c.status)&&v.proofTxId&&v.signerActivation.signerVerified){store.changeContext(id,[c.status],'AUTOMATION_ACTIVE',{chainState:v.state,events:[...events(c,'ONCHAIN_VERIFIED'),{stage:'SIGNER_PERMISSION_VERIFIED',at:now()},{stage:'AUTOMATION_ACTIVE',at:now()}]});}return publicContext(store.context(id));},
  async continue(id,session){
   const {c,v}=checked(id,session);
   if(!c.consumedAt||!['CHAIN_PENDING','RECONCILIATION_REQUIRED','SUBMITTING'].includes(c.status))throw Error('No consumed initialization to continue');
   const permissionDone=v.plan.prepared.action!=='ADD'||v.operations.some(o=>String(o.id).endsWith(':permission')&&o.state==='COMPLETED');
   // Permission already confirmed on-chain: finish signer proof under policy window without re-litigating the 5m UAC/plan activation expiry.
   if(!permissionDone){fresh(c);await deviceGate.verify(v.plan,c.deviceApproval);}
   for(const op of v.operations.filter(o=>!['COMPLETED','REJECTED'].includes(o.state)))await engine.reconcile(c.workflowId,op.id,session);
   const result=await engine.activateIndependentSigner(c.workflowId,{dryRun:false},session);
   return {context:this.sync(id,session),workflow:result};
  },
  revoke(id,session){const {c}=checked(id,session);if(!['AWAITING_APPROVAL','READY_FOR_BROADCAST','FAILED'].includes(c.status))throw Error('Reconcile in-flight authorization first');return publicContext(store.changeContext(id,[c.status],'REVOKED',{revokedAt:now(),signed:null,events:events(c,'REVOKED')}));},
 };
}

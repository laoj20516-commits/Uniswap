import {clone,digest,newActivation,sessionOwner,transferOf,policyOf,onlyKeys,approvalMessage,hexAddress,STATES,keystorePlanBinding} from './policy.mjs';
import {BACKUP_DETAIL,planBackupCompatibility} from './backup-compatibility.mjs';
export {canonical,digest,STATES} from './policy.mjs';

function confirmed(evidence,txID,{allowFailed=false}={}){
 if(evidence?.verified!==true||evidence.txID!==txID||!Number.isSafeInteger(evidence.blockNumber)||evidence.blockNumber<0||! /^[0-9a-f]{64}$/i.test(evidence.blockID||''))throw Error('Explicit confirmed transaction evidence required');
 if(evidence.failed===true&&!allowFailed)throw Error('Confirmed transaction failed');return evidence;
}
export function createUnifiedWorkflow({store,services,allowBroadcast=false,now=Date.now,deviceGate=null,keyCustody=null,backupCompatibility=null}) {
 if(!store||!services)throw Error('Workflow store and adapters required');
 // A paired-device approval is required only when a device gate is configured; it never replaces the Owner signatures.
 async function checkDevice(row,deviceApproval){
  if(!deviceGate){if(deviceApproval!=null)throw Error('Device approval gate is not configured');return null;}
  if(deviceApproval==null)throw Object.assign(Error('Paired device approval required'),{code:'DEVICE_APPROVAL_REQUIRED'});
  return deviceGate.verify(clone(row.plan),clone(deviceApproval));
 }
 const get=id=>{const row=store.get(id);if(!row)throw Error('Unknown workflow');if(digest(row.plan)!==row.planHash)throw Error('Stored plan hash mismatch');return row;};
 // An expired standing policy cannot be resumed. If nothing is still pending, retire the
 // local row so the same Owner can prepare a fresh plan. History stays; chain permissions stay.
 const releaseExpiredIdle=owner=>{
  const id=store.currentWorkflowId(owner);
  if(!id)return;
  const row=get(id);
  if(row.revokedAt||now()<row.plan.policy.expiresAt)return;
  if(store.operations(id).some(op=>!['COMPLETED','REJECTED'].includes(op.state)))return;
  store.retire(id);
 };
 const gate=(row,session)=>{sessionOwner(session,row.plan.walletAddress,now());if(session.ownerFingerprint!==digest(row.plan.prepared.snapshot.owner))throw Error('Session Owner authority differs from approved workflow');if(row.revokedAt)throw Error('Workflow locally revoked');if(now()>=row.plan.policy.expiresAt)throw Error('Standing policy expired');};
 const stage=(id,state,extra={})=>{if(!STATES.includes(state))throw Error('Invalid workflow state');return store.update(id,row=>({...row,...extra,state,events:[...row.events,{stage:state,at:now()}]}));};
 const publicOperation=op=>({id:op.id,state:op.state,kind:op.kind,amount:op.amount,txID:op.txID||op.prepared?.tx?.txID||null,...(op.authorization?{authorization:op.authorization}:{}),...(op.receipt?{receipt:op.receipt}:{})});
 const view=row=>{
  const ops=store.operations(row.id),transfers=ops.filter(op=>op.kind==='TRANSFER'),reserved=transfers.reduce((n,op)=>n+BigInt(op.amount),0n),remaining=BigInt(row.plan.policy.maxTotal)-reserved;
  const remainingExecutions=Math.max(0,row.plan.policy.maxExecutions-transfers.length);
  const localBlockedReason=row.revokedAt?'LOCALLY_REVOKED':now()>=row.plan.policy.expiresAt?'POLICY_EXPIRED':!row.proofTxId?'INITIALIZATION_REQUIRED':remainingExecutions===0||remaining<=0n?'BUDGET_EXHAUSTED':ops.some(op=>!['COMPLETED','REJECTED'].includes(op.state))?'OPERATION_PENDING':null;
  const permissionVerified=row.events.some(event=>event.stage==='PERMISSION_VERIFIED');
  const signerVerified=row.events.some(event=>event.stage==='SIGNER_VERIFIED')&&Boolean(row.proofTxId);
  const standing=row.state==='STANDING_ACTIVE'&&permissionVerified&&signerVerified;
  return {id:row.id,state:row.state,initializationApproved:row.activationApproved===true,evidenceMode:services.evidenceMode,localBlockedReason,budget:{reservedTokenUnits:reserved.toString(),remainingTokenUnits:(remaining<0n?0n:remaining).toString(),remainingExecutions},permissionStatus:'fresh chain check required before each sign/broadcast',planHash:row.planHash,approvalMessage:approvalMessage(row.plan),plan:clone(row.plan),events:row.events,operations:ops.map(publicOperation),permissionTxId:row.permissionTxId||null,proofTxId:row.proofTxId||null,failure:row.failure||null,revokedAt:row.revokedAt||null,signerActivation:{walletAddress:row.plan.walletAddress,signerAddress:row.plan.signerAddress,permissionId:row.plan.prepared.permissionId,permissionTxId:row.permissionTxId||null,permissionVerified,signerVerified,status:standing?'STANDING_ACTIVE':row.state==='FAILED'?'FAILED':row.state}};
 };
 function live(){if(allowBroadcast!==true)throw Error('Broadcast disabled in this runtime');}
 function fresh(row){if(now()>=row.plan.expiresAt)throw Error('Activation approval expired; prepare a newly approved workflow');}
 // After Active #3 permission is confirmed on-chain, finish signer proof under the standing policy window
 // (plan.expiresAt is only a 5m pre-broadcast activation window and may already have elapsed).
 function permissionUpdateCompleted(row){
  if(row.plan.prepared.action!=='ADD')return true;
  return store.operation(row.id+':permission')?.state==='COMPLETED';
 }
 function requireInitWindow(row){
  if(permissionUpdateCompleted(row)){
   if(now()>=row.plan.policy.expiresAt)throw Error('Standing policy expired');
   return;
  }
  fresh(row);
 }
 async function finishOperation(op){
  const result=await services.requireConfirmed(op.txID||op.prepared.tx.txID,op.prepared.tx,op.kind,op.prepared.expected);
  let current=store.operation(op.id);if(['COMPLETED','REJECTED'].includes(current.state))return current;
  if(result?.pending===true&&result.verified===false)return store.setOperation(op.id,[current.state],'PENDING');
  confirmed(result,op.txID||op.prepared.tx.txID,{allowFailed:true});
  return store.setOperation(op.id,[current.state],result.failed===true?'REJECTED':'COMPLETED',{receipt:clone(result)});
 }
 async function runOperation({id,row,kind,terms,prepared,sign,validate,session,beforeBroadcast=null}){
  gate(row,session);live();
  const requestHash=digest({workflow:row.id,kind,terms});
  const initializing=kind==='PERMISSION_UPDATE'||id===row.id+':proof:'+row.plan.proof.requestId;
  const authorization={method:initializing?'OWNER_INITIALIZATION':'STANDING_POLICY',activationPlanHash:row.planHash,sessionId:session.id,owner:row.plan.walletAddress,authorizedAt:now(),expiresAt:Math.min(session.expiresAt,initializing?row.plan.expiresAt:row.plan.policy.expiresAt)};
  let op=store.reserve({id,workflow:row.id,owner:row.plan.walletAddress,kind,requestHash,amount:kind==='TRANSFER'?terms.amount:'0',policy:row.plan.policy,data:{prepared:clone(prepared),terms:clone(terms),authorization}});
  if(op.state==='COMPLETED')return op;
  if(op.state==='REJECTED')throw Error('This request was rejected; never sign or broadcast it again');
  if(op.state!=='RESERVED')return op;
  try{op=store.setOperation(id,['RESERVED'],'SIGNING',{authorization});}catch{return store.operation(id);}
  try{
   const proofAfterPermission=kind==='TRANSFER'&&id===row.id+':proof:'+row.plan.proof.requestId&&permissionUpdateCompleted(row);
   gate(get(row.id),session);if(kind==='PERMISSION_UPDATE'||id===row.id+':proof:'+row.plan.proof.requestId)requireInitWindow(row);
   const signed=clone(await sign(clone(op.prepared)));
   if(await validate(clone(op.prepared),signed)!==true)throw Error('Signed transaction validation did not return true');
   gate(get(row.id),session);if(kind==='PERMISSION_UPDATE'||id===row.id+':proof:'+row.plan.proof.requestId)requireInitWindow(row);
   // DeviceApproval was already bound at Owner authorization/broadcast; do not re-fail proof on the short plan window.
   if(initializing&&deviceGate&&!proofAfterPermission){const latest=get(row.id);await checkDevice(latest,latest.deviceApproval);}
   if(beforeBroadcast)await beforeBroadcast();
   op=store.setOperation(id,['SIGNING'],'SIGNED',{signed,txID:signed.txID});
   // Persist the identity and intent BEFORE the only broadcast attempt. A crash must not cause a retry.
   op=store.setOperation(id,['SIGNED'],'BROADCASTING');
   const response=await services.broadcast(clone(signed));
   op=store.operation(id);if(['COMPLETED','REJECTED'].includes(op.state))return op;
   if(response?.result===false){store.setOperation(id,['BROADCASTING','PENDING'],'REJECTED');throw Error('Node explicitly rejected transaction');}
   if(response?.result!==true)return store.setOperation(id,['BROADCASTING','PENDING'],'PENDING');
   op=store.setOperation(id,['BROADCASTING','PENDING'],'PENDING');
   return await finishOperation(op);
  }catch(error){
   const current=store.operation(id);
   if(['SIGNING','SIGNED'].includes(current.state))store.setOperation(id,[current.state],'REJECTED');
   if(['SIGNING','SIGNED','REJECTED'].includes(current.state))stage(row.id,'FAILED',{failure:'OPERATION_REJECTED'});
   else if(['BROADCASTING','PENDING'].includes(current.state))stage(row.id,kind==='PERMISSION_UPDATE'?'PERMISSION_BROADCASTED':'EXECUTING',{failure:'SUBMISSION_REQUIRES_RECONCILIATION'});
   // BROADCASTING/PENDING remain durable and hold the owner slot: response loss is not failure evidence.
   throw error;
  }
 }
 async function completeActivation(row,session,{deferProof=false,proofTransactionId=null,beforeBroadcast=null}={}){
  gate(row,session);requireInitWindow(row);
  if(!row.permissionTxId&&permissionUpdateCompleted(row)){
   const permOp=store.operation(row.id+':permission');
   if(permOp?.txID)row=store.update(row.id,r=>({...r,permissionTxId:permOp.txID}));
  }
  const permission=await services.verifyPermission(clone(row.plan));
  if(permission?.verified!==true||permission.permissionId!==row.plan.prepared.permissionId||typeof permission.fingerprint!=='string')throw Error('Explicit on-chain permission readback required');
  row=stage(row.id,'PERMISSION_VERIFIED',{permissionFingerprint:permission.fingerprint,...(row.permissionTxId?{permissionTxId:row.permissionTxId}:{})});
  const terms=transferOf(row.plan.proof,row.plan.policy,now());
  const id=row.id+':proof:'+terms.requestId;
  const old=store.operation(id);
  const prepared=old?.prepared||row.preparedProof||await services.prepareTransfer(clone(row.plan),clone(terms),row.permissionFingerprint);
  if(deferProof){
   const saved=store.update(row.id,r=>({...r,proofApprovalRequired:true,preparedProof:r.preparedProof??clone(prepared)}));
   return {...view(saved),proofPreview:{transactionId:saved.preparedProof.tx.txID,terms:clone(terms)}};
  }
  if(row.proofApprovalRequired&&proofTransactionId!==prepared.tx.txID)throw Error('Separate exact proof transaction approval required');
  const op=await runOperation({id,row,kind:'TRANSFER',terms,prepared,session,beforeBroadcast,
   sign:p=>services.signTransfer(clone(row.plan),p,row.permissionFingerprint),
   validate:(p,signed)=>services.validateTransfer(clone(row.plan),p,signed,row.permissionFingerprint)});
  if(op.state!=='COMPLETED'){if(op.state==='REJECTED')stage(row.id,'FAILED',{failure:'SIGNER_PROOF_FAILED'});return {...view(get(row.id)),operation:publicOperation(op)};}
  confirmed(op.receipt,op.txID);
  if(await services.assertStanding(clone(row.plan),row.permissionFingerprint)!==true)throw Error('Permission changed during signer proof');
  gate(get(row.id),session);
  stage(row.id,'SIGNER_VERIFIED',{proofTxId:op.txID});
  return view(stage(row.id,'STANDING_ACTIVE'));
 }
 return {
  async prepareActivation(request,session){
   const input=clone(request);sessionOwner(session,hexAddress(input.walletAddress),now());
   onlyKeys(input,['walletAddress','signerAddress','policy','proof']);hexAddress(input.signerAddress);transferOf(input.proof,policyOf(input.policy,now()),now());
   const prepared=await services.prepare(input);const plan=newActivation(input,prepared,now());
   // Bind the exact pre-configured backup into the plan hash, but only while the vault is still empty and waiting for it.
   // A device backup can only contribute this public compatibility result. It never supplies a key.
   const compatibility=typeof backupCompatibility==='function'?backupCompatibility():null;
   if(compatibility)plan.backupCompatibility=planBackupCompatibility(compatibility);
   const custody=typeof keyCustody==='function'?keyCustody():null;
   if(custody){
    if(custody.problem){
     if(custody.problem==='KEY_SOURCE_NOT_CONFIGURED'&&plan.backupCompatibility)throw Object.assign(Error(BACKUP_DETAIL.OFFICIAL_RECOVERY_REQUIRED),{code:'OFFICIAL_RECOVERY_REQUIRED'});
     throw Object.assign(Error(custody.detail),{code:custody.problem});
    }
    plan.keyCustody={type:custody.type,fileName:custody.fileName,sha256:custody.sha256,bytes:custody.bytes,kdf:custody.kdf,kdfWork:custody.kdfWork,addressDeclared:custody.addressDeclared,credentialConfigured:custody.credentialConfigured===true};
    const binding=keystorePlanBinding(plan);if(!binding)throw Object.assign(Error('已批准的计划没有绑定官方 V3 Keystore'),{code:'KEY_CUSTODY_UNBOUND'});
    if(binding.addressDeclared!==null&&binding.addressDeclared!==plan.walletAddress)throw Object.assign(Error('备份声明的地址不是本次授权的钱包 A，工作流已暂停'),{code:'BACKUP_TARGET_MISMATCH'});
    plan.keyCustody=binding;
   }
   if(session.ownerFingerprint!==digest(plan.prepared.snapshot.owner))throw Error('Owner authority changed since session verification');
   if(services.signerAddress()!==plan.signerAddress)throw Error('Configured signer mismatch');
   releaseExpiredIdle(plan.walletAddress);
   const row={id:plan.id,plan,planHash:digest(plan),state:'AWAITING_OWNER_APPROVAL',events:['UNINITIALIZED','WALLET_CONNECTED','SIGNER_CONFIGURED','PERMISSION_PREPARED','AWAITING_OWNER_APPROVAL'].map(stage=>({stage,at:now()}))};
   store.create(row);return view(row);
  },
  get(id,session){const row=get(id);sessionOwner(session,row.plan.walletAddress,now());return view(row);},
  currentWorkflow(session){
   const owner=hexAddress(session?.owner);
   sessionOwner(session,owner,now());
   releaseExpiredIdle(owner);
   const id=store.currentWorkflowId(owner);
   return id?view(get(id)):null;
  },
  async activateIndependentSigner(id,{approval,signedOwnerTransaction,deviceApproval,dryRun=true,deferProof=false,proofTransactionId=null,beforeBroadcast=null}={},session){
   let row=get(id);gate(row,session);
   if(row.state==='STANDING_ACTIVE')return view(row);
   if(row.activationApproved){
    if(row.plan.prepared.action==='ADD'){
     const old=store.operation(row.id+':permission');if(old?.state!=='COMPLETED')return {...view(row),operation:old?publicOperation(old):null};
    }
    if(deviceApproval!==undefined&&dryRun===false){
     const refreshed=await checkDevice(row,deviceApproval);
     if(refreshed)store.consumeDeviceNonce(refreshed.deviceId,refreshed.nonce,row.id);
     store.update(id,r=>({...r,deviceApproval:clone(deviceApproval)}));row=get(id);
    }
    if(dryRun!==false)return {...view(row),dryRun:true};live();return completeActivation(row,session,{deferProof,proofTransactionId,beforeBroadcast});
   }
   fresh(row);
   const device=await checkDevice(row,deviceApproval);
   const approvalCopy=clone(approval);
   if(await services.verifyApproval(clone(row.plan),approvalCopy)!==true)throw Error('Owner approval rejected');
   if(dryRun!==false)return {...view(row),dryRun:true,broadcast:false};
   live();
   let signed=null;
   if(row.plan.prepared.action==='ADD'){
    signed=clone(await services.validateOwnerTransaction(clone(row.plan),clone(signedOwnerTransaction)));
    if(!signed||! /^[0-9a-f]{64}$/i.test(signed.txID||'')||!Array.isArray(signed.signature)||!signed.signature.length)throw Error('Validated Owner transaction required');
   }
   gate(get(id),session);fresh(row);
   if(device)store.consumeDeviceNonce(device.deviceId,device.nonce,row.id);
   store.consumeApproval(row.planHash,row.id);
   store.update(id,r=>({...r,activationApproved:true,...(deferProof?{proofApprovalRequired:true}:{}),approval:approvalCopy,...(device?{deviceApproval:clone(deviceApproval)}:{}),initializationAuthorization:{method:'OWNER_SIGNATURES',planHash:r.planHash,sessionId:session.id,verifiedAt:now(),expiresAt:r.plan.expiresAt,...(device?{device}:{})}}));row=get(id);
   if(signed){
    const prepared={tx:row.plan.prepared.permissionTransaction,expected:{ownerPermission:row.plan.prepared.snapshot.owner}};
    const op=await runOperation({id:row.id+':permission',row,kind:'PERMISSION_UPDATE',terms:{planHash:row.planHash},prepared,session,beforeBroadcast,
     sign:async()=>signed,validate:async (_p,tx)=>{await services.validateOwnerTransaction(clone(row.plan),tx);return true;}});
    stage(id,'PERMISSION_BROADCASTED',{permissionTxId:op.txID||signed.txID});
    if(op.state==='REJECTED')return {...view(stage(id,'FAILED',{failure:'CONFIRMED_OR_NODE_REJECTION'})),operation:publicOperation(op)};
    if(op.state!=='COMPLETED')return {...view(get(id)),operation:publicOperation(op)};
   }
   return completeActivation(get(id),session,{deferProof,proofTransactionId,beforeBroadcast});
  },
  async execute(id,input,session,{dryRun=true}={}){
   const row=get(id);gate(row,session);
   if(!['STANDING_ACTIVE','COMPLETED','EXECUTING','FAILED'].includes(row.state)||!row.proofTxId)throw Error('Independent signer not activated');
   const terms=transferOf(clone(input),row.plan.policy,now());
   if(await services.assertStanding(clone(row.plan),row.permissionFingerprint)!==true)throw Error('Standing permission unavailable');
   const opId=id+':execute:'+terms.requestId,old=store.operation(opId);
   if(old&&old.requestHash!==digest({workflow:id,kind:'TRANSFER',terms}))throw Error('Request ID terms changed');
   const reservations=store.operations(id).filter(op=>op.kind==='TRANSFER');
   if(!old&&(reservations.length>=row.plan.policy.maxExecutions||reservations.reduce((n,op)=>n+BigInt(op.amount),0n)+BigInt(terms.amount)>BigInt(row.plan.policy.maxTotal)))throw Error('Standing budget exhausted');
   if(dryRun!==false)return {status:'DRY_RUN',workflowId:id,terms,authorization:{method:'STANDING_POLICY',activationPlanHash:row.planHash},broadcast:false};
   live();
   const prepared=old?.prepared||await services.prepareTransfer(clone(row.plan),clone(terms),row.permissionFingerprint);
   stage(id,'EXECUTING');
   const op=await runOperation({id:opId,row:get(id),kind:'TRANSFER',terms,prepared,session,
    sign:p=>services.signTransfer(clone(row.plan),p,row.permissionFingerprint),
    validate:(p,signed)=>services.validateTransfer(clone(row.plan),p,signed,row.permissionFingerprint)});
   if(op.state==='COMPLETED')stage(id,'COMPLETED');else if(op.state==='REJECTED')stage(id,'FAILED',{failure:'CONFIRMED_TRANSACTION_FAILED'});
   return {status:op.state,workflowId:id,authorization:{method:'STANDING_POLICY',activationPlanHash:row.planHash},operation:publicOperation(op)};
  },
  async reconcile(id,operationId,session){
   const row=get(id);sessionOwner(session,row.plan.walletAddress,now());
   let op=store.operation(operationId);if(!op||op.workflow!==id)throw Error('Operation does not belong to this workflow');
   if(['COMPLETED','REJECTED'].includes(op.state))return publicOperation(op);
   if(await services.expiredOnConfirmedChain(clone(op.prepared.tx))===true){
    // Query the exact txID once first: an expired transaction may have been included before expiry.
    const receipt=await services.requireConfirmed(op.txID||op.prepared.tx.txID,op.prepared.tx,op.kind,op.prepared.expected);
    if(receipt?.pending===true&&receipt.verified===false)return publicOperation(store.setOperation(op.id,[op.state],'REJECTED',{failure:'EXPIRED_ON_CONFIRMED_CHAIN'}));
    confirmed(receipt,op.txID||op.prepared.tx.txID,{allowFailed:true});return publicOperation(store.setOperation(op.id,[op.state],receipt.failed===true?'REJECTED':'COMPLETED',{txID:receipt.txID,receipt:clone(receipt)}));
   }
   op=await finishOperation(op);if(op.kind==='TRANSFER'&&op.id.startsWith(row.id+':execute:')&&!row.revokedAt&&['COMPLETED','REJECTED'].includes(op.state))stage(id,op.state==='COMPLETED'?'COMPLETED':'FAILED');return publicOperation(op);
  },
  retire(id,session){const row=get(id);sessionOwner(session,row.plan.walletAddress,now());return view(store.retire(id));},
 };
}


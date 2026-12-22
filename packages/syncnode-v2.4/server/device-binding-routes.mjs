import fs from 'node:fs';
import {randomBytes,randomUUID} from 'node:crypto';
import {digest,hexAddress,onlyKeys} from '../../sync-node-tron/scripts/unified-workflow/policy.mjs';
import {DEVICE_OWNER_BINDING_PURPOSE} from '../../sync-node-tron/scripts/unified-workflow/device-approval.mjs';
import {base58FromHex41} from '../../sync-node-tron/scripts/local-wallet-keyfile.mjs';
import {probeOwnerKeyVaultIntegrity} from './vault-integrity.mjs';
import {maybeApproveLabHostBinding,labHostDeviceId} from './r558-lab-host-auto-approve.mjs';
import {recordBindingProvenance,dropBindingProvenance} from './v24-device-owner-autobind.mjs';
import {gateSensitiveDeviceAction} from './device-trust-enforcement.mjs';
import {buildDeviceTrustSnapshot} from './device-trust-snapshot.mjs';

const DEVICE_ID=/^[0-9a-f]{64}$/;
const MAX_PENDING=100;

export const DEVICE_UNBIND_EFFECTS=Object.freeze([
 '本设备将不能再为该账户批准任何计划（Active #3 授权、迁移、备份存入等），立即生效',
 '该账户已发出但尚未完成的设备批准请求，即使设备之后批准也会被拒绝',
 '本设备已绑定的其他账户不受影响',
 '链上已生效的 Active #3 权限和已在运行的授权不会因解绑而撤销，需要另行撤销',
 '解绑不需要该设备参与；之后重新绑定需要再次由设备持有人批准，autobind 不会自动重新绑定此设备',
]);

/**
 * Explicit device→Owner onboarding: the Owner comes only from the verified wallet session, and the paired
 * device holder must approve a DEVICE_OWNER_BINDING plan. Commit appends; other Owners' bindings are untouched.
 * Unbinding needs only a freshly authenticated session of that Owner — never the device, which may be lost —
 * and records the device in `unboundDevices` so autobind cannot silently rebind it.
 */
export function mountDeviceBindingRoutes(app,{auth,approvalRelay,deviceGate,deviceRegistry,deviceOwners,unboundDevices=[],deviceOwnerProvenance=null,strictProvenance=false,persist,auditFile=null,ownerVault=null,accountVaults=null,v25Config=null,now=Date.now,ttlMs=300_000,unbindFreshMs=300_000}){
 const provenance=deviceOwnerProvenance&&typeof deviceOwnerProvenance==='object'&&!Array.isArray(deviceOwnerProvenance)?deviceOwnerProvenance:null;
 const pending=new Map(),pendingUnbinds=new Map();
 const available=(_req,res,next)=>{
  if(!approvalRelay||typeof deviceGate?.verifyBinding!=='function'||!deviceRegistry||!deviceOwners||typeof persist!=='function')return res.status(503).json({error:'Device binding unavailable',code:'DEVICE_BINDING_UNAVAILABLE'});
  next();
 };
 const unbindAvailable=(_req,res,next)=>{
  if(!deviceOwners||!Array.isArray(unboundDevices)||typeof persist!=='function')return res.status(503).json({error:'Device unbinding unavailable',code:'DEVICE_BINDING_UNAVAILABLE'});
  next();
 };
 const boundTo=(deviceId,owner)=>(deviceOwners[deviceId]??[]).some(o=>{try{return hexAddress(o)===owner;}catch{return false;}});
 const paired=deviceId=>Boolean(deviceRegistry.publicKeyOf?.(deviceId)||deviceRegistry.webauthnRecordOf?.(deviceId));
 // Options/preflight must judge trust from the same snapshot as diagnostics/handoff, including account-level
 // orphans and (under strict provenance) bindings that lack a holder-approval source.
 const trustFor=(owner,deviceId)=>buildDeviceTrustSnapshot({owner,deviceRegistry,deviceOwners,unboundDevices,deviceOwnerProvenance:provenance,strictProvenance,candidateDeviceId:deviceId}).deviceTrust;
 const prune=()=>{const t=now();for(const map of [pending,pendingUnbinds])for(const [id,row] of map)if(row.plan.expiresAt<=t)map.delete(id);};
 const audit=entry=>{if(auditFile)fs.appendFileSync(auditFile,JSON.stringify({ts:new Date(now()).toISOString(),...entry})+'\n',{encoding:'utf8',mode:0o600});};
 // `extra` carries only public lifecycle identifiers/states (bindingId, approvalStatus, deliveryStatus) — never tokens, nonces or signatures.
 const rejected=(req,action,code,deviceId,extra={})=>audit({event:'device_binding_rejected',action,code,owner:base58FromHex41(req.walletSession.owner),deviceId:typeof deviceId==='string'&&DEVICE_ID.test(deviceId)?deviceId:null,sessionId:req.walletSession.id,...extra});
 const deny=(req,res,action,status,code,error,deviceId,extra={})=>{rejected(req,action,code,deviceId,extra);return res.status(status).json({error,code,...extra});};
 // Unbinding is security-reducing only for the acting Owner, but a 30-minute token is still too stale for it.
 const fresh=session=>Number.isSafeInteger(session.authenticatedAt)&&now()-session.authenticatedAt<=unbindFreshMs;
 // Both the map and the autobind tombstones change together; on a failed write memory must match the file again.
 const commitState=(deviceId,nextOwners)=>{
  const previous=Object.hasOwn(deviceOwners,deviceId)?deviceOwners[deviceId]:undefined,previousUnbound=[...unboundDevices];
  const previousProvenance=provenance?JSON.parse(JSON.stringify(provenance)):null;
  if(nextOwners.owners.length)deviceOwners[deviceId]=nextOwners.owners;else delete deviceOwners[deviceId];
  if(nextOwners.tombstone&&!unboundDevices.includes(deviceId))unboundDevices.push(deviceId);
  // Record/clear binding provenance in lockstep with the owner map, so a failed write rolls both back together.
  if(provenance){
   if(nextOwners.record)recordBindingProvenance(provenance,nextOwners.record);
   if(nextOwners.dropOwner)dropBindingProvenance(provenance,deviceId,nextOwners.dropOwner);
  }
  try{persist(deviceOwners,unboundDevices,provenance||undefined);}
  catch(error){
   if(previous===undefined)delete deviceOwners[deviceId];else deviceOwners[deviceId]=previous;
   unboundDevices.splice(0,unboundDevices.length,...previousUnbound);
   if(provenance&&previousProvenance){for(const k of Object.keys(provenance))delete provenance[k];Object.assign(provenance,previousProvenance);}
   throw error;
  }
 };

 app.post('/api/device-binding/options',auth,available,async(req,res)=>{
  onlyKeys(req.body,['deviceId']);
  const owner=req.walletSession.owner,deviceId=req.body.deviceId;
  if(typeof deviceId!=='string'||!DEVICE_ID.test(deviceId))return deny(req,res,'bind',400,'DEVICE_ID_INVALID','deviceId must be a 64-hex paired device id',deviceId);
  // R5.59: server-side trust gate (not UI-only). Orphan bound+unpaired → INCONSISTENT.
  {
   const id=deviceId.toLowerCase();
   const deviceTrust=trustFor(owner,id);
   const gate=gateSensitiveDeviceAction({
    pairedOnRelay:paired(id),
    boundToThisOwner:boundTo(id,owner),
    deviceTrust,
   });
   if(!gate.ok&&gate.code==='DEVICE_TRUST_INCONSISTENT'){
    rejected(req,'bind',gate.code,id);
    return res.status(gate.status).json({
     error:gate.error,
     code:gate.code,
     DEVICE_TRUST_STATUS:deviceTrust.DEVICE_TRUST_STATUS,
     DEVICE_TRUST_VERIFIED:false,
     PRODUCTION_E2E_SUCCESS:false,
    });
   }
  }
  if(!paired(deviceId))return deny(req,res,'bind',404,'DEVICE_NOT_PAIRED','Device is not paired with the V2.4 relay',deviceId);
  if(boundTo(deviceId,owner))return deny(req,res,'bind',409,'DEVICE_ALREADY_BOUND','Device already bound to this Owner',deviceId);
  prune();
  if(pending.size>=MAX_PENDING)return deny(req,res,'bind',429,'DEVICE_BINDING_BUSY','Too many pending device bindings',deviceId);
  const expiresAt=now()+ttlMs;
  const plan={id:'device-owner-binding:'+randomUUID(),purpose:DEVICE_OWNER_BINDING_PURPOSE,walletAddress:owner,ownerBase58:base58FromHex41(owner),deviceId,expiresAt};
  const planHash=digest(plan),nonce=randomBytes(32).toString('base64url');
  const r=await approvalRelay.request({deviceId,plan,planHash,nonce,expiresAt});
  const bindingId=randomUUID();
  pending.set(bindingId,{plan,planHash,deviceRequestId:r.id,sessionId:req.walletSession.id});
  audit({event:'device_binding_requested',bindingId,deviceRequestId:r.id,planHash,expiresAt,deviceId,owner:plan.ownerBase58,sessionId:req.walletSession.id});
  // Lab host only: explicit DeviceApproval with enrolled Windows key (not a skip; not other phones).
  let labHostApproval=null;
  if(v25Config){
   try{
    labHostApproval=await maybeApproveLabHostBinding({
     config:v25Config,deviceId,deviceRequestId:r.id,
    });
    if(labHostApproval?.ok)audit({
     event:'lab_host_device_approval',deviceId,deviceRequestId:r.id,
     owner:plan.ownerBase58,sessionId:req.walletSession.id,
    });
   }catch(error){
    labHostApproval={ok:false,reason:String(error?.message||error).slice(0,160)};
   }
  }
  res.json({
   bindingId,deviceRequestId:r.id,planHash,expiresAt,deviceId,ownerAddress:plan.ownerBase58,
   labHostApproval:labHostApproval&&{
    ok:labHostApproval.ok===true,
    skipped:labHostApproval.skipped===true,
    reason:labHostApproval.reason||null,
   },
  });
 });

 app.post('/api/device-binding/:id/commit',auth,available,async(req,res)=>{
  onlyKeys(req.body,['deviceRequestId']);
  const row=pending.get(req.params.id),deviceId=row?.plan.deviceId;
  if(!row||row.plan.walletAddress!==req.walletSession.owner)return deny(req,res,'bind',404,'DEVICE_BINDING_UNKNOWN','Unknown device binding');
  const bindingId=req.params.id;
  if(row.plan.expiresAt<=now()){pending.delete(bindingId);return deny(req,res,'bind',410,'DEVICE_BINDING_EXPIRED','Device binding expired',deviceId,{bindingId,approvalStatus:'EXPIRED'});}
  if(req.body.deviceRequestId!==row.deviceRequestId)return deny(req,res,'bind',400,'DEVICE_REQUEST_MISMATCH','deviceRequestId does not match this binding',deviceId,{bindingId});
  let r;
  try{r=await approvalRelay.read(row.deviceRequestId);}
  catch(error){
   const msg=String(error?.message||error);
   // Unpairing deletes the device on the relay, so reading its request fails instead of returning a revoked row.
   if(/Device unpaired/i.test(msg)){pending.delete(bindingId);return deny(req,res,'bind',403,'DEVICE_APPROVAL_REVOKED','Device approval request was revoked (device unpaired)',deviceId,{bindingId,approvalStatus:'REVOKED'});}
   return deny(req,res,'bind',503,'DEVICE_RELAY_UNAVAILABLE','Device relay unavailable; approval state unknown',deviceId,{bindingId,approvalStatus:'UNKNOWN',deliveryStatus:'UNKNOWN'});
  }
  // The relay keeps no delivery receipt: a pending row may or may not have reached the phone yet.
  if(r.status==='revoked'){pending.delete(bindingId);return deny(req,res,'bind',403,'DEVICE_APPROVAL_REVOKED','Device approval request was revoked (device unpaired)',deviceId,{bindingId,approvalStatus:'REVOKED'});}
  if(r.status!=='approved'||!r.approval)return deny(req,res,'bind',403,'DEVICE_APPROVAL_REQUIRED','Paired device has not approved this binding',deviceId,{bindingId,approvalStatus:'PENDING',deliveryStatus:'UNKNOWN'});
  if(r.planHash!==row.planHash||r.deviceId!==deviceId)return deny(req,res,'bind',403,'PLAN_HASH_MISMATCH','Device approval does not match this binding',deviceId,{bindingId});
  try{await deviceGate.verifyBinding(row.plan,r.approval);}
  catch(error){rejected(req,'bind',error.code||'DEVICE_APPROVAL_REJECTED',deviceId,{bindingId,approvalStatus:'REJECTED'});throw error;}
  // Consume before mutating so a concurrent commit cannot apply the same approval twice.
  if(pending.get(bindingId)!==row)return deny(req,res,'bind',404,'DEVICE_BINDING_UNKNOWN','Unknown device binding',deviceId);
  pending.delete(bindingId);
  const {ownerBase58}=row.plan;
  // A second, separately approved binding for an already-bound pair changes nothing and is not recorded as a new binding.
  if(boundTo(deviceId,row.plan.walletAddress)){
   audit({event:'device_owner_bind_noop',bindingId,deviceId,owner:ownerBase58,approvalId:r.id,sessionId:req.walletSession.id});
   return res.json({bound:true,alreadyBound:true,deviceId,ownerAddress:ownerBase58,ownerCount:deviceOwners[deviceId].length});
  }
  commitState(deviceId,{owners:[...(deviceOwners[deviceId]??[]),ownerBase58],tombstone:false,record:{deviceId,ownerBase58,source:'approval',approvalId:r.id,planHash:row.planHash,boundAt:now()}});
  audit({event:'device_owner_bound',bindingId,deviceId,owner:ownerBase58,approvalId:r.id,planHash:row.planHash,bindingSource:'approval',sessionId:req.walletSession.id,ownerCount:deviceOwners[deviceId].length});
  res.json({bound:true,deviceId,ownerAddress:ownerBase58,ownerCount:deviceOwners[deviceId].length});
 });

 app.post('/api/device-binding/unbind/options',auth,unbindAvailable,(req,res)=>{
  onlyKeys(req.body,['deviceId']);
  const owner=req.walletSession.owner,deviceId=req.body.deviceId;
  if(typeof deviceId!=='string'||!DEVICE_ID.test(deviceId))return deny(req,res,'unbind',400,'DEVICE_ID_INVALID','deviceId must be a 64-hex device id',deviceId);
  if(!fresh(req.walletSession))return deny(req,res,'unbind',401,'REAUTH_REQUIRED','Sign in again before unbinding a device',deviceId);
  // Same answer whether the device is unknown or bound only to other Owners: those bindings are not this session's to see.
  if(!boundTo(deviceId,owner))return deny(req,res,'unbind',404,'DEVICE_NOT_BOUND','Device is not bound to this Owner',deviceId);
  prune();
  if(pendingUnbinds.size>=MAX_PENDING)return deny(req,res,'unbind',429,'DEVICE_BINDING_BUSY','Too many pending device unbinds',deviceId);
  const ownerAddress=base58FromHex41(owner),expiresAt=now()+ttlMs,unbindId=randomUUID();
  pendingUnbinds.set(unbindId,{plan:{walletAddress:owner,ownerBase58:ownerAddress,deviceId,expiresAt},sessionId:req.walletSession.id});
  res.json({unbindId,deviceId,ownerAddress,expiresAt,effects:DEVICE_UNBIND_EFFECTS,confirmWith:{deviceId,ownerAddress,confirm:true}});
 });

 app.post('/api/device-binding/unbind/:id/commit',auth,unbindAvailable,(req,res)=>{
  onlyKeys(req.body,['deviceId','ownerAddress','confirm']);
  const row=pendingUnbinds.get(req.params.id),deviceId=row?.plan.deviceId;
  if(!row||row.plan.walletAddress!==req.walletSession.owner||row.sessionId!==req.walletSession.id)return deny(req,res,'unbind',404,'DEVICE_UNBIND_UNKNOWN','Unknown device unbind',req.body.deviceId);
  if(row.plan.expiresAt<=now()){pendingUnbinds.delete(req.params.id);return deny(req,res,'unbind',410,'DEVICE_UNBIND_EXPIRED','Device unbind expired',deviceId);}
  if(req.body.confirm!==true||req.body.deviceId!==deviceId||req.body.ownerAddress!==row.plan.ownerBase58)return deny(req,res,'unbind',400,'UNBIND_CONFIRMATION_REQUIRED','Confirm the exact device and account to unbind',deviceId);
  if(!fresh(req.walletSession))return deny(req,res,'unbind',401,'REAUTH_REQUIRED','Sign in again before unbinding a device',deviceId);
  pendingUnbinds.delete(req.params.id);
  if(!boundTo(deviceId,row.plan.walletAddress))return deny(req,res,'unbind',409,'DEVICE_NOT_BOUND','Device is not bound to this Owner',deviceId);
  const remaining=deviceOwners[deviceId].filter(o=>{try{return hexAddress(o)!==row.plan.walletAddress;}catch{return true;}});
  try{commitState(deviceId,{owners:remaining,tombstone:true,dropOwner:row.plan.ownerBase58});}
  catch(error){
   audit({event:'device_owner_unbind_failed',deviceId,owner:row.plan.ownerBase58,sessionId:req.walletSession.id});
   return res.status(500).json({error:'Device binding could not be saved; nothing was changed',code:'DEVICE_BINDING_PERSIST_FAILED'});
  }
  audit({event:'device_owner_unbound',deviceId,owner:row.plan.ownerBase58,sessionId:req.walletSession.id,remainingOwnerCount:remaining.length});
  res.json({unbound:true,deviceId,ownerAddress:row.plan.ownerBase58});
 });

 const previewId=id=>id.slice(0,8)+'…'+id.slice(-6);
 const probeKeyVault=(owner)=>{
  let globalConfigured=false,globalOwnerMatchesSession=false;
  try{
   const s=ownerVault?.status?.();
   globalConfigured=s?.configured===true;
   let vaultOwner=null;
   try{if(s?.owner)vaultOwner=hexAddress(s.owner);}catch{/* ignore */}
   globalOwnerMatchesSession=globalConfigured&&vaultOwner===owner;
  }catch{/* ignore */}
  let accountVaultConfigured=false,accountVaultIsLegacy=false,accountVaultStructuralOk=false,accountBundle=null;
  try{
   if(typeof accountVaults?.get==='function'){
    accountBundle=accountVaults.get(owner);
    accountVaultStructuralOk=Boolean(accountBundle?.vault);
    const s=accountBundle?.vault?.status?.();
    accountVaultConfigured=s?.configured===true&&accountBundle?.legacy!==true;
    accountVaultIsLegacy=accountBundle?.legacy===true;
   }
  }catch{accountVaultStructuralOk=false;}
  const active=accountVaultConfigured?accountBundle.vault
   :(globalOwnerMatchesSession?ownerVault:null);
  const integrity=active?probeOwnerKeyVaultIntegrity(active,owner):{
   structuralOk:false,cryptographicVerified:false,vaultIntegrityVerified:false,reason:'NO_SESSION_VAULT',
  };
  return {
   globalConfigured,
   globalOwnerMatchesSession,
   accountVaultConfigured,
   accountVaultIsLegacy,
   accountVaultStructuralOk,
   vaultOwnerMatchesSession:accountVaultConfigured||globalOwnerMatchesSession,
   vaultScope:accountVaultConfigured?'account':(globalOwnerMatchesSession?'legacy-global':(accountVaults?'account-required':null)),
   vaultIntegrityVerified:integrity.vaultIntegrityVerified===true,
   vaultCryptographicIntegrityVerified:false,
   vaultIntegrity:integrity,
   integrityNote:integrity.reason==='STRUCTURAL_OK_CRYPTO_PENDING'
    ?'结构完整性已通过；密码学完整性须解锁/验签探针'
    :'结构或归属未通过；密码学完整性未验证',
  };
 };

 /**
  * G4/G5 read-only diagnostics: pairing vs binding vs KeyVault isolation.
  * deviceId is an identifier only — never treated as proof of authority. Does not list other Owners.
  */
 // Read-only lookup so the Owner can pick the Windows lab host; binding still goes through options + DeviceApproval.
 app.get('/api/device-binding/lab-host',auth,(req,res)=>{
  const id=labHostDeviceId(v25Config);
  res.set('Cache-Control','no-store').json(id
   ?{available:true,deviceId:id,deviceIdPreview:previewId(id),pairedOnRelay:paired(id),boundToThisOwner:boundTo(id,req.walletSession.owner),PRODUCTION_E2E_SUCCESS:false}
   :{available:false,deviceId:null,reason:v25Config?'NO_LAB_HOST_RECORD':'NO_V25_CONFIG',PRODUCTION_E2E_SUCCESS:false});
 });

 app.get('/api/device-binding/diagnostics',auth,(req,res)=>{
  const owner=req.walletSession.owner;
  const ownerAddress=base58FromHex41(owner);
  const registryAvailable=Boolean(deviceRegistry);
  const rawCandidate=typeof req.query?.deviceId==='string'?req.query.deviceId.trim().toLowerCase():'';
  if(rawCandidate&&!DEVICE_ID.test(rawCandidate)){
   return res.status(400).json({error:'deviceId must be a 64-hex paired device id',code:'DEVICE_ID_INVALID'});
  }
  const keyVault=probeKeyVault(owner);
  // R5.59.1: single snapshot shared with handoff (F03).
  const snap=buildDeviceTrustSnapshot({
   owner,
   deviceRegistry,
   deviceOwners,
   unboundDevices,
   deviceOwnerProvenance:provenance,
   strictProvenance,
   candidateDeviceId:rawCandidate||null,
   depositReadyClaim:false,
   vaultIntegrityVerified:keyVault.vaultIntegrityVerified===true,
  });
  // Include full deviceId so G4/P02 same-snapshot match is not preview-only (P01 R03).
  const candidate=snap.candidate?{
   deviceId:snap.candidate.deviceId,
   deviceIdPreview:snap.candidate.deviceIdPreview,
   pairedOnRelay:snap.candidate.pairedOnRelay,
   boundToThisOwner:snap.candidate.boundToThisOwner,
   hasAnyOwnerBinding:snap.candidate.hasAnyOwnerBinding,
   unboundTombstone:snap.candidate.unboundTombstone,
   classification:snap.candidate.classification,
   credential:snap.candidate.credential,
  }:null;
  const body={
   deviceIdIsNotProofOfAuthority:true,
   PRODUCTION_E2E_SUCCESS:false,
   DEVICE_APPROVAL_REQUIRED:true,
   DEVICE_TRUST_STATUS:snap.DEVICE_TRUST_STATUS,
   DEVICE_TRUST_VERIFIED:false,
   ACCOUNT_BINDING_STATUS:snap.ACCOUNT_BINDING_STATUS,
   DEPOSIT_READY:false,
   DEPOSIT_DEVICE_READY:snap.DEPOSIT_DEVICE_READY===true,
   deviceTrust:{
    DEVICE_TRUST_STATUS:snap.DEVICE_TRUST_STATUS,
    ACCOUNT_BINDING_STATUS:snap.ACCOUNT_BINDING_STATUS,
    DEVICE_TRUST_VERIFIED:false,
    DEPOSIT_READY:false,
    DEPOSIT_DEVICE_READY:snap.DEPOSIT_DEVICE_READY===true,
    contradictions:snap.deviceTrust.contradictions,
    orphanBound:snap.deviceTrust.orphanBound===true,
    classification:snap.classification,
    SERVER_ENFORCEMENT:true,
    summaryZh:snap.deviceTrust.summaryZh,
    PRODUCTION_E2E_SUCCESS:false,
   },
   registry:{
    available:registryAvailable,
    pairedDeviceCount:snap.pairedDeviceCount,
   },
   session:{
    ownerAddress,
    boundDeviceCount:snap.boundDeviceCount,
    boundDeviceCountLedger:snap.boundDeviceCountLedger,
    deviceBindingStatus:snap.deviceBindingStatus,
   },
   distinctions:{
    browserSessionMissingDeviceId:'client-only — see G4-01/G4-02 on the phone',
    phoneNeverPaired:'inferred only if registry.pairedDeviceCount===0 and no local deviceId',
    serverPairedButNotBoundToSession:snap.serverPairedButNotBoundToSession,
    orphanBoundCount:snap.classification.orphanBoundCount,
   },
   /**
    * Disclosure scope (G1 needs paired deviceIds to start append-binding):
    * - YES: deviceId, type, hasPublicKey, boundToThisOwner, hasAnyOwnerBinding (boolean only)
    * - NO: other Owner addresses, owner lists, signatures, private keys
    * hasAnyOwnerBinding=true means “bound to someone”; it is not authorization for this session.
    */
   disclosure:{
    listsAllPairedDeviceIds:true,
    revealsOtherOwnerIdentities:false,
    hasAnyOwnerBindingIsBooleanOnly:true,
    pubkeyPresenceIsNotPossessionProof:true,
   },
   /** G5-01…03: inventory includes classification (VALID_BOUND / ORPHAN_BOUND / …). */
   inventory:snap.inventory,
   classification:snap.classification,
   keyVault,
   candidate,
   suggestedDeviceId:snap.suggestedDeviceId,
   notes:[
    'deviceId 只标识设备，不能代替设备持有人批准或 Owner 身份',
    'inventory 列出配对+账本设备；classification 区分 VALID_BOUND / ORPHAN_BOUND；hasAnyOwnerBinding 仅为布尔',
    '存在公钥 ≠ 持有证明；未授权绑定拒绝用 preflight / options（不自动绑定）',
    'R5.59.1：handoff/diagnostics/Deposit 共用 buildDeviceTrustSnapshot；INCONSISTENT 不自动修补',
   ],
  };
  audit({
   event:'device_status_diagnostics',
   owner:ownerAddress,
   sessionId:req.walletSession.id,
   pairedDeviceCount:snap.pairedDeviceCount,
   boundDeviceCount:snap.boundDeviceCount,
   boundDeviceCountLedger:snap.boundDeviceCountLedger,
   orphanBoundCount:snap.classification.orphanBoundCount,
   inventoryCount:snap.inventory.length,
   candidatePaired:candidate?.pairedOnRelay??null,
   candidateBoundToSession:candidate?.boundToThisOwner??null,
   DEVICE_TRUST_STATUS:snap.DEVICE_TRUST_STATUS,
   orphanBound:snap.deviceTrust.orphanBound===true,
   vaultOwnerMatchesSession:keyVault.globalOwnerMatchesSession,
   vaultIntegrityVerified:false,
  });
  res.set('Cache-Control','no-store').json(body);
 });

 /**
  * G5-05 dry-run: same reject gates as options, but never creates a pending binding or relay request.
  */
 app.post('/api/device-binding/preflight',auth,available,(req,res)=>{
  onlyKeys(req.body,['deviceId']);
  const owner=req.walletSession.owner,deviceId=req.body.deviceId;
  const ownerAddress=base58FromHex41(owner);
  const fail=(code,error)=>({
   canStartBinding:false,
   code,
   error,
   requiresDeviceHolderApproval:true,
   deviceIdIsNotProofOfAuthority:true,
   PRODUCTION_E2E_SUCCESS:false,
  });
  if(typeof deviceId!=='string'||!DEVICE_ID.test(deviceId)){
   const body=fail('DEVICE_ID_INVALID','deviceId must be a 64-hex paired device id');
   audit({event:'device_binding_preflight',owner:ownerAddress,sessionId:req.walletSession.id,code:body.code,canStartBinding:false});
   return res.status(200).json(body);
  }
  const id=deviceId.toLowerCase();
  const deviceTrust=trustFor(owner,id);
  const gate=gateSensitiveDeviceAction({
   pairedOnRelay:paired(id),
   boundToThisOwner:boundTo(id,owner),
   deviceTrust,
  });
  if(!gate.ok&&gate.code==='DEVICE_TRUST_INCONSISTENT'){
   const body={
    ...fail(gate.code,gate.error),
    deviceIdPreview:previewId(id),
    DEVICE_TRUST_STATUS:deviceTrust.DEVICE_TRUST_STATUS,
    DEVICE_TRUST_VERIFIED:false,
    orphanBound:deviceTrust.orphanBound===true,
    SERVER_ENFORCEMENT:true,
   };
   audit({event:'device_binding_preflight',owner:ownerAddress,sessionId:req.walletSession.id,deviceId:id,code:body.code,canStartBinding:false,DEVICE_TRUST_STATUS:deviceTrust.DEVICE_TRUST_STATUS});
   return res.status(200).json(body);
  }
  if(!paired(id)){
   const body={
    ...fail('DEVICE_NOT_PAIRED','Device is not paired with the V2.4 relay'),
    deviceIdPreview:previewId(id),
    DEVICE_TRUST_STATUS:deviceTrust.DEVICE_TRUST_STATUS,
    SERVER_ENFORCEMENT:true,
   };
   audit({event:'device_binding_preflight',owner:ownerAddress,sessionId:req.walletSession.id,deviceId:id,code:body.code,canStartBinding:false});
   return res.status(200).json(body);
  }
  if(boundTo(id,owner)){
   const body={
    ...fail('DEVICE_ALREADY_BOUND','Device already bound to this Owner'),
    deviceIdPreview:previewId(id),
    boundToThisOwner:true,
    DEVICE_TRUST_STATUS:deviceTrust.DEVICE_TRUST_STATUS,
    SERVER_ENFORCEMENT:true,
   };
   audit({event:'device_binding_preflight',owner:ownerAddress,sessionId:req.walletSession.id,deviceId:id,code:body.code,canStartBinding:false});
   return res.status(200).json(body);
  }
  const owners=deviceOwners?.[id];
  const body={
   canStartBinding:true,
   code:null,
   error:null,
   requiresDeviceHolderApproval:true,
   deviceIdIsNotProofOfAuthority:true,
   PRODUCTION_E2E_SUCCESS:false,
   DEVICE_TRUST_STATUS:deviceTrust.DEVICE_TRUST_STATUS,
   DEVICE_TRUST_VERIFIED:false,
   SERVER_ENFORCEMENT:true,
   deviceIdPreview:previewId(id),
   pairedOnRelay:true,
   boundToThisOwner:false,
   hasAnyOwnerBinding:Array.isArray(owners)&&owners.length>0,
   unboundTombstone:unboundDevices.includes(id),
   note:'预检通过仍须设备持有人批准 DEVICE_OWNER_BINDING；本接口未创建绑定请求',
  };
  audit({event:'device_binding_preflight',owner:ownerAddress,sessionId:req.walletSession.id,deviceId:id,code:null,canStartBinding:true,DEVICE_TRUST_STATUS:deviceTrust.DEVICE_TRUST_STATUS});
  res.status(200).json(body);
 });
}

import {onlyKeys,hexAddress} from '../../sync-node-tron/scripts/unified-workflow/policy.mjs';
import {probeOwnerKeyVaultIntegrity,verifyOwnerKeyVaultCryptographic} from './vault-integrity.mjs';
import {maybeApproveLabHostBinding} from './r558-lab-host-auto-approve.mjs';
import {evaluateBoundDeviceGate,deviceTrustGateFailureBody} from './device-trust-snapshot.mjs';

/** All selection comes from the verified wallet session, never a body/path Owner. */
export function mountAccountKeyVaultRoutes(app,{accounts,auth,approvalRelay,deviceOwners,deviceRegistry=null,unboundDevices=[],now=Date.now,origin=null,audit=()=>{},auditOwner=owner=>owner,auditCode=()=>'UNLOCK_FAILED',v25Config=null}){
 const select=(req,res,next)=>{if(!accounts)return res.status(503).json({code:'ACCOUNT_VAULTS_UNAVAILABLE'});req.accountVault=accounts.get(req.walletSession.owner);next();};
 const prefix='/api/account-vault';
 for(const method of ['session','commit'])app.post(prefix+'/handoff/'+method,auth,select,(req,res)=>{
  if(!req.accountVault.deposit)return res.status(503).json({code:'ACCOUNT_HANDOFF_UNAVAILABLE'});
  res.json(req.accountVault.deposit[method](req.body));
 });
 app.get(prefix+'/status',auth,select,(req,res)=>{
  const {vault,owner}=req.accountVault,s=vault.status();
  const backup=!s.configured?vault.acquisitionStatus():null;
  res.set('Cache-Control','no-store').json({owner,configured:s.configured===true,authMode:s.authMode,
   ownerUnlock:vault.unlockStatus(owner),backupReady:backup?.supported===true,backupHash:backup?.supported===true?backup.sha256:null,
   migrationAvailable:Boolean(req.accountVault.migration&&approvalRelay),legacy:req.accountVault.legacy,
   productionE2eSuccess:false});
 });
 app.get(prefix+'/migration/:id/device/:requestId',auth,select,async(req,res)=>{
  const {migration}=req.accountVault;if(!migration||!approvalRelay)throw Error('Account migration unavailable');
  const c=migration.get(req.params.id,req.walletSession),r=await approvalRelay.read(req.params.requestId);
  if(r.workflowId!==c.id||r.planHash!==c.planHash||r.nonce!==c.nonce)throw Error('Account migration DeviceApproval mismatch');
  res.json({approved:r.status==='approved'&&Boolean(r.approval)&&r.expiresAt>now()});
 });
 app.delete(prefix+'/migration/:id',auth,select,(req,res)=>{
  onlyKeys(req.body,[]);if(!req.accountVault.migration)throw Error('Account migration unavailable');
  res.json(req.accountVault.migration.cancel(req.params.id,req.walletSession));
 });
 app.post(prefix+'/migration/options',auth,select,async(req,res)=>{
  onlyKeys(req.body,['deviceId','backupHash']);
  const {migration,vault,owner}=req.accountVault;
  if(!migration||!approvalRelay)throw Error('Account migration unavailable');
  if(vault.status().configured)throw Error('Account vault already initialized');
  // A04: deviceOwners ledger alone is insufficient — require VALID_BOUND via trust snapshot.
  const {snapshot,gate}=evaluateBoundDeviceGate({
   owner,deviceId:req.body.deviceId,deviceRegistry,deviceOwners,unboundDevices,
  });
  if(!gate.ok){
   return res.status(gate.status).json(deviceTrustGateFailureBody(gate,snapshot));
  }
  const live=vault.acquisitionStatus();
  if(!live.supported||req.body.backupHash!==live.sha256)throw Error('Account authorized V3 handoff required');
  const out=await migration.issue(null,{backupHash:live.sha256},req.walletSession);
  try{
   // Still requires a separate DeviceApproval on the paired device (A04-04).
   const r=await approvalRelay.request({deviceId:req.body.deviceId,plan:out.plan,planHash:out.planHash,nonce:out.migration.nonce,expiresAt:out.migration.expiresAt});
   // Lab host only: explicit DeviceApproval for InitializeOnly (same crypto path; not other phones).
   let labHostApproval=null;
   if(v25Config){
    try{
     labHostApproval=await maybeApproveLabHostBinding({
      config:v25Config,deviceId:req.body.deviceId,deviceRequestId:r.id,
     });
     if(labHostApproval?.ok)audit({
      event:'lab_host_initialize_only_approval',deviceId:req.body.deviceId,deviceRequestId:r.id,
      owner:auditOwner(owner),sessionId:req.walletSession.id,migrationId:out.migration.id,
     });
    }catch(error){
     labHostApproval={ok:false,reason:String(error?.message||error).slice(0,160)};
    }
   }
   res.json({
    ...out,deviceRequestId:r.id,
    DEVICE_TRUST_STATUS:snapshot.DEVICE_TRUST_STATUS,
    labHostApproval:labHostApproval&&{
     ok:labHostApproval.ok===true,
     skipped:labHostApproval.skipped===true,
     reason:labHostApproval.reason||null,
    },
   });
  }
  catch(error){migration.cancel(out.migration.id,req.walletSession);throw error;}
 });
 app.post(prefix+'/migration/:id/commit',auth,select,async(req,res)=>{
  onlyKeys(req.body,['consent','deviceRequestId']);
  const {migration}=req.accountVault;if(!migration||!approvalRelay)throw Error('Account migration unavailable');
  const context=migration.get(req.params.id,req.walletSession),r=await approvalRelay.read(req.body.deviceRequestId);
  if(r.status!=='approved'||!r.approval||r.expiresAt<=now()||r.workflowId!==context.id||r.planHash!==context.planHash||r.nonce!==context.nonce)throw Error('Account migration DeviceApproval mismatch');
  res.json(await migration.commit(req.params.id,{consent:req.body.consent,deviceApproval:r.approval},req.walletSession));
 });
 app.post(prefix+'/unlock',auth,select,async(req,res)=>{
  onlyKeys(req.body,['password']);
  const who={scope:'ACCOUNT_VAULT',owner:auditOwner(req.accountVault.owner),sessionId:req.walletSession.id};
  try{
   const out=await req.accountVault.vault.unlockPassword(req.body.password);
   audit({event:'unlock_succeeded',...who,unlockExpiresAt:out.expiresAt});
   res.json(out);
  }catch(error){
   const code=auditCode(error);audit({event:'unlock_rejected',...who,code});
   if(code==='UNLOCK_THROTTLED'||code==='UNLOCK_BUSY')return res.status(429).json({error:error.message,code,retryAfterMs:error.retryAfterMs??null});
   throw error;
  }finally{req.body.password='';}
 });
 // R557-05b: per-call crypto probe. Does not flip production KEYVAULT_CRYPTOGRAPHIC_VERIFIED.
 // Accepts either an existing unlockToken or a holder-entered V3 password. Password probes
 // unlock, sign/verify with the official TronWeb path, then lock before the response.
 app.post(prefix+'/integrity/verify',auth,select,async(req,res)=>{
  const fail=(status,code,extra={})=>res.status(status).set('Cache-Control','no-store').json({
   structuralOk:false,cryptographicVerified:false,vaultIntegrityVerified:false,
   reason:code,code,keyvaultCryptographicVerified:false,productionE2eSuccess:false,...extra,
  });
  try{onlyKeys(req.body,['unlockToken','password']);}
  catch{return fail(400,'UNEXPECTED_REQUEST_FIELD');}
  const password=typeof req.body.password==='string'?req.body.password:'';
  const unlockToken=typeof req.body.unlockToken==='string'?req.body.unlockToken:'';
  if(Boolean(password)===Boolean(unlockToken))return fail(400,'PASSWORD_OR_TOKEN_REQUIRED');
  const {vault,owner}=req.accountVault;
  const structural=probeOwnerKeyVaultIntegrity(vault,owner);
  if(!origin)return res.status(503).json({...structural,cryptographicVerified:false,reason:'ORIGIN_REQUIRED',code:'ORIGIN_REQUIRED',keyvaultCryptographicVerified:false,productionE2eSuccess:false});
  let token=unlockToken;
  let opened=false;
  try{
   if(password){
    if(!structural.structuralOk){
     const code=structural.reason||'NOT_CONFIGURED';
     return fail(409,code,{...structural,owner});
    }
    try{
     const unlocked=await vault.unlockPassword(password);
     token=unlocked.unlockToken;
     opened=true;
    }catch(error){
     const code=auditCode(error);
     const status=code==='UNLOCK_THROTTLED'||code==='UNLOCK_BUSY'?429:401;
     return fail(status,code,{...structural,owner,retryAfterMs:error.retryAfterMs??null});
    }
   }
   const out=await verifyOwnerKeyVaultCryptographic(vault,owner,{unlockToken:token,origin,now});
   const code=out.cryptographicVerified===true?'CRYPTO_OK':(out.reason||'CRYPTO_PROBE_FAILED');
   res.set('Cache-Control','no-store').json({...out,owner,code,keyvaultCryptographicVerified:false,productionE2eSuccess:false});
  }finally{
   req.body.password='';
   if(opened&&token){try{vault.lockPassword(token);}catch{/* probe must not leave an unlock session */}}
  }
 });
 app.post(prefix+'/lock',auth,select,(req,res)=>{
  onlyKeys(req.body,[]);req.accountVault.vault.lockPasswordOwner(req.accountVault.owner);
  audit({event:'unlock_locked',scope:'ACCOUNT_VAULT',owner:auditOwner(req.accountVault.owner),sessionId:req.walletSession.id});
  res.json({locked:true});
 });
 app.post(prefix+'/revoke',auth,select,async(req,res)=>{
  onlyKeys(req.body,['unlockToken','confirm']);if(req.body.confirm!==true)throw Error('Explicit revocation required');
  const who={scope:'ACCOUNT_VAULT',owner:auditOwner(req.accountVault.owner),sessionId:req.walletSession.id};
  try{const out=await req.accountVault.vault.revoke(req.accountVault.owner,req.body.unlockToken);audit({event:'vault_revoked',...who});res.json(out);}
  catch(error){audit({event:'vault_revoke_rejected',...who,code:auditCode(error)});throw error;}
 });
}

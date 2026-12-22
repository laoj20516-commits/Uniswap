import {DatabaseSync} from 'node:sqlite';
import {randomUUID,randomBytes,timingSafeEqual} from 'node:crypto';
import {digest,onlyKeys} from '../../sync-node-tron/scripts/unified-workflow/policy.mjs';

// Fixed plan capabilities only; no key export, raw digest signing or broadcast.
export function createOwnerSigningGateway({file,vault,engine,services,deviceGate,protection,now=Date.now}) {
 if(!deviceGate||!vault||!protection||!['KMS','HSM'].includes(protection.kind)||typeof protection.protect!=='function'||typeof protection.unprotect!=='function')throw Error('Reviewed KMS/HSM protection required');
 const db=new DatabaseSync(file);
 db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS r537_grants(id TEXT PRIMARY KEY,state TEXT NOT NULL,data TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS r537_requests(id TEXT PRIMARY KEY,grant_id TEXT NOT NULL,state TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS r537_signed(id TEXT PRIMARY KEY,owner TEXT NOT NULL,data TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS r537_nonces(device TEXT NOT NULL,nonce TEXT NOT NULL,PRIMARY KEY(device,nonce));
 CREATE TABLE IF NOT EXISTS r537_audit(seq INTEGER PRIMARY KEY,event TEXT NOT NULL,subject TEXT NOT NULL,at INTEGER NOT NULL);`);
 const audit=(event,id)=>db.prepare('INSERT INTO r537_audit(event,subject,at) VALUES(?,?,?)').run(event,id,now());
 const row=id=>{const r=db.prepare('SELECT state,data FROM r537_grants WHERE id=?').get(id);if(!r)throw Error('Unknown custody grant');return {...JSON.parse(r.data),state:r.state};};
 const tx=fn=>{db.exec('BEGIN IMMEDIATE');try{const r=fn();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}};
 function sessionCheck(s){if(!s||s.revokedAt||s.expiresAt<=now())throw Error('Live Owner session required');}
 async function check(g,s){sessionCheck(s);const v=vault.status();if(g.binding.owner!==s.owner||g.binding.expiresAt<=now()||g.binding.ownerFingerprint!==s.ownerFingerprint||v.configured!==true||v.vaultId!==g.binding.vaultId||v.owner!==s.owner||await services.ownerFingerprint(s.owner)!==s.ownerFingerprint)throw Error('Custody expired, revoked or authority changed');}
 const view=g=>({id:g.binding.id,owner:g.binding.owner,expiresAt:g.binding.expiresAt,state:g.state,planHashes:g.binding.planHashes,scope:g.binding.scope});
 return {
  status:()=>({version:'R5.37',continuous:true,scope:'EXACT_OWNER_PERMISSION_PLANS',rawKeyExport:false,arbitrarySigning:false,protection:protection.kind}),
  async options(input,s){
   onlyKeys(input,['workflowIds','expiresAt']);sessionCheck(s);
   if(!Array.isArray(input.workflowIds)||!input.workflowIds.length||input.workflowIds.length>16||new Set(input.workflowIds).size!==input.workflowIds.length||!Number.isSafeInteger(input.expiresAt)||input.expiresAt<=now()||input.expiresAt>now()+86400000)throw Error('Bounded custody grant required');
   const views=input.workflowIds.map(id=>engine.get(id,s));
   for(const v of views)if(v.revokedAt||v.state!=='AWAITING_OWNER_APPROVAL'||v.initializationApproved||v.plan.walletAddress!==s.owner||v.plan.expiresAt<=now()||digest(v.plan)!==v.planHash||v.plan.network!=='nile'||v.plan.chainId!==3448148188||v.plan.prepared.action!=='ADD'||v.plan.prepared.permissionId!==3)throw Error('Only exact Active #3 ADD plans allowed');
   const id=randomUUID(),expiresAt=Math.min(input.expiresAt,...views.map(v=>v.plan.expiresAt));
   const binding={id,owner:s.owner,ownerFingerprint:s.ownerFingerprint,vaultId:vault.status().vaultId,scope:'OWNER_ACTIVE_3_EXACT_PLANS',planHashes:views.map(v=>v.planHash),expiresAt};
   const plan={id,walletAddress:s.owner,expiresAt:Math.min(expiresAt,now()+120000),purpose:'SyncNode.R537.ContinuousCustody',binding};
   const g={binding,plan,nonce:randomBytes(32).toString('base64url')};await check(g,s);
   const options=await vault.custodyOptions({...binding,expiresAt:plan.expiresAt});
   tx(()=>{db.prepare('INSERT INTO r537_grants VALUES(?,?,?)').run(id,'PENDING',JSON.stringify(g));audit('GRANT_REQUESTED',id);});
   return {grant:view({...g,state:'PENDING'}),plan,planHash:digest(plan),nonce:g.nonce,options};
  },
  async commit(id,input,s){
   onlyKeys(input,['response','deviceApproval','consentToContinuousServerCustody']);const g=row(id);await check(g,s);
   if(g.state!=='PENDING'||input.consentToContinuousServerCustody!==true||g.plan.expiresAt<=now()||input.deviceApproval?.nonce!==g.nonce||input.deviceApproval?.expiresAt!==g.plan.expiresAt)throw Error('Explicit custody approval required');
   await deviceGate.verify(g.plan,input.deviceApproval);
   tx(()=>{if(row(id).state!=='PENDING')throw Error('Grant consumed');db.prepare('INSERT INTO r537_nonces VALUES(?,?)').run(input.deviceApproval.deviceId,g.nonce);db.prepare('UPDATE r537_grants SET state=? WHERE id=?').run('SEALING',id);audit('GRANT_AUTHORIZED',id);});
   try{
    const grantToken=randomBytes(32).toString('base64url');
    const sealed=await vault.sealCustody(input.response,{...g.binding,expiresAt:g.plan.expiresAt},key=>protection.protect(key,g.binding));
    await check(g,s);await deviceGate.verify(g.plan,input.deviceApproval);
    tx(()=>{if(row(id).state!=='SEALING')throw Error('Grant revoked');db.prepare('UPDATE r537_grants SET state=?,data=? WHERE id=?').run('ACTIVE',JSON.stringify({...g,sealed,tokenHash:digest(grantToken),acceptedAt:now(),deviceApproval:input.deviceApproval}),id);audit('GRANT_ACTIVE',id);});
    return {...view(row(id)),grantToken};
   }catch{db.prepare("UPDATE r537_grants SET state='FAILED_CLOSED' WHERE id=? AND state='SEALING'").run(id);audit('GRANT_FAILED_CLOSED',id);throw Error('Custody grant failed closed');}
  },
  async signWithToken(id,input,token){
   const g=row(id);
   if(typeof token!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(token)||!g.tokenHash||!timingSafeEqual(Buffer.from(digest(token),'hex'),Buffer.from(g.tokenHash,'hex')))throw Error('Restricted grant token required');
   return this.sign(id,input,{id:'custody:'+id,owner:g.binding.owner,ownerFingerprint:g.binding.ownerFingerprint,expiresAt:g.binding.expiresAt});
  },
  async sign(id,input,s){
   onlyKeys(input,['workflowId','planHash']);const g=row(id);await check(g,s);const v=engine.get(input.workflowId,s);
   if(v.planHash!==input.planHash||digest(v.plan)!==input.planHash)throw Error('Captured signing plan differs from approved hash');
   const fresh=async()=>{await check(g,s);const live=engine.get(input.workflowId,s);if(row(id).state!=='ACTIVE'||live.revokedAt||live.state!=='AWAITING_OWNER_APPROVAL'||live.initializationApproved||live.plan.expiresAt<=now()||live.planHash!==input.planHash||digest(live.plan)!==input.planHash||!g.binding.planHashes.includes(input.planHash))throw Error('Exact custody plan unavailable');await deviceGate.verify(g.plan,g.deviceApproval,g.acceptedAt);};
   await fresh();const requestId=digest({owner:s.owner,planHash:input.planHash});
   tx(()=>{db.prepare('INSERT INTO r537_requests VALUES(?,?,?)').run(requestId,id,'CLAIMED');audit('SIGN_CLAIMED',requestId);});
   try{
    const signed=await vault.signCustody(v.plan,g.sealed,g.binding,protection,fresh);
    if(await services.verifyApproval(v.plan,signed.approval)!==true)throw Error('Owner approval invalid');
    await services.validateOwnerTransaction(v.plan,signed.signedOwnerTransaction);await fresh();
    tx(()=>{db.prepare('INSERT INTO r537_signed VALUES(?,?,?)').run(requestId,s.owner,JSON.stringify({requestId,grantId:id,workflowId:input.workflowId,planHash:input.planHash,...signed}));db.prepare('UPDATE r537_requests SET state=? WHERE id=?').run('SIGNED',requestId);audit('SIGN_COMPLETED',requestId);});
    return {requestId,...signed};
   }catch{db.prepare('UPDATE r537_requests SET state=? WHERE id=?').run('FAILED_CLOSED',requestId);audit('SIGN_FAILED_CLOSED',requestId);throw Error('Signing failed closed; do not retry');}
  },
  async readSigned(requestId,s){
   sessionCheck(s);const r=db.prepare('SELECT owner,data FROM r537_signed WHERE id=?').get(requestId);
   if(!r||r.owner!==s.owner)throw Error('Signed request unavailable');
   const signed=JSON.parse(r.data),g=row(signed.grantId);await check(g,s);
   if(g.state!=='ACTIVE')throw Error('Custody grant revoked');
   await deviceGate.verify(g.plan,g.deviceApproval,g.acceptedAt);
   return signed;
  },
  revoke(id,s){sessionCheck(s);const g=row(id);if(g.binding.owner!==s.owner)throw Error('Wrong Owner');tx(()=>{db.prepare('UPDATE r537_grants SET state=?,data=? WHERE id=?').run('REVOKED',JSON.stringify({binding:g.binding}),id);audit('GRANT_REVOKED',id);});return {revoked:true,id};},
  get(id,s){sessionCheck(s);const g=row(id);if(g.binding.owner!==s.owner)throw Error('Wrong Owner');return view(g);},
  close:()=>db.close(),
 };
}








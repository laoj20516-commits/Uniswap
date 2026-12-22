import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {createOwnerSigningGateway} from '../server/owner-signing-gateway.mjs';
import {digest} from '../../sync-node-tron/scripts/unified-workflow/policy.mjs';

// Mock only custody, chain and device boundaries; use real SQLite and gateway checks.
function fixture(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'r537-'));
 const file=path.join(dir,'gateway.sqlite');let clock=10000,paired=true,fingerprint='fingerprint',calls=0,fail=false,configured=true;
 const session={owner:'41'+'11'.repeat(20),ownerFingerprint:fingerprint,expiresAt:100000000};
 const plan={network:'nile',chainId:3448148188,id:'workflow',walletAddress:session.owner,expiresAt:10000000,prepared:{action:'ADD',permissionId:3,permissionTransaction:{txID:'bound-tx'}}};
 const v={id:plan.id,state:'AWAITING_OWNER_APPROVAL',plan,planHash:digest(plan)};
 const vault={status:()=>({configured,owner:session.owner,vaultId:'vault'}),custodyOptions:async()=>({challenge:'synthetic'}),sealCustody:async(_r,_b,protect)=>protect(Buffer.alloc(32,7)),signCustody:async(_p,sealed,b,protection,before)=>{await before();await protection.unprotect(sealed,b);calls++;if(fail)throw Error('privateKey-secret');await before();return {approval:{planHash:v.planHash},signedOwnerTransaction:{txID:'bound-tx'}};}};
 const services={ownerFingerprint:async()=>fingerprint,verifyApproval:async()=>true,validateOwnerTransaction:async(_p,tx)=>assert.equal(tx.txID,'bound-tx')};
 const deviceGate={verify:async(p,a,at=clock)=>{if(!paired||a.planHash!==digest(p)||a.expiresAt<=at)throw Error('Device rejected');}};
 const protection={kind:'KMS',protect:async()=>({opaque:'ciphertext'}),unprotect:async()=>Buffer.alloc(32,7)};
 const config={file,vault,engine:{get:()=>structuredClone(v)},services,deviceGate,protection,now:()=>clock};
 let gateway=createOwnerSigningGateway(config);t.after(()=>{gateway.close();assert.equal(path.dirname(path.resolve(dir)),path.resolve(os.tmpdir()));fs.rmSync(dir,{recursive:true,force:true});});
 return {file,session,v,config,get gateway(){return gateway;},get calls(){return calls;},advance:n=>clock+=n,unpair:()=>paired=false,changeAuthority:()=>fingerprint='changed',fail:()=>fail=true,revokeVault:()=>configured=false,reopen:()=>{gateway.close();gateway=createOwnerSigningGateway(config);},
 async grant(){const out=await gateway.options({workflowIds:[v.id],expiresAt:clock+3600000},session);const deviceApproval={deviceId:'device',nonce:out.nonce,planHash:out.planHash,expiresAt:out.plan.expiresAt};const committed=await gateway.commit(out.grant.id,{response:{},deviceApproval,consentToContinuousServerCustody:true},session);this.grantToken=committed.grantToken;return out.grant.id;},
 sign(id,extra={}){return gateway.sign(id,{workflowId:v.id,planHash:v.planHash,...extra},session);}};
}
test('grant allows exact signing after initial device challenge expires, with no further Passkey; replay survives restart',async t=>{
 const f=fixture(t),id=await f.grant();f.advance(180000);const out=await f.sign(id);assert.equal(out.signedOwnerTransaction.txID,'bound-tx');assert.equal(f.calls,1);f.reopen();await assert.rejects(f.sign(id));assert.equal(f.calls,1);
 const db=new DatabaseSync(f.file);const audit=db.prepare('SELECT event FROM r537_audit ORDER BY seq').all();db.close();assert.deepEqual(audit.map(x=>x.event),['GRANT_REQUESTED','GRANT_AUTHORIZED','GRANT_ACTIVE','SIGN_CLAIMED','SIGN_COMPLETED']);assert.doesNotMatch(JSON.stringify(f.gateway.get(id,f.session)),/opaque|ciphertext|response|deviceApproval/);
});
test('concurrent signing claims only once',async t=>{const f=fixture(t),id=await f.grant();const result=await Promise.allSettled([f.sign(id),f.sign(id)]);assert.equal(result.filter(r=>r.status==='fulfilled').length,1);assert.equal(f.calls,1);});
for(const [name,change]of [['device unpaired',f=>f.unpair()],['Owner authority changed',f=>f.changeAuthority()],['vault revoked',f=>f.revokeVault()],['grant expired',f=>f.advance(3600001)],['plan changed',f=>f.v.plan.prepared.permissionId=4],['workflow revoked',f=>f.v.revokedAt=1]])test(name+' prevents signing',async t=>{const f=fixture(t),id=await f.grant();change(f);await assert.rejects(f.sign(id));assert.equal(f.calls,0);});
test('revocation deletes wrapped unlock capability and survives restart',async t=>{const f=fixture(t),id=await f.grant();f.gateway.revoke(id,f.session);f.reopen();await assert.rejects(f.sign(id));const db=new DatabaseSync(f.file);const data=db.prepare('SELECT data FROM r537_grants').get().data;db.close();assert.doesNotMatch(data,/sealed|ciphertext/);});
test('arbitrary fields and mismatched plans are rejected',async t=>{const f=fixture(t),id=await f.grant();await assert.rejects(f.sign(id,{digest:'arbitrary'}));await assert.rejects(f.sign(id,{planHash:'other'}));assert.equal(f.calls,0);});
test('uncertain signer failure cannot retry and leaks no error detail',async t=>{const f=fixture(t),id=await f.grant();f.fail();await assert.rejects(f.sign(id),e=>!e.message.includes('secret'));await assert.rejects(f.sign(id));assert.equal(f.calls,1);});
test('unprotected custody cannot be enabled',t=>{const f=fixture(t);assert.throws(()=>createOwnerSigningGateway({...f.config,protection:{kind:'FILE'}}),/KMS/);});


test('Root Lab token can only use its approved grant and is invalid after revocation',async t=>{
 const f=fixture(t),id=await f.grant();
 await assert.rejects(f.gateway.signWithToken(id,{workflowId:f.v.id,planHash:f.v.planHash},'x'.repeat(43)));
 const result=await f.gateway.signWithToken(id,{workflowId:f.v.id,planHash:f.v.planHash},f.grantToken);assert.equal(result.signedOwnerTransaction.txID,'bound-tx');
 assert.doesNotMatch(JSON.stringify(f.gateway.get(id,f.session)),/tokenHash|grantToken/);
 f.gateway.revoke(id,f.session);await assert.rejects(f.gateway.signWithToken(id,{workflowId:f.v.id,planHash:f.v.planHash},f.grantToken));
});


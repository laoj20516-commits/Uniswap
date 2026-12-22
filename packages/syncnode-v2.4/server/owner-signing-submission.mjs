import {DatabaseSync} from 'node:sqlite';
import {digest,onlyKeys} from '../../sync-node-tron/scripts/unified-workflow/policy.mjs';

// Own intent journal; actual once-only sending and receipts stay in the existing engine.
export function createOwnerSigningSubmission({file,gateway,engine,services,deviceGate,allowBroadcast=false,now=Date.now}){
 const db=new DatabaseSync(file);
 db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS r537_submissions(id TEXT PRIMARY KEY,state TEXT NOT NULL,data TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS r537_submission_audit(seq INTEGER PRIMARY KEY,event TEXT NOT NULL,id TEXT NOT NULL,at INTEGER NOT NULL);`);
 const tx=fn=>{db.exec('BEGIN IMMEDIATE');try{const r=fn();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}};
 const event=(id,state)=>db.prepare('INSERT INTO r537_submission_audit(event,id,at) VALUES(?,?,?)').run(state,id,now());
 const read=id=>{const r=db.prepare('SELECT state,data FROM r537_submissions WHERE id=?').get(id);if(!r)throw Error('Unknown submission');return {...JSON.parse(r.data),state:r.state};};
 function owned(r,s){if(!s||s.revokedAt||s.expiresAt<=now()||r.owner!==s.owner)throw Error('Owner submission session required');}
 const change=(id,expected,state,patch={})=>tx(()=>{const r=read(id);if(!expected.includes(r.state))throw Error('Submission already consumed; reconcile only');const data={...r,...patch,state};db.prepare('UPDATE r537_submissions SET state=?,data=? WHERE id=?').run(state,JSON.stringify(data),id);event(id,state);return data;});
 const resultState=v=>v.state==='FAILED'?'FAILED':v.signerActivation?.signerVerified===true?'ACTIVE':v.proofPreview?'AWAITING_PROOF_APPROVAL':'PERMISSION_PENDING';
 const publicView=r=>({id:r.id,workflowId:r.workflowId,planHash:r.planHash,transactionId:r.transactionId,state:r.state,proofPreview:r.proofPreview??null,policyHash:r.policyHash});
 function live(){if(!allowBroadcast)throw Error('Broadcast disabled in this runtime');}
 return {
  async devicePlan(requestId,s){const signed=await gateway.readSigned(requestId,s);const v=engine.get(signed.workflowId,s);if(v.revokedAt||v.planHash!==signed.planHash||v.plan.expiresAt<=now())throw Error('Fresh signed workflow required');if(v.initializationApproved){const r=read(requestId);if(r.state!=='AWAITING_PROOF_APPROVAL')throw Error('No transaction awaiting device approval');return {...v,deviceTransactionId:r.proofPreview.transactionId};}return v;},
  async broadcast(requestId,input,s){
   onlyKeys(input,['planHash','transactionId','approveBroadcast','deviceApproval']);live();
   const signed=await gateway.readSigned(requestId,s),v=engine.get(signed.workflowId,s);
   if(input.approveBroadcast!==true||input.planHash!==signed.planHash||v.planHash!==signed.planHash||digest(v.plan)!==signed.planHash||input.transactionId!==signed.signedOwnerTransaction.txID||v.state!=='AWAITING_OWNER_APPROVAL'||v.initializationApproved||v.revokedAt||v.plan.expiresAt<=now())throw Error('Separate exact permission transaction approval required');
   await deviceGate.verify(v.plan,input.deviceApproval);
   if(await services.verifyApproval(v.plan,signed.approval)!==true)throw Error('Owner signature rejected');
   await services.validateOwnerTransaction(v.plan,signed.signedOwnerTransaction);
   // Recheck after async validation, before durable intent and engine submission.
   await gateway.readSigned(requestId,s);
   const r={id:requestId,owner:s.owner,workflowId:v.id,planHash:v.planHash,transactionId:input.transactionId,policyHash:digest(v.plan.policy)};
   tx(()=>{db.prepare('INSERT INTO r537_submissions VALUES(?,?,?)').run(requestId,'SUBMITTING',JSON.stringify(r));event(requestId,'SUBMITTING');});
   try{
    const out=await engine.activateIndependentSigner(v.id,{approval:signed.approval,signedOwnerTransaction:signed.signedOwnerTransaction,deviceApproval:input.deviceApproval,dryRun:false,deferProof:true,beforeBroadcast:()=>gateway.readSigned(requestId,s)},s);
    return publicView(change(requestId,['SUBMITTING'],resultState(out),{proofPreview:out.proofPreview??null}));
   }catch{change(requestId,['SUBMITTING'],'RECONCILIATION_REQUIRED');throw Error('Submission outcome requires reconciliation; never retry broadcast');}
  },
  async proof(requestId,input,s){
   onlyKeys(input,['planHash','transactionId','approveBroadcast','deviceApproval']);live();const r=read(requestId);owned(r,s);
   if(r.state!=='AWAITING_PROOF_APPROVAL'||input.approveBroadcast!==true||input.planHash!==r.planHash||input.transactionId!==r.proofPreview?.transactionId)throw Error('Separate exact proof transaction approval required');
   await gateway.readSigned(requestId,s);
   if(input.deviceApproval!==undefined)await deviceGate.verify(engine.get(r.workflowId,s).plan,input.deviceApproval);
   change(requestId,['AWAITING_PROOF_APPROVAL'],'PROOF_SUBMITTING',{proofTransactionId:input.transactionId});
   try{
    const out=await engine.activateIndependentSigner(r.workflowId,{dryRun:false,proofTransactionId:input.transactionId,beforeBroadcast:()=>gateway.readSigned(requestId,s),...(input.deviceApproval!==undefined?{deviceApproval:input.deviceApproval}:{})},s);
    return publicView(change(requestId,['PROOF_SUBMITTING'],out.signerActivation?.signerVerified===true?'ACTIVE':out.state==='FAILED'?'FAILED':'PROOF_PENDING'));
   }catch{change(requestId,['PROOF_SUBMITTING'],'RECONCILIATION_REQUIRED');throw Error('Proof outcome requires reconciliation; never retry broadcast');}
  },
  async reconcile(requestId,s){
   const r=read(requestId);owned(r,s);if(['ACTIVE','FAILED'].includes(r.state))return publicView(r);
   // This method only queries receipts and completes confirmed operations. No resubmission.
   let v=engine.get(r.workflowId,s);
   for(const op of v.operations)if(!['COMPLETED','REJECTED'].includes(op.state))await engine.reconcile(v.id,op.id,s);
   v=engine.get(r.workflowId,s);
   const permission=v.operations.find(op=>op.kind==='PERMISSION_UPDATE');
   const proof=v.operations.find(op=>op.id===v.id+':proof:'+v.plan.proof.requestId);
   if(permission?.state==='REJECTED'||proof?.state==='REJECTED')return publicView(change(requestId,[r.state],'FAILED'));
   if(permission?.state!=='COMPLETED')return publicView(r);
   if(proof?.state==='COMPLETED'){
    v=await engine.activateIndependentSigner(v.id,{dryRun:false,proofTransactionId:r.proofTransactionId},s);
    return publicView(change(requestId,[r.state],resultState(v)));
   }
   if(proof)return publicView(r);
   // Preparing the proof transaction does not sign or broadcast it.
   v=await engine.activateIndependentSigner(v.id,{dryRun:false,deferProof:true,beforeBroadcast:()=>gateway.readSigned(requestId,s)},s);
   return publicView(change(requestId,[r.state],'AWAITING_PROOF_APPROVAL',{proofPreview:v.proofPreview}));
  },
  get(requestId,s){const r=read(requestId);owned(r,s);return publicView(r);},
  async execute(requestId,input,s){
   onlyKeys(input,['transfer','policyHash','dryRun','approveBroadcast']);const r=read(requestId);owned(r,s);
   if(r.state!=='ACTIVE'||input.policyHash!==r.policyHash)throw Error('Active submission and exact policy required');
   if(input.dryRun===false){live();if(input.approveBroadcast!==true)throw Error('Explicit transfer broadcast approval required');}
   return engine.execute(r.workflowId,input.transfer,s,{dryRun:input.dryRun!==false});
  },
  close:()=>db.close(),
 };
}



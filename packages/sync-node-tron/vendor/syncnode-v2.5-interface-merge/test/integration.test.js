import test from 'node:test';
import assert from 'node:assert/strict';
import { digest } from '../src/core.js';
import { activateIndependentSigner, createWorkflowAdapters } from '../src/integration/activation.js';
const request = {walletAddress:'A', signerAddress:'S', permissionId:2};
const target = { owner:'A', active:[{signer:'S',id:2}] };
const approval = {walletAddress:'A',targetHash:digest(target),expiresAt:Date.now()+60000};
const makeServices = () => ({
 permissions:{read:async()=>({}),prepare:async()=>target,verifyOnChain:async()=>true,readSignerStatus:async()=>({authorized:true,permissionId:2})},
 policy:{verifyApproval:async()=>true},ownerSigner:{signApprovedUpdate:async()=>({txID:'test-id',signedTransaction:{}})},
 executor:{broadcast:async()=>({result:true})},receipts:{requireSuccess:async()=>true,read:async()=>({id:'test-id',result:'SUCCESS'})},
 signer:{verifyAuthorizedExecution:async()=>true,signPlan:async()=>({txID:'test-id',signedTransaction:{}})}
});
test('activation mock path reaches STANDING_ACTIVE',async()=>{
 const r=await activateIndependentSigner(request,approval,makeServices());
 assert.equal(r.status,'STANDING_ACTIVE'); assert.equal(r.permissionTxId,'test-id');
});
test('rejects mismatched approval before signing',async()=>{
 const s=makeServices();let signed=false;s.ownerSigner.signApprovedUpdate=async()=>{signed=true;throw Error('unexpected');};
 const r=await activateIndependentSigner(request,{...approval,targetHash:'invalid'},s);
 assert.equal(r.status,'FAILED');assert.equal(signed,false);
});
test('does not activate when chain readback mismatches',async()=>{
 const s=makeServices();s.permissions.verifyOnChain=async()=>false;
 const r=await activateIndependentSigner(request,approval,s);assert.equal(r.status,'FAILED');
});
test('does not activate without signer verification',async()=>{
 const s=makeServices();s.signer.verifyAuthorizedExecution=async()=>false;
 const r=await activateIndependentSigner(request,approval,s);assert.equal(r.status,'FAILED');
});
test('workflow adapter contract wires correctly',async()=>{
 const s=makeServices();const a=createWorkflowAdapters({identity:async()=> 'A',...s});
 assert.equal((await a.permissionReader('A')).permissionId,2);
 assert.equal((await a.signer({},2)).txID,'test-id');
});

import { newPlan,hashPlan,MemoryExecutionLedger,executeApproved } from './core.mjs';
const plan=newPlan({deviceId:'test-device',kind:'READ_ONLY'});
const auth={approved:true,owner:plan.owner,deviceId:plan.deviceId,planHash:hashPlan(plan),nonce:'demo-nonce',expiresAt:Date.now()+60000,deviceProofVerified:true};
const migration={status:'MIGRATION_READY',owner:plan.owner,addressVerified:true,ownerProofVerified:true,vaultReadbackVerified:true};
const result=await executeApproved({plan,authorization:auth,migration,ledger:new MemoryExecutionLedger(),adapter:{readAccount:async()=>({address:plan.owner,simulation:true})}});
console.log(JSON.stringify({mode:'SIMULATED_NO_CHAIN_IO',result},null,2));

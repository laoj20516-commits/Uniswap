// Synthetic keys + real TronWeb protobuf/signatures; every chain response stays in memory.
import {ethers,Trx,utils,createTronAdapters} from '../../scripts/unified-workflow/tron-adapters.mjs';
import {deriveOwnerHex41} from '../../scripts/local-wallet-keyfile.mjs';
import {DEFAULT_ACTIVE_OPERATIONS} from '../../scripts/native-account-core.mjs';
import {TRC20_TRANSFER_TOPIC,txSigners,accountPermissionSnapshot} from '../../scripts/native-permission-core.mjs';
import {NILE_CHAIN_ID,NILE_USDT,approvalMessage,digest} from '../../scripts/unified-workflow/policy.mjs';
import {openWorkflowStore} from '../../scripts/unified-workflow/store.mjs';
import {createUnifiedWorkflow} from '../../scripts/unified-workflow/engine.mjs';
export const KEY_A='11'.repeat(32),KEY_S='22'.repeat(32),KEY_B='33'.repeat(32);
export const A=deriveOwnerHex41(KEY_A),S=deriveOwnerHex41(KEY_S),B=deriveOwnerHex41(KEY_B);
const blockID=n=>n.toString(16).padStart(16,'0')+'1122334455667788'+'0'.repeat(32);
export function harness({file=':memory:',allowBroadcast=true,deviceGate=null,keyCustody=null,backupCompatibility=null}={}){
 const clock={now:Date.now()};let sequence=0;const confirmed=new Map(),sent=[];let signerCalls=0;
 const account={address:A,owner_permission:{type:0,id:0,permission_name:'owner',threshold:1,keys:[{address:A,weight:1}]},active_permission:[{type:2,id:2,permission_name:'active',threshold:1,operations:DEFAULT_ACTIVE_OPERATIONS,keys:[{address:A,weight:1}]}]};
 const encode=(type,value,pid=0,fee)=>{
  const raw_data={contract:[{type,parameter:{value},...(pid?{Permission_id:pid}:{})}],ref_block_bytes:'000a',ref_block_hash:'1122334455667788',timestamp:clock.now+sequence,expiration:clock.now+240000};
  if(fee)raw_data.fee_limit=fee;
  const tx={visible:false,raw_data};const pb=utils.transaction.txJsonToPb(tx);tx.raw_data_hex=utils.transaction.txPbToRawDataHex(pb).toLowerCase();tx.txID=utils.transaction.txPbToTxID(pb).replace(/^0x/,'').toLowerCase();sequence++;return tx;
 };
 const chain={
  async assertChain(){return NILE_CHAIN_ID;},async getAccount(){return structuredClone(account);},
  async buildPermissionUpdate(body){const {visible,...value}=body;return encode('AccountPermissionUpdateContract',structuredClone(value));},
  async buildTrigger({ownerHex41,targetHex41,data,permissionId,feeLimit}){return encode('TriggerSmartContract',{owner_address:ownerHex41,contract_address:targetHex41,data:data.slice(2),call_value:0},permissionId,feeLimit);},
  async signWeight(tx){const pid=tx.raw_data.contract[0].Permission_id||0;const p=pid===0?account.owner_permission:account.active_permission.find(x=>x.id===pid);return{result:{code:'ENOUGH_PERMISSION'},permission:{...p,id:pid},approved_list:txSigners(ethers,tx),current_weight:1};},
  async broadcastOnce(tx){
   sent.push(structuredClone(tx));const c=tx.raw_data.contract[0];let log=[];
   if(c.type==='AccountPermissionUpdateContract'){
    account.owner_permission={...c.parameter.value.owner,id:0};account.active_permission=c.parameter.value.actives.map((p,i)=>({...p,id:i+2}));
   }else{
    const data=c.parameter.value.data;log=[{address:NILE_USDT.slice(2),topics:[TRC20_TRANSFER_TOPIC,'0'.repeat(24)+A.slice(2),'0'.repeat(24)+data.slice(32,72)],data:data.slice(-64)}];
   }
   confirmed.set(tx.txID,{transaction:{...structuredClone(tx),ret:[{contractRet:'SUCCESS'}]},info:{id:tx.txID,blockNumber:11,receipt:{result:'SUCCESS'},log}});
   return {result:true};
  },
  async http(endpoint,body){
   if(endpoint==='wallet/getnowblock'||endpoint==='walletsolidity/getnowblock')return {block_header:{raw_data:{number:11,timestamp:clock.now}}};
   if(endpoint==='wallet/getblockbynum')return {blockID:blockID(body.num)};
   if(endpoint==='walletsolidity/getblockbynum')return {blockID:blockID(body.num),transactions:[...confirmed.values()].map(x=>x.transaction)};
   if(endpoint==='walletsolidity/getaccount')return structuredClone(account);
   if(endpoint==='walletsolidity/gettransactioninfobyid')return confirmed.get(body.value)?.info||{};
   if(endpoint==='walletsolidity/gettransactionbyid')return confirmed.get(body.value)?.transaction||{};
   throw Error('Unexpected fixture endpoint '+endpoint);
  },
 };
 const signer={address:S,async signDigest(id){signerCalls++;return new ethers.SigningKey('0x'+KEY_S).sign('0x'+id).serialized.slice(2);}};
 const services=createTronAdapters({chain,signer,now:()=>clock.now,receiptTimeoutMs:1,pollMs:0});
 services.evidenceMode='LOCAL_FIXTURE';
 let store=openWorkflowStore(file);let engine=createUnifiedWorkflow({store,services,allowBroadcast,now:()=>clock.now,deviceGate,keyCustody,backupCompatibility});
 const session={id:'fixture-session',owner:A,ownerFingerprint:digest(accountPermissionSnapshot(account,A).owner),expiresAt:clock.now+3600000};
 const request={walletAddress:A,signerAddress:S,policy:{token:NILE_USDT,recipients:[B],maxPerTransaction:'100',maxTotal:'500',maxExecutions:5,maxFeeLimitSun:100000000,expiresAt:clock.now+3600000},proof:{recipient:B,amount:'1',feeLimitSun:100000000,requestId:'proof-request'}};
 const approve=async view=>({planHash:view.planHash,signatures:[await Trx.signMessageV2(approvalMessage(view.plan),KEY_A)]});
 const signedOwner=view=>({...structuredClone(view.plan.prepared.permissionTransaction),signature:[new ethers.SigningKey('0x'+KEY_A).sign('0x'+view.plan.prepared.permissionTransaction.txID).serialized.slice(2)]});
 return {clock,account,chain,services,signer,sent,confirmed,session,request,approve,signedOwner,get signerCalls(){return signerCalls;},get engine(){return engine;},get store(){return store;},
  reopen(){store.close();store=openWorkflowStore(file);engine=createUnifiedWorkflow({store,services,allowBroadcast,now:()=>clock.now,deviceGate,keyCustody,backupCompatibility});},
  async activate(){const view=await engine.prepareActivation(request,session);return engine.activateIndependentSigner(view.id,{approval:await approve(view),signedOwnerTransaction:signedOwner(view),dryRun:false},session);},
  transfer:(requestId='execute-request')=>({recipient:B,amount:'10',feeLimitSun:100000000,requestId}),
 };
}

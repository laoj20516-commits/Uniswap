import {createRequire} from 'node:module';
import {createChain,NILE_HOST} from '../chain.mjs';
import {buildBusinessPermissionPlan,accountPermissionSnapshot,snapshotFingerprint,checkPermissionUpdateTx,verifyPermissionUpdateResult,businessPermissionProblems,checkNativeTransferTx,tallyAgainstPermission,signWeightProblems,usdtTransferCalldata,verifyNativeTransferTransaction,txSigners} from '../native-permission-core.mjs';
import {NILE_CHAIN_ID,hexAddress,canonical,approvalMessage,digest} from './policy.mjs';
import {approveCalldata,TRC20_ABI} from '../approve-core.mjs';
import {operationsFor} from '../../../syncnode-v2.4/root-lab/wallet-research/r559/src/core.mjs';
import {getSharedUserStatisticsService} from '../tronlink-core/user-statistics-node.mjs';
import {buildUsdtTransferStatisticsParams,safeRecordAsset,safeRecordTransaction} from '../tronlink-core/user-statistics-hooks.mjs';
const require=createRequire(import.meta.url);
export const {ethers}=require('ethers');
export const {TronWeb,Trx,utils}=require('tronweb');
const txCheck=tx=>{try{return tx?.raw_data?.contract?.length===1&&utils.transaction.txCheck(tx)===true;}catch{return false;}};
const problems=(list,label)=>{if(list.length)throw Error(label+': '+list.join('; '));};
const WINDOW=300000;
const signerHasOtherAuthority=(snapshot,s)=>snapshot.owner.keys.some(k=>k.hex41===s)||Boolean(snapshot.witness?.keys.some(k=>k.hex41===s))||snapshot.actives.some(p=>p.name!=='business'&&p.keys.some(k=>k.hex41===s));
const assertR559Operations=plan=>{if(plan?.target?.operations!==operationsFor([31]))throw Error('R5.59 Active operations bitmap must allow only contract type 31');};
const publicTx=tx=>{const out={txID:tx.txID,raw_data:structuredClone(tx.raw_data),raw_data_hex:tx.raw_data_hex,visible:false};if(tx.signature)out.signature=[...tx.signature];return out;};

export function createTronAdapters({chain=createChain({host:process.env.NILE_FULL_HOST||process.env.NILE_URL||NILE_HOST,expectedChainId:NILE_CHAIN_ID}),signer,now=Date.now,receiptTimeoutMs=90000,pollMs=1500,stats=undefined}={}) {
 const statsSvc=stats===null?null:(stats||getSharedUserStatisticsService());
 async function assertNetwork(){if(await chain.assertChain()!==NILE_CHAIN_ID)throw Error('Nile genesis mismatch');return true;}
 async function assertReference(tx){
  await assertNetwork();
  const raw=tx?.raw_data;if(!raw||! /^[0-9a-f]{4}$/i.test(raw.ref_block_bytes)||! /^[0-9a-f]{16}$/i.test(raw.ref_block_hash))throw Error('Invalid TAPOS reference');
  if(!Number.isSafeInteger(raw.timestamp)||Math.abs(now()-raw.timestamp)>WINDOW)throw Error('Transaction timestamp outside signing window');
  const tip=await chain.http('wallet/getnowblock',{});const height=tip.block_header?.raw_data?.number;
  if(!Number.isSafeInteger(height)||height<0)throw Error('Invalid chain tip');
  let n=Math.floor(height/65536)*65536+parseInt(raw.ref_block_bytes,16);if(n>height)n-=65536;
  if(n<0)throw Error('Invalid reference height');
  const block=await chain.http('wallet/getblockbynum',{num:n});
  if(!/^[0-9a-f]{64}$/i.test(block?.blockID||'')||BigInt('0x'+block.blockID.slice(0,16))!==BigInt(n)||block.blockID.slice(16,32).toLowerCase()!==raw.ref_block_hash.toLowerCase())throw Error('Transaction reference is not on the configured Nile chain');
 }
 const snapshot=async owner=>accountPermissionSnapshot(await chain.getAccount(owner),owner);
 function validateUnsigned(tx){if(!txCheck(tx)||tx.signature?.length)throw Error('Unsigned protobuf/JSON/txID mismatch');}
 function unchanged(unsigned,signed){
  if(!txCheck(signed)||signed.txID!==unsigned.txID||signed.raw_data_hex!==unsigned.raw_data_hex||canonical(signed.raw_data)!==canonical(unsigned.raw_data))throw Error('Signed transaction differs from approved unsigned transaction');
  if(!Array.isArray(signed.signature)||signed.signature.length<1||signed.signature.length>5||signed.signature.some(s=>typeof s!=='string'||! /^[0-9a-f]{130}$/i.test(s)))throw Error('Invalid transaction signatures');
 }
 async function checkWeight(tx,permission){const tally=tallyAgainstPermission(ethers,tx,permission);if(!tally.enough)throw Error('Signatures do not meet current permission threshold');problems(signWeightProblems(await chain.signWeight(tx),{permissionId:permission.id,signers:tally.signers}),'Node sign-weight');return tally;}
 async function permissionsCurrent(plan,{after=false}={}){
  const account=await chain.getAccount(plan.walletAddress);
  if(!after&&snapshotFingerprint(accountPermissionSnapshot(account,plan.walletAddress))!==plan.prepared.fingerprint)throw Error('Permissions changed since approval preparation');
  if(after)problems(businessPermissionProblems(account,plan.walletAddress,{permissionId:plan.prepared.permissionId,signerHex41:plan.signerAddress}),'Active permission');
  return account;
 }
 async function requireConfirmed(txID,unsigned,kind,context){
  const end=now()+receiptTimeoutMs;let attempts=0;const maxAttempts=Math.ceil(receiptTimeoutMs/Math.max(pollMs,1))+1;
  while(now()<=end&&attempts++<maxAttempts){
   await assertNetwork();
   const info=await chain.http('walletsolidity/gettransactioninfobyid',{value:txID});
   if(info?.id){
    if(info.id!==txID||!Number.isSafeInteger(info.blockNumber)||info.blockNumber<0)throw Error('Invalid confirmed receipt identity or height');
    const tx=await chain.http('walletsolidity/gettransactionbyid',{value:txID});
    if(!txCheck(tx)||tx.txID!==txID||tx.raw_data_hex!==unsigned.raw_data_hex||canonical(tx.raw_data)!==canonical(unsigned.raw_data))throw Error('Confirmed transaction body mismatch');
    if(tx.ret?.length!==1||typeof tx.ret[0].contractRet!=='string')throw Error('Confirmed transaction execution result missing');
    const failed=info.result==='FAILED'||Boolean(info.receipt?.result&&info.receipt.result!=='SUCCESS')||tx.ret[0].contractRet!=='SUCCESS';
    const solid=await chain.http('walletsolidity/getnowblock',{});
    if(!Number.isSafeInteger(solid?.block_header?.raw_data?.number)||solid.block_header.raw_data.number<info.blockNumber)throw Error('Receipt is not in the confirmed chain');
    const block=await chain.http('walletsolidity/getblockbynum',{num:info.blockNumber});
    if(!/^[0-9a-f]{64}$/i.test(block?.blockID||'')||BigInt('0x'+block.blockID.slice(0,16))!==BigInt(info.blockNumber)||!block.transactions?.some(t=>t.txID===txID&&t.raw_data_hex===unsigned.raw_data_hex))throw Error('Confirmed block does not contain the exact transaction');
    if(kind==='TRANSFER'){
     if(!failed)problems([verifyNativeTransferTransaction(ethers,tx,info,context)].filter(Boolean),'Confirmed transfer');
     const recovered=txSigners(ethers,tx);if(recovered.length!==1||recovered[0]!==context.signerHex41)throw Error('Confirmed proof signer mismatch');
    }else if(!context?.ownerPermission||!tallyAgainstPermission(ethers,tx,context.ownerPermission).enough)throw Error('Confirmed Owner signature threshold not met');
    return {verified:true,failed,txID,blockNumber:info.blockNumber,blockID:block.blockID,kind,transaction:{...publicTx(tx),ret:structuredClone(tx.ret)},receipt:info};
   }
   if(pollMs)await new Promise(r=>setTimeout(r,pollMs));
  }
  return {verified:false,pending:true,txID};
 }
 return {
  evidenceMode:'NILE_RPC',assertNetwork,
  signerAddress:()=>signer?.address?hexAddress(signer.address):null,
  async prepare(request){
   await assertNetwork();const owner=hexAddress(request.walletAddress),s=hexAddress(request.signerAddress);
   if(s!==this.signerAddress())throw Error('Independent signer does not match configured local signer');
   const plan=buildBusinessPermissionPlan({account:await chain.getAccount(owner),accountHex41:owner,signerHex41:s});
   assertR559Operations(plan);
   if(!['ADD','REUSE'].includes(plan.action))throw Error('Permission setup refused: '+(plan.reason||plan.diff?.join('; ')));
   if(signerHasOtherAuthority(plan.snapshot,s))throw Error('Use a fresh independent signer without pre-existing Owner, Witness or other Active authority');
   const prepared={action:plan.action,snapshot:plan.snapshot,fingerprint:plan.fingerprint,target:plan.target,permissionId:plan.action==='REUSE'?plan.permissionId:plan.expectedPermissionId};
   if(plan.action==='ADD'){
    const tx=publicTx(await chain.buildPermissionUpdate(plan.body,WINDOW));validateUnsigned(tx);
    problems(checkPermissionUpdateTx(ethers,tx,{plan,nowMs:now(),windowMs:WINDOW}),'Permission update');await assertReference(tx);
    prepared.permissionTransaction=tx;prepared.body=plan.body;
   }
   return prepared;
  },
  async prepareDelegatedTransfer(plan,amount){
   await assertNetwork();
   const owner=hexAddress(plan.owner), spender=hexAddress(plan.spender);
   const token=hexAddress(plan.tokenHex41), recipient=hexAddress(plan.recipient);
   if(!signer?.address||hexAddress(signer.address)!==spender)throw Error('Configured signer does not match spender');
   const abi=new ethers.Interface([...TRC20_ABI,'function transferFrom(address,address,uint256) returns (bool)']);
   const evm=address=>'0x'+address.slice(2);
   const data=abi.encodeFunctionData('transferFrom',[evm(owner),evm(recipient),amount]);
   const tx=await chain.buildTrigger({ownerHex41:spender,targetHex41:token,data,feeLimit:100000000,windowMs:WINDOW});
   validateUnsigned(tx);
   const [contract]=tx.raw_data.contract;
   const v=contract.parameter?.value;
   if(contract.type!=='TriggerSmartContract'||(contract.Permission_id??0)!==0
      ||v?.owner_address!==spender||v?.contract_address!==token||v?.data!==data.slice(2)
      ||(v.call_value??0)!==0||(v.call_token_value??0)!==0||tx.raw_data.fee_limit!==100000000)
    throw Error('Unexpected delegated transfer transaction');
   await assertReference(tx);
   const signed=signer.signTransaction?await signer.signTransaction(publicTx(tx)):
    {...publicTx(tx),signature:[await signer.signDigest(tx.txID)]};
   unchanged(tx,signed);
   await checkWeight(signed,(await snapshot(spender)).owner);
   const allowance=await chain.view(token,abi,'allowance',[evm(owner),evm(spender)]);
   if(allowance<BigInt(amount))throw Error('Live allowance insufficient');
   return publicTx(signed);
  },
  async prepareWalletTransfer({owner,recipient,asset,amount}){
   await assertNetwork();
   const from=hexAddress(owner),to=hexAddress(recipient);
   if(typeof amount!=='string'||! /^[1-9][0-9]{0,77}$/.test(amount)||BigInt(amount)>=(1n<<256n))throw Error('Invalid amount');
   let tx;
   if(asset==='TRX'){
    const sun=Number(amount);
    if(!Number.isSafeInteger(sun))throw Error('Invalid TRX amount');
    tx=await chain.http('wallet/createtransaction',{owner_address:from,to_address:to,amount:sun,visible:false});
    const c=tx?.raw_data?.contract?.[0];
    const v=c?.parameter?.value;
    if(c?.type!=='TransferContract'||v?.owner_address!==from||v?.to_address!==to||v?.amount!==sun)throw Error('Unexpected TRX transfer');
   }else if(asset==='USDT'){
    const token='41eca9bc828a3005b9a3b909f2cc5c2a54794de05f';
    const data=usdtTransferCalldata({toHex41:to,amount});
    tx=await chain.buildTrigger({ownerHex41:from,targetHex41:token,data,feeLimit:100000000,windowMs:WINDOW});
    const c=tx?.raw_data?.contract?.[0];
    const v=c?.parameter?.value;
    if(c?.type!=='TriggerSmartContract'||v?.owner_address!==from||v?.contract_address!==token
       ||v?.data!==data.replace(/^0x/,'')||(v.call_value??0)!==0||(v.call_token_value??0)!==0
       ||tx.raw_data.fee_limit!==100000000)throw Error('Unexpected USDT transfer');
   }else throw Error('Unsupported asset');
   if((tx.raw_data.contract[0].Permission_id??0)!==0)throw Error('Unexpected transaction permission');
   validateUnsigned(tx);
   await assertReference(tx);
   return publicTx(tx);
  },
  async validateWalletTransfer(owner,unsigned,signed){
   unchanged(unsigned,signed);
   if(unsigned.raw_data.expiration<=now())throw Error('Transaction expired');
   await assertReference(unsigned);
   await checkWeight(signed,(await snapshot(owner)).owner);
   return publicTx(signed);
  },
  async buildTrc20Approve({owner,spender,amountBaseUnits,tokenHex41,feeLimitSun=100000000}){
   await assertNetwork();
   const data=approveCalldata(ethers,{spenderHex41:hexAddress(spender),amount:amountBaseUnits});
   return publicTx(await chain.buildTrigger({
    ownerHex41:hexAddress(owner),
    targetHex41:tokenHex41,
    data,
    feeLimit:feeLimitSun,
    windowMs:WINDOW,
   }));
  },
  async verifyTrc20Approve({plan,txid}){
   await assertNetwork();
   const owner=hexAddress(plan.owner);
   const spender=hexAddress(plan.spender);
   const token=hexAddress(plan.tokenHex41);
   const expectedData=approveCalldata(ethers,{spenderHex41:spender,amount:plan.approveAmountBaseUnits}).replace(/^0x/,'');
   const [tx,receipt]=await Promise.all([
    chain.http('walletsolidity/gettransactionbyid',{value:txid}),
    chain.http('walletsolidity/gettransactioninfobyid',{value:txid}),
   ]);
   if(!txCheck(tx)||tx.txID!==txid||receipt?.id!==txid||receipt.receipt?.result!=='SUCCESS'
      ||receipt.result==='FAILED'||tx.ret?.length!==1||tx.ret[0].contractRet!=='SUCCESS'
      ||!Number.isSafeInteger(receipt.blockNumber)||receipt.blockNumber<0
      ||!Number.isSafeInteger(tx.raw_data.timestamp)||tx.raw_data.timestamp<plan.confirmedAt
      ||!Number.isSafeInteger(receipt.blockTimeStamp)||receipt.blockTimeStamp<plan.confirmedAt
      ||receipt.blockTimeStamp>plan.policy.expiresAt)return {verified:false};
   const [contract]=tx.raw_data.contract;
   const value=contract.parameter?.value;
   if(contract.type!=='TriggerSmartContract'||value?.owner_address?.toLowerCase()!==owner
      ||value?.contract_address?.toLowerCase()!==token||value?.data?.toLowerCase()!==expectedData
      ||(value.call_value??0)!==0||(value.call_token_value??0)!==0)return {verified:false};
   const block=await chain.http('walletsolidity/getblockbynum',{num:receipt.blockNumber});
   if(block?.block_header?.raw_data?.number!==receipt.blockNumber
      ||!block.transactions?.some(entry=>entry.txID===txid&&entry.raw_data_hex===tx.raw_data_hex))return {verified:false};
   const abi=new ethers.Interface(TRC20_ABI);
   const allowance=await chain.view(token,abi,'allowance',['0x'+owner.slice(2),'0x'+spender.slice(2)]);
   return {verified:true,allowanceBaseUnits:String(allowance)};
  },
  async readWalletHistory(owner){
   await assertNetwork();
   const address=TronWeb.address.fromHex(hexAddress(owner));
   const root='v1/accounts/'+encodeURIComponent(address)+'/transactions';
   const query='?limit=20&only_confirmed=true';
   const results=await Promise.allSettled([
    chain.http(root+query),
    chain.http(root+'/trc20'+query),
   ]);
   const read=(result,map)=>{
    const data=result.status==='fulfilled'&&result.value?.data;
    if(!Array.isArray(data))return {available:false,items:[]};
    return {available:true,items:data.slice(0,20).map(map)};
   };
   return {
    account:read(results[0],tx=>({id:tx.txID,time:tx.block_timestamp,type:tx.raw_data?.contract?.[0]?.type,status:tx.ret?.[0]?.contractRet})),
    trc20:read(results[1],tx=>({id:tx.transaction_id,time:tx.block_timestamp,from:tx.from,to:tx.to,amount:tx.value,token:tx.token_info?.symbol,decimals:tx.token_info?.decimals})),
   };
  },
  async readWalletAssets(owner, tokenHex41){
   await assertNetwork();
   const address=hexAddress(owner);
   const token=new ethers.Interface(['function balanceOf(address) view returns (uint256)']);
   const [account,balance]=await Promise.all([
    chain.getAccount(address),
    chain.view(tokenHex41,token,'balanceOf',['0x'+address.slice(2)]),
   ]);
   if(!account||account.Error||account.code)throw Error('Nile account lookup failed');
   const sun=account.balance??0;
   if(!Number.isSafeInteger(sun)||sun<0)throw Error('Invalid Nile balance');
   return {trxSun:String(sun),usdtBaseUnits:String(balance),tokenHex41};
  },
  async readAccount(owner){
   await assertNetwork();const o=hexAddress(owner),s=this.signerAddress();if(!s)throw Error('Local independent signer is not configured');
   const plan=buildBusinessPermissionPlan({account:await chain.getAccount(o),accountHex41:o,signerHex41:s});
   assertR559Operations(plan);
   const conflict=signerHasOtherAuthority(plan.snapshot,s);
   const reason=conflict?'Independent signer already holds Owner, Witness or other Active authority':['ADD','REUSE'].includes(plan.action)?null:plan.reason||plan.diff?.join('; ')||plan.action;
   return {owner:o,signer:s,snapshot:plan.snapshot,ownerFingerprint:digest(plan.snapshot.owner),fingerprint:plan.fingerprint,target:plan.target,action:plan.action,permissionId:plan.action==='REUSE'?plan.permissionId:plan.expectedPermissionId??null,signerHasOtherAuthority:conflict,ready:reason===null,reason};
  },
  async verifyApproval(plan,approval){
   if(approval?.planHash!==digest(plan)||!Array.isArray(approval.signatures)||!approval.signatures.length)throw Error('Owner approval does not bind this complete plan');
   const account=await permissionsCurrent(plan);const permission=accountPermissionSnapshot(account,plan.walletAddress).owner;
   const seen=new Set();let weight=0n;
   for(const sig of approval.signatures){
    const address=hexAddress(await Trx.verifyMessageV2(approvalMessage(plan),sig));
    if(seen.has(address))throw Error('Duplicate approval signer');seen.add(address);
    const key=permission.keys.find(k=>k.hex41===address);if(!key)throw Error('Approval signer is not a current Owner key');weight+=BigInt(key.weight);
   }
   if(weight<BigInt(permission.threshold))throw Error('Owner approval threshold not met');return true;
  },
  async verifyIdentity(owner,message,signatures){
   await assertNetwork();const permission=(await snapshot(owner)).owner;const seen=new Set();let weight=0n;
   for(const sig of signatures){const a=hexAddress(await Trx.verifyMessageV2(message,sig));if(seen.has(a))throw Error('Duplicate login signature');seen.add(a);const k=permission.keys.find(k=>k.hex41===a);if(!k)throw Error('Login signer is not Owner');weight+=BigInt(k.weight);}
   return {verified:weight>=BigInt(permission.threshold),ownerFingerprint:digest(permission)};
  },
  async ownerFingerprint(owner){await assertNetwork();return digest((await snapshot(owner)).owner);},
  async validateOwnerTransaction(plan,signed){
   await permissionsCurrent(plan);const unsigned=plan.prepared.permissionTransaction;unchanged(unsigned,signed);
   problems(checkPermissionUpdateTx(ethers,unsigned,{plan:{snapshot:plan.prepared.snapshot,target:plan.prepared.target},nowMs:now(),windowMs:WINDOW}),'Owner update');
   await assertReference(unsigned);await checkWeight(signed,plan.prepared.snapshot.owner);
   problems(checkPermissionUpdateTx(ethers,unsigned,{plan:{snapshot:plan.prepared.snapshot,target:plan.prepared.target},nowMs:now(),windowMs:WINDOW}),'Owner update signing window');return publicTx(signed);
  },
  async verifyPermission(plan){
   await assertNetwork();const account=await chain.http('walletsolidity/getaccount',{address:plan.walletAddress,visible:false});
   if(plan.prepared.action==='ADD'){
    const result=verifyPermissionUpdateResult({before:plan.prepared.snapshot,account,signerHex41:plan.signerAddress});
    if(!result.ok||result.permissionId!==plan.prepared.permissionId)throw Error('Confirmed permission target mismatch');
   }else if(snapshotFingerprint(accountPermissionSnapshot(account,plan.walletAddress))!==plan.prepared.fingerprint)throw Error('Reused permission snapshot changed');
   problems(businessPermissionProblems(account,plan.walletAddress,{permissionId:plan.prepared.permissionId,signerHex41:plan.signerAddress}),'Confirmed Active permission');
   return {verified:true,permissionId:plan.prepared.permissionId,fingerprint:snapshotFingerprint(accountPermissionSnapshot(account,plan.walletAddress))};
  },
  async assertStanding(plan,fingerprint){const a=await permissionsCurrent(plan,{after:true});if(snapshotFingerprint(accountPermissionSnapshot(a,plan.walletAddress))!==fingerprint)throw Error('Standing permissions changed; Owner reapproval required');return true;},
  async prepareTransfer(plan,terms,fingerprint){
   await assertNetwork();await this.assertStanding(plan,fingerprint);
   const expected={ownerHex41:plan.walletAddress,signerHex41:plan.signerAddress,tokenHex41:plan.policy.token,toHex41:terms.recipient,amount:terms.amount,permissionId:plan.prepared.permissionId,feeLimit:terms.feeLimitSun};
   const tx=publicTx(await chain.buildTrigger({ownerHex41:plan.walletAddress,targetHex41:plan.policy.token,data:usdtTransferCalldata({toHex41:terms.recipient,amount:terms.amount}),permissionId:expected.permissionId,feeLimit:terms.feeLimitSun,windowMs:WINDOW}));
   validateUnsigned(tx);problems(checkNativeTransferTx(ethers,tx,{...expected,nowMs:now(),windowMs:WINDOW}),'Transfer');await assertReference(tx);return {tx,expected};
  },
  async signTransfer(plan,prepared,fingerprint){
   await this.assertStanding(plan,fingerprint);validateUnsigned(prepared.tx);await assertReference(prepared.tx);
   problems(checkNativeTransferTx(ethers,prepared.tx,{...prepared.expected,nowMs:now(),windowMs:WINDOW}),'Before signing');
   if(!signer?.signDigest&&!signer?.signTransaction)throw Error('Local independent signer is unavailable');
   const signed=signer.signTransaction
    ?await signer.signTransaction(prepared.tx)
    :{...structuredClone(prepared.tx),signature:[await signer.signDigest(prepared.tx.txID)]};
   unchanged(prepared.tx,signed);
   const account=await chain.getAccount(plan.walletAddress);const permission=accountPermissionSnapshot(account,plan.walletAddress).actives.find(p=>p.id===prepared.expected.permissionId);
   const tally=await checkWeight(signed,permission);if(tally.signers.length!==1||tally.signers[0]!==plan.signerAddress)throw Error('Transaction was not signed by independent signer');
   const out=publicTx(signed);
   if(statsSvc?.enabled){
    void safeRecordTransaction(statsSvc,buildUsdtTransferStatisticsParams({
     address:plan.walletAddress,tx:out,tokenAmountSun:prepared.expected?.amount,
    })).then(()=>safeRecordAsset(statsSvc,plan.walletAddress,'tron'));
   }
   return out;
  },
  async validateTransfer(plan,prepared,signed,fingerprint){
   await this.assertStanding(plan,fingerprint);unchanged(prepared.tx,signed);await assertReference(signed);
   problems(checkNativeTransferTx(ethers,prepared.tx,{...prepared.expected,nowMs:now(),windowMs:WINDOW}),'Before broadcasting');
   const account=await chain.getAccount(plan.walletAddress);const permission=accountPermissionSnapshot(account,plan.walletAddress).actives.find(p=>p.id===plan.prepared.permissionId);
   const tally=await checkWeight(signed,permission);if(tally.signers.length!==1||tally.signers[0]!==plan.signerAddress)throw Error('Independent signer mismatch');
   problems(checkNativeTransferTx(ethers,prepared.tx,{...prepared.expected,nowMs:now(),windowMs:WINDOW}),'Final transfer signing window');return true;
  },
  broadcast:signed=>chain.broadcastOnce(publicTx(signed)),
  requireConfirmed,
  async expiredOnConfirmedChain(tx){await assertNetwork();const block=await chain.http('walletsolidity/getnowblock',{});return Number.isSafeInteger(block?.block_header?.raw_data?.timestamp)&&block.block_header.raw_data.timestamp>tx.raw_data.expiration&&now()>tx.raw_data.expiration+60000;},
 };
}

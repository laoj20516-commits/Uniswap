import {createRequire}from 'node:module';import {createChain,NILE_HOST}from './chain.mjs';import {addressBytes,base58FromHex41}from './local-wallet-keyfile.mjs';
import {checkNativeTransferTx,plainWalletProblems,txSigners}from './native-permission-core.mjs';import {appendsOneSignature}from './gov-core.mjs';import {agentFail}from './local-wallet-agent-core.mjs';
import {getDefaultSignPort,isTronlinkCoreSignEnabled}from './tronlink-core/sign-port.mjs';
import {getSharedUserStatisticsService}from './tronlink-core/user-statistics-node.mjs';
import {buildUsdtTransferStatisticsParams,safeRecordAsset,safeRecordTransaction}from './tronlink-core/user-statistics-hooks.mjs';
const require=createRequire(import.meta.url),{ethers}=require('ethers'),{TronWeb,utils}=require('tronweb');
export const AGENT_CHAIN_ID=3448148188,AGENT_TOKEN='41eca9bc828a3005b9a3b909f2cc5c2a54794de05f';
const iface=new ethers.Interface(['function transfer(address,uint256) returns(bool)']);
export function inspectAgentTransfer(tx,ownerHex,{now=Date.now()}={}){
 if(!tx||JSON.stringify(tx).length>60000)agentFail('TRANSACTION','交易格式或大小无效');
 let valid=false;try{valid=utils.transaction.txCheck(tx);}catch{}if(!valid)agentFail('TRANSACTION','交易 JSON 与 protobuf/txID 不一致');
 const v=tx.raw_data?.contract?.[0]?.parameter?.value;let decoded;try{decoded=iface.decodeFunctionData('transfer','0x'+v.data);}catch{agentFail('TRANSACTION','只接受 Nile USDT transfer');}
 const toHex='41'+decoded[0].slice(2).toLowerCase(),amount=BigInt(decoded[1]),fee=Number(tx.raw_data.fee_limit);
 if(amount<=0n||!Number.isSafeInteger(fee)||fee<1||fee>100000000||toHex===ownerHex)agentFail('TRANSACTION','金额、收款人或费用上限不符合策略');
 const problems=checkNativeTransferTx(ethers,tx,{ownerHex41:ownerHex,tokenHex41:AGENT_TOKEN,toHex41:toHex,amount,permissionId:0,ownerSigned:true,feeLimit:fee,nowMs:now,windowMs:300000});
 if(problems.length)agentFail('TRANSACTION',problems.join('；'));
 return {txID:tx.txID,from:base58FromHex41(ownerHex),to:base58FromHex41(toHex),amount:ethers.formatUnits(amount,6),symbol:'USDT',network:'Nile',chainId:AGENT_CHAIN_ID,feeLimitTrx:ethers.formatUnits(fee,6),expiresAt:tx.raw_data.expiration};
}
/** Recipient and raw amount of a transaction that already passed {inspectAgentTransfer}. */
export function agentTransferParams(tx){const d=iface.decodeFunctionData('transfer','0x'+tx.raw_data.contract[0].parameter.value.data);return {recipientHex41:'41'+d[0].slice(2).toLowerCase(),amount:BigInt(d[1])};}
/** `authorization` (local-agent-registry gate) is optional; without it the policy is exactly the local checks below. */
export function createAgentSigning({chain=createChain({host:NILE_HOST,expectedChainId:AGENT_CHAIN_ID}),now=Date.now,signer=new TronWeb({fullHost:NILE_HOST}),authorization=null,signPort=null,stats=undefined}={}){
 const port=signPort||(isTronlinkCoreSignEnabled()?getDefaultSignPort():null);
 const statsSvc=stats===null?null:(stats||getSharedUserStatisticsService());
 async function check(tx,owner){const display=inspectAgentTransfer(tx,owner,{now:now()});await chain.assertChain();const a=await chain.getAccount(owner);const problems=plainWalletProblems(a,owner);if(problems.length)agentFail('OWNER',problems.join('；'));
  const tip=await chain.http('wallet/getnowblock');const height=Number(tip.block_header?.raw_data?.number),low=Number.parseInt(tx.raw_data.ref_block_bytes,16);if(!Number.isSafeInteger(height)||!Number.isInteger(low))agentFail('REFERENCE','引用区块无效');let n=Math.floor(height/65536)*65536+low;if(n>height)n-=65536;
  const block=await chain.http('wallet/getblockbynum',{num:n});if(block.blockID?.slice(16,32)!==tx.raw_data.ref_block_hash)agentFail('REFERENCE','交易引用区块不属于当前 Nile 节点');
  if(authorization){const grant=await authorization.check({ownerHex41:owner,tokenHex41:AGENT_TOKEN,...agentTransferParams(tx)});return {...display,chainGrantId:grant.grantId};}
  return display;
 }
 return {check,preflight:authorization?owner=>authorization.preflight(owner):null,async sign(tx,key){
  const pk=key.toString('hex');
  const signed=port?await port.signTransaction(tx,pk):await signer.trx.sign(structuredClone(tx),pk);
  if(!appendsOneSignature(tx,signed)||txSigners(ethers,signed)[0]!==addressBytes(TronWeb.address.fromPrivateKey(pk)).toString('hex'))agentFail('SIGNATURE','本地签名校验失败');
  if(statsSvc?.enabled){
   const ownerHex=addressBytes(TronWeb.address.fromPrivateKey(pk)).toString('hex');
   const {amount}=agentTransferParams(tx);
   void safeRecordTransaction(statsSvc,buildUsdtTransferStatisticsParams({address:ownerHex,tx:signed,tokenAmountSun:amount}))
    .then(()=>safeRecordAsset(statsSvc,ownerHex,'tron'));
  }
  return signed;
 }};
}

// Signing-time gate against LocalAgentRegistry. The registry cannot stop A's native transactions (TRON only checks A's
// secp256k1 signature); it only binds an agent that reads it and refuses on anything but OK. Every read problem,
// unexpected registry code or controller mismatch therefore refuses to sign instead of falling back to "allowed".
import {createRequire}from 'node:module';
import {agentFail}from './local-wallet-agent-core.mjs';
import {addressBytes}from './local-wallet-keyfile.mjs';
const require=createRequire(import.meta.url),{ethers}=require('ethers');

export const AGENT_REGISTRY_ABI=Object.freeze([
 'function authorizationStatus(uint256 grantId,address owner,bytes32 agentId,address token,address recipient,uint256 amount) view returns (uint8)',
 'function getGrant(uint256 grantId) view returns (tuple(address owner,address controller,bytes32 agentId,address token,address recipient,uint256 maxAmount,uint64 notBefore,uint64 notAfter,uint64 epoch,bool revoked))',
 'function grant(address owner,bytes32 agentId,address token,address recipient,uint256 maxAmount,uint64 notBefore,uint64 notAfter) returns (uint256 grantId)',
 'function revoke(uint256 grantId)',
 'function revokeAll(address owner)',
 'function controllerOf(address owner) view returns (address)',
 'function epochOf(address owner) view returns (uint64)',
 'function grantCount() view returns (uint256)',
 'event Granted(uint256 indexed grantId,address indexed owner,bytes32 indexed agentId,address controller,address token,address recipient,uint256 maxAmount,uint64 notBefore,uint64 notAfter,uint64 epoch)',
 'event ControllerSet(address indexed owner,address indexed controller,uint64 epoch)',
]);
export const AGENT_AUTHORIZATION_STATUS=Object.freeze(['OK','UNKNOWN_GRANT','OWNER_MISMATCH','AGENT_MISMATCH','TOKEN_MISMATCH','RECIPIENT_MISMATCH','AMOUNT_EXCEEDED','REVOKED','STALE_BINDING','NOT_YET_VALID','EXPIRED']);
const STATUS_TEXT=Object.freeze({UNKNOWN_GRANT:'授权不存在',OWNER_MISMATCH:'授权不属于此账户',AGENT_MISMATCH:'授权不属于本机代理',TOKEN_MISMATCH:'代币不在授权范围内',RECIPIENT_MISMATCH:'收款人不在授权范围内',AMOUNT_EXCEEDED:'金额超出授权单笔上限',REVOKED:'授权已吊销',STALE_BINDING:'账户已更换控制者或全部授权已吊销',NOT_YET_VALID:'授权尚未生效',EXPIRED:'授权已过期'});
const iface=new ethers.Interface(AGENT_REGISTRY_ABI);
const BYTES32=/^0x[0-9a-f]{64}$/;
const PROBE_RECIPIENT='0x'+'00'.repeat(19)+'01';
const evm=hex41=>'0x'+hex41.slice(2);
const configFail=message=>agentFail('AUTHORIZATION_CONFIG',message);

function hex41Of(value,label){try{return addressBytes(value).toString('hex').toLowerCase();}catch{configFail(`${label} 地址无效`);}}
function bytes32Of(value,label){const s=typeof value==='string'?value.trim().toLowerCase():'';if(!BYTES32.test(s)||/^0x0{64}$/.test(s))configFail(`${label} 必须是非零的 0x 加 64 位十六进制`);return s;}
function grantIdOf(value){const s=typeof value==='number'?(Number.isSafeInteger(value)?String(value):''):typeof value==='string'?value.trim():'';if(!/^[1-9][0-9]{0,77}$/.test(s))configFail('grantId 必须是正整数');return BigInt(s);}

/** null = gate not configured (agent behaves as before); malformed configuration throws instead of disabling the gate. */
export function normalizeAgentRegistryConfig(raw){
 if(raw==null)return null;
 if(typeof raw!=='object'||Array.isArray(raw))configFail('链上授权配置必须是对象');
 return Object.freeze({registryHex41:hex41Of(raw.registry,'registry'),runtimeHash:bytes32Of(raw.runtimeHash,'runtimeHash'),controllerHex41:hex41Of(raw.controller,'controller'),agentId:bytes32Of(raw.agentId,'agentId'),grantId:grantIdOf(raw.grantId)});
}

/**
 * @param {{ chain: { runtimeHash: (hex41: string) => Promise<string|null>, view: Function }, config: ReturnType<typeof normalizeAgentRegistryConfig> }} opts
 */
export function createAgentAuthorizationGate({chain,config}){
 if(!config)configFail('链上授权配置缺失');
 let codeVerified=false;
 async function guarded(fn){
  try{
   if(!codeVerified){const hash=await chain.runtimeHash(config.registryHex41);if(String(hash??'').toLowerCase()!==config.runtimeHash)agentFail('AUTHORIZATION','登记合约的链上代码与配置不符，拒绝签名');codeVerified=true;}
   const grant=await chain.view(config.registryHex41,iface,'getGrant',[config.grantId]);
   if(String(grant.controller).toLowerCase()!==evm(config.controllerHex41))agentFail('AUTHORIZATION','授权不是由配置的控制者登记，拒绝签名');
   return await fn(grant);
  }catch(e){if(e.code==='AUTHORIZATION')throw e;agentFail('AUTHORIZATION','无法读取链上授权，拒绝签名');}
 }
 async function status(params){const raw=await chain.view(config.registryHex41,iface,'authorizationStatus',[config.grantId,...params]);const name=AGENT_AUTHORIZATION_STATUS[Number(raw)];if(!name)agentFail('AUTHORIZATION','链上授权返回未知状态，拒绝签名');return name;}
 const refuse=name=>agentFail('AUTHORIZATION',`链上授权不允许：${STATUS_TEXT[name]}`);
 return {
  grantId:config.grantId,
  /** Before reading or decrypting the wallet: the grant must currently be usable by this agent for this owner. */
  async preflight(ownerHex41){return guarded(async grant=>{const recipient=/^0x0{40}$/.test(String(grant.recipient))?PROBE_RECIPIENT:grant.recipient;const name=await status([evm(ownerHex41),config.agentId,grant.token,recipient,1n]);if(name!=='OK')refuse(name);return {grantId:String(config.grantId),status:name};});},
  /** Before showing and again before signing one transfer. */
  async check({ownerHex41,tokenHex41,recipientHex41,amount}){if(typeof amount!=='bigint'||amount<=0n)agentFail('AUTHORIZATION','转账金额无效，拒绝签名');return guarded(async()=>{const name=await status([evm(ownerHex41),config.agentId,evm(tokenHex41),evm(recipientHex41),amount]);if(name!=='OK')refuse(name);return {grantId:String(config.grantId),status:name};});},
 };
}

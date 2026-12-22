// First-time password consent → DPAPI-wrap TronLink K → pin "must authorize on chain" in an ACL-protected policy.
// Later restores never unwrap until LocalAgentRegistry.preflight returns OK. Same Windows user can unwrap the blob;
// chain checks only bind a cooperative agent. Auto-unlock does not auto-sign.
import fs from 'node:fs';
import path from 'node:path';
import {createHash}from 'node:crypto';
import {agentFail}from './local-wallet-agent-core.mjs';
import {createWindowsDpapi}from './local-wallet-agent-dpapi.mjs';
import {normalizeAgentRegistryConfig}from './local-agent-registry.mjs';
import {writePrivateFileExclusive}from './local-wallet-setup-vault.mjs';
import {defaultAcl,addressBytes,base58FromHex41}from './local-wallet-keyfile.mjs';
import {deriveTronlinkMasterKey,decryptKeyringWithMasterKey,ownerKeyFromKeyring}from './local-wallet-tronlink-source.mjs';

export const AUTO_UNLOCK_POLICY_NAME='agent-auto-unlock.policy.json';
export const AUTO_UNLOCK_PACKAGE_NAME='agent-auto-unlock.dpapi.json';
const POLICY_KIND='syncnode-agent-auto-unlock-policy';
const PACKAGE_KIND='syncnode-agent-auto-unlock-package';
const NILE_CHAIN_ID=3448148188;

function scrub(file){
 if(!fs.existsSync(file))return;
 try{const size=fs.statSync(file).size,fd=fs.openSync(file,'r+');try{fs.writeSync(fd,Buffer.alloc(size,0),0,size,0);fs.fsyncSync(fd);}finally{fs.closeSync(fd);}}catch{/* still unlink */}
 try{fs.unlinkSync(file);}catch{/* next run */}
}

function readJsonStrict(file,acl){
 const st=fs.lstatSync(file);if(!st.isFile()||st.isSymbolicLink()||st.size>600000)agentFail('AUTO_UNLOCK_FILE','自动解锁文件类型不符合要求');
 if(acl.inspect(file).problems.length)agentFail('AUTO_UNLOCK_ACL','自动解锁文件访问权限不符合要求');
 let raw;try{raw=JSON.parse(fs.readFileSync(file,'utf8'));}catch{agentFail('AUTO_UNLOCK_FILE','自动解锁记录损坏');}
 return raw;
}

/** Persistable policy: owner + mandatory registry pin. Malformed → refuse, never fall back to password-only auto path. */
export function normalizeAutoUnlockPolicy(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))agentFail('AUTO_UNLOCK_POLICY','自动解锁策略无效');
 if(raw.kind!==POLICY_KIND||raw.version!==1||raw.enabled!==true||raw.mustAuthorizeOnChain!==true)agentFail('AUTO_UNLOCK_POLICY','自动解锁策略未启用或未固定链上授权');
 if(raw.network!=='nile'||Number(raw.chainId)!==NILE_CHAIN_ID)agentFail('AUTO_UNLOCK_POLICY','自动解锁策略的网络不是 Nile');
 const ownerHex41=addressBytes(raw.owner).toString('hex').toLowerCase();
 const registry=normalizeAgentRegistryConfig(raw.registry);
 if(!registry)agentFail('AUTO_UNLOCK_POLICY','自动解锁策略缺少链上授权配置');
 return Object.freeze({kind:POLICY_KIND,version:1,enabled:true,mustAuthorizeOnChain:true,network:'nile',chainId:NILE_CHAIN_ID,ownerHex41,owner:base58FromHex41(ownerHex41),registry,warning:'DPAPI CurrentUser：同一 Windows 用户下的其他程序也可能解开封装'});
}

export function normalizeAutoUnlockPackage(raw,{ownerHex41,sourceVersion}){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))agentFail('AUTO_UNLOCK_PACKAGE','自动解锁封装无效');
 if(raw.kind!==PACKAGE_KIND||raw.version!==1||raw.scope!=='CurrentUser'||raw.material!=='TRONLINK_MASTER_KEY_K')agentFail('AUTO_UNLOCK_PACKAGE','自动解锁封装格式不受支持');
 if(raw.ownerHex41!==ownerHex41||raw.sourceVersion!==sourceVersion)agentFail('AUTO_UNLOCK_PACKAGE','自动解锁封装与当前账户或密文版本不匹配');
 if(typeof raw.protectedB64!=='string'||!/^[A-Za-z0-9+/=]+$/.test(raw.protectedB64)||raw.protectedB64.length>16384)agentFail('AUTO_UNLOCK_PACKAGE','自动解锁封装密文无效');
 if(typeof raw.protectedSha256!=='string'||createHash('sha256').update(raw.protectedB64,'utf8').digest('hex')!==raw.protectedSha256)agentFail('AUTO_UNLOCK_PACKAGE','自动解锁封装摘要不匹配');
 return raw;
}

/**
 * @param {{ keyDir: string, loadBlob: (owner: string) => object, acl?: object, dpapi?: ReturnType<typeof createWindowsDpapi>, repoRoot?: string|null }} opts
 */
export function createAgentAutoUnlock({keyDir,loadBlob,acl=defaultAcl(),dpapi=createWindowsDpapi(),repoRoot=null}){
 const policyFile=path.join(keyDir,AUTO_UNLOCK_POLICY_NAME);
 const packageFile=path.join(keyDir,AUTO_UNLOCK_PACKAGE_NAME);
 function status(owner){
  const ownerHex41=addressBytes(owner).toString('hex').toLowerCase();
  if(!fs.existsSync(policyFile)&&!fs.existsSync(packageFile))return {configured:false,owner:base58FromHex41(ownerHex41)};
  try{
   const policy=normalizeAutoUnlockPolicy(readJsonStrict(policyFile,acl));
   if(policy.ownerHex41!==ownerHex41)agentFail('AUTO_UNLOCK_OWNER','自动解锁策略不属于此账户');
   const blob=loadBlob(policy.owner);
   normalizeAutoUnlockPackage(readJsonStrict(packageFile,acl),{ownerHex41,sourceVersion:blob.ciphertextSha256});
   return {configured:true,owner:policy.owner,mustAuthorizeOnChain:true,registry:{registry:policy.registry.registryHex41,runtimeHash:policy.registry.runtimeHash,controller:policy.registry.controllerHex41,agentId:policy.registry.agentId,grantId:String(policy.registry.grantId)},warning:policy.warning};
  }catch(e){
   if(e.code?.startsWith?.('AUTO_UNLOCK')||e.code==='AUTHORIZATION_CONFIG'||e.code==='ACL'||e.code==='FILE'||e.code==='OWNER')throw e;
   agentFail('AUTO_UNLOCK_FILE',e.message??'自动解锁状态不可用');
  }
 }
 function requirePolicy(owner){
  const ownerHex41=addressBytes(owner).toString('hex').toLowerCase();
  if(!fs.existsSync(policyFile))return null;
  const policy=normalizeAutoUnlockPolicy(readJsonStrict(policyFile,acl));
  if(policy.ownerHex41!==ownerHex41)agentFail('AUTO_UNLOCK_OWNER','自动解锁策略不属于此账户');
  return policy;
 }
 /** After a successful password unlock: wrap K and pin the registry. Does not leave K or the password on disk. */
 function enable({owner,password,registry,consent,replace=false}){
  if(consent!==true)agentFail('CONSENT','请明确同意在本机保存自动解锁封装');
  if(!Buffer.isBuffer(password)||!password.length)agentFail('PASSWORD','请输入原 TronLink 密码');
  const ownerHex41=addressBytes(owner).toString('hex').toLowerCase();
  const registryNorm=normalizeAgentRegistryConfig(registry);
  if(!registryNorm)agentFail('AUTHORIZATION_CONFIG','启用自动解锁必须提供链上授权配置');
  if(fs.existsSync(policyFile)||fs.existsSync(packageFile)){
   if(!replace)agentFail('AUTO_UNLOCK_EXISTS','本机已启用自动解锁；请先禁用或明确选择替换');
   scrub(packageFile);scrub(policyFile);
  }
  const blob=loadBlob(base58FromHex41(ownerHex41));
  let k=null,plain=null,keyHex=null;
  try{
   k=deriveTronlinkMasterKey(password);
   plain=decryptKeyringWithMasterKey(blob,k);
   keyHex=ownerKeyFromKeyring(plain,{ownerHex41});
   if(!keyHex)agentFail('KEY','无法加载此账户');
   const protectedB64=dpapi.protect(k);
   const policyText=JSON.stringify({kind:POLICY_KIND,version:1,enabled:true,mustAuthorizeOnChain:true,network:'nile',chainId:NILE_CHAIN_ID,owner:base58FromHex41(ownerHex41),ownerHex41,registry:{registry:registryNorm.registryHex41,runtimeHash:registryNorm.runtimeHash,controller:registryNorm.controllerHex41,agentId:registryNorm.agentId,grantId:String(registryNorm.grantId)},warning:'DPAPI CurrentUser：同一 Windows 用户下的其他程序也可能解开封装'},null,2)+'\n';
   const packageText=JSON.stringify({kind:PACKAGE_KIND,version:1,scope:'CurrentUser',material:'TRONLINK_MASTER_KEY_K',ownerHex41,sourceVersion:blob.ciphertextSha256,protectedB64,protectedSha256:createHash('sha256').update(protectedB64,'utf8').digest('hex')},null,2)+'\n';
   writePrivateFileExclusive({dir:keyDir,fileName:AUTO_UNLOCK_POLICY_NAME,text:policyText,acl,repoRoot});
   try{writePrivateFileExclusive({dir:keyDir,fileName:AUTO_UNLOCK_PACKAGE_NAME,text:packageText,acl,repoRoot});}
   catch(e){scrub(policyFile);throw e;}
   return status(ownerHex41);
  }finally{k?.fill(0);plain?.fill(0);if(typeof keyHex==='string')keyHex='';}
 }
 /** Chain OK → unwrap K → decrypt keyring → 32-byte private key (caller wipes). */
 async function restore({owner,authorization}){
  if(!authorization?.preflight)agentFail('AUTHORIZATION_CONFIG','自动解锁要求链上授权门禁');
  const policy=requirePolicy(owner);
  if(!policy)agentFail('AUTO_UNLOCK_POLICY','尚未启用自动解锁');
  await authorization.preflight(policy.ownerHex41);
  const blob=loadBlob(policy.owner);
  const pack=normalizeAutoUnlockPackage(readJsonStrict(packageFile,acl),{ownerHex41:policy.ownerHex41,sourceVersion:blob.ciphertextSha256});
  let k=null,plain=null;
  try{
   k=dpapi.unprotect(pack.protectedB64);
   if(!Buffer.isBuffer(k)||k.length!==64||!/^[0-9a-f]{64}$/.test(k.toString('ascii')))agentFail('DPAPI','解封后的主密钥格式不正确');
   plain=decryptKeyringWithMasterKey(blob,k);
   const privateKeyHex=ownerKeyFromKeyring(plain,{ownerHex41:policy.ownerHex41});
   return Buffer.from(privateKeyHex,'hex');
  }finally{k?.fill(0);plain?.fill(0);}
 }
 function disable({owner,confirm}){
  if(confirm!==true)agentFail('CONSENT','请明确确认禁用自动解锁');
  const ownerHex41=addressBytes(owner).toString('hex').toLowerCase();
  if(fs.existsSync(policyFile)){
   const policy=normalizeAutoUnlockPolicy(readJsonStrict(policyFile,acl));
   if(policy.ownerHex41!==ownerHex41)agentFail('AUTO_UNLOCK_OWNER','自动解锁策略不属于此账户');
  }else if(!fs.existsSync(packageFile))return {configured:false,owner:base58FromHex41(ownerHex41)};
  scrub(packageFile);scrub(policyFile);
  return {configured:false,owner:base58FromHex41(ownerHex41)};
 }
 return {policyFile,packageFile,status,requirePolicy,enable,restore,disable};
}

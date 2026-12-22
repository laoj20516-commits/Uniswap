import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {defaultAcl,pathSafetyProblems,writeKeyFileExclusive,deriveOwnerHex41,normalizePrivateKeyInput} from '../local-wallet-keyfile.mjs';
import {loadOwnerPrivateKeyHex} from '../local-wallet-signer.mjs';
import {hexAddress} from './policy.mjs';
import {ethers} from './tron-adapters.mjs';
import {getDefaultSignPort,isTronlinkCoreSignEnabled} from '../tronlink-core/sign-port.mjs';
const repoRoot=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../../..');
export function initializeIndependentSigner(dir,{acl=defaultAcl()}={}){
 if(typeof dir!=='string'||!path.isAbsolute(dir))throw Error('Choose an absolute private directory outside Git');
 const wallet=ethers.Wallet.createRandom();const address=deriveOwnerHex41(wallet.privateKey.slice(2));
 const keyFile=writeKeyFileExclusive({dir,fileName:'syncnode-v25-signer.key',privateKeyHex:wallet.privateKey.slice(2),expectedHex41:address,acl,repoRoot});
 return {address,keyFile,source:'OS_ACL_FILE',network:'nile',ownerApproval:'pending',onChainActivation:'pending'};
}
export function createFileSigner({address,keyFile,acl=defaultAcl(),signPort=null}){
 const expected=hexAddress(address);
 const port=signPort||(isTronlinkCoreSignEnabled()?getDefaultSignPort():null);
 const load=()=>{
  if(typeof keyFile!=='string'||!path.isAbsolute(keyFile))throw Error('Local independent signer key file not configured');
  if(pathSafetyProblems(keyFile,{repoRoot}).length)throw Error('Signer path must be outside Git and contain no reparse points');
  for(const f of [path.dirname(keyFile),keyFile])if(acl.inspect(f).problems.length)throw Error('Independent signer ACL is not private');
  const key=normalizePrivateKeyInput(loadOwnerPrivateKeyHex({keyFile}));
  if(deriveOwnerHex41(key)!==expected)throw Error('Configured independent signer address mismatch');
  return key;
 };
 load();
 return {address:expected,source:'OS_ACL_FILE',engine:port?'tronlink-core':'ethers',
  async signDigest(txID){
  if(typeof txID!=='string'||! /^[0-9a-f]{64}$/i.test(txID))throw Error('Invalid transaction digest');
  try{
   if(port)return port.signDigest(txID,load());
   return new ethers.SigningKey('0x'+load()).sign('0x'+txID).serialized.slice(2);
  }catch{throw Error('Local independent signer unavailable');}
 },
  async signTransaction(tx){
   if(!tx?.txID)throw Error('Invalid transaction');
   try{
    if(port)return port.signTransaction(tx,load());
    const signature=new ethers.SigningKey('0x'+load()).sign('0x'+tx.txID).serialized.slice(2);
    return {...structuredClone(tx),signature:[signature]};
   }catch{throw Error('Local independent signer unavailable');}
  },
 };
}
export function getOrCreateIndependentSigner(dir,{acl=defaultAcl()}={}){
 if(typeof dir!=='string'||!path.isAbsolute(dir))throw Error('Choose an absolute independent signer directory');
 const keyFile=path.join(dir,'syncnode-v25-signer.key');
 if(!fs.existsSync(keyFile)){
  try{initializeIndependentSigner(dir,{acl});}catch(error){if(error.code!=='KEY_FILE_EXISTS')throw error;}
 }
 if(pathSafetyProblems(keyFile,{repoRoot}).length)throw Error('Independent signer path is not private');
 for(const f of [dir,keyFile])if(acl.inspect(f).problems.length)throw Error('Independent signer ACL invalid');
 const address=deriveOwnerHex41(normalizePrivateKeyInput(loadOwnerPrivateKeyHex({keyFile})));
 return createFileSigner({address,keyFile,acl});
}

import {createAgentExecution}from './local-wallet-agent-execution.mjs';
import fs from 'node:fs';import path from 'node:path';import os from 'node:os';
import {defaultAcl,defaultKeyDir,addressBytes}from './local-wallet-keyfile.mjs';
import {resolveInstancePaths}from './local-wallet-instance.mjs';
import {parseTronlinkSnapshotText,commitTronlinkImport,commitTronlinkReplace}from './local-wallet-tronlink-import.mjs';
import {TRONLINK_EXTENSION_ID,tronlinkStorageDir,defaultChromeUserDataDir,loadTronlinkKeyringSnapshot,countChromeProcesses,unlockOwnerKey,decryptKeyringWithMasterKey,ownerKeyFromKeyring}from './local-wallet-tronlink-source.mjs';
import {agentFail}from './local-wallet-agent-core.mjs';
import {createAgentAutoUnlock,AUTO_UNLOCK_POLICY_NAME}from './local-wallet-agent-auto-unlock.mjs';
export function createAgentStorage({root,env=process.env,acl=defaultAcl(),countChrome=()=>countChromeProcesses(),dpapi}={}){
 const userData=defaultChromeUserDataDir(env);
 const instance=owner=>'agent-'+addressBytes(owner).toString('hex').slice(2,20);
 const locations=owner=>resolveInstancePaths({root,env,instance:instance(owner)});
 function verifyFile(file){const s=fs.lstatSync(file);if(!s.isFile()||s.isSymbolicLink()||s.size>600000)agentFail('FILE','钱包文件类型不符合要求');if(acl.inspect(file).problems.length)agentFail('ACL','钱包文件访问权限不符合要求');}
 function load(owner){const p=locations(owner),file=path.join(p.keyDir,'local-wallet-tronlink-keyring.json');verifyFile(file);const blob=parseTronlinkSnapshotText(fs.readFileSync(file,'utf8'));if(blob.owner.hex41!==addressBytes(owner).toString('hex'))agentFail('OWNER','钱包绑定地址不一致');return blob;}
 function autoUnlock(owner){const p=locations(owner);return createAgentAutoUnlock({keyDir:p.keyDir,loadBlob:()=>load(owner),acl,dpapi,repoRoot:p.repoRoot});}
 return {
  profiles(owner=null){if(!fs.existsSync(userData))return [];return fs.readdirSync(userData).filter(p=>/^(Default|Profile [1-9][0-9]{0,3})$/.test(p)).flatMap(profile=>{try{tronlinkStorageDir({userDataDir:userData,profile});let matched=false;
 if(owner){const bytes=addressBytes(owner).toString('hex').slice(2),needles=[Buffer.from(owner),Buffer.from(bytes)];let total=0;
  const dir=tronlinkStorageDir({userDataDir:userData,profile});
  for(const name of fs.readdirSync(dir).filter(n=>/\.(ldb|log)$/.test(n)).slice(0,256)){
   try{const file=path.join(dir,name),st=fs.lstatSync(file);if(!st.isFile()||st.isSymbolicLink()||st.size>32*1024*1024||total+st.size>64*1024*1024)continue;
   total+=st.size;const content=fs.readFileSync(file);if(needles.some(n=>content.includes(n))){matched=true;break;}}catch{continue;}
  }
 }
 return [{profile,label:profile+(matched?'（发现目标地址记录）':''),matched}];}catch{return [];}});},
  countChrome,
  read(profile){return loadTronlinkKeyringSnapshot({userDataDir:userData,profile,acl,countChrome});},
  save(blob,owner,profile,replace=false){const p=locations(owner);return (replace?commitTronlinkReplace:commitTronlinkImport)({blob,ownerHex41:addressBytes(owner).toString('hex'),profile,envFile:p.ownerEnvFile,keyDir:p.keyDir,acl,repoRoot:p.repoRoot});},
  load,locations,autoUnlock,
  execution(owner){const p=locations(owner);return createAgentExecution({keyDir:p.keyDir,acl,repoRoot:p.repoRoot});},
  wallets(){const dir=path.join(path.dirname(defaultKeyDir(env)),'instances');if(!fs.existsSync(dir))return [];return fs.readdirSync(dir).filter(n=>/^agent-[0-9a-f]{18}$/.test(n)).flatMap(n=>{try{const file=path.join(dir,n,'keys','local-wallet-tronlink-keyring.json');verifyFile(file);const b=parseTronlinkSnapshotText(fs.readFileSync(file,'utf8'));const auto=fs.existsSync(path.join(dir,n,'keys',AUTO_UNLOCK_POLICY_NAME));return [{owner:b.owner.base58,profile:b.source.profile,autoUnlock:auto}];}catch{return [];}});},
  unlockKey(blob,password,hex){const result=unlockOwnerKey(blob,password,{ownerHex41:hex});return Buffer.from(result.privateKeyHex,'hex');},
  unlockKeyWithMasterKey(blob,k,hex){const plain=decryptKeyringWithMasterKey(blob,k);try{return Buffer.from(ownerKeyFromKeyring(plain,{ownerHex41:hex}),'hex');}finally{plain.fill(0);}},
 };
}

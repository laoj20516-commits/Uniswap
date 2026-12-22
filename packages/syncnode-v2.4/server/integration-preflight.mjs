import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const required=[
 'server/v24-approval-client.mjs','server/device-approval-routes.mjs','server/v25-workflow.mjs',
 '../sync-node-tron/scripts/unified-workflow/index.mjs',
 '../sync-node-tron/scripts/unified-workflow/engine.mjs',
 '../sync-node-tron/scripts/unified-workflow/owner-key-vault.mjs',
 '../sync-node-tron/scripts/unified-workflow/owner-migration.mjs',
 '../sync-node-tron/scripts/unified-workflow/device-approval.mjs',
];
const exactHttps=value=>{try{const u=new URL(value);return u.protocol==='https:'&&u.origin===value;}catch{return false;}};
// Structural inspection only. Never open vaults, credentials, relay state, TLS keys or signers.
export function integrationPreflight({config,baseDir=root,isFile=file=>{try{return fs.statSync(file).isFile();}catch{return false;}}}={}){
 const blockers=[];
 for(const file of required)if(!isFile(path.resolve(baseDir,file)))blockers.push('SOURCE_MISSING:'+file);
 if(!config||typeof config!=='object'||Array.isArray(config))blockers.push('PUBLIC_CONFIG_REQUIRED');
 else{
  if(config.r52!==true)blockers.push('DUAL_CHANNEL_REQUIRED');
  if(!exactHttps(config.origin))blockers.push('WORKFLOW_HTTPS_ORIGIN_REQUIRED');
  for(const key of ['dataDir','v24StateFile'])if(typeof config[key]!=='string'||!path.isAbsolute(config[key]))blockers.push('ABSOLUTE_PATH_REQUIRED:'+key);
  if(Boolean(config.signerDir)===Boolean(config.signerAddress&&config.signerKeyFile))blockers.push('EXACTLY_ONE_SIGNER_REQUIRED');
  const r=config.v24ApprovalRelay;
  if(!r||!exactHttps(r.origin)||typeof r.adminTokenFile!=='string'||!path.isAbsolute(r.adminTokenFile))blockers.push('HTTPS_RELAY_CONFIG_REQUIRED');
  const bindings=config.v24DeviceOwners;
  if(!bindings||typeof bindings!=='object'||Array.isArray(bindings)||!Object.values(bindings).length||Object.values(bindings).some(v=>!Array.isArray(v)||!v.length||v.some(a=>typeof a!=='string'||!a.length)))blockers.push('DEVICE_OWNER_BINDINGS_REQUIRED');
  if(config.ownerVault&&config.ownerKeyVault)blockers.push('CONFLICTING_VAULT_MODES');
  if(!config.ownerKeyVault)blockers.push('LOCAL_OWNER_KEY_VAULT_CONFIG_REQUIRED');
  else for(const key of ['dir','serverKeyFile'])if(typeof config.ownerKeyVault[key]!=='string'||!path.isAbsolute(config.ownerKeyVault[key]))blockers.push('LOCAL_VAULT_PATH_REQUIRED:'+key);
 }
 return {scope:'STRUCTURAL_ONLY',structuralChecksPassed:blockers.length===0,ownerKeyVaultReady:false,productionReady:false,chainVerified:false,broadcastExecuted:false,blockers,runtimeChecksRequired:['DEPENDENCY_IMPORTS','PRIVATE_PATH_AND_ACL','TLS_AND_RELAY','DEVICE_OWNER_BINDING','PASSKEY_PRF_AND_CONSENT','VAULT_IMPORT_AND_SIGNATURE','NILE_AUTHORITY_AND_RECEIPTS']};
}

import path from 'node:path';
import fs from 'node:fs';
import {createHmac} from 'node:crypto';
import {hexAddress} from '../../sync-node-tron/scripts/unified-workflow/policy.mjs';
import {createOwnerKeyVault} from '../../sync-node-tron/scripts/unified-workflow/owner-key-vault.mjs';
import {authorizedBackupSource} from '../../sync-node-tron/scripts/unified-workflow/owner-backup-source.mjs';
import {ensurePrivateDir,defaultAcl} from '../../sync-node-tron/scripts/local-wallet-keyfile.mjs';

/** Owner-keyed instances: independent files, migration services and unlock sessions. */
export function createAccountKeyVaults({root,serverKey,origin,rpId,legacy=null,acl=defaultAcl(),repoRoot,
 counterStore=null,now=Date.now,createMigration=null,createDeposit=null}) {
 if(!path.isAbsolute(root))throw Error('ACCOUNT_VAULT_ROOT_ABSOLUTE_REQUIRED');
 if(!(serverKey instanceof Uint8Array)||serverKey.length!==32)throw Error('ACCOUNT_VAULT_SERVER_KEY_REQUIRED');
 const accounts=new Map();
 const rejectLink=file=>{if(fs.existsSync(file)&&fs.lstatSync(file).isSymbolicLink())throw Error('ACCOUNT_VAULT_LINK_REJECTED');};
 function get(owner){
  const normalized=hexAddress(owner);
  // The legacy vault can be initialized after an Owner was first seen; resolve it before the cache so the
  // choice matches what a restart would make.
  if(legacy?.vault.status().configured&&hexAddress(legacy.vault.status().owner)===normalized){
   const cached=accounts.get(normalized);
   if(cached?.legacy)return cached;
   const bundle={...legacy,owner:normalized,legacy:true};accounts.set(normalized,bundle);return bundle;
  }
  if(accounts.get(normalized)?.legacy===false)return accounts.get(normalized);
  rejectLink(root);ensurePrivateDir(root,{acl,repoRoot});
  const dir=path.join(root,normalized);
  rejectLink(dir);ensurePrivateDir(dir,{acl,repoRoot});
  const backupDir=path.join(dir,'handoff');rejectLink(backupDir);ensurePrivateDir(backupDir,{acl,repoRoot});
  const backupSource=authorizedBackupSource({file:path.join(backupDir,'authorized-backup.json'),passwordFile:path.join(backupDir,'authorized-backup.password')});
  const derivedKey=createHmac('sha256',serverKey).update('SyncNode.AccountKeyVault.v1\n'+normalized).digest();
  const vault=createOwnerKeyVault({dir,serverKey:derivedKey,origin,rpId,acl,repoRoot,counterStore,now,keySource:backupSource,explicitMigration:true});
  if(vault.status().configured&&hexAddress(vault.status().owner)!==normalized)throw Error('ACCOUNT_VAULT_OWNER_MISMATCH');
  const migration=createMigration?.({owner:normalized,vault,backupSource})??null;
  const deposit=createDeposit?.({owner:normalized,vault,backupSource})??null;
  const bundle={owner:normalized,vault,migration,deposit,dir,backupSource,legacy:false};accounts.set(normalized,bundle);return bundle;
 }
 /** Already-opened bundle only: never creates directories for an Owner this process has not served. */
 function peek(owner){
  const normalized=hexAddress(owner);
  if(legacy?.vault.status().configured&&hexAddress(legacy.vault.status().owner)===normalized)return accounts.get(normalized)??{...legacy,owner:normalized,legacy:true};
  return accounts.get(normalized)??null;
 }
 return {get,peek};
}

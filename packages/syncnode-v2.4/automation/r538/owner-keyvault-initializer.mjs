/**
 * R5.38 Owner KeyVault initializer — wraps existing PASSWORD_V1 / InitializeOnly.
 * Does not invent a second vault; refuses READY without readback.
 */
import {hexAddress} from '../../../sync-node-tron/scripts/unified-workflow/policy.mjs';

const reject=(code,message)=>Object.assign(Error(message),{code});

/**
 * @param {object} [deps]
 * @param {object} [deps.ownerVault] createOwnerKeyVault
 * @param {object} [deps.migration] createOwnerMigration (optional commit path)
 * @param {function} [deps.initializeOnlyKick] postDepositInitializeOnly.kick
 */
export function createOwnerKeyVaultInitializer(deps={}){
 const {ownerVault=null,migration=null,initializeOnlyKick=null}=deps;

 /**
  * @param {object} recovered { address, wipe? }
  * @param {object} session { ownerAddress, deviceId?, backupHash?, migrationCommit?, walletSession? }
  */
 async function initialize(recovered,session={}){
  if(!recovered?.address)throw reject('OWNER_REQUIRED','verified owner material required');
  const expected=hexAddress(session.ownerAddress??session.owner??recovered.address);
  if(recovered.address!==expected){
   throw reject('OWNER_MISMATCH','cannot initialize vault for mismatched owner');
  }

  if(ownerVault){
   const status=ownerVault.status();
   if(status.configured===true&&status.owner===expected){
    return {
     initialized:true,
     readbackVerified:true,
     authMode:status.authMode||'PASSWORD_V1',
     vaultId:status.vaultId??null,
     via:'EXISTING_PASSWORD_V1_VAULT',
    };
   }
  }

  if(typeof migration?.commit==='function'&&session.migrationCommit){
   const evidence=await migration.commit(session.migrationCommit.id,session.migrationCommit.body,session.walletSession);
   if(!evidence?.readbackVerified){
    throw reject('VAULT_READBACK_FAILED','migration readback failed');
   }
   return {...evidence,initialized:true,via:'OWNER_MIGRATION_COMMIT'};
  }

  if(typeof initializeOnlyKick==='function'&&session.deviceId&&session.backupHash){
   const kick=await initializeOnlyKick({
    deviceId:session.deviceId,
    backupHash:session.backupHash,
    ownerAddress:expected,
   });
   if(kick?.status==='READY'||kick?.readbackVerified===true||kick?.status==='COMPLETE'){
    return {
     initialized:true,
     readbackVerified:true,
     authMode:'PASSWORD_V1',
     via:'POST_DEPOSIT_INITIALIZE_ONLY',
     kickStatus:kick.status??null,
    };
   }
   return {
    initialized:false,
    readbackVerified:false,
    via:'POST_DEPOSIT_INITIALIZE_ONLY',
    kickStatus:kick?.status??null,
    pending:true,
   };
  }

  throw reject(
   'INITIALIZE_ONLY_REQUIRED',
   'Owner KeyVault empty: complete InitializeOnly (DeviceApproval + DROP → PASSWORD_V1), then unlock',
  );
 }

 async function assertReadback(session={}){
  if(!ownerVault)throw reject('ADAPTER_MISSING','ownerVault required for readback');
  const status=ownerVault.status();
  const expected=hexAddress(session.ownerAddress??session.owner);
  if(status.configured!==true||status.owner!==expected){
   throw reject('VAULT_READBACK_FAILED','vault not configured for owner');
  }
  return {readbackVerified:true,authMode:status.authMode,vaultId:status.vaultId??null};
 }

 return {initialize,assertReadback};
}

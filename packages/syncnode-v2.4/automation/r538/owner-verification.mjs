/**
 * R5.38 Owner verification — shared exit for both import adapters.
 * Success only when deriveAddress(P) == Wallet A.
 */
import {hexAddress} from '../../../sync-node-tron/scripts/unified-workflow/policy.mjs';
import {IMPORT_MODE} from './migration-state-machine.mjs';
import {verifyPrivateKeyOwner} from './private-key-adapter.mjs';
import {verifyV3Owner} from './v3-keystore-adapter.mjs';

const reject=(code,message)=>Object.assign(Error(message),{code});

/**
 * @param {object} recovered adapter ingest result
 * @param {string} ownerAddress locked plan wallet A
 */
export function verifyOwnerIdentity(recovered,ownerAddress){
 if(!ownerAddress)throw reject('OWNER_REQUIRED','plan ownerAddress required');
 let expected;
 try{
  expected=hexAddress(ownerAddress);
 }catch{
  // base58 may already be stored; adapters accept both via hexAddress in verify*
  expected=ownerAddress;
 }

 if(recovered?.importMode===IMPORT_MODE.PRIVATE_KEY){
  return verifyPrivateKeyOwner(recovered,expected);
 }
 if(recovered?.importMode===IMPORT_MODE.V3_KEYSTORE){
  return verifyV3Owner(recovered,expected);
 }
 throw reject('IMPORT_MODE','recovered.importMode required');
}

export function createOwnerVerification(){
 return {verify:verifyOwnerIdentity};
}

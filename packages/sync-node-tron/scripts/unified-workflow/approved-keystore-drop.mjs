import {createHash} from 'node:crypto';
import {inspect} from './migration-v3.mjs';
import {writePrivateFileExclusive} from '../local-wallet-setup-vault.mjs';

// The encrypted V3 file only. The password and the recovered private key never reach this function.
export function persistApprovedKeystore({dir,keystore,backupHash,acl,repoRoot=null}){
 if(typeof keystore!=='string'||createHash('sha256').update(keystore).digest('hex')!==backupHash)throw Error('Approved keystore does not match the migration backup hash');
 inspect(keystore);
 return writePrivateFileExclusive({dir,fileName:backupHash+'.json',text:keystore,acl,repoRoot});
}

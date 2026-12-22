import {createAwsKmsProtection} from './aws-kms-protection.mjs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {defaultAcl,pathSafetyProblems} from '../../sync-node-tron/scripts/local-wallet-keyfile.mjs';

// Operator-installed adapter, never a request-supplied import or credential.
export async function loadOwnerProtection(file,{repoRoot,acl=defaultAcl()}={}){
 if(file&&typeof file==='object')return createAwsKmsProtection(file);
 if(typeof file!=='string'||!path.isAbsolute(file)||pathSafetyProblems(file,{repoRoot}).length||acl.inspect(file).problems.length)throw Error('Protection adapter must be private and outside repository');
 const module=await import(pathToFileURL(file).href);
 const protection=await module.createOwnerProtection();
 if(!['KMS','HSM'].includes(protection?.kind)||typeof protection.protect!=='function'||typeof protection.unprotect!=='function')throw Error('Invalid KMS/HSM protection adapter');
 return protection;
}


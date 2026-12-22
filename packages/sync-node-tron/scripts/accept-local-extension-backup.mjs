#!/usr/bin/env node
/**
 * Entry A — accept an official TronLink Chrome-extension V3 Keystore export into OWNER_A_DROP.
 * Usage (absolute paths only; never LevelDB):
 *   node scripts/accept-local-extension-backup.mjs \
 *     --keystore C:/path/exported-v3.json \
 *     --password-file C:/path/password.txt \
 *     --backup-file %LOCALAPPDATA%/SyncNodeV25/OWNER_A_DROP/authorized-backup.json \
 *     --password-out %LOCALAPPDATA%/SyncNodeV25/OWNER_A_DROP/authorized-backup.password \
 *     --owner TCbZ6avoQM3isTbw1AbyU5598aze5aibwd
 */
import fs from 'node:fs';
import path from 'node:path';
import {acceptLocalExtensionBackupFile} from './unified-workflow/owner-backup-local-extension.mjs';
import {defaultAcl} from './local-wallet-keyfile.mjs';

function arg(name){
 const i=process.argv.indexOf(name);
 if(i<0||!process.argv[i+1])throw Error('Missing '+name);
 return process.argv[i+1];
}

const keystorePath=path.resolve(arg('--keystore'));
const passwordFile=path.resolve(arg('--password-file'));
const backupFile=path.resolve(arg('--backup-file'));
const passwordOut=path.resolve(arg('--password-out'));
const owner=arg('--owner');
const password=fs.readFileSync(passwordFile,'utf8').replace(/^\uFEFF/,'').replace(/\r?\n$/, '');
if(!password)throw Error('Password file empty');
const out=acceptLocalExtensionBackupFile({
 keystorePath,password,backupFile,passwordFile:passwordOut,expectedOwner:owner,acl:defaultAcl(),repoRoot:null,
});
console.log(JSON.stringify({ok:true,intakeSource:out.intakeSource,backupHash:out.backupHash,fileName:out.fileName,bytes:out.bytes,addressDeclared:out.addressDeclared,kdf:out.kdf,kdfWork:out.kdfWork},null,2));

#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {parseVaultEnvelope} from '../local-wallet-vault-format.mjs';
import {defaultAcl,ensurePrivateDir,pathSafetyProblems} from '../local-wallet-keyfile.mjs';
import {createOwnerVaultService} from './owner-vault-service.mjs';
import {hexAddress} from './policy.mjs';

const require=createRequire(import.meta.url);
const {decodeCredentialPublicKey,cose}=require('@simplewebauthn/server/helpers');
const REPO_ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../../..');
const reject=(code,message)=>Object.assign(Error(message),{code});

export function assertEs256CosePublicKey(publicKey){
 let ok=false;
 try{
  const key=decodeCredentialPublicKey(publicKey);
  ok=key instanceof Map&&cose.isCOSEPublicKeyEC2(key)&&key.get(cose.COSEKEYS.alg)===cose.COSEALG.ES256&&key.get(cose.COSEKEYS.crv)===cose.COSECRV.P256;
 }catch{ok=false;}
 if(!ok)throw reject('CREDENTIAL_KEY_UNSUPPORTED','Credential public key is not a COSE EC2 P-256 / ES256 key');
}
function transportsOf(text){
 if(text==null)return [];
 let list=null;
 try{list=JSON.parse(text);}catch{list=null;}
 if(!Array.isArray(list)||list.some(t=>typeof t!=='string'))throw reject('CREDENTIAL_ROW_INVALID','Credential transports are not a JSON string array');
 return list;
}

// Builds the V2.5 `ownerVault` credential record for the passkey the vault file is bound to. The vault ID and Owner come from
// the operator, never from the envelope; the database is opened read-only, and the result is checked with the same
// constructor V2.5 runs at startup, so a record that would not start the service is never produced.
export function exportVaultCredential({vaultFile,vaultId,owner,dbFile,origin}){
 if(typeof vaultId!=='string'||!vaultId)throw reject('BAD_INPUT','Vault ID required');
 const ownerHex41=hexAddress(owner);
 const envelope=parseVaultEnvelope(fs.readFileSync(vaultFile,'utf8').replace(/^\uFEFF/,''));
 if(envelope.vaultId!==vaultId)throw reject('VAULT_ID_MISMATCH','Vault file does not carry the given vault ID');
 if(envelope.owner?.hex41!==ownerHex41)throw reject('VAULT_OWNER_MISMATCH','Vault file does not record the given Owner');
 const {credentialId,rpId}=envelope.binding;
 if(!fs.existsSync(dbFile))throw reject('DB_MISSING','Local-wallet database not found');
 const db=new DatabaseSync(dbFile,{readOnly:true});
 let row;
 try{
  row=db.prepare(`SELECT c.credential_id, c.public_key, c.counter, c.transports, c.revoked_at, u.owner_hex41, u.disabled
   FROM lw_credentials c JOIN lw_users u ON u.user_id = c.user_id WHERE c.credential_id = ?`).get(credentialId);
 }catch{throw reject('DB_SCHEMA_MISSING','Database has no local-wallet credential tables');}
 finally{db.close();}
 if(!row)throw reject('CREDENTIAL_NOT_FOUND','The vault\'s passkey credential is not registered in this database');
 if(row.revoked_at!=null)throw reject('CREDENTIAL_REVOKED','The vault\'s passkey credential is revoked');
 if(Number(row.disabled)!==0)throw reject('USER_DISABLED','The credential\'s user is disabled');
 if(row.owner_hex41!==ownerHex41)throw reject('CREDENTIAL_OWNER_MISMATCH','The credential belongs to a different Owner');
 const publicKey=row.public_key instanceof Uint8Array?new Uint8Array(row.public_key):null;
 if(!publicKey?.length)throw reject('CREDENTIAL_ROW_INVALID','Credential public key is empty');
 assertEs256CosePublicKey(publicKey);
 const counter=Number(row.counter);
 if(!Number.isSafeInteger(counter)||counter<0)throw reject('CREDENTIAL_ROW_INVALID','Credential counter is not a non-negative integer');
 const credential={credentialId,rpId,publicKey:Buffer.from(publicKey).toString('base64url'),counter,transports:transportsOf(row.transports)};
 createOwnerVaultService({envelope,trusted:{vaultId,rpId,credentialId},credential:{publicKey,counter,transports:credential.transports},owner:ownerHex41,origin});
 return credential;
}

export function writeCredentialFile(file,credential,{acl=defaultAcl(),repoRoot=REPO_ROOT}={}){
 if(!path.isAbsolute(file))throw reject('BAD_INPUT','Output path must be absolute');
 ensurePrivateDir(path.dirname(file),{acl,repoRoot});
 const problems=pathSafetyProblems(file,{repoRoot});
 if(problems.length)throw reject(problems[0].code,problems.map(p=>p.message).join('；'));
 fs.writeFileSync(file,JSON.stringify(credential,null,2)+'\n',{flag:'wx'});
 acl.restrict(file);
 return path.resolve(file);
}

function argsOf(argv){
 const out={};
 for(let i=0;i<argv.length;i+=2){
  const key=argv[i]?.replace(/^--/,''),value=argv[i+1];
  if(!['vault','vault-id','owner','db','origin','out'].includes(key)||typeof value!=='string')throw reject('BAD_INPUT','Usage: --vault <file> --vault-id <id> --owner <A> --db <sqlite> --origin <https origin> --out <credential.json>');
  out[key]=value;
 }
 for(const key of ['vault','vault-id','owner','db','origin','out'])if(!out[key])throw reject('BAD_INPUT','Missing --'+key);
 for(const key of ['vault','db','out'])if(!path.isAbsolute(out[key]))throw reject('BAD_INPUT','--'+key+' must be an absolute path');
 return out;
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  const a=argsOf(process.argv.slice(2));
  const credential=exportVaultCredential({vaultFile:a.vault,vaultId:a['vault-id'],owner:a.owner,dbFile:a.db,origin:a.origin});
  const credentialFile=writeCredentialFile(a.out,credential);
  console.log(JSON.stringify({credentialFile,credentialId:credential.credentialId,rpId:credential.rpId,counter:credential.counter,transports:credential.transports,
   ownerVault:{vaultFile:path.resolve(a.vault),vaultId:a['vault-id'],owner:a.owner,credentialFile}},null,2));
 }catch(e){
  console.error(`${e.code??'EXPORT_FAILED'}: ${e.message}`);
  process.exitCode=1;
 }
}

// Windows DPAPI (CurrentUser) for OWNER_A_DROP password files. Plaintext never appears on the command line.
import {execFileSync} from 'node:child_process';
import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PS_PROTECT=`Add-Type -AssemblyName System.Security;$p=[Convert]::FromBase64String($env:SYNCNODE_DPAPI_PLAIN_B64);$c=[System.Security.Cryptography.ProtectedData]::Protect($p,$null,[System.Security.Cryptography.DataProtectionScope]::CurrentUser);[Convert]::ToBase64String($c)`;
const PS_UNPROTECT=`Add-Type -AssemblyName System.Security;$c=[Convert]::FromBase64String($env:SYNCNODE_DPAPI_CIPHER_B64);$p=[System.Security.Cryptography.ProtectedData]::Unprotect($c,$null,[System.Security.Cryptography.DataProtectionScope]::CurrentUser);[Convert]::ToBase64String($p)`;

export const DPAPI_PASSWORD_PREFIX='SYNCNODE_DPAPI_V1:';

function run(command,envExtra){
 let out;
 try{
  out=execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-Command',command],{env:{...process.env,...envExtra},encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','pipe'],timeout:30000});
 }catch(e){
  throw Object.assign(Error(`DPAPI failed: ${String(e?.stderr??e?.message??e).split(/\r?\n/)[0].slice(0,200)}`),{code:'DPAPI'});
 }
 const text=String(out).trim();
 if(!/^[A-Za-z0-9+/=]+$/.test(text)||text.length<16)throw Object.assign(Error('DPAPI returned invalid payload'),{code:'DPAPI'});
 return text;
}

function linuxSealKey(){
 const file=path.join(os.homedir(),'.syncnode-linux-seal.key');
 if(!fs.existsSync(file))fs.writeFileSync(file,randomBytes(32),{mode:0o600});
 const key=fs.readFileSync(file);
 if(key.length!==32)throw Object.assign(Error('Linux seal key invalid'),{code:'DPAPI'});
 return key;
}

/** Linux tests and local runs cannot call Windows DPAPI. Seal with a user-only AES-GCM key file. */
function createLinuxFileDpapi(){
 return {
  kind:'linux-aes-gcm-user-key',
  protect(plain){
   if(!Buffer.isBuffer(plain)||!plain.length||plain.length>4096)throw Object.assign(Error('DPAPI plaintext invalid'),{code:'DPAPI'});
   const iv=randomBytes(12);
   const cipher=createCipheriv('aes-256-gcm',linuxSealKey(),iv);
   const encrypted=Buffer.concat([cipher.update(plain),cipher.final()]);
   return Buffer.concat([iv,cipher.getAuthTag(),encrypted]).toString('base64');
  },
  unprotect(cipherB64){
   if(typeof cipherB64!=='string'||!/^[A-Za-z0-9+/=]+$/.test(cipherB64)||cipherB64.length>16384)throw Object.assign(Error('DPAPI ciphertext invalid'),{code:'DPAPI'});
   const raw=Buffer.from(cipherB64,'base64');
   if(raw.length<29)throw Object.assign(Error('DPAPI ciphertext invalid'),{code:'DPAPI'});
   const decipher=createDecipheriv('aes-256-gcm',linuxSealKey(),raw.subarray(0,12));
   decipher.setAuthTag(raw.subarray(12,28));
   return Buffer.concat([decipher.update(raw.subarray(28)),decipher.final()]);
  },
 };
}

/** Default Windows implementation; tests inject `{protect,unprotect}`. */
export function createWindowsDpapi({platform=process.platform,protect=null,unprotect=null}={}){
 if(protect&&unprotect)return {kind:'injected',protect,unprotect};
 if(platform!=='win32')return createLinuxFileDpapi();
 return {
  kind:'windows-dpapi-current-user',
  protect(plain){
   if(!Buffer.isBuffer(plain)||!plain.length||plain.length>4096)throw Object.assign(Error('DPAPI plaintext invalid'),{code:'DPAPI'});
   return run(PS_PROTECT,{SYNCNODE_DPAPI_PLAIN_B64:plain.toString('base64')});
  },
  unprotect(cipherB64){
   if(typeof cipherB64!=='string'||!/^[A-Za-z0-9+/=]+$/.test(cipherB64)||cipherB64.length>16384)throw Object.assign(Error('DPAPI ciphertext invalid'),{code:'DPAPI'});
   return Buffer.from(run(PS_UNPROTECT,{SYNCNODE_DPAPI_CIPHER_B64:cipherB64}),'base64');
  },
 };
}

export function sealPasswordForDisk(password,dpapi){
 if(typeof password!=='string'||!password||Buffer.byteLength(password,'utf8')>1024)throw Object.assign(Error('password invalid'),{code:'DPAPI'});
 const cipher=dpapi.protect(Buffer.from(password,'utf8'));
 return DPAPI_PASSWORD_PREFIX+cipher;
}

export function isDpapiPasswordFile(text){
 return typeof text==='string'&&text.startsWith(DPAPI_PASSWORD_PREFIX);
}

export function unsealPasswordFromDisk(text,dpapi){
 if(!isDpapiPasswordFile(text))return text;
 const cipher=text.slice(DPAPI_PASSWORD_PREFIX.length).replace(/(?:\r?\n)+$/,'');
 const plain=dpapi.unprotect(cipher);
 try{
  const password=plain.toString('utf8');
  if(!password||Buffer.byteLength(password,'utf8')>1024)throw Object.assign(Error('DPAPI password invalid'),{code:'DPAPI'});
  return password;
 }finally{plain.fill(0);}
}

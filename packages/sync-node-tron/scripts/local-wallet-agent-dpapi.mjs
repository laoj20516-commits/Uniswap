// Windows DPAPI (CurrentUser) for the TronLink master key K. Same-user processes can unwrap; that is the accepted
// trade-off for unattended auto-unlock. Plaintext never appears on the command line: it goes through an env var into
// a short-lived PowerShell child, the same pattern as createWindowsAcl.
import {execFileSync}from 'node:child_process';
import {agentFail}from './local-wallet-agent-core.mjs';

const PS_PROTECT=`Add-Type -AssemblyName System.Security;$p=[Convert]::FromBase64String($env:SYNCNODE_DPAPI_PLAIN_B64);$c=[System.Security.Cryptography.ProtectedData]::Protect($p,$null,[System.Security.Cryptography.DataProtectionScope]::CurrentUser);[Convert]::ToBase64String($c)`;
const PS_UNPROTECT=`Add-Type -AssemblyName System.Security;$c=[Convert]::FromBase64String($env:SYNCNODE_DPAPI_CIPHER_B64);$p=[System.Security.Cryptography.ProtectedData]::Unprotect($c,$null,[System.Security.Cryptography.DataProtectionScope]::CurrentUser);[Convert]::ToBase64String($p)`;

function run(command,envExtra){
 let out;
 try{
  out=execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-Command',command],{env:{...process.env,...envExtra},encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','pipe'],timeout:30000});
 }catch(e){
  agentFail('DPAPI',`本机保护封装失败：${String(e?.stderr??e?.message??e).split(/\r?\n/)[0].slice(0,200)}`);
 }
 const text=String(out).trim();
 if(!/^[A-Za-z0-9+/=]+$/.test(text)||text.length<16)agentFail('DPAPI','本机保护封装返回无效');
 return text;
}

/** Default Windows implementation; tests inject `{protect,unprotect}`. */
export function createWindowsDpapi({platform=process.platform,protect=null,unprotect=null}={}){
 if(protect&&unprotect)return {kind:'injected',protect,unprotect};
 if(platform!=='win32')agentFail('DPAPI_PLATFORM','自动解锁封装仅支持 Windows DPAPI');
 return {
  kind:'windows-dpapi-current-user',
  protect(plain){
   if(!Buffer.isBuffer(plain)||!plain.length||plain.length>4096)agentFail('DPAPI','待封装材料无效');
   return run(PS_PROTECT,{SYNCNODE_DPAPI_PLAIN_B64:plain.toString('base64')});
  },
  unprotect(cipherB64){
   if(typeof cipherB64!=='string'||!/^[A-Za-z0-9+/=]+$/.test(cipherB64)||cipherB64.length>16384)agentFail('DPAPI','封装记录无效');
   return Buffer.from(run(PS_UNPROTECT,{SYNCNODE_DPAPI_CIPHER_B64:cipherB64}),'base64');
  },
 };
}

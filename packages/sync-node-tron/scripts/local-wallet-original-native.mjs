// Windows native-client boundary. Uses the original RP ID, but truthfully signs a SyncNode-native client origin.
// The UI requires separate local consent and mandatory UV. It never enumerates/exports credential private keys.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { randomBytes, createHash, createPublicKey, verify, timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { defaultAcl, LocalWalletSetupError } from './local-wallet-keyfile.mjs';
import { parseTronlinkSnapshotText } from './local-wallet-tronlink-import.mjs';
import { writePrivateFileExclusive } from './local-wallet-setup-vault.mjs';
import { TRONLINK_EXTENSION_ID } from './local-wallet-tronlink-source.mjs';
import { parseOriginalTronlinkEnvelope, unwrapOriginalTronlinkMasterKey } from './local-wallet-tronlink-original-envelope.mjs';
// Windows platform metadata records the scheme-prefixed extension RP ID.
export const TRONLINK_PLATFORM_RP_ID='chrome-extension://'+TRONLINK_EXTENSION_ID;
export const ORIGINAL_NATIVE_ORIGIN='syncnode-native://original-tronlink';
export const ORIGINAL_NATIVE_SUFFIX='.original-envelope.json';
const fail=(code,message)=>{throw new LocalWalletSetupError(code,message);};
const hash=b=>createHash('sha256').update(b).digest();
const b64=b=>Buffer.from(b).toString('base64url');
function bytes(s,min,max){
  if(typeof s!=='string'||!/^[A-Za-z0-9_-]+$/.test(s))fail('NATIVE_ASSERTION','认证响应格式不正确');
  const b=Buffer.from(s,'base64url');if(b64(b)!==s||b.length<min||b.length>max)fail('NATIVE_ASSERTION','认证响应长度不正确');return b;
}
const blobText=b=>JSON.stringify({data:b.data.toString('base64'),iv:b.iv.toString('base64'),salt:b.salt.toString('base64')});
function valuesOf(e){return {keyring:blobText(e.keyring),passkey_vault:blobText(e.passkeyVault),passkey_tronlink_salt:e.saltHex,passkey_credential_id:e.credentialIdHex,passkey_credential_public_key:e.publicKeyHex};}
/** Explicit local import from an already-consistent source copy. No plaintext keys, handle or password in this file. */
export function saveOriginalNativeEnvelope({envelope,snapshotFile,acl=defaultAcl(),repoRoot=null}){
  const snapshot=parseTronlinkSnapshotText(fs.readFileSync(snapshotFile,'utf8'));
  if(envelope.keyring.ciphertextSha256!==snapshot.ciphertextSha256)fail('ORIGINAL_BINDING','原版封装与已导入 keyring 不是同一份密文');
  const record={kind:'syncnode-original-tronlink-envelope',version:1,ownerHex41:snapshot.owner.hex41,sourceVersion:snapshot.ciphertextSha256,values:valuesOf(envelope)};
  const file=snapshotFile+ORIGINAL_NATIVE_SUFFIX;
  writePrivateFileExclusive({dir:path.dirname(file),fileName:path.basename(file),text:JSON.stringify(record)+'\n',acl,repoRoot});
  return {file,owner:snapshot.owner.base58,sourceVersion:snapshot.ciphertextSha256};
}
export function readOriginalNativeEnvelope({file,ownerHex41,sourceVersion,acl=defaultAcl()}){
  const stat=fs.lstatSync(file);if(!stat.isFile()||stat.isSymbolicLink()||stat.size>600000)fail('ORIGINAL_FILE','原版封装文件不受支持');
  if(acl.inspect(file).problems.length)fail('ORIGINAL_ACL','原版封装文件访问权限不符合要求');
  let r;try{r=JSON.parse(fs.readFileSync(file,'utf8'));}catch{fail('ORIGINAL_FILE','原版封装记录损坏');}
  if(!r||Object.keys(r).sort().join(',')!=='kind,ownerHex41,sourceVersion,values,version'||r.kind!=='syncnode-original-tronlink-envelope'||r.version!==1||r.ownerHex41!==ownerHex41||r.sourceVersion!==sourceVersion)fail('ORIGINAL_BINDING','原版封装与当前账户或来源不匹配');
  const envelope=parseOriginalTronlinkEnvelope(r.values);
  if(envelope.keyring.ciphertextSha256!==sourceVersion)fail('ORIGINAL_BINDING','原版 keyring 密文版本不匹配');
  return envelope;
}
export function verifyOriginalNativeAssertion(response,{challenge,envelope}){
  if(!response||Object.keys(response).sort().join(',')!=='authenticatorData,clientDataJSON,credentialId,signature,userHandle')fail('NATIVE_ASSERTION','原生认证响应字段不正确');
  const id=bytes(response.credentialId,1,4096),expectedId=Buffer.from(envelope.credentialIdHex,'hex');
  if(id.length!==expectedId.length||!timingSafeEqual(id,expectedId))fail('NATIVE_CREDENTIAL','认证的不是已导入的原凭据');
  const client=bytes(response.clientDataJSON,1,4096);let data;try{data=JSON.parse(client.toString('utf8'));}catch{fail('NATIVE_CLIENT','客户端数据不正确');}
  if(Object.keys(data).sort().join(',')!=='challenge,crossOrigin,origin,type'||data.type!=='webauthn.get'||data.challenge!==challenge||data.origin!==ORIGINAL_NATIVE_ORIGIN||data.crossOrigin!==false)fail('NATIVE_CLIENT','认证挑战、用途或实际客户端来源不匹配');
  const auth=bytes(response.authenticatorData,37,4096),sig=bytes(response.signature,8,512);
  if(!timingSafeEqual(auth.subarray(0,32),hash(TRONLINK_PLATFORM_RP_ID)))fail('NATIVE_RP','认证使用的不是原凭据 RP ID');
  const flags=auth[32];if((flags&5)!==5||(flags&16)&&!(flags&8))fail('NATIVE_UV','必须由本人完成用户在场与用户验证');
  const key=createPublicKey({key:Buffer.from(envelope.publicKeyHex,'hex'),format:'der',type:'spki'});
  if(!verify('sha256',Buffer.concat([auth,hash(client)]),key,sig))fail('NATIVE_SIGNATURE','原凭据签名验证失败');
  const handle=bytes(response.userHandle,32,32);
  return {handle,counter:auth.readUInt32BE(33)};
}
const NATIVE_STAGES=Object.freeze(['UI_SHOWN','USER_APPROVED','AUTHENTICATOR_STARTED','AUTHENTICATOR_RETURNED']);
export function nativeLaunchOptions(args,{timeout=90000,signal=null}={}) {
  if(!Array.isArray(args)||!(args.length===0||args.length===1&&['--probe','--ui-smoke'].includes(args[0])))fail('NATIVE_ARGUMENTS','原生客户端参数不受支持');
  return {windowsHide:args[0]==='--probe',timeout,maxBuffer:65536,encoding:'utf8',...(signal?{signal}:{})};
}
export function nativeProcessFailure(error,stderr,{aborted=false}={}) {
  const lines=String(stderr??'').split(/\r?\n/).map(s=>s.trim());
  const stage=lines.filter(s=>s.startsWith('STAGE_')&&NATIVE_STAGES.includes(s.slice(6))).at(-1)?.slice(6)??'PROCESS_STARTED';
  const terminal=lines.filter(s=>/^(CANCELLED|USER_HANDLE_UNAVAILABLE|NATIVE_REJECTED_[0-9a-f]{8})$/.test(s)).at(-1);
  const code=aborted?'CANCELLED':terminal??(error?.killed?'NATIVE_TIMEOUT':'NATIVE_UNAVAILABLE');
  const stageName={PROCESS_STARTED:'启动本机窗口',UI_SHOWN:'等待本人确认',USER_APPROVED:'准备系统验证',AUTHENTICATOR_STARTED:'等待系统验证',AUTHENTICATOR_RETURNED:'系统验证返回'}[stage];
  const e=new LocalWalletSetupError(code,`原生授权未完成［${code}；${stageName}］；钱包保持锁定`);
  e.stage=stage;return e;
}
function invoke(executable,args,{input='',signal=null,timeout=90000}={}){
  return new Promise((resolve,reject)=>{
    const child=execFile(executable,args,nativeLaunchOptions(args,{timeout,signal}),(err,stdout,stderr)=>{
      if(err)reject(nativeProcessFailure(err,stderr,{aborted:!!signal?.aborted}));
      else{try{resolve(JSON.parse(stdout));}catch{reject(new LocalWalletSetupError('NATIVE_RESPONSE','原生客户端返回无效响应'));}}
    });
    child.stdin.on('error',()=>{});child.stdin.end(input);
  });
}
export function createWindowsOriginalPasskeyTransport({platform=process.platform,acl=defaultAcl(),sourceFile=fileURLToPath(new URL('./native/SyncNodeOriginalPasskey.cs',import.meta.url))}={}){
  // Snapshot trusted program bytes at construction, then compile this copy in a restricted temporary directory.
  let source=null;try{source=fs.readFileSync(sourceFile);}catch{/* optional feature must not disable other wallet pages */}
  async function run(args,input,signal){
    if(platform!=='win32')fail('NATIVE_PLATFORM','当前通道仅支持 Windows');
    if(!source)fail('NATIVE_SOURCE','本机原生客户端程序不可读取');
    const root=fs.mkdtempSync(path.join(os.tmpdir(),'syncnode-native-webauthn-'));
    try{
      acl.restrict(root);const cs=path.join(root,'Client.cs'),exe=path.join(root,'Client.exe');fs.writeFileSync(cs,source,{flag:'wx'});acl.restrict(cs);
      const compiler=path.join(process.env.SystemRoot||'C:\\Windows','Microsoft.NET','Framework64','v4.0.30319','csc.exe');
      await new Promise((resolve,reject)=>execFile(compiler,['/nologo','/codepage:65001','/target:winexe','/out:'+exe,'/reference:System.Windows.Forms.dll','/reference:System.Web.Extensions.dll','/reference:System.Numerics.dll',cs],{windowsHide:true,timeout:20000,maxBuffer:65536},err=>err?reject(new LocalWalletSetupError('NATIVE_COMPILE','本机原生客户端编译失败')):resolve()));
      acl.restrict(exe);if(signal?.aborted)fail('CANCELLED','本次授权已取消');return await invoke(exe,args,{input,signal});
    }finally{
      // root is the direct mkdtemp result below os.tmpdir, never a request-supplied path.
      if(path.dirname(root)!==os.tmpdir()||!path.basename(root).startsWith('syncnode-native-webauthn-'))fail('NATIVE_CLEANUP','临时目录校验失败');
      fs.rmSync(root,{recursive:true,force:true,maxRetries:10,retryDelay:100});
    }
  }
  return {
    platform, sourceAvailable: !!source,
    probe:()=>run(['--probe'],'',null),
    visibilityProbe:()=>run(['--ui-smoke'],'',null),
    authenticate:({challenge,credentialIdHex,owner,signal})=>run([],JSON.stringify({challenge,credentialIdHex,owner}),signal),
  };
}
export function createOriginalNativeUnlockManager({file,ownerHex41,sourceVersion,runtime,transport=createWindowsOriginalPasskeyTransport(),acl=defaultAcl(),nowMs=()=>Date.now()}){
  let busy=false,controller=null,epoch=0,attempts=[],counter=0,lastAssertionVerifiedAt=null,lastFailure=null;
  const read=()=>readOriginalNativeEnvelope({file,ownerHex41,sourceVersion,acl});
  // Status is observational only. Never use its cache to authorize an unlock.
  let statusCache=null;
  const statusFingerprint=()=>{
    const stat=fs.lstatSync(file,{bigint:true});
    if(!stat.isFile()||stat.isSymbolicLink()||stat.size>600000n)fail('ORIGINAL_FILE','原版封装文件不受支持');
    // Include content as well as metadata: rewriting and restoring mtime must invalidate the cache.
    const content=fs.readFileSync(file);
    if(content.length>600000)fail('ORIGINAL_FILE','原版封装文件不受支持');
    return [stat.dev,stat.ino,stat.size,stat.mode,stat.uid,stat.gid,stat.mtimeNs,stat.ctimeNs,hash(content).toString('hex')].join(':');
  };
  function checkStatusEnvelope(){
    let fingerprint;
    try{fingerprint=statusFingerprint();}catch(e){statusCache=null;throw e;}
    const now=nowMs();
    if(statusCache?.fingerprint===fingerprint&&now>=statusCache.checkedAtMs&&now-statusCache.checkedAtMs<30000){
      if(statusCache.error)throw statusCache.error;
      return;
    }
    try{
      read();
      if(statusFingerprint()!==fingerprint)fail('ORIGINAL_CHANGED','原版封装在状态核对期间发生变化');
      statusCache={fingerprint,checkedAtMs:nowMs(),error:null};
    }catch(e){statusCache={fingerprint,checkedAtMs:nowMs(),error:e};throw e;}
  }
  function cancel(){epoch++;controller?.abort();controller=null;}
  function status(){
    try{checkStatusEnvelope();return {configured:true,platformSupported:transport.platform==='win32'&&transport.sourceAvailable!==false,state:busy?'AUTHENTICATING':'READY_FOR_DEVICE_TEST',clientOrigin:ORIGINAL_NATIVE_ORIGIN,lastAssertionVerifiedAt,lastFailure};}
    catch(e){return {configured:false,platformSupported:transport.platform==='win32'&&transport.sourceAvailable!==false,state:'UNCONFIGURED',problem:e.code==='ENOENT'?'ORIGINAL_ENVELOPE_NOT_IMPORTED':e.code??'ORIGINAL_FILE',clientOrigin:ORIGINAL_NATIVE_ORIGIN,lastAssertionVerifiedAt,lastFailure};}
  }
  async function unlock(){
    if(busy)fail('NATIVE_BUSY','已有原凭据授权正在进行');
    attempts=attempts.filter(t=>nowMs()-t<60000);if(attempts.length>=5)fail('NATIVE_RATE_LIMIT','请稍后再试');
    const envelope=read();if(transport.platform!=='win32')fail('NATIVE_PLATFORM','当前通道仅支持 Windows');
    if(!runtime.publicStatus().locked)fail('ALREADY_UNLOCKED','钱包已解锁，无需再次授权');
    busy=true;lastFailure=null;controller=new AbortController();const localController=controller,started=nowMs(),generation=runtime.publicStatus().generation,localEpoch=epoch;
    let checked,k;
    try{
      const challenge=b64(randomBytes(32));
      const response=await transport.authenticate({challenge,credentialIdHex:envelope.credentialIdHex,owner:ownerHex41,signal:localController.signal});
      try{checked=verifyOriginalNativeAssertion(response,{challenge,envelope});}finally{if(response)response.userHandle=null;}
      if(localController.signal.aborted||epoch!==localEpoch||runtime.publicStatus().generation!==generation||nowMs()-started>90000)fail('NATIVE_CANCELLED','授权已取消或过期');
      if(checked.counter>0&&counter>0&&checked.counter<=counter)fail('NATIVE_COUNTER','凭据计数器未递增');
      // Re-read to reject sidecar replacements during the user ceremony.
      const current=read();if(JSON.stringify(valuesOf(current))!==JSON.stringify(valuesOf(envelope)))fail('ORIGINAL_CHANGED','授权期间原封装已变化');
      k=unwrapOriginalTronlinkMasterKey(envelope,checked.handle.toString('hex'));
      const out=await runtime.unlockWithMasterKey(k,'ORIGINAL_NATIVE_PASSKEY');counter=checked.counter;lastAssertionVerifiedAt=nowMs();
      return out; // internal session output only; caller must not return K/handle/assertion to the web page
    }catch(e){attempts.push(nowMs());lastFailure={code:e instanceof LocalWalletSetupError?e.code:'NATIVE_FAILURE',stage:NATIVE_STAGES.includes(e?.stage)?e.stage:'PROCESS_STARTED'};if(e instanceof LocalWalletSetupError)throw e;fail('NATIVE_FAILURE','原凭据授权失败；钱包保持锁定');}
    finally{k?.fill(0);checked?.handle.fill(0);if(controller===localController)controller=null;busy=false;}
  }
  return {status,unlock,cancel};
}

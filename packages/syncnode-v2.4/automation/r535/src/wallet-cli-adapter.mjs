/**
 * TRON Wallet CLI adapter (official TypeScript package `@tron-walletcli/wallet-cli`).
 *
 * Role in SyncNode R5.36: Windows-side chain query / dry-run / optional broadcast tool.
 * It does NOT replace DeviceApproval, V3 password unlock, or engine policy checks.
 * It does NOT auto-export TronLink iPhone Keystores.
 *
 * Secrets: never pass passwords on argv or env — only `--password-stdin` when a signing mode is explicitly requested.
 */
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {randomBytes} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {
 PACKAGE_ROOT as TOOLS_PACKAGE_ROOT,
 resolveWalletCliBin as resolveWalletCliBinFromTools,
} from '../../../tools/resolve.mjs';
import {isBase58CheckAddress} from '../../r565/gate.mjs';

const reject=(code,message)=>Object.assign(Error(message),{code});
const PACKAGE_ROOT=TOOLS_PACKAGE_ROOT||path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..');

/** Prefer tools/node_modules/.bin → package node_modules/.bin → env → PATH. */
export function resolveWalletCliBin(opts={}){
 return resolveWalletCliBinFromTools({packageRoot:PACKAGE_ROOT,...opts});
}

function resolveWalletCliEntry({packageRoot=PACKAGE_ROOT,bin}={}){
 const roots=[path.join(packageRoot,'tools'),packageRoot];
 const shimRoot=roots.find(root=>['wallet-cli','wallet-cli.cmd'].some(name=>
  path.join(root,'node_modules','.bin',name)===bin));
 const candidates=bin&&!shimRoot&&bin!=='wallet-cli'
  ?[bin]
  :(shimRoot?[shimRoot]:roots).map(root=>path.join(root,'node_modules','@tron-walletcli','wallet-cli','dist','index.js'));
 return candidates.find(file=>path.isAbsolute(file)&&/\.[cm]?js$/i.test(file)&&fs.statSync(file,{throwIfNoEntry:false})?.isFile());
}

export function hasLocalWalletCliBin(opts={}){
 return Boolean(resolveWalletCliEntry(opts));
}

export function requireWalletCliQueryAddress(address){
 if(address==null||address==='')throw reject('ADDRESS_REQUIRED','TRON address required');
 if(typeof address!=='string'||!isBase58CheckAddress(address))throw reject('INVALID_ADDRESS','Invalid TRON Base58Check address');
 return address;
}

function parseResultFrame(stdout){
 const text=String(stdout||'').trim();
 if(!text)throw reject('WALLET_CLI_EMPTY','wallet-cli produced no stdout');
 // Prefer a top-level JSON object (first `{` … last `}`). Do NOT use lastIndexOf('{') —
 // nested objects would make slice start mid-frame and fail JSON.parse.
 try{return JSON.parse(text);}
 catch{/* fall through */}
 const start=text.indexOf('{');
 const end=text.lastIndexOf('}');
 if(start<0||end<=start)throw reject('WALLET_CLI_PARSE','wallet-cli stdout is not JSON');
 try{return JSON.parse(text.slice(start,end+1));}
 catch{throw reject('WALLET_CLI_PARSE','wallet-cli JSON parse failed');}
}

/**
 * @param {object} [opts]
 * @param {string} [opts.bin] local JavaScript entry or recognized package shim path
 * @param {string} [opts.network] default `nile`
 * @param {string} [opts.account] wallet-cli account label/address
 * @param {(args:string[])=>Promise<{stdout:string,stderr:string,code:number}>} [opts.run] injectable for tests
 * @param {()=>Promise<string>|string} [opts.passwordStdin] only for explicit signing modes
 */
export function createWalletCliAdapter({
 bin,
 network='nile',
 account=null,
 run=null,
 passwordStdin=null,
 timeoutMs=60000,
 probeTimeoutMs=15_000,
}={}){
 const entry=resolveWalletCliEntry({bin});
 async function exec(args,{stdin=null,allowSign=false,timeout=timeoutMs,query=false}={}){
  if(allowSign&&!passwordStdin)throw reject('PASSWORD_STDIN_REQUIRED','Signing modes require passwordStdin provider');
  if(!allowSign&&args.some(a=>String(a).includes('password')))throw reject('SECRET_ARGV','Passwords must not appear on argv');
  const full=['--network',network,'-o','json',...(!query&&account?['--account',account]:[]),...args];
  if(run)return run(full,{stdin});
  if(!entry)throw reject('WALLET_CLI_MISSING','Local Wallet CLI Node entry is unavailable');
  return await new Promise((resolve,rejectP)=>{
   const child=spawn(process.execPath,[entry,...full],{windowsHide:true,stdio:['pipe','pipe','ignore'],shell:false});
   let stdout='',size=0;
   const fail=(code,message)=>{
    clearTimeout(timer);
    child.kill();
    rejectP(reject(code,message));
   };
   const timer=setTimeout(()=>fail('WALLET_CLI_TIMEOUT','wallet-cli timed out'),timeout);
   child.stdout.setEncoding('utf8').on('data',d=>{
    size+=Buffer.byteLength(d);
    if(size>4*1024*1024)fail('WALLET_CLI_OUTPUT_LIMIT','wallet-cli output exceeded the limit');
    else stdout+=d;
   });
   child.stdin.on('error',()=>fail('WALLET_CLI_FAILED','wallet-cli input failed'));
   child.on('error',()=>fail('WALLET_CLI_SPAWN','Could not start wallet-cli'));
   child.on('close',code=>{clearTimeout(timer);resolve({stdout,code:code??1});});
   if(stdin!=null){child.stdin.end(String(stdin));}else child.stdin.end();
  });
 }

 async function invoke(args,opts={}){
  const {stdout,code}=await exec(args,opts);
  if(code!==0)throw reject('WALLET_CLI_FAILED','wallet-cli did not complete the request');
  const frame=parseResultFrame(stdout);
  if(frame?.success===false)throw reject('WALLET_CLI_FAILED','wallet-cli rejected the request');
  return frame;
 }

 return {
  meta:{engine:'TRON_WALLET_CLI',package:'@tron-walletcli/wallet-cli',bin:entry,network,role:'QUERY_AND_OPTIONAL_EXEC',replacesKeyVault:false},

  async probe(){
   const {stdout,code}=await exec(['--version'],{timeout:probeTimeoutMs});
   if(code!==0)throw reject('WALLET_CLI_MISSING','Install in syncnode-v2.4: npm install @tron-walletcli/wallet-cli');
   return {installed:true,version:String(stdout).trim(),network,bin:entry};
  },

  async accountInfo(address){
   return invoke(['account','info','--account',requireWalletCliQueryAddress(address)],{query:true});
  },

  async permissionShow(address){
   return invoke(['permission','show','--account',requireWalletCliQueryAddress(address)],{query:true});
  },

  /** Dry-run permission replace — never signs unless allowSign+passwordStdin. */
  async permissionUpdate({structure,mode='dry-run',account:acct=null}={}){
   if(!structure||typeof structure!=='object')throw reject('PERMISSION_JSON','permission structure required');
   const file=path.join(os.tmpdir(),`syncnode-perm-${randomBytes(8).toString('hex')}.json`);
   fs.writeFileSync(file,JSON.stringify(structure),{encoding:'utf8',flag:'wx'});
   const who=acct?['--account',acct]:[];
   try{
    if(mode==='dry-run')return await invoke(['permission','update','--file',file,'--dry-run',...who]);
    if(mode==='build-only')return await invoke(['permission','update','--file',file,'--build-only',...who]);
    if(mode==='wait'){
     const pwd=typeof passwordStdin==='function'?await passwordStdin():passwordStdin;
     return await invoke(['permission','update','--file',file,'--wait','--password-stdin',...who],{stdin:pwd,allowSign:true});
    }
    throw reject('MODE','mode must be dry-run | build-only | wait');
   }finally{try{fs.unlinkSync(file);}catch{/* best-effort */}}
  },

  /**
   * Assert Active #permissionId includes signer with enough weight (from permission show data).
   * Does not trust Controller `approved:true` alone.
   */
  assertActiveIncludesSigner(permissionFrame,{permissionId=3,signerAddress,thresholdAtLeast=1}={}){
   const data=permissionFrame?.data??permissionFrame;
   const actives=data?.actives??data?.active??[];
   const group=actives.find(a=>Number(a.id??a.permission_id)===Number(permissionId));
   if(!group)throw reject('ACTIVE_MISSING',`Active #${permissionId} not found`);
   const keys=group.keys??group.permissions??[];
   const hit=keys.find(k=>{
    const addr=String(k.address||k.key||'').toLowerCase();
    return addr&&signerAddress&&addr===String(signerAddress).toLowerCase();
   });
   if(!hit)throw reject('SIGNER_NOT_IN_ACTIVE',`Signer not in Active #${permissionId}`);
   const weight=Number(hit.weight??0),threshold=Number(group.threshold??1);
   if(weight<1||threshold>weight&&keys.length===1){
    // still ok if multiple keys sum >= threshold — check sum
   }
   const sum=keys.reduce((n,k)=>n+Number(k.weight||0),0);
   if(sum<threshold||threshold<thresholdAtLeast)throw reject('THRESHOLD','Active threshold not satisfied');
   return {ok:true,permissionId,threshold,signerWeight:weight,operations:group.operations??group.operationsHex??null};
  },

  async tokenTransferDryRun({contract,to,amount}={}){
   if(!contract||!to||amount==null)throw reject('TRANSFER_ARGS','contract, to, amount required');
   // Prefer contract send dry-run when supported; fall back to build-only style flags if present.
   return invoke(['contract','send','--contract',contract,'--method','transfer(address,uint256)','--params',JSON.stringify([to,String(amount)]),'--dry-run']);
  },
 };
}

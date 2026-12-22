/**
 * TronLink CLI adapter (`@tronlink/tronlink-cli`, bin: `tronlink`).
 *
 * Parallel optional channel (R5.36+): pops the installed TronLink browser extension for user approval.
 * Does NOT replace Owner KeyVault, SignPort(@tronlink/core), DeviceApproval, or engine policy.
 * Does NOT inject a fake extension / steal keys from the store client.
 *
 * Pair with V25_WALLET_CLI (`@tron-walletcli/wallet-cli`) for chain query/dry-run — separate packages.
 */
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {
 PACKAGE_ROOT as TOOLS_PACKAGE_ROOT,
 resolveTronlinkCliBin as resolveTronlinkCliBinFromTools,
 hasLocalTronlinkCliBin as hasLocalTronlinkCliBinFromTools,
} from '../../../tools/resolve.mjs';

const reject=(code,message)=>Object.assign(Error(message),{code});

const NETWORKS=new Set(['nile','mainnet','shasta']);
const PACKAGE_ROOT=TOOLS_PACKAGE_ROOT||path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

/** Prefer tools/node_modules/.bin → package node_modules/.bin → env → PATH. */
export function resolveTronlinkCliBin(opts={}){
 return resolveTronlinkCliBinFromTools({packageRoot:PACKAGE_ROOT,...opts});
}

export function hasLocalTronlinkCliBin(opts={}){
 return hasLocalTronlinkCliBinFromTools({packageRoot:PACKAGE_ROOT,...opts});
}

function parseJsonOutput(stdout){
 const text=String(stdout||'').trim();
 if(!text)throw reject('TRONLINK_CLI_EMPTY','tronlink-cli produced no stdout');
 try{return JSON.parse(text);}
 catch{/* fall through */}
 const start=text.indexOf('{');
 const end=text.lastIndexOf('}');
 if(start<0||end<=start)throw reject('TRONLINK_CLI_PARSE','tronlink-cli stdout is not JSON');
 try{return JSON.parse(text.slice(start,end+1));}
 catch{throw reject('TRONLINK_CLI_PARSE','tronlink-cli JSON parse failed');}
}

function assertTronAddress(addr,label='address'){
 const s=String(addr||'');
 if(!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(s))throw reject('INVALID_ADDRESS',`${label} must be a base58 TRON address`);
 return s;
}

/**
 * @param {object} [opts]
 * @param {string} [opts.bin] default: package-local node_modules/.bin/tronlink(.cmd)
 * @param {string} [opts.network] default `nile`
 * @param {(args:string[])=>Promise<{stdout:string,stderr:string,code:number}>} [opts.run]
 * @param {number} [opts.timeoutMs] signing waits for browser approval (default 5m)
 */
export function createTronlinkCliAdapter({
 bin=resolveTronlinkCliBin(),
 network='nile',
 run=null,
 timeoutMs=300_000,
 probeTimeoutMs=15_000,
}={}){
 if(!NETWORKS.has(String(network).toLowerCase()))throw reject('NETWORK','network must be nile|mainnet|shasta');
 const net=String(network).toLowerCase();
 const resolvedBin=bin;

 async function exec(args,{allowSign=false,timeout=timeoutMs}={}){
  if(!allowSign&&args.some(a=>/transfer|trigger|stake|delegate|vote|unstake|reclaim|reward/i.test(String(a)))){
   // Defensive: write verbs require allowSign so callers cannot accidentally open the extension.
   const write=args.find(a=>/^(transfer|trigger|stake|delegate|vote|unstake|reclaim|reward)$/i.test(String(a)));
   if(write)throw reject('SIGN_GATE','Write/sign commands require allowSign:true (extension popup)');
  }
  const full=[...args];
  if(!full.includes('--network')&&!full.includes('--version')&&!full.includes('-V')){
   full.push('--network',net);
  }
  if(run)return run(full,{allowSign});
  return await new Promise((resolve,rejectP)=>{
   const win=process.platform==='win32';
   // Windows npm shims are *.cmd — spawn without shell → EINVAL (same as wallet-cli-adapter).
   const bare=resolvedBin==='tronlink';
   const cmd=(win&&bare)?`${resolvedBin}.cmd`:resolvedBin;
   const needShell=win&&(bare||/\.cmd$/i.test(cmd));
   const child=spawn(cmd,full,{windowsHide:true,stdio:['ignore','pipe','pipe'],shell:needShell});
   let stdout='',stderr='';
   const timer=setTimeout(()=>{child.kill();rejectP(reject('TRONLINK_CLI_TIMEOUT','tronlink-cli timed out (extension approval?)'));},timeout);
   child.stdout.on('data',d=>{stdout+=d;});
   child.stderr.on('data',d=>{stderr+=d;});
   child.on('error',e=>{clearTimeout(timer);rejectP(reject('TRONLINK_CLI_SPAWN',String(e.message||e)));});
   child.on('close',code=>{clearTimeout(timer);resolve({stdout,stderr,code:code??1});});
  });
 }

 async function invoke(args,opts={}){
  const {stdout,stderr,code}=await exec(args,opts);
  let frame=null;
  try{frame=parseJsonOutput(stdout);}catch(e){
   if(code!==0)throw reject('TRONLINK_CLI_FAILED',stderr.slice(0,400)||e.message);
   throw e;
  }
  if(code!==0||frame?.Status==='Failed'||frame?.success===false){
   const detail=frame?.error?.message||frame?.Error||frame?.message||stderr.slice(0,400)||'tronlink-cli failed';
   throw reject(frame?.error?.code||'TRONLINK_CLI_FAILED',detail);
  }
  return frame;
 }

 return {
  meta:{
   engine:'TRONLINK_CLI',
   package:'@tronlink/tronlink-cli',
   bin:resolvedBin,
   network:net,
   role:'EXTENSION_SIGN_OPTIONAL',
   replacesKeyVault:false,
   replacesSignPort:false,
   pairsWith:'V25_WALLET_CLI (@tron-walletcli/wallet-cli query/dry-run)',
  },

  async probe(){
   const {stdout,stderr,code}=await exec(['--version'],{timeout:probeTimeoutMs});
   if(code!==0)throw reject('TRONLINK_CLI_MISSING','Install in syncnode-v2.4: npm install @tronlink/tronlink-cli');
   return {installed:true,version:String(stdout||stderr).trim()||'unknown',network:net,bin:resolvedBin};
  },

  /** Read-only TronGrid query — no extension popup. */
  async balance(address){
   const addr=assertTronAddress(address,'address');
   return invoke(['balance','--address',addr,'--json']);
  },

  async resource(address){
   const addr=assertTronAddress(address,'address');
   return invoke(['resource','--address',addr,'--json']);
  },

  /**
   * Extension-signed transfer (pops TronLink). Narrow template only: trx | trc20.
   * Caller must set allowSign + confirmExtensionSign at the HTTP/policy layer.
   */
  async transferSign({
   type,
   toAddress,
   amount,
   contract=null,
   tokenId=null,
   localBroadcast=false,
   feeLimit=null,
  }={}){
   const to=assertTronAddress(toAddress,'toAddress');
   const t=String(type||'').toLowerCase();
   if(t!=='trx'&&t!=='trc20')throw reject('TRANSFER_TYPE','Only trx|trc20 allowed on gated extension channel');
   if(amount==null||amount===''||Number(amount)<0)throw reject('AMOUNT','amount required');
   const args=['transfer','--type',t,'--toAddress',to,'--amount',String(amount),'--json'];
   if(t==='trc20'){
    if(!contract)throw reject('CONTRACT','trc20 requires contract');
    assertTronAddress(contract,'contract');
    args.push('--contract',contract);
    if(feeLimit!=null)args.push('--fee-limit',String(feeLimit));
   }
   if(t==='trx'&&(contract||tokenId!=null))throw reject('TRANSFER_ARGS','trx forbids contract/tokenId');
   if(localBroadcast===true)args.push('--local-broadcast');
   return invoke(args,{allowSign:true});
  },
 };
}

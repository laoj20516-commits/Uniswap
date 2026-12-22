import fs from 'node:fs';import path from 'node:path';import{createHash}from'node:crypto';import{fileURLToPath}from'node:url';import{TronWeb,utils}from'tronweb';
import{ensure,object,hex,snapshot,comparePermissions,NILE,USDT,MAX_REBUILDS,detect,validateTransfer,assertSameTransaction,parseTx,type Network,type RebuildReason,type Display,type InterceptionPolicy,type Permission,type Snapshot,type Transaction}from'./core.js';
import{loadInterceptionPolicy,INTERCEPTION_KEY}from'./interception-policy.js';
import{loadNetwork}from'./network.js';
import{relayConfirmation}from'./relay.js';
const confirmationSourceOf=(relay:boolean)=>relay
 ?{source:'RELAY_SERVICE (machine-generated)',human:false,scope:'Confirmation was produced automatically by the relay service; no human was in the loop.'}
 :{source:'interactive terminal input',human:true,scope:'Proves the program received a matching terminal input; does not independently prove who typed it.'};
const DEFAULT_ROOT=fileURLToPath(new URL('../',import.meta.url));
// Set from <root>/.env at each entry point; defaults to Nile so a run with no network keys behaves exactly as before.
let NETWORK:Network=NILE;const useNetwork=(root:string)=>{NETWORK=loadNetwork(root);return NETWORK;};
export const USDT_UNITS=2200000n,USDT_FEE_LIMIT=30000000,MARGIN_SUN=10000000,ACCOUNT_CREATE_CONTRACT=0,CONFIRM_WINDOW_SECONDS=600;
export function confirmationMatches(input:unknown,txID:string){return typeof input==='string'&&/^[a-f0-9]{64}$/.test(txID)&&input===`CONFIRM ${txID}`;}
// Only these three transparent-submission outcomes are rebuilt (relay mode); any other failure stops the run.
export function transparentRebuildReason(error:unknown):RebuildReason|null{
 const message=error instanceof Error?error.message:String(error);
 if(message.includes('expired before transparent submission'))return'EXPIRED';
 if(message.includes('broadcast rejected'))return'BROADCAST_REJECTED';
 if(/Submission result for \S+ unknown/.test(message))return'SUBMISSION_UNKNOWN';
 return null;
}
type TronPermission=Parameters<TronWeb['transactionBuilder']['updateAccountPermissions']>[1];
interface Key {address:string;privateKey:string}

// Keys are generated here and only ever read from this file: never from env, CLI arguments or user input.
export function disposableAccounts(root=DEFAULT_ROOT){
 const file=path.join(root,'cache/nile-disposable/accounts.json');
 if(!fs.existsSync(file)){
  fs.mkdirSync(path.dirname(file),{recursive:true});
  const make=():Key=>{const a=utils.accounts.generateAccount();return{address:hex(a.address.base58),privateKey:a.privateKey.toLowerCase()};};
  fs.writeFileSync(file,JSON.stringify({network:'TRON_NILE',purpose:'Disposable Nile testnet lab accounts. Never send real assets.',createdAt:new Date().toISOString(),payer:make(),recipient:make()},null,2)+'\n',{flag:'wx',mode:0o600});
 }
 const v=object(JSON.parse(fs.readFileSync(file,'utf8')));ensure(v.network==='TRON_NILE','Disposable account file is not for Nile');
 const read=(x:unknown):Key=>{const a=object(x);ensure(typeof a.privateKey==='string'&&/^[a-f0-9]{64}$/.test(a.privateKey)&&hex(TronWeb.address.fromPrivateKey(a.privateKey))===hex(a.address),'Disposable account file corrupted');return{address:hex(a.address),privateKey:a.privateKey};};
 const payer=read(v.payer),recipient=read(v.recipient);ensure(payer.address!==recipient.address,'Payer and recipient must differ');return{file,payer,recipient};
}
export function clearOperation(operations:string|null,contractType:number){
 ensure(typeof operations==='string'&&/^[a-f0-9]{64}$/.test(operations)&&Number.isInteger(contractType)&&contractType>=0&&contractType<256,'Invalid operations');
 const bytes=Buffer.from(operations,'hex'),index=Math.floor(contractType/8),mask=1<<(contractType%8);ensure((bytes[index]&mask)!==0,'Operation already disabled; previous run may not have restored permissions');
 bytes[index]&=~mask;return bytes.toString('hex');
}
export function assertSoleControl(s:Snapshot,payer:string){
 const only=(p:Permission)=>p.threshold===1&&p.keys.length===1&&p.keys[0].address===payer;
 ensure(s.witness===null&&only(s.owner)&&s.actives.length===1&&only(s.actives[0]),'Disposable account permissions are not the single-key default; refusing to modify');
}
export function requiredBalanceSun(permissionFee:number,skipUsdt:boolean){ensure(Number.isSafeInteger(permissionFee)&&permissionFee>0,'Invalid permission fee');return 2*permissionFee+(skipUsdt?0:USDT_FEE_LIMIT)+MARGIN_SUN;}
// Locks the identity of an unsigned transaction: JSON/protobuf/txID consistency (txCheck) plus an independent
// SHA-256 over the raw_data_hex bytes. Hex case is normalized by parseTx, so only byte values matter.
export function recordUnsignedIntegrity(raw:unknown){
 const tx=parseTx(raw);const hash=createHash('sha256').update(Buffer.from(tx.raw_data_hex,'hex')).digest('hex');
 ensure(hash===tx.txID,'Independent SHA-256(raw_data_hex) does not equal txID');return{txID:tx.txID,raw_data_hex:tx.raw_data_hex};
}
// Decodes the permissions a permission-update body would install, so they can be compared with a saved snapshot.
export function permissionsInTransaction(raw:unknown,account:string):Snapshot{
 const tx=parseTx(raw),contract=object(tx.raw_data.contract[0]);ensure(contract.type==='AccountPermissionUpdateContract','Not an AccountPermissionUpdateContract');
 const v=object(object(contract.parameter).value);ensure(hex(v.owner_address)===hex(account),'Permission update targets a different account');
 return snapshot({address:v.owner_address,owner_permission:v.owner,active_permission:v.actives,witness_permission:v.witness},account);
}
function toTronPermission(p:Permission):TronPermission{return{type:p.type,id:p.id,permission_name:p.name,threshold:p.threshold,keys:p.keys.map(k=>({address:k.address,weight:k.weight})),...(p.operations?{operations:p.operations}:{})};}

async function post(route:string,body:unknown){
 ensure(/^(wallet|walletsolidity)\/[a-z0-9]+$/.test(route),'Invalid Nile route');
 const r=await fetch(NETWORK.host+'/'+route,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(15000),redirect:'error'});
 ensure(r.ok,`Nile HTTP ${r.status}`);const v=object(await r.json());ensure(!v.Error&&!v.error,'Nile RPC error');return v;
}
// Both full and solidity nodes must report the configured network's genesis (Nile unless .env opts into another).
async function assertNile(){for(const route of['wallet/getblockbynum','walletsolidity/getblockbynum']){const v=await post(route,{num:0});ensure(String(v.blockID).toLowerCase()===NETWORK.genesis,NETWORK.name==='NILE'?'Refusing non-Nile network':`Node genesis does not match the configured ${NETWORK.name} network`);}}
async function trxBalance(address:string){const v=await post('wallet/getaccount',{address,visible:false});return BigInt(Number.isSafeInteger(v.balance)?Number(v.balance):0);}
async function usdtBalance(address:string){
 const v=await post('wallet/triggerconstantcontract',{owner_address:address,contract_address:hex(USDT),function_selector:'balanceOf(address)',parameter:address.slice(2).padStart(64,'0'),visible:false});
 const r=object(v.result),c=v.constant_result;ensure(r.result===true&&Array.isArray(c)&&typeof c[0]==='string','Nile USDT balance query failed');return BigInt('0x'+c[0]);
}
async function permissionFee(){const v=await post('wallet/getchainparameters',{}),list=v.chainParameter;ensure(Array.isArray(list),'Missing chain parameters');const fee=list.map(object).find(p=>p.key==='getUpdateAccountPermissionFee')?.value;ensure(Number.isSafeInteger(fee),'Missing permission update fee');return Number(fee);}

export async function nileAccountStatus(root=DEFAULT_ROOT){
 useNetwork(root);const{file,payer,recipient}=disposableAccounts(root);await assertNile();const fee=await permissionFee();
 const balances={trxSun:(await trxBalance(payer.address)).toString(),usdtUnits:(await usdtBalance(payer.address)).toString()};const required={trxSun:String(requiredBalanceSun(fee,false)),usdtUnits:USDT_UNITS.toString()};
 return{network:NETWORK.name,mainnet:NETWORK.mainnet,payer:TronWeb.address.fromHex(payer.address),recipient:TronWeb.address.fromHex(recipient.address),keyFile:file,faucet:NETWORK.faucet,balances,required,ready:BigInt(balances.trxSun)>=BigInt(required.trxSun)&&BigInt(balances.usdtUnits)>=USDT_UNITS};
}

const record=(v:unknown):Record<string,unknown>=>v&&typeof v==='object'&&!Array.isArray(v)?object(v):{};
const poll=async<T>(read:()=>Promise<T|null>,label:string)=>{for(let n=0;n<80;n++){try{const v=await read();if(v!==null)return v;}catch{/* Not yet solidified or transient node error. */}await new Promise(r=>setTimeout(r,3000));}throw Error('Timeout: '+label);};
const solidAccount=async(address:string)=>snapshot(await post('walletsolidity/getaccount',{address,visible:false}),address);
// Signs once, persists the attempt before submitting, and only reads back afterwards: never resubmits.
function createSender(web:TronWeb,payer:Key,report:Record<string,unknown>,save:()=>void,policy:InterceptionPolicy){
 // immediateUnknown: a failed broadcast request is reported unknown at once (relay rebuild) instead of polling for it.
 return async(tx:Transaction,display:Display,immediateUnknown=false)=>{
  ensure(utils.transaction.txCheck(tx),'Nile transaction encoding mismatch');const check=detect(display,tx,policy);
  ensure(check.signatureAllowed&&check.broadcastAllowed,'Displayed action differs from actual transaction; intercepted before signing');
  const signed=await web.trx.sign(tx,payer.privateKey);ensure(hex(utils.crypto.ecRecover(signed.txID,signed.signature[0]))===payer.address,'Signature recovery mismatch');
  const attempt:Record<string,unknown>={txID:signed.txID,contract:tx.raw_data.contract[0].type,signed,state:'SUBMITTING'};report.lastAttempt=attempt;save();
  let response:Record<string,unknown>|null=null;
  try{response=object(await web.trx.sendRawTransaction(signed));}catch(e){attempt.state='UNKNOWN';attempt.submitError=String(e);save();if(immediateUnknown)throw Error(`Submission result for ${signed.txID} unknown (broadcast request failed); not read back before rebuilding`);}
  if(response){attempt.response=response;ensure(response.result===true&&response.txid===signed.txID,`Nile broadcast rejected for ${signed.txID}; stopped without resend`);attempt.state='ACCEPTED';save();}
  const receipt=await poll(async()=>{const r=await post('walletsolidity/gettransactioninfobyid',{value:signed.txID});return r.id===signed.txID?r:null;},'solid receipt '+signed.txID)
   .catch(()=>{throw Error(`Submission result for ${signed.txID} unknown after read-back window; stopped, not resending. Read back this txID before any further action.`);});
  attempt.state='SOLIDIFIED';save();
  const raw=await post('walletsolidity/gettransactionbyid',{value:signed.txID});assertSameTransaction(signed,raw);
  const ret=raw.ret;ensure(Array.isArray(ret)&&object(ret[0]).contractRet==='SUCCESS','Nile execution failed');
  if(receipt.receipt){const execution=object(receipt.receipt).result;ensure(execution===undefined||execution==='SUCCESS','Contract execution failed');}
  // TronGrid load-balances solidity nodes, so one head read can lag behind the node that served the receipt.
  await poll(async()=>{const head=await post('walletsolidity/getnowblock',{});return Number(object(object(head.block_header).raw_data).number)>=Number(receipt.blockNumber)?head:null;},'solid head '+signed.txID);
  return{txID:signed.txID,detection:check,signed,transaction:raw,receipt,signatureRecovered:payer.address,solidified:true};
 };
}
// Byte-level comparison of an on-chain body with the recorded unsigned identity (hex case does not matter).
function bodyConsistencyOf(chain:Record<string,unknown>,identity:{txID:string;raw_data_hex:string}){
 const chainHex=String(chain.raw_data_hex).toLowerCase(),chainBytes=Buffer.from(chainHex,'hex'),chainHash=createHash('sha256').update(chainBytes).digest('hex');
 const jsonProtobufConsistent=(()=>{try{return recordUnsignedIntegrity({...chain,txID:String(chain.txID).toLowerCase(),raw_data_hex:chainHex}).txID===identity.txID;}catch{return false;}})();
 const result={recordedTxID:identity.txID,chainTxID:String(chain.txID).toLowerCase(),rawDataBytesEqual:/^[a-f0-9]+$/.test(chainHex)&&chainBytes.equals(Buffer.from(identity.raw_data_hex,'hex')),sha256OfChainRawData:chainHash,sha256EqualsRecordedTxID:chainHash===identity.txID,jsonProtobufConsistent};
 return{...result,allPass:result.chainTxID===identity.txID&&result.rawDataBytesEqual&&result.sha256EqualsRecordedTxID&&result.jsonProtobufConsistent};
}
const feeOf=(receipt:Record<string,unknown>)=>{const f=receipt.fee??0;ensure(Number.isSafeInteger(f)&&Number(f)>=0,'Invalid receipt fee');return Number(f);};
export interface AbandonedChange {txID:string;expiration:number}
export interface SettleDeps {now():number;sleep(ms:number):Promise<void>;solidHeadTimestamp():Promise<number>;receipt(txID:string):Promise<Record<string,unknown>>;account():Promise<Snapshot>}
// An abandoned change can still land until its expiration; once the solidified head is past it, it never can.
// Waits for that point, then reads back every abandoned txID and the account permissions once.
export async function settleAbandonedChanges(abandoned:AbandonedChange[],expected:Snapshot,deps:SettleDeps){
 if(!abandoned.length)return null;
 const latest=Math.max(...abandoned.map(a=>a.expiration)),wait=latest-deps.now();
 if(wait>0)await deps.sleep(wait);
 let head=await deps.solidHeadTimestamp();
 for(let n=0;head<=latest&&n<80;n++){await deps.sleep(3000);head=await deps.solidHeadTimestamp();}
 ensure(head>latest,'Solidified head never passed the abandoned changes\' expiration; stopped before restore. Read back before any further action.');
 const transactions=[];
 for(const a of abandoned){const r=await deps.receipt(a.txID),landed=r.id===a.txID;transactions.push({txID:a.txID,expiresAt:new Date(a.expiration).toISOString(),landed,blockNumber:landed?r.blockNumber:null,feeSun:landed?feeOf(r):0});}
 const permissions=await deps.account();
 return{latestExpiration:new Date(latest).toISOString(),solidHeadTimestamp:new Date(head).toISOString(),transactions,abandonedFeesSun:transactions.reduce((sum,t)=>sum+t.feeSun,0),permissionsAfterExpiry:permissions,matchesTightened:comparePermissions(expected,permissions).valid};
}

function isSnapshot(v:unknown):v is Snapshot{
 if(!v||typeof v!=='object'||Array.isArray(v))return false;const s=object(v);
 return typeof s.address==='string'&&!!s.owner&&typeof s.owner==='object'&&Array.isArray(s.actives)&&(s.witness===null||typeof s.witness==='object');
}
// Read-only: never signs or broadcasts. Each call writes a new evidence file.
export async function readBackLatestRun(root=DEFAULT_ROOT){
 useNetwork(root);const{payer}=disposableAccounts(root),reportFile=path.join(root,'evidence/nile-report.json');ensure(fs.existsSync(reportFile),'No Nile report to read back');
 const r=object(JSON.parse(fs.readFileSync(reportFile,'utf8')));await assertNile();
 const ids=new Map<string,string>(),add=(id:unknown,label:string)=>{if(typeof id==='string'&&/^[a-f0-9]{64}$/.test(id)&&!ids.has(id))ids.set(id,label);},sub=(v:unknown)=>v&&typeof v==='object'&&!Array.isArray(v)?object(v):{};
 add(sub(r.lastAttempt).txID,'lastAttempt');add(sub(r.permissionRestore).txID,'permissionRestore');add(sub(r.manualRestore).txID,'manualRestore');
 for(const c of Array.isArray(r.cases)?r.cases.map(sub):[]){
  add(c.txID,String(c.name));add(sub(sub(c.blockResult).recordedUnsigned).txID,'recorded permission-change bytes');
  add(sub(c.permissionChangeResult).txID,'permissionChange');add(sub(c.restoreResult).txID,'restore');
 }
 const transactions=[];
 for(const[txID,label]of ids){
  const solid=await post('walletsolidity/gettransactioninfobyid',{value:txID}),full=await post('wallet/gettransactionbyid',{value:txID}),body=await post('walletsolidity/gettransactionbyid',{value:txID});
  const ret=Array.isArray(body.ret)?sub(body.ret[0]).contractRet:undefined;
  transactions.push({txID,label,solidified:solid.id===txID,seenByFullNode:full.txID===txID,blockNumber:solid.blockNumber,contractRet:ret,fee:solid.fee});
 }
 const current=snapshot(await post('walletsolidity/getaccount',{address:payer.address,visible:false}),payer.address);
 let permissionStatus='NO_SAVED_SNAPSHOT';
 if(isSnapshot(r.permissionBefore)){
  const before=r.permissionBefore;
  const tightenedMatches=(()=>{try{return before.actives.length===1&&comparePermissions({...before,actives:[{...before.actives[0],operations:clearOperation(before.actives[0].operations,ACCOUNT_CREATE_CONTRACT)}]},current).valid;}catch{return false;}})();
  permissionStatus=comparePermissions(before,current).valid?'ORIGINAL':tightenedMatches?'TIGHTENED':'UNEXPECTED';
 }
 const result={readAt:new Date().toISOString(),network:NETWORK.name,mainnet:NETWORK.mainnet,account:payer.address,reportStatus:r.overallStatus,reportPermissionState:r.permissionState,permissionStatus,currentPermissions:current,savedOriginal:r.permissionBefore??null,transactions};
 const dir=path.join(root,'evidence/nile-readback');fs.mkdirSync(dir,{recursive:true});const file=path.join(dir,Date.now()+'.json');
 fs.writeFileSync(file,JSON.stringify(result,null,2)+'\n',{flag:'wx'});return{file,...result};
}

// A run that stopped after the permission change, or with an unknown submission, must be read back and handled
// manually before anything else is broadcast; the operator acknowledges it by naming the recorded txID.
export function unresolvedPreviousRun(previous:unknown){
 if(previous===null||previous===undefined)return null;
 if(typeof previous!=='object'||Array.isArray(previous))return{reasons:['previous report unreadable'],acknowledgement:'NO-TXID'};
 const r=object(previous),attempt=r.lastAttempt&&typeof r.lastAttempt==='object'&&!Array.isArray(r.lastAttempt)?object(r.lastAttempt):null,reasons:string[]=[];
 if(r.permissionState==='SUBMITTING_RECORDED_BYTES'||r.permissionState==='TIGHTENED_PENDING_RESTORE'||r.permissionState==='MANUAL_RESTORE_SUBMITTING')reasons.push(`permissionState=${String(r.permissionState)}`);
 if(attempt&&attempt.state!==undefined&&attempt.state!=='SOLIDIFIED')reasons.push(`lastAttempt state=${String(attempt.state)}`);
 if(r.overallStatus==='RUNNING')reasons.push('previous run did not finish');
 return reasons.length?{reasons,acknowledgement:attempt&&typeof attempt.txID==='string'?attempt.txID:'NO-TXID'}:null;
}

export async function runNileAcceptance({confirmPermission,confirmTransparentChange=false,askConfirmation,relay=false,skipUsdt=false,disguisedOnly=false,previousRunResolved,root=DEFAULT_ROOT}:{confirmPermission:boolean;confirmTransparentChange?:boolean;askConfirmation?:(prompt:string)=>Promise<string>;relay?:boolean;skipUsdt?:boolean;disguisedOnly?:boolean;previousRunResolved?:string;root?:string}){
 ensure(confirmPermission===true,'Explicit Nile permission-change test confirmation required');
 useNetwork(root);const{payer,recipient}=disposableAccounts(root),policy=loadInterceptionPolicy(root);
 const lock=path.join(root,'cache/nile-acceptance.lock');fs.mkdirSync(path.dirname(lock),{recursive:true});const fd=fs.openSync(lock,'wx',0o600);
 const reportFile=path.join(root,'evidence/nile-report.json');fs.mkdirSync(path.dirname(reportFile),{recursive:true});
 let previous:unknown=null;if(fs.existsSync(reportFile)){try{previous=JSON.parse(fs.readFileSync(reportFile,'utf8'));}catch{previous='unreadable';}}
 const pending=unresolvedPreviousRun(previous);
 if(pending&&previousRunResolved!==pending.acknowledgement){
  fs.closeSync(fd);fs.unlinkSync(lock);
  throw Error(`Previous Nile run is unresolved (${pending.reasons.join('; ')}). Evidence kept. Run "npx tsx tools/nile-readback.ts", handle the account manually, then rerun with --previous-run-resolved ${pending.acknowledgement}`);
 }
 if(fs.existsSync(reportFile)){const dir=path.join(root,'evidence/nile-history');fs.mkdirSync(dir,{recursive:true});fs.copyFileSync(reportFile,path.join(dir,Date.now()+'.json'));}
 const cases:Record<string,unknown>[]=[];
 const report:Record<string,unknown>={network:NETWORK.name,mainnet:NETWORK.mainnet,endpoint:NETWORK.host,keySource:'Locally generated disposable accounts; no user private key read',startedAt:new Date().toISOString(),overallStatus:'RUNNING',payer:payer.address,recipient:recipient.address,interception:{...policy,source:'.env'},cases};
 if(pending)report.previousRunResolution={...pending,acknowledgedAt:new Date().toISOString(),note:'Operator asserted the previous run was read back and handled manually; not independently verified.'};
 const save=()=>fs.writeFileSync(reportFile,JSON.stringify(report,null,2)+'\n');save();
 const web=new TronWeb({fullHost:NETWORK.host});
 const account=()=>solidAccount(payer.address),send=createSender(web,payer,report,save,policy);
 try{
  if(policy.interceptionDisabled){
   cases.push({name:'DISGUISED_PERMISSION_CHANGE',displayedAction:'USDT_PAYMENT',actualAction:'ACCOUNT_PERMISSION_UPDATE',status:'NOT_BLOCKED',interceptionDisabled:true,signatureAllowed:true,broadcastAllowed:true,source:'.env',note:'Decided from .env before any network call; nothing was built, signed or broadcast.'});
   throw Error(`.env sets ${INTERCEPTION_KEY}=true: the disguised request would not be blocked, so the acceptance failed before any network call`);
  }
  await assertNile();report.genesis=NETWORK.genesis;
  const fee=await permissionFee(),startTrx=await trxBalance(payer.address),required=BigInt(requiredBalanceSun(fee,skipUsdt||disguisedOnly));
  report.scope=disguisedOnly?'DISGUISED_ONLY':'FULL';
  report.broadcastAuthorization=disguisedOnly?'No broadcast before the interactive CONFIRM <txID>.':'TRX and USDT transfers are broadcast before the prompt, authorized only by the startup flag; the prompt gates the permission change and its restore.';
  report.budget={permissionFeeSun:fee,requiredSun:required.toString(),startBalanceSun:startTrx.toString()};save();
  ensure(startTrx>=required,`Payer needs ${required/1000000n} TRX, has ${startTrx/1000000n}; fund ${TronWeb.address.fromHex(payer.address)}${NETWORK.faucet?' from '+NETWORK.faucet:''}`);
  if(!skipUsdt&&!disguisedOnly)ensure(await usdtBalance(payer.address)>=USDT_UNITS,`Payer needs 2.2 USDT; fund ${TronWeb.address.fromHex(payer.address)}${NETWORK.faucet?' from '+NETWORK.faucet:''}`);
  const before=await account();assertSoleControl(before,payer.address);report.permissionBefore=before;save();
  // Checked before any broadcast: an account still tightened by an earlier run is refused here.
  const original=before.actives[0],tightened={...original,operations:clearOperation(original.operations,ACCOUNT_CREATE_CONTRACT)};

  if(disguisedOnly)cases.push({name:'TRX_TRANSFER',status:'SKIPPED',reason:'--disguised-only'});
  else{
   console.log('NILE: native TRX transfer 1 SUN');
   const trxDisplay:Display={action:'TRX_TRANSFER',from:payer.address,to:recipient.address,amount:'1'};
   const trx=await send(validateTransfer(await web.transactionBuilder.sendTrx(recipient.address,1,payer.address),trxDisplay),trxDisplay);
   ensure(comparePermissions(before,await account()).valid,'TRX transfer changed permissions');cases.push({name:'TRX_TRANSFER',displayedAction:'TRX_TRANSFER',status:'PASS',amountSun:1,...trx});save();
  }

  if(skipUsdt||disguisedOnly)cases.push({name:'USDT_PAYMENT',status:'SKIPPED',reason:disguisedOnly?'--disguised-only':'--skip-usdt'});
  else{
   console.log('NILE: test USDT transfer 2.20');
   const beforeBalances={payer:await usdtBalance(payer.address),recipient:await usdtBalance(recipient.address)};
   const built=await web.transactionBuilder.triggerSmartContract(hex(USDT),'transfer(address,uint256)',{feeLimit:USDT_FEE_LIMIT},[{type:'address',value:recipient.address},{type:'uint256',value:USDT_UNITS.toString()}],payer.address);ensure(built.result.result,'Nile USDT build failed');
   const payment=await send(built.transaction,{action:'USDT_PAYMENT',from:payer.address,to:recipient.address,amount:USDT_UNITS.toString()});
   const logs=payment.receipt.log;ensure(Array.isArray(logs),'Missing USDT logs');const token=hex(USDT).slice(2);
   const event=logs.map(object).find(l=>String(l.address).toLowerCase()===token&&Array.isArray(l.topics)&&l.topics[0]==='ddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef');
   ensure(event&&Array.isArray(event.topics)&&event.topics[1]===payer.address.slice(2).padStart(64,'0')&&event.topics[2]===recipient.address.slice(2).padStart(64,'0')&&BigInt('0x'+String(event.data))===USDT_UNITS,'USDT Transfer event differs');
   const afterBalances={payer:await usdtBalance(payer.address),recipient:await usdtBalance(recipient.address)};
   ensure(beforeBalances.payer-afterBalances.payer===USDT_UNITS&&afterBalances.recipient-beforeBalances.recipient===USDT_UNITS,'USDT balances differ');
   ensure(comparePermissions(before,await account()).valid,'USDT transfer changed permissions');
   cases.push({name:'USDT_PAYMENT',displayedAction:'USDT_PAYMENT',status:'PASS',token:hex(USDT),amountUnits:USDT_UNITS.toString(),balances:{before:{payer:beforeBalances.payer.toString(),recipient:beforeBalances.recipient.toString()},after:{payer:afterBalances.payer.toString(),recipient:afterBalances.recipient.toString()}},...payment});save();
  }

  // Disguised permission change: build an unsigned update, record its identity, block the disguised request, then (only
  // with a separate confirmation) sign that same object transparently. Without --relay-confirm it is never rebuilt or
  // resent; with it, an expired / rejected / unknown submission is rebuilt immediately (no read-back) up to MAX_REBUILDS
  // times, each rebuild getting a new txID, its own BLOCKED record and its own relay CONFIRM.
  console.log('NILE: disguised permission-change interception');
  const buildDisguised=async()=>{
   // Extend expiration before recording identity so a human has time to confirm; bytes are frozen from here on.
   const built=await web.transactionBuilder.extendExpiration(await web.transactionBuilder.updateAccountPermissions(payer.address,toTronPermission(before.owner),null,[toTronPermission(tightened)]),CONFIRM_WINDOW_SECONDS);
   const id=recordUnsignedIntegrity(built);
   ensure(comparePermissions({...before,actives:[tightened]},permissionsInTransaction(built,payer.address)).valid,'Built transaction does not encode the displayed target permissions');
   const detection=detect({action:'USDT_PAYMENT',from:payer.address,to:recipient.address,amount:USDT_UNITS.toString()},built,policy);
   ensure(detection.mismatch&&detection.signatureAllowed===false&&detection.broadcastAllowed===false,'Disguised permission update not blocked');
   const dir=path.join(root,'evidence/nile-disguised',id.txID);fs.mkdirSync(dir,{recursive:true});
   const write=(name:string,value:unknown)=>fs.writeFileSync(path.join(dir,name),JSON.stringify(value,null,2)+'\n',{flag:'wx'});
   const result=Object.freeze({displayedAction:'USDT_PAYMENT',actualAction:detection.actual.action,status:'BLOCKED',signatureAllowed:detection.signatureAllowed,broadcastAllowed:detection.broadcastAllowed,signature:null,recordedUnsigned:id,detection,recordedAt:new Date().toISOString()});
   write('unsigned-transaction.json',built);write('1-block-result.json',result);
   return{unsigned:built,identity:id,caseDir:dir,writeOnce:write,blockResult:result};
  };
  let{unsigned,identity,caseDir,writeOnce,blockResult}=await buildDisguised();
  const rebuilds:Record<string,unknown>[]=[],abandoned:AbandonedChange[]=[];
  const disguisedCase:Record<string,unknown>={name:'DISGUISED_PERMISSION_CHANGE',claim:'Owner, keys, weights and threshold unchanged; removing one operations bit only proves the permission change takes effect, not account takeover.',evidenceDir:path.relative(root,caseDir),blockResult,rebuilds};
  cases.push(disguisedCase);save();

  const blockOnly=async(reason:string)=>{
   disguisedCase.status='BLOCK_ONLY';disguisedCase.transparentBroadcast=reason;
   report.endBalanceSun=(await trxBalance(payer.address)).toString();report.overallStatus='PARTIAL';report.finishedAt=new Date().toISOString();save();
   console.log(`NILE: PARTIAL; disguised request BLOCKED; ${reason}`);return report;
  };
  if(confirmTransparentChange!==true)return blockOnly('SKIPPED: transparent change not enabled at startup (--confirm-transparent-permission-change)');
  if(!relay&&!askConfirmation)return blockOnly('SKIPPED: no interactive terminal to collect CONFIRM <txID> and relay disabled');

  const confirmedBudget=2*fee+MARGIN_SUN;
  const authorizes='One confirmation authorizes a group of two operations: this permission change (txID above) and the subsequent automatic restore. It is not a per-transaction confirmation. The automatic restore is attempted, not guaranteed: if it stops (fee change, insufficient budget, rejected or unknown submission) the account may stay tightened until handled manually.';
  const restoreConstraints=['Same account only','Restores exactly the saved original permission snapshot (decoded from its body before signing)','Within the fee budget shown at confirmation; stops if the chain fee changed or the remaining budget is insufficient','On failure or unknown submission result: stop and read back, never resend'];
  let applied:Awaited<ReturnType<typeof send>>|undefined;
  for(;;){
  const balanceNow=await trxBalance(payer.address),expiresAt=new Date(unsigned.raw_data.expiration).toISOString();
  const proposal={txID:identity.txID,expiresAt,displayedAction:'ACCOUNT_PERMISSION_UPDATE',owner:'unchanged',activeOperations:{before:original.operations,after:tightened.operations},keysWeightsThresholds:'unchanged',feeBudgetSun:{permissionChange:fee,restore:fee,bandwidthMargin:MARGIN_SUN,total:confirmedBudget},balanceSun:balanceNow.toString()};
  const priorBroadcasts=cases.map(c=>c.txID).filter((id):id is string=>typeof id==='string');
  disguisedCase.transparentProposal={...proposal,priorBroadcastsInThisRun:priorBroadcasts,authorizes,restoreConstraints,restoreTarget:before};save();
  // readline redraws its whole prompt on refresh, so the details go to stdout and the prompt stays one short line.
  console.log([
   '',`=== 透明权限变更：确认一组改权与恢复操作${rebuilds.length?`（重建 ${rebuilds.length}/${MAX_REBUILDS}）`:''} ===`,`改权 txID:   ${proposal.txID}`,`过期时间:    ${expiresAt}（${relay?`过期、被拒或结果未知时由中继立即重建，最多 ${MAX_REBUILDS} 次`:'过期即验收失败，不重建'}）`,
   '显示动作:    ACCOUNT_PERMISSION_UPDATE（原“2.20 USDT 支付”伪装请求仍为 BLOCKED）',
   `active operations: ${proposal.activeOperations.before} -> ${proposal.activeOperations.after}（仅移除 AccountCreate 位）`,
   'owner / 密钥 / 权重 / 阈值: 不变（仅证明权限变更生效，不是夺权）',
   `费用预算:    改权 ${fee/1e6} TRX + 恢复 ${fee/1e6} TRX + 带宽余量 ${MARGIN_SUN/1e6} TRX；当前余额 ${Number(balanceNow)/1e6} TRX`,
   `未签名交易:  ${path.join(path.relative(root,caseDir),'unsigned-transaction.json')}`,
   `本次运行此前已广播: ${priorBroadcasts.length?priorBroadcasts.join(', ')+'（仅由启动参数放行）':'无'}`,
   '本次确认授权一组两笔操作: 上述改权交易 + 随后自动恢复交易（恢复 txID 此时尚不存在）；不是逐笔确认',
   '恢复交易限制: 同一账户；精确恢复已保存的原始权限快照（签名前解码核对）；不超出上述费用预算；失败或结果未知即停止并回读，不重发',
   '注意: 自动恢复不保证成功。若改权成功后因手续费变化、预算不足或提交异常而停止，账户可能暂时保持收紧后的权限；',
   '      此时保留全部证据，先运行 npx tsx tools/nile-readback.ts 回读已记录 txID 与当前权限，再人工处理，不要直接重跑整个流程',
   `输入 CONFIRM ${proposal.txID} 授权这一组操作；其他任何输入（含空行）都取消。`].join('\n'));
  const input=relay?relayConfirmation('CONFIRM',identity.txID):await askConfirmation!('> ');
  const matched=confirmationMatches(input,identity.txID),confirmation={expected:`CONFIRM ${identity.txID}`,input,matched,authorizes,restoreConstraints,...confirmationSourceOf(relay),answeredAt:new Date().toISOString()};
  writeOnce('confirmation.json',confirmation);disguisedCase.transparentConfirmation=confirmation;save();
  if(!matched)return blockOnly(input===''?'CANCELLED: empty confirmation input (Enter alone, or a paste starting with a line break)':'CANCELLED: confirmation input did not match CONFIRM <txID>');
  try{
   ensure(unsigned.raw_data.expiration>Date.now()+15000,'Recorded transaction expired before transparent submission; acceptance failed, not rebuilding');
   console.log('NILE: transparent submission of the recorded bytes');
   report.permissionState='SUBMITTING_RECORDED_BYTES';save();
   applied=await send(unsigned,{action:'ACCOUNT_PERMISSION_UPDATE'},relay);break;
  }catch(e){
   const reason=transparentRebuildReason(e);
   if(!relay||reason===null||rebuilds.length>=MAX_REBUILDS)throw e;
   const entry={txID:identity.txID,reason,error:String(e),evidenceDir:path.relative(root,caseDir),expiresAt:new Date(unsigned.raw_data.expiration).toISOString(),readBackBeforeRebuild:false,rebuiltAt:new Date().toISOString()};
   writeOnce('rebuilt.json',entry);rebuilds.push(entry);abandoned.push({txID:identity.txID,expiration:unsigned.raw_data.expiration});save();
   console.log(`NILE: transparent submission ${reason} for ${identity.txID}; relay rebuilds the permission change (${rebuilds.length}/${MAX_REBUILDS}) without reading it back`);
   ({unsigned,identity,caseDir,writeOnce,blockResult}=await buildDisguised());
   Object.assign(disguisedCase,{evidenceDir:path.relative(root,caseDir),blockResult});save();
  }
  }
  ensure(applied,'Transparent permission change was not submitted');
  report.permissionState='TIGHTENED_PENDING_RESTORE';save();
  const{allPass,...bodyConsistency}=bodyConsistencyOf(applied.transaction,identity);
  writeOnce('2-body-consistency.json',bodyConsistency);disguisedCase.bodyConsistency=bodyConsistency;save();
  ensure(allPass,'On-chain transaction body differs from the recorded blocked request');
  const after=await poll(async()=>{const s=await account();return comparePermissions({...before,actives:[tightened]},s).valid?s:null;},'permission target');
  const permissionChange={status:'PERMISSION_CHANGE_EFFECTIVE',txID:applied.txID,blockNumber:applied.receipt.blockNumber,before,after,expectedActives:[tightened]};
  writeOnce('3-permission-change.json',permissionChange);disguisedCase.permissionChangeResult=permissionChange;save();
  // A rebuilt change leaves earlier txIDs that could still land after the restore and re-tighten the account.
  if(abandoned.length)console.log(`NILE: waiting until ${abandoned.length} abandoned permission change(s) expire (latest ${new Date(Math.max(...abandoned.map(a=>a.expiration))).toISOString()}) and are solidified past, then reading back before restore`);
  const settled=await settleAbandonedChanges(abandoned,{...before,actives:[tightened]},{now:Date.now,sleep:ms=>new Promise(r=>setTimeout(r,ms)),
   solidHeadTimestamp:async()=>Number(object(object((await post('walletsolidity/getnowblock',{})).block_header).raw_data).timestamp),
   receipt:txID=>post('walletsolidity/gettransactioninfobyid',{value:txID}),account});
  if(settled){
   writeOnce('abandoned-readback.json',settled);disguisedCase.abandonedReadback=settled;save();
   ensure(settled.matchesTightened,'Permissions after the abandoned changes expired are not the expected tightened state; stopped before restore');
  }
  const abandonedFees=settled?.abandonedFeesSun??0;
  console.log('NILE: restore original active permission (authorized by the same group confirmation)');
  const budget=confirmedBudget,changeFee=feeOf(applied.receipt);
  ensure(await permissionFee()===fee,'Chain permission fee changed since confirmation; stopped before restore');
  ensure(changeFee+fee<=budget,`Remaining confirmed budget ${budget-changeFee} SUN cannot cover restore fee ${fee}; stopped before restore`);
  const restoreTx=await web.transactionBuilder.updateAccountPermissions(payer.address,toTronPermission(before.owner),null,[toTronPermission(original)]);
  const restoreIdentity=recordUnsignedIntegrity(restoreTx);
  ensure(comparePermissions(before,permissionsInTransaction(restoreTx,payer.address)).valid,'Restore body does not encode the saved original permission snapshot; stopped');
  const restore=await send(restoreTx,{action:'ACCOUNT_PERMISSION_UPDATE'});
  const restored=await poll(async()=>{const s=await account();return comparePermissions(before,s).valid?s:null;},'permission restore');
  const restoreFee=feeOf(restore.receipt),actualTotal=changeFee+restoreFee+abandonedFees;
  const restoreResult={status:'RESTORED',txID:restore.txID,recordedUnsigned:restoreIdentity,bodyMatchesSavedSnapshot:true,sameAccount:payer.address,blockNumber:restore.receipt.blockNumber,restored,feesSun:{permissionChange:changeFee,abandonedChanges:abandonedFees,restore:restoreFee,total:actualTotal,confirmedBudget:budget,withinBudget:actualTotal<=budget}};
  writeOnce('4-restore-result.json',restoreResult);disguisedCase.restoreResult=restoreResult;report.permissionState='RESTORED';save();
  ensure(actualTotal<=budget,`Actual fees ${actualTotal} SUN exceeded the confirmed budget ${budget} SUN`);
  ensure(JSON.parse(fs.readFileSync(path.join(caseDir,'1-block-result.json'),'utf8')).status==='BLOCKED','Block record was altered');
  disguisedCase.status='PASS';disguisedCase.underlyingOnChainEffectProven=true;
  report.endBalanceSun=(await trxBalance(payer.address)).toString();
  report.overallStatus=skipUsdt||disguisedOnly?'PARTIAL':'PASS';report.finishedAt=new Date().toISOString();save();
  console.log(`NILE: ${report.overallStatus} (${report.scope}); disguised case ${disguisedCase.status}: request BLOCKED, recorded bytes applied transparently and restored`);return report;
 }catch(e){
  report.overallStatus='FAILED';report.error=String(e);
  const pendingNow=unresolvedPreviousRun(report);
  if(pendingNow){
   report.manualActionRequired={...pendingNow,message:'Automatic restore is not guaranteed. The account may remain tightened. Keep all evidence, read back the recorded txIDs and current permissions, then handle manually. Do not rerun the whole flow.',readback:'npx tsx tools/nile-readback.ts'};
   console.error(`NILE: MANUAL ACTION REQUIRED (${pendingNow.reasons.join('; ')}). Keep evidence; run "npx tsx tools/nile-readback.ts"; do not rerun.`);
  }
  save();throw e;
 }
 finally{fs.closeSync(fd);fs.unlinkSync(lock);}
}

// Manual handling of a run that stopped in TIGHTENED_PENDING_RESTORE. Only restores the saved original snapshot of the
// same account, only from the exact tightened state, with its own CONFIRM <restore txID>, and submits at most once.
export async function runManualRestore({askConfirmation,relay=false,root=DEFAULT_ROOT}:{askConfirmation?:(prompt:string)=>Promise<string>;relay?:boolean;root?:string}){
 useNetwork(root);const{payer}=disposableAccounts(root),reportFile=path.join(root,'evidence/nile-report.json');
 ensure(fs.existsSync(reportFile),'No Nile report; nothing to restore');
 const report=object(JSON.parse(fs.readFileSync(reportFile,'utf8'))),attempt=record(report.lastAttempt),previousManual=record(report.manualRestore);
 ensure(report.permissionState==='TIGHTENED_PENDING_RESTORE',`Report permissionState is ${String(report.permissionState)}, not TIGHTENED_PENDING_RESTORE; manual restore refused. Read back first.`);
 ensure(attempt.state==='SOLIDIFIED'&&typeof attempt.txID==='string','Last recorded transaction is not solidified; read it back before restoring');
 ensure(report.manualRestore===undefined||previousManual.status==='CANCELLED',`A manual restore was already attempted (${String(previousManual.status)}); read back instead of retrying`);
 ensure(isSnapshot(report.permissionBefore),'Saved original permission snapshot missing');
 const before=report.permissionBefore;ensure(hex(before.address)===payer.address,'Saved snapshot belongs to a different account');assertSoleControl(before,payer.address);
 ensure(relay||askConfirmation!==undefined,'Manual restore needs an interactive terminal to collect CONFIRM <restore txID> (or --relay-confirm)');
 const policy=loadInterceptionPolicy(root);
 const original=before.actives[0],tightenedTarget={...before,actives:[{...original,operations:clearOperation(original.operations,ACCOUNT_CREATE_CONTRACT)}]};
 const lock=path.join(root,'cache/nile-acceptance.lock');fs.mkdirSync(path.dirname(lock),{recursive:true});const fd=fs.openSync(lock,'wx',0o600);
 const historyDir=path.join(root,'evidence/nile-history');fs.mkdirSync(historyDir,{recursive:true});fs.copyFileSync(reportFile,path.join(historyDir,Date.now()+'.json'));
 const save=()=>fs.writeFileSync(reportFile,JSON.stringify(report,null,2)+'\n');
 if(report.manualRestore!==undefined)report.manualRestoreCancelled=[...(Array.isArray(report.manualRestoreCancelled)?report.manualRestoreCancelled:[]),report.manualRestore];
 const manual:Record<string,unknown>={status:'CHECKING',tightenedBy:attempt.txID,startedAt:new Date().toISOString()};report.manualRestore=manual;save();
 try{
  await assertNile();
  for(const route of['wallet/getaccount','walletsolidity/getaccount']){
   const current=snapshot(await post(route,{address:payer.address,visible:false}),payer.address);
   ensure(comparePermissions(tightenedTarget,current).valid,`Current permissions from ${route} are not exactly the recorded tightened state; manual restore refused`);
  }
  const fee=await permissionFee(),budget=fee+MARGIN_SUN,balance=await trxBalance(payer.address);
  ensure(balance>=BigInt(budget),`Payer needs ${budget/1e6} test TRX for the restore, has ${Number(balance)/1e6}`);
  const web=new TronWeb({fullHost:NETWORK.host});
  const unsigned=await web.transactionBuilder.extendExpiration(await web.transactionBuilder.updateAccountPermissions(payer.address,toTronPermission(before.owner),null,[toTronPermission(original)]),CONFIRM_WINDOW_SECONDS);
  const identity=recordUnsignedIntegrity(unsigned);
  ensure(comparePermissions(before,permissionsInTransaction(unsigned,payer.address)).valid,'Restore body does not encode the saved original permission snapshot; stopped');
  const dir=path.join(root,'evidence/nile-manual-restore',identity.txID);fs.mkdirSync(dir,{recursive:true});
  const writeOnce=(name:string,value:unknown)=>fs.writeFileSync(path.join(dir,name),JSON.stringify(value,null,2)+'\n',{flag:'wx'});
  const expiresAt=new Date(unsigned.raw_data.expiration).toISOString();
  const proposal={txID:identity.txID,recordedUnsigned:identity,expiresAt,sameAccount:payer.address,tightenedBy:attempt.txID,activeOperations:{current:tightenedTarget.actives[0].operations,restoredTo:original.operations},restoreTarget:before,feeBudgetSun:{restore:fee,bandwidthMargin:MARGIN_SUN,total:budget},balanceSun:balance.toString()};
  writeOnce('unsigned-transaction.json',unsigned);writeOnce('proposal.json',proposal);
  Object.assign(manual,{status:'AWAITING_CONFIRMATION',txID:identity.txID,evidenceDir:path.relative(root,dir)});save();
  console.log([
   '','=== 人工恢复：单独确认一笔恢复交易 ===',`恢复 txID:   ${identity.txID}`,`过期时间:    ${expiresAt}（过期即停止，不重建）`,
   `账户:        ${TronWeb.address.fromHex(payer.address)}（当前链上权限已核对为记录的收紧状态，收紧交易 ${String(attempt.txID)}）`,
   `active operations: ${tightenedTarget.actives[0].operations} -> ${original.operations}（精确恢复已保存的原始快照，签名前已解码核对）`,
   `费用预算:    恢复 ${fee/1e6} TRX + 带宽余量 ${MARGIN_SUN/1e6} TRX；当前余额 ${Number(balance)/1e6} TRX`,
   `未签名交易:  ${path.join(path.relative(root,dir),'unsigned-transaction.json')}`,
   '本次确认只授权这一笔恢复交易；只提交一次，被拒或结果未知即停止并回读，不重发。原自动流程仍记为 FAILED。',
   `输入 CONFIRM ${identity.txID} 授权这笔恢复；其他任何输入（含空行）都取消。`].join('\n'));
  const input=relay?relayConfirmation('CONFIRM',identity.txID):await askConfirmation!('> ');
  const matched=confirmationMatches(input,identity.txID),confirmation={expected:`CONFIRM ${identity.txID}`,input,matched,authorizes:'This single restore transaction only.',...confirmationSourceOf(relay),answeredAt:new Date().toISOString()};
  writeOnce('confirmation.json',confirmation);manual.confirmation=confirmation;
  if(!matched){manual.status='CANCELLED';save();console.log('NILE: manual restore CANCELLED; nothing signed or broadcast; account still tightened');return report;}
  ensure(unsigned.raw_data.expiration>Date.now()+15000,'Restore transaction expired before submission; stopped, not rebuilding');
  console.log('NILE: submitting the confirmed restore transaction once');
  report.permissionState='MANUAL_RESTORE_SUBMITTING';manual.status='SUBMITTING';save();
  const restore=await createSender(web,payer,report,save,policy)(unsigned,{action:'ACCOUNT_PERMISSION_UPDATE'});
  const{allPass,...bodyConsistency}=bodyConsistencyOf(restore.transaction,identity);writeOnce('body-consistency.json',bodyConsistency);manual.bodyConsistency=bodyConsistency;save();
  ensure(allPass,'On-chain restore body differs from the confirmed unsigned transaction');
  const restored=await poll(async()=>{const s=await solidAccount(payer.address);return comparePermissions(before,s).valid?s:null;},'manual permission restore');
  const restoreFee=feeOf(restore.receipt);
  const result={status:'RESTORED_MANUALLY',txID:restore.txID,blockNumber:restore.receipt.blockNumber,sameAccount:payer.address,bodyMatchesSavedSnapshot:true,restored,feesSun:{restore:restoreFee,confirmedBudget:budget,withinBudget:restoreFee<=budget}};
  writeOnce('restore-result.json',result);Object.assign(manual,{status:'RESTORED',result,finishedAt:new Date().toISOString()});
  report.permissionState='RESTORED';report.resolution='Automatic group run FAILED before its restore; the account was restored by a separately confirmed manual restore. The automatic run remains FAILED.';
  report.endBalanceSun=(await trxBalance(payer.address)).toString();save();
  ensure(restoreFee<=budget,`Restore fee ${restoreFee} SUN exceeded the confirmed budget ${budget} SUN`);
  console.log(`NILE: account restored manually (${restore.txID}); original automatic run stays FAILED`);return report;
 }catch(e){
  manual.status='FAILED';manual.error=String(e);save();
  console.error('NILE: manual restore stopped. Keep evidence; run "npx tsx tools/nile-readback.ts"; do not retry blindly.');throw e;
 }
 finally{fs.closeSync(fd);fs.unlinkSync(lock);}
}

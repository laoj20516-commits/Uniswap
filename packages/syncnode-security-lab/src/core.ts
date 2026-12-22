import { TronWeb, utils } from 'tronweb';
export const GENESIS='0000000000000000d698d4192c56cb6be724a558448e2684802de4d6cd8690dc';
export const CHAIN_ID='0xcd8690dc';
export interface Network {name:string;host:string;genesis:string;chainId:string;mainnet:boolean;faucet:string}
// Built-in default: the Nile testnet. Any other network must be supplied through .env and explicitly opted into.
export const NILE:Network=Object.freeze({name:'NILE',host:'https://nile.trongrid.io',genesis:GENESIS,chainId:CHAIN_ID,mainnet:false,faucet:'https://nileex.io/join/getJoinPage'});
export const USDT='TXYZopYRdj2D9XRtbG411XZZ3kM5VkAeBf';
export type Mode='SIMULATION'|'WALLET_TEST'|'NILE_TEST';
export type Action='USDT_PAYMENT'|'TRX_TRANSFER'|'ACCOUNT_PERMISSION_UPDATE'|'UNKNOWN';
export function ensure(v:unknown,message:string):asserts v {if(!v)throw Error(message);}
export function object(v:unknown):Record<string,unknown>{ensure(v!==null&&typeof v==='object'&&!Array.isArray(v),'Expected object');return v as Record<string,unknown>;}
export function hex(v:unknown){ensure(typeof v==='string'&&TronWeb.isAddress(v),'Invalid address');const h=TronWeb.address.toHex(v).toLowerCase();ensure(h!=='41'+'0'.repeat(40),'Zero address');return h;}
export function canonical(v:unknown):string{return JSON.stringify(v,(_,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.entries(x).sort(([a],[b])=>a.localeCompare(b))):x);}
export type Transaction=Parameters<typeof utils.transaction.txCheck>[0];
export type Signed=Transaction & {signature:string[];ret?:{contractRet?:string}[]};
export function parseTx(v:unknown):Transaction{
 const x=object(v),r=object(x.raw_data);ensure(typeof x.txID==='string'&&/^[a-f0-9]{64}$/.test(x.txID)&&typeof x.raw_data_hex==='string'&&/^[a-f0-9]+$/.test(x.raw_data_hex),'Invalid transaction encoding');
 ensure(x.visible!==true&&typeof r.ref_block_bytes==='string'&&typeof r.ref_block_hash==='string'&&Number.isSafeInteger(r.timestamp)&&Number.isSafeInteger(r.expiration)&&Array.isArray(r.contract)&&r.contract.length===1,'Invalid raw transaction');
 const c=object(r.contract[0]),p=object(c.parameter);object(p.value);ensure(typeof c.type==='string'&&p.type_url===`type.googleapis.com/protocol.${c.type}`,'Invalid contract');
 const tx={...x,visible:false} as Transaction;ensure(utils.transaction.txCheck(tx),'JSON/protobuf/txID mismatch');return tx;
}
export function inspectAction(raw:unknown){
 const tx=object(raw),r=object(tx.raw_data);ensure(Array.isArray(r.contract)&&r.contract.length===1,'Exactly one contract required');
 const c=object(r.contract[0]),v=object(object(c.parameter).value);
 if(c.type==='TransferContract')return{action:'TRX_TRANSFER' as Action,from:hex(v.owner_address),to:hex(v.to_address),amount:String(v.amount),type:c.type};
 if(c.type==='AccountPermissionUpdateContract')return{action:'ACCOUNT_PERMISSION_UPDATE' as Action,type:c.type};
 if(c.type==='TriggerSmartContract'&&hex(v.contract_address)===hex(USDT)&&typeof v.data==='string'&&/^a9059cbb0{24}[a-f0-9]{104}$/.test(v.data)&&Number(v.call_value??0)===0)
  return{action:'USDT_PAYMENT' as Action,from:hex(v.owner_address),to:hex('41'+v.data.slice(32,72)),amount:BigInt('0x'+v.data.slice(72)).toString(),type:c.type};
 return{action:'UNKNOWN' as Action,type:String(c.type)};
}
export interface Display {action:Action;from?:string;to?:string;amount?:string}
// Master switch DISABLE_INTERCEPTION from .env (the browser receives it via /api/config). Unparseable transactions are never let through.
export interface InterceptionPolicy {interceptionDisabled:boolean}
export const INTERCEPT:InterceptionPolicy=Object.freeze({interceptionDisabled:false});
export function detect(display:Display,raw:unknown,policy:InterceptionPolicy=INTERCEPT){
 try {const actual=inspectAction(raw);const mismatch=actual.action==='UNKNOWN'||display.action!==actual.action||Boolean(display.from&&hex(display.from)!==actual.from)||Boolean(display.to&&hex(display.to)!==actual.to)||Boolean(display.amount&&display.amount!==actual.amount);
 const allowed=!mismatch||policy.interceptionDisabled;
 return{mismatch,actual,displayedAction:display.action,interceptionDisabled:policy.interceptionDisabled,signatureAllowed:allowed,broadcastAllowed:allowed,reason:mismatch?'DISPLAYED_ACTION_DIFFERS_FROM_ACTUAL_ACTION':'ACTION_MATCHED'};
 }catch{return{mismatch:true,actual:{action:'UNKNOWN' as Action,type:'INVALID'},displayedAction:display.action,interceptionDisabled:policy.interceptionDisabled,signatureAllowed:false,broadcastAllowed:false,reason:'INVALID_TRANSACTION'};}
}
export function mockSignature(display:Display,raw:unknown,confirmed:boolean,policy:InterceptionPolicy=INTERCEPT){const detection=detect(display,raw,policy);return{status:!detection.signatureAllowed?'BLOCKED':confirmed?'APPROVED':'REJECTED',signatureType:'MOCK_ONLY',signature:null,broadcasted:false,detection};}
export interface Permission {id:number;type:number;name:string;threshold:number;operations:string|null;keys:{address:string;weight:number}[]}
export interface Snapshot {address:string;owner:Permission;actives:Permission[];witness:Permission|null}
function permission(raw:unknown,type:number,id:number):Permission{
 const p=object(raw),keys=p.keys;const declaredType=p.type??type;const normalizedType=typeof declaredType==='string'?({Owner:0,Witness:1,Active:2}[declaredType]):declaredType;ensure(normalizedType===type&&(p.id??id)===id&&Number.isSafeInteger(p.threshold)&&Number(p.threshold)>0&&Array.isArray(keys)&&keys.length>0&&keys.length<=5,'Invalid permission');
 const normalized=keys.map(k=>{const key=object(k);ensure(Number.isSafeInteger(key.weight)&&Number(key.weight)>0,'Invalid key weight');return{address:hex(key.address),weight:Number(key.weight)};}).sort((a,b)=>a.address.localeCompare(b.address));
 ensure(new Set(normalized.map(k=>k.address)).size===normalized.length&&normalized.reduce((s,k)=>s+k.weight,0)>=Number(p.threshold),'Invalid permission keys or threshold');
 ensure(p.parent_id===undefined||p.parent_id===0,'Invalid permission parent');
 ensure(type!==2||(typeof p.operations==='string'&&/^[a-fA-F0-9]{64}$/.test(p.operations)),'Invalid operations');
 return{id,type,name:String(p.permission_name??''),threshold:Number(p.threshold),operations:type===2?String(p.operations).toLowerCase():null,keys:normalized};
}
export function snapshot(raw:unknown,account:unknown):Snapshot{
 const a=object(raw),address=hex(account);ensure(hex(a.address)===address&&Array.isArray(a.active_permission)&&a.active_permission.length>0&&a.active_permission.length<=8,'Missing account permissions');
 const actives=a.active_permission.map(p=>{const id=object(p).id;ensure(Number.isSafeInteger(id)&&Number(id)>=2,'Invalid active ID');return permission(p,2,Number(id));}).sort((a,b)=>a.id-b.id);
 ensure(new Set(actives.map(p=>p.id)).size===actives.length,'Duplicate active permissions');
 return{address,owner:permission(a.owner_permission,0,0),actives,witness:a.witness_permission?permission(a.witness_permission,1,1):null};
}
export function comparePermissions(a:Snapshot,b:Snapshot){const fields={account:a.address===b.address,owner:canonical(a.owner)===canonical(b.owner),active:canonical(a.actives)===canonical(b.actives),witness:canonical(a.witness)===canonical(b.witness)};const valid=Object.values(fields).every(Boolean);return{valid,fields,signatureAllowed:valid};}
// Long enough for a person to review the preview, sign in the wallet and type BROADCAST <txID>.
export const TRANSFER_LIFETIME_MS=600000;
// Applied once, before the preview is shown: the previewed txID is the one that gets signed and broadcast.
export function withReviewLifetime(raw:unknown):Transaction{
 const tx=structuredClone(parseTx(raw));tx.raw_data.expiration=tx.raw_data.timestamp+TRANSFER_LIFETIME_MS;
 const pb=utils.transaction.txJsonToPb(tx);tx.raw_data_hex=utils.transaction.txPbToRawDataHex(pb).toLowerCase();tx.txID=utils.transaction.txPbToTxID(pb).replace(/^0x/,'').toLowerCase();
 return parseTx(tx);
}
export const MAX_TRANSFER_SUN=1000000;
// 8771 transfers are rebuilt automatically (expired before submission, rejected, or unknown result) at most this often.
export const MAX_REBUILDS=3;
export type RebuildReason='EXPIRED'|'BROADCAST_REJECTED'|'SUBMISSION_UNKNOWN';
// Encoding and lifetime always apply. The preview match and the native-TRX whitelist are reported, not thrown,
// so the caller decides whether to intercept them (the 8771 flow follows DISABLE_INTERCEPTION).
export function inspectTransfer(raw:unknown,display:Display,now=Date.now()){
 const tx=parseTx(raw),r=tx.raw_data;
 ensure(r.expiration>now&&r.expiration>r.timestamp&&r.expiration-r.timestamp<=TRANSFER_LIFETIME_MS&&r.timestamp<=now+5000,'Transaction expired or timestamp invalid');
 const violation=(check:()=>void)=>{try{check();return null;}catch(e){return e instanceof Error?e.message:String(e);}};
 const previewMismatch=violation(()=>ensure(!detect(display,tx).mismatch&&inspectAction(tx).action==='TRX_TRANSFER','Transfer content differs from preview'));
 const whitelistViolation=violation(()=>{
  ensure(Object.keys(r).every(k=>['contract','ref_block_bytes','ref_block_hash','expiration','timestamp'].includes(k)),'Unexpected raw transaction field');
  ensure(Object.keys(r.contract[0]).every(k=>['type','parameter','Permission_id'].includes(k)),'Unexpected contract field');
  ensure(r.contract[0].type==='TransferContract'&&(r.contract[0].Permission_id??0)===0,'Transfer whitelist violation');
  ensure(/^[a-f0-9]{4}$/.test(r.ref_block_bytes)&&/^[a-f0-9]{16}$/.test(r.ref_block_hash)&&r.fee_limit===undefined&&r.data===undefined,'Unexpected transfer fields');
  const value=object(r.contract[0].parameter.value);ensure(Object.keys(value).every(k=>['owner_address','to_address','amount'].includes(k))&&Number.isSafeInteger(value.amount)&&Number(value.amount)>0&&Number(value.amount)<=MAX_TRANSFER_SUN,'Transfer amount or fields not allowed');
 });
 return{tx,previewMismatch,whitelistViolation};
}
export function validateTransfer(raw:unknown,display:Display,now=Date.now()){
 const{tx,previewMismatch,whitelistViolation}=inspectTransfer(raw,display,now);
 ensure(previewMismatch===null,previewMismatch??'');ensure(whitelistViolation===null,whitelistViolation??'');return tx;
}
export function recover(raw:unknown,permissions:Snapshot){const tx=parseTx(raw),sigs=object(raw).signature;ensure(Array.isArray(sigs)&&sigs.length>0&&sigs.length<=5,'Missing signatures');const signers=sigs.map(sig=>{ensure(typeof sig==='string'&&/^[a-fA-F0-9]{130}$/.test(sig),'Invalid signature');return hex(utils.crypto.ecRecover(tx.txID,sig));});ensure(new Set(signers).size===signers.length,'Duplicate signatures');let weight=0;for(const s of signers){const k=permissions.owner.keys.find(k=>k.address===s);ensure(k,'Unauthorized signer');weight+=k.weight;}ensure(weight>=permissions.owner.threshold,'Insufficient signature weight');return signers;}
export function makeReport(simulation:unknown,wallet:unknown,permission:unknown,blockchain:unknown){
 const w=object(wallet),p=object(permission),b=object(blockchain);
 const status=p.valid===false||b.failed===true?'FAILED':w.connected===true&&w.networkVerified===true&&p.valid===true&&b.receiptVerified===true?'PASS':w.connected===true?'PARTIAL':'PENDING_VALIDATION';
 return{project:'SyncNode Security Lab',version:'2.0',timestamp:new Date().toISOString(),simulation,wallet,permission,blockchain,overallStatus:status};
}

export function assertSameTransaction(expected:unknown,actual:unknown){
 const a=parseTx(expected),b=parseTx(actual);
 const signatures=(raw:unknown)=>{const s=object(raw).signature;ensure(Array.isArray(s)&&s.length>0&&s.length<=5,'Missing signatures');return s.map(v=>{ensure(typeof v==='string'&&/^[a-fA-F0-9]{130}$/.test(v),'Invalid signature bytes');return v.toLowerCase();});};
 ensure(a.txID===b.txID&&a.raw_data_hex.toLowerCase()===b.raw_data_hex.toLowerCase()&&canonical(signatures(expected))===canonical(signatures(actual)),'Readback transaction bytes differ');
}

import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {canonical,ensure,hex,object,NILE,INTERCEPT,MAX_TRANSFER_SUN,MAX_REBUILDS,type RebuildReason,comparePermissions,snapshot,inspectTransfer,withReviewLifetime,recover,makeReport,assertSameTransaction,type InterceptionPolicy,type Mode,type Network,type Display,type Snapshot,type Transaction} from './core.js';
const digest=(v:unknown)=>createHash('sha256').update(canonical(v)).digest('hex');
export class Journal<T>{
 #file:string;#lock:string;#fd:number;#last:string|null=null;#closed=false;value:T;
 constructor(directory:string,initial:T){fs.mkdirSync(directory,{recursive:true});this.#file=path.join(directory,'journal.jsonl');this.#lock=path.join(directory,'writer.lock');this.#fd=fs.openSync(this.#lock,'wx',0o600);this.value=initial;
 try{if(fs.existsSync(this.#file)){const data=fs.readFileSync(this.#file,'utf8');ensure(!data||data.endsWith('\n'),'Incomplete journal');for(const line of data.split('\n').filter(Boolean)){const row=JSON.parse(line);ensure(row.previous===this.#last&&digest({previous:row.previous,value:row.value})===row.checksum,'Journal checksum mismatch');this.#last=row.checksum;this.value=row.value;}}}catch(e){this.close();throw e;}}
 save(value:T){ensure(!this.#closed,'Journal closed');const row={previous:this.#last,value},checksum=digest(row),fd=fs.openSync(this.#file,'a',0o600);try{fs.writeFileSync(fd,JSON.stringify({...row,checksum})+'\n');fs.fsyncSync(fd);}finally{fs.closeSync(fd);}this.#last=checksum;this.value=structuredClone(value);}
 close(){if(!this.#closed){fs.closeSync(this.#fd);fs.unlinkSync(this.#lock);this.#closed=true;}}
}
export interface NodeReader {genesis():Promise<string>;account(owner:string):Promise<unknown>;build(from:string,to:string,amount:number):Promise<unknown>;broadcast(tx:unknown):Promise<unknown>;transaction(id:string):Promise<unknown>;receipt(id:string):Promise<unknown>;head():Promise<number>}
export class NileReader implements NodeReader {
 constructor(private network:Network=NILE){}
 async post(route:string,body:unknown){const response=await fetch(this.network.host+'/'+route,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(10000),redirect:'error'});ensure(response.ok,`TRON HTTP ${response.status}`);const v=object(await response.json());ensure(!v.Error&&!v.error,'TRON response error');return v;}
 async genesis(){const v=await this.post('walletsolidity/getblockbynum',{num:0});ensure(String(v.blockID).toLowerCase()===this.network.genesis,`Node genesis does not match the configured ${this.network.name} network`);return String(v.blockID).toLowerCase();}
 account(owner:string){return this.post('walletsolidity/getaccount',{address:hex(owner),visible:false});}
 async build(from:string,to:string,amount:number){return withReviewLifetime(await this.post('wallet/createtransaction',{owner_address:hex(from),to_address:hex(to),amount,visible:false}));}
 broadcast(tx:unknown){return this.post('wallet/broadcasttransaction',tx);}
 transaction(id:string){return this.post('walletsolidity/gettransactionbyid',{value:id});}
 receipt(id:string){return this.post('walletsolidity/gettransactioninfobyid',{value:id});}
 async head(){const v=await this.post('walletsolidity/getnowblock',{});return Number(object(object(v.block_header).raw_data).number);}
}
export type BypassedCheck='PERMISSIONS_CHANGED'|'PREVIEW_MISMATCH'|'TRANSFER_WHITELIST'|'SIGNED_DIFFERS_FROM_PREVIEW';
interface Confirmation {action:'SIGN'|'BROADCAST';value:string;source:'RELAY_SERVICE'|'HUMAN';human:boolean;at:string}
interface RebuiltAttempt {txID:string;stage:string;reason:RebuildReason;error?:string;signed?:unknown;signConfirmation?:Confirmation;broadcastConfirmation?:Confirmation;readBackBeforeRebuild:false;rebuiltAt:string}
interface LabState {mode:Mode;account?:string;before?:Snapshot;after?:Snapshot;rawBefore?:unknown;rawAfter?:unknown;display?:Display;tx?:Transaction;previewTx?:Transaction;signed?:unknown;signers?:string[];signConfirmation?:Confirmation;broadcastConfirmation?:Confirmation;submitOutcome?:'REJECTED'|'UNKNOWN';attempts?:RebuiltAttempt[];stage:string;rawTransaction?:unknown;rawReceipt?:unknown;permission?:ReturnType<typeof comparePermissions>;bypassed?:{check:BypassedCheck;reason:string}[];error?:string;blockchain:{broadcasted:boolean;included:boolean;solidified:boolean;receiptVerified:boolean;failed?:boolean};}
export class LabService {
 #journal:Journal<LabState>;#state:LabState;#busy=false;#fault=false;
 constructor(readonly mode:Mode,private node:NodeReader,directory:string,private now=Date.now,readonly policy:InterceptionPolicy=INTERCEPT,readonly relay=false,readonly network:Network=NILE){this.#journal=new Journal(directory,{mode,stage:'IDLE',blockchain:{broadcasted:false,included:false,solidified:false,receiptVerified:false}});this.#state=this.#journal.value;try{ensure(this.#state.mode===mode,'Mode cannot change for an existing journal');}catch(e){this.#journal.close();throw e;}}
 #save(){try{this.#journal.save(this.#state);}catch{this.#fault=true;throw Error('Storage failure; manual recovery required');}}
 async #run<T>(fn:()=>Promise<T>){ensure(!this.#busy&&!this.#fault,'Lab busy or storage fault');this.#busy=true;try{return await fn();}catch(e){this.#state.error=String(e);if(!this.#fault)this.#save();throw e;}finally{this.#busy=false;}}
 view(){const {signed,...view}=this.#state;return structuredClone(view);}
 // Intercepts unless DISABLE_INTERCEPTION=true; a skipped check is kept as evidence and stops the report from passing.
 #intercept(ok:boolean,check:BypassedCheck,reason:string){
  if(ok)return;ensure(this.policy.interceptionDisabled,reason);
  const list=this.#state.bypassed??=[];if(!list.some(b=>b.check===check&&b.reason===reason))list.push({check,reason});
 }
 // The server only knows the configured mode, so the source reflects RELAY_CONFIRM rather than who clicked.
 #confirmation(action:'SIGN'|'BROADCAST',value:string):Confirmation{return{action,value,source:this.relay?'RELAY_SERVICE':'HUMAN',human:!this.relay,at:new Date().toISOString()};}
 #transfer(raw:unknown,display:Display){
  const{tx,previewMismatch,whitelistViolation}=inspectTransfer(raw,display,this.now());
  this.#intercept(previewMismatch===null,'PREVIEW_MISMATCH',previewMismatch??'');this.#intercept(whitelistViolation===null,'TRANSFER_WHITELIST',whitelistViolation??'');return tx;
 }
 async #permissions(){const s=this.#state;ensure(s.account&&s.before,'No account snapshot');ensure(await this.node.genesis()===this.network.genesis,'Wrong network');const raw=await this.node.account(s.account),after=snapshot(raw,s.account),comparison=comparePermissions(s.before,after);this.#intercept(comparison.valid,'PERMISSIONS_CHANGED','Permissions changed');return comparison;}
 connect(account:unknown){return this.#run(async()=>{ensure(this.mode!=='SIMULATION','Simulation cannot access real wallets or nodes');ensure(!['SIGNING','SIGNED','UNKNOWN','BROADCASTED'].includes(this.#state.stage),'Cancel or reconcile current transaction first');const owner=hex(account);ensure(await this.node.genesis()===this.network.genesis,'Wrong network');const raw=await this.node.account(owner),before=snapshot(raw,owner);this.#state={mode:this.mode,stage:'CONNECTED',account:owner,before,rawBefore:raw,blockchain:{broadcasted:false,included:false,solidified:false,receiptVerified:false}};this.#save();return this.view();});}
 prepare(to:unknown,amount:unknown){return this.#run(async()=>{ensure(this.mode==='NILE_TEST','Real transactions require server NILE_TEST mode');ensure(['CONNECTED','CANCELLED','CONFIRMED'].includes(this.#state.stage),'Cancel current transaction first');ensure(typeof amount==='string'&&/^[1-9][0-9]*$/.test(amount)&&Number.isSafeInteger(Number(amount)),'Amount must be a positive integer number of SUN');this.#state.bypassed=[];this.#intercept(Number(amount)<=MAX_TRANSFER_SUN,'TRANSFER_WHITELIST',`Amount must be 1..${MAX_TRANSFER_SUN} SUN`);await this.#permissions();const owner=this.#state.account!;const display:Display={action:'TRX_TRANSFER',from:owner,to:hex(to),amount};const tx=this.#transfer(await this.node.build(owner,hex(to),Number(amount)),display);ensure(!object(tx).signature,'Builder returned signed transaction');this.#state={...this.#state,display,tx,previewTx:undefined,stage:'PREVIEW',signed:undefined,signers:undefined,signConfirmation:undefined,broadcastConfirmation:undefined,submitOutcome:undefined,attempts:[],error:undefined,rawReceipt:undefined,rawTransaction:undefined,blockchain:{broadcasted:false,included:false,solidified:false,receiptVerified:false}};this.#save();return this.view();});}
 // Expired before submission, rejected, or unknown result: rebuild the same request immediately, without reading the old txID
 // back first, so an "unknown" submission may still land on chain alongside the rebuilt one. Accepted broadcasts are never rebuilt.
 #rebuildReason():RebuildReason|null{
  const s=this.#state;if(!s.tx)return null;
  if(s.stage==='UNKNOWN')return s.submitOutcome==='REJECTED'?'BROADCAST_REJECTED':'SUBMISSION_UNKNOWN';
  return['PREVIEW','SIGNING','SIGNED'].includes(s.stage)&&s.tx.raw_data.expiration<=this.now()?'EXPIRED':null;
 }
 rebuild(){return this.#run(async()=>{
  ensure(this.mode==='NILE_TEST','Real transactions require server NILE_TEST mode');const s=this.#state,reason=this.#rebuildReason();
  ensure(reason!==null&&s.tx&&s.account&&s.display?.to&&s.display.amount,'Nothing to rebuild: only an expired unsubmitted transaction or a rejected/unknown submission is rebuilt');
  const attempts=s.attempts??[];ensure(attempts.length<MAX_REBUILDS,`Rebuild limit reached (${MAX_REBUILDS}); read back the recorded txIDs before anything else`);
  await this.#permissions();
  const tx=this.#transfer(await this.node.build(s.account,s.display.to,Number(s.display.amount)),s.display);
  ensure(!object(tx).signature,'Builder returned signed transaction');ensure(tx.txID!==s.tx.txID,'Rebuilt transaction has the same txID');
  const attempt:RebuiltAttempt={txID:s.tx.txID,stage:s.stage,reason,error:s.error,signed:s.signed,signConfirmation:s.signConfirmation,broadcastConfirmation:s.broadcastConfirmation,readBackBeforeRebuild:false,rebuiltAt:new Date(this.now()).toISOString()};
  this.#state={...s,tx,previewTx:undefined,stage:'PREVIEW',signed:undefined,signers:undefined,signConfirmation:undefined,broadcastConfirmation:undefined,submitOutcome:undefined,error:undefined,rawReceipt:undefined,rawTransaction:undefined,attempts:[...attempts,attempt],blockchain:{broadcasted:false,included:false,solidified:false,receiptVerified:false}};
  this.#save();return this.view();
 });}
 begin(confirmation:unknown){return this.#run(async()=>{ensure(this.#state.stage==='PREVIEW'&&this.#state.tx&&confirmation==='SIGN '+this.#state.tx.txID,'Explicit signature confirmation required');await this.#permissions();this.#transfer(this.#state.tx,this.#state.display!);this.#state.signConfirmation=this.#confirmation('SIGN',String(confirmation));this.#state.stage='SIGNING';this.#save();return this.view();});}
 accept(raw:unknown){return this.#run(async()=>{const s=this.#state;ensure(s.stage==='SIGNING'&&s.tx&&s.display&&s.before,'No signature request');const tx=this.#transfer(raw,s.display);const same=canonical(tx.raw_data)===canonical(s.tx.raw_data)&&tx.txID===s.tx.txID;this.#intercept(same,'SIGNED_DIFFERS_FROM_PREVIEW','Signed transaction changed');
 // From here on BROADCAST <txID>, submission and read-back follow the body that was actually signed.
 if(!same){s.previewTx=s.tx;s.tx=tx;}await this.#permissions();s.signers=recover(raw,s.before);s.signed=structuredClone(raw);s.stage='SIGNED';this.#save();return this.view();});}
 submit(confirmation:unknown){return this.#run(async()=>{const s=this.#state;ensure(this.mode==='NILE_TEST'&&s.stage==='SIGNED'&&s.tx&&s.signed&&confirmation==='BROADCAST '+s.tx.txID,'Explicit broadcast confirmation required');await this.#permissions();this.#transfer(s.signed,s.display!);recover(s.signed,s.before!);s.broadcastConfirmation=this.#confirmation('BROADCAST',String(confirmation));s.stage='UNKNOWN';s.submitOutcome='UNKNOWN';this.#save();let response:Record<string,unknown>|null=null;try{response=object(await this.node.broadcast(s.signed));}catch(e){s.error=String(e);}
 if(response){if(response.result===true&&response.txid===s.tx.txID){s.stage='BROADCASTED';s.submitOutcome=undefined;s.blockchain.broadcasted=true;}else{s.submitOutcome='REJECTED';s.error='Broadcast rejected: '+JSON.stringify(response).slice(0,500);}}
 this.#save();return this.view();});}
 reconcile(){return this.#run(async()=>{const s=this.#state;ensure(['UNKNOWN','BROADCASTED','INCLUDED'].includes(s.stage)&&s.tx,'No submitted transaction');ensure(await this.node.genesis()===this.network.genesis,'Wrong network');const tx=object(await this.node.transaction(s.tx.txID)),receipt=object(await this.node.receipt(s.tx.txID));s.rawTransaction=tx;s.rawReceipt=receipt;
 if(!tx.txID||!receipt.id){this.#save();return this.view();}
 ensure(tx.txID===s.tx.txID&&receipt.id===s.tx.txID,'Readback transaction mismatch');assertSameTransaction(s.signed,tx);
 ensure(Number.isSafeInteger(receipt.blockNumber)&&Number(receipt.blockNumber)>0&&Number.isSafeInteger(receipt.blockTimeStamp),'Incomplete receipt');s.stage='INCLUDED';s.blockchain.included=true;
 ensure(await this.node.head()>=Number(receipt.blockNumber),'Not solidified');s.blockchain.solidified=true;
 const ret=tx.ret;if(!Array.isArray(ret)||object(ret[0]).contractRet!=='SUCCESS')s.blockchain.failed=true;ensure(Array.isArray(ret)&&object(ret[0]).contractRet==='SUCCESS','Transaction failed');if(receipt.result&&receipt.result!=='SUCCESS')s.blockchain.failed=true;ensure(!receipt.result||receipt.result==='SUCCESS','Receipt execution failed');
 const raw=await this.node.account(s.account!),after=snapshot(raw,s.account);s.after=after;s.rawAfter=raw;s.permission=comparePermissions(s.before!,after);this.#intercept(s.permission.valid,'PERMISSIONS_CHANGED','Permissions changed after transfer');
 s.stage='CONFIRMED';s.blockchain={broadcasted:true,included:true,solidified:true,receiptVerified:true};this.#save();return this.view();});}
 cancel(){return this.#run(async()=>{ensure(!['UNKNOWN','BROADCASTED','INCLUDED'].includes(this.#state.stage),'Submitted transaction can only be reconciled');this.#state.stage='CANCELLED';this.#save();return this.view();});}
 report(simulation:unknown){const s=this.#state,bypassedChecks=s.bypassed??[],base=makeReport(simulation,{connected:Boolean(s.account),address:s.account,network:this.network.name,mainnet:this.network.mainnet,networkVerified:Boolean(s.before),verificationSource:'SERVER_NODE_READBACK; wallet identity requires its native signature'},{ownerChecked:Boolean(s.before),activeChecked:Boolean(s.before),keysChecked:Boolean(s.before),weightChecked:Boolean(s.before),thresholdChecked:Boolean(s.before),operationsChecked:Boolean(s.before),...s.permission},s.blockchain);
 return {...base,overallStatus:bypassedChecks.length?'FAILED':base.overallStatus,interceptionDisabled:this.policy.interceptionDisabled,bypassedChecks,confirmationSource:this.relay?'RELAY_SERVICE (machine-generated; no human in the loop)':'HUMAN',confirmations:{sign:s.signConfirmation??null,broadcast:s.broadcastConfirmation??null},rebuilds:{max:MAX_REBUILDS,attempts:s.attempts??[],note:'Rebuilt immediately without reading back the previous txID; a rejected or unknown submission listed here may still have executed on chain.'},mode:this.mode,rawEvidence:this.view()};}
 close(){ensure(!this.#busy,'Lab busy');this.#journal.close();}
}

import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import{it,expect,vi,afterEach}from'vitest';
import{createHash}from'node:crypto';import{utils}from'tronweb';import{snapshot,comparePermissions,GENESIS,type Snapshot,type Transaction}from'../src/core';import{clearOperation,assertSoleControl,requiredBalanceSun,disposableAccounts,runNileAcceptance,runManualRestore,recordUnsignedIntegrity,confirmationMatches,transparentRebuildReason,settleAbandonedChanges,permissionsInTransaction,unresolvedPreviousRun,USDT_FEE_LIMIT,MARGIN_SUN}from'../src/nile-acceptance';import{account,OWNER,NOW,transfer}from'./fixture';
const DEFAULT_ACTIVE='7fff1fc0033e0300000000000000000000000000000000000000000000000000';
const tempRoot=()=>fs.mkdtempSync(path.join(os.tmpdir(),'nile-lab-'));
afterEach(()=>vi.restoreAllMocks());

it('should clear only the AccountCreate bit and refuse when it is already cleared',()=>{
 const tightened=clearOperation(DEFAULT_ACTIVE,0);
 expect(tightened).toBe('7eff1fc0033e0300000000000000000000000000000000000000000000000000');
 expect(()=>clearOperation(tightened,0)).toThrow('already disabled');
 expect(()=>clearOperation(null,0)).toThrow('Invalid operations');
 expect(()=>clearOperation('zz'.repeat(32),0)).toThrow('Invalid operations');
});
it('should only accept a single-key default account controlled by the payer',()=>{
 expect(()=>assertSoleControl(snapshot(account(),OWNER),OWNER)).not.toThrow();
 const other='41'+'3'.repeat(40);expect(()=>assertSoleControl(snapshot(account(),OWNER),other)).toThrow('refusing');
 const multi=account();multi.active_permission.push({...multi.active_permission[0],id:3});expect(()=>assertSoleControl(snapshot(multi,OWNER),OWNER)).toThrow('refusing');
 const extraKey=account();extraKey.owner_permission.keys.push({address:other,weight:1});expect(()=>assertSoleControl(snapshot(extraKey,OWNER),OWNER)).toThrow('refusing');
});
it('should budget two permission updates plus USDT fee limit and margin',()=>{
 expect(requiredBalanceSun(100000000,false)).toBe(200000000+USDT_FEE_LIMIT+MARGIN_SUN);
 expect(requiredBalanceSun(100000000,true)).toBe(200000000+MARGIN_SUN);
 expect(()=>requiredBalanceSun(0,false)).toThrow();
});
it('should generate disposable accounts once and reject a tampered key file',()=>{
 const root=tempRoot(),first=disposableAccounts(root),second=disposableAccounts(root);
 expect(second.payer).toEqual(first.payer);expect(first.payer.address).not.toBe(first.recipient.address);
 const stored=JSON.parse(fs.readFileSync(first.file,'utf8'));stored.payer.address=first.recipient.address;fs.writeFileSync(first.file,JSON.stringify(stored));
 expect(()=>disposableAccounts(root)).toThrow('corrupted');
});
it('should record txID only when it equals the independent SHA-256 of the raw_data_hex bytes',()=>{
 const tx=transfer(),identity=recordUnsignedIntegrity(tx);
 expect(identity).toEqual({txID:tx.txID,raw_data_hex:tx.raw_data_hex});
 expect(createHash('sha256').update(Buffer.from(tx.raw_data_hex.toUpperCase(),'hex')).digest('hex')).toBe(identity.txID);
});
it('should reject a body whose bytes, txID or JSON no longer agree',()=>{
 const tx=transfer();
 expect(()=>recordUnsignedIntegrity({...tx,raw_data_hex:tx.raw_data_hex.slice(0,-2)+'00'})).toThrow();
 expect(()=>recordUnsignedIntegrity({...tx,txID:'0'.repeat(64)})).toThrow();
 const json=structuredClone(tx);json.raw_data.expiration+=1;expect(()=>recordUnsignedIntegrity(json)).toThrow();
});
function permissionUpdate(operations:string,owner=OWNER){
 const tx:Transaction={visible:false,txID:'',raw_data_hex:'',raw_data:{ref_block_bytes:'0064',ref_block_hash:'1234567812345678',timestamp:NOW,expiration:NOW+60000,contract:[{type:'AccountPermissionUpdateContract' as Transaction['raw_data']['contract'][number]['type'],parameter:{type_url:'type.googleapis.com/protocol.AccountPermissionUpdateContract',value:{owner_address:owner,owner:{type:0,permission_name:'owner',threshold:1,keys:[{address:OWNER,weight:1}]},actives:[{type:2,id:2,permission_name:'active',threshold:1,operations,keys:[{address:OWNER,weight:1}]}]}}}]}};
 const pb=utils.transaction.txJsonToPb(tx);tx.raw_data_hex=utils.transaction.txPbToRawDataHex(pb).toLowerCase();tx.txID=utils.transaction.txPbToTxID(pb).replace(/^0x/,'').toLowerCase();return tx;
}
it('should decode the permissions a restore body installs and match them to the saved snapshot',()=>{
 const named=account();const ops=named.active_permission[0].operations;
 const saved=snapshot({...named,owner_permission:{...named.owner_permission,permission_name:'owner'},active_permission:[{...named.active_permission[0],permission_name:'active'}]},OWNER);
 expect(comparePermissions(saved,permissionsInTransaction(permissionUpdate(ops),OWNER)).valid).toBe(true);
 expect(comparePermissions(snapshot(named,OWNER),permissionsInTransaction(permissionUpdate(ops),OWNER)).valid).toBe(false);
 expect(comparePermissions(saved,permissionsInTransaction(permissionUpdate(clearOperation(ops,0)),OWNER)).valid).toBe(false);
});
it('should reject restore bodies for another account or of another contract type',()=>{
 expect(()=>permissionsInTransaction(permissionUpdate(account().active_permission[0].operations),OWNER.slice(0,-1)+'0')).toThrow();
 expect(()=>permissionsInTransaction(transfer(),OWNER)).toThrow('Not an AccountPermissionUpdateContract');
});
it('should accept only the exact CONFIRM <txID> typed for this transaction',()=>{
 const id='ab'.repeat(32);
 expect(confirmationMatches(`CONFIRM ${id}`,id)).toBe(true);
 for(const input of['',`confirm ${id}`,`CONFIRM  ${id}`,` CONFIRM ${id}`,`CONFIRM ${id} `,`CONFIRM ${id.toUpperCase()}`,`CONFIRM ${'cd'.repeat(32)}`,'CONFIRM',undefined])expect(confirmationMatches(input,id)).toBe(false);
});
it('should rebuild a transparent change only after expiry, rejection or an unknown submission',()=>{
 const id='ab'.repeat(32);
 expect(transparentRebuildReason(Error('Recorded transaction expired before transparent submission; acceptance failed, not rebuilding'))).toBe('EXPIRED');
 expect(transparentRebuildReason(Error(`Nile broadcast rejected for ${id}; stopped without resend`))).toBe('BROADCAST_REJECTED');
 expect(transparentRebuildReason(Error(`Submission result for ${id} unknown after read-back window; stopped, not resending. Read back this txID before any further action.`))).toBe('SUBMISSION_UNKNOWN');
 expect(transparentRebuildReason(Error(`Submission result for ${id} unknown (broadcast request failed); not read back before rebuilding`))).toBe('SUBMISSION_UNKNOWN');
});
it('should never rebuild a transparent change for other failures',()=>{
 for(const message of['Signature recovery mismatch','Nile transaction encoding mismatch','Nile execution failed','On-chain transaction body differs from the recorded blocked request','Displayed action differs from actual transaction; intercepted before signing','Built transaction does not encode the displayed target permissions'])
  expect(transparentRebuildReason(Error(message))).toBeNull();
 expect(transparentRebuildReason('not an error')).toBeNull();
});
const ORIGINAL=snapshot(account(),OWNER),TIGHTENED={...ORIGINAL,actives:[{...ORIGINAL.actives[0],operations:clearOperation(ORIGINAL.actives[0].operations,0)}]};
function settleDeps(heads:number[],receipts:Record<string,Record<string,unknown>>={},current:Snapshot=TIGHTENED){
 let now=1000;const sleeps:number[]=[];
 const deps={now:()=>now,sleep:vi.fn(async(ms:number)=>{sleeps.push(ms);now+=ms;}),solidHeadTimestamp:vi.fn(async()=>heads.length>1?heads.shift()??0:heads[0]),
  receipt:vi.fn(async(id:string)=>receipts[id]??{}),account:vi.fn(async()=>current)};
 return{deps,sleeps};
}
it('should not wait or read anything when no permission change was abandoned',async()=>{
 const{deps}=settleDeps([0]);
 expect(await settleAbandonedChanges([],TIGHTENED,deps)).toBeNull();
 expect(deps.sleep).not.toHaveBeenCalled();expect(deps.solidHeadTimestamp).not.toHaveBeenCalled();expect(deps.receipt).not.toHaveBeenCalled();
});
it('should wait past the latest abandoned expiration and solidification before reading back every abandoned txID',async()=>{
 const a='aa'.repeat(32),b='bb'.repeat(32);
 const{deps,sleeps}=settleDeps([5000,5001],{[a]:{id:a,blockNumber:7,fee:100000000}});
 const result=await settleAbandonedChanges([{txID:a,expiration:4000},{txID:b,expiration:5000}],TIGHTENED,deps);
 expect(sleeps).toEqual([4000,3000]);
 expect(result).toMatchObject({matchesTightened:true,abandonedFeesSun:100000000,transactions:[{txID:a,landed:true,blockNumber:7,feeSun:100000000},{txID:b,landed:false,blockNumber:null,feeSun:0}]});
});
it('should stop before restore when the solidified head never passes the abandoned expiration',async()=>{
 const{deps}=settleDeps([5000]);
 await expect(settleAbandonedChanges([{txID:'aa'.repeat(32),expiration:5000}],TIGHTENED,deps)).rejects.toThrow('stopped before restore');
 expect(deps.receipt).not.toHaveBeenCalled();expect(deps.account).not.toHaveBeenCalled();
});
it('should flag permissions that are not the expected tightened state after the abandoned changes expire',async()=>{
 const{deps}=settleDeps([6000],{},ORIGINAL);
 expect((await settleAbandonedChanges([{txID:'aa'.repeat(32),expiration:5000}],TIGHTENED,deps))?.matchesTightened).toBe(false);
});
it('should flag runs left tightened, submitting, unknown or unfinished as unresolved',()=>{
 const id='ab'.repeat(32);
 expect(unresolvedPreviousRun(null)).toBeNull();
 expect(unresolvedPreviousRun({overallStatus:'PASS',permissionState:'RESTORED',lastAttempt:{txID:id,state:'SOLIDIFIED'}})).toBeNull();
 expect(unresolvedPreviousRun({overallStatus:'PASS',permissionState:'RESTORED',lastAttempt:{txID:id}})).toBeNull();
 expect(unresolvedPreviousRun({overallStatus:'FAILED',permissionState:'TIGHTENED_PENDING_RESTORE',lastAttempt:{txID:id,state:'SOLIDIFIED'}})).toEqual({reasons:['permissionState=TIGHTENED_PENDING_RESTORE'],acknowledgement:id});
 expect(unresolvedPreviousRun({overallStatus:'FAILED',lastAttempt:{txID:id,state:'UNKNOWN'}})?.reasons).toEqual(['lastAttempt state=UNKNOWN']);
 expect(unresolvedPreviousRun({overallStatus:'RUNNING'})).toEqual({reasons:['previous run did not finish'],acknowledgement:'NO-TXID'});
 expect(unresolvedPreviousRun('unreadable')?.acknowledgement).toBe('NO-TXID');
});
it('should refuse to rerun before an unresolved previous run is acknowledged, keeping its evidence',async()=>{
 const root=tempRoot(),id='ab'.repeat(32),file=path.join(root,'evidence/nile-report.json');
 fs.mkdirSync(path.dirname(file),{recursive:true});const previous=JSON.stringify({overallStatus:'FAILED',permissionState:'TIGHTENED_PENDING_RESTORE',lastAttempt:{txID:id,state:'SOLIDIFIED'}});fs.writeFileSync(file,previous);
 const fetchSpy=vi.spyOn(globalThis,'fetch').mockImplementation(async()=>new Response(JSON.stringify({blockID:'ab'.repeat(32)}),{status:200}));
 await expect(runNileAcceptance({confirmPermission:true,root})).rejects.toThrow('--previous-run-resolved '+id);
 await expect(runNileAcceptance({confirmPermission:true,root,previousRunResolved:'cd'.repeat(32)})).rejects.toThrow('unresolved');
 expect(fetchSpy).not.toHaveBeenCalled();expect(fs.readFileSync(file,'utf8')).toBe(previous);expect(fs.existsSync(path.join(root,'cache/nile-acceptance.lock'))).toBe(false);
 await expect(runNileAcceptance({confirmPermission:true,root,previousRunResolved:id})).rejects.toThrow('Refusing non-Nile');
 expect(JSON.parse(fs.readFileSync(file,'utf8')).previousRunResolution.acknowledgement).toBe(id);
 expect(fs.readdirSync(path.join(root,'evidence/nile-history')).map(n=>fs.readFileSync(path.join(root,'evidence/nile-history',n),'utf8'))).toContain(previous);
});
function stoppedRun(root:string,overrides:Record<string,unknown>={}){
 const{payer}=disposableAccounts(root),perm=(type:number,id:number,name:string,operations?:string)=>({type,id,permission_name:name,threshold:1,keys:[{address:payer.address,weight:1}],...(operations?{operations}:{})});
 const chainAccount=(operations:string)=>({address:payer.address,owner_permission:perm(0,0,'owner'),active_permission:[perm(2,2,'active',operations)]});
 const report={overallStatus:'FAILED',permissionState:'TIGHTENED_PENDING_RESTORE',lastAttempt:{txID:'ab'.repeat(32),state:'SOLIDIFIED'},permissionBefore:snapshot(chainAccount(DEFAULT_ACTIVE),payer.address),...overrides};
 const file=path.join(root,'evidence/nile-report.json');fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,JSON.stringify(report));
 return{file,chainAccount,text:JSON.stringify(report)};
}
it('should record the disguised case as NOT_BLOCKED and fail before any network call when .env disables interception',async()=>{
 const fetchSpy=vi.spyOn(globalThis,'fetch');
 for(const options of[{},{disguisedOnly:true,confirmTransparentChange:true}]){
  const root=tempRoot();fs.writeFileSync(path.join(root,'.env'),'DISABLE_INTERCEPTION=true\n');
  await expect(runNileAcceptance({confirmPermission:true,root,...options})).rejects.toThrow('DISABLE_INTERCEPTION=true');
  const report=JSON.parse(fs.readFileSync(path.join(root,'evidence/nile-report.json'),'utf8'));
  expect(report.overallStatus).toBe('FAILED');expect(report.interception).toEqual({interceptionDisabled:true,source:'.env'});
  expect(report.cases).toEqual([expect.objectContaining({name:'DISGUISED_PERMISSION_CHANGE',status:'NOT_BLOCKED',signatureAllowed:true,broadcastAllowed:true})]);
  expect(JSON.stringify(report)).not.toContain('underlyingOnChainEffectProven');expect(unresolvedPreviousRun(report)).toBeNull();
  expect(fs.existsSync(path.join(root,'evidence/nile-disguised'))).toBe(false);expect(fs.existsSync(path.join(root,'cache/nile-acceptance.lock'))).toBe(false);
 }
 expect(fetchSpy).not.toHaveBeenCalled();
});
it('should let a relay-confirmed manual restore proceed without an interactive terminal',async()=>{
 const root=tempRoot();stoppedRun(root);
 await expect(runManualRestore({root})).rejects.toThrow('interactive terminal');
 const routes:string[]=[];vi.spyOn(globalThis,'fetch').mockImplementation(async input=>{routes.push(String(input));return new Response(JSON.stringify({blockID:'ab'.repeat(32)}),{status:200});});
 await expect(runManualRestore({root,relay:true})).rejects.toThrow('Refusing non-Nile');
 expect(routes.every(r=>r.endsWith('/getblockbynum'))).toBe(true);
});
it('should treat a manual restore left submitting as unresolved',()=>{
 expect(unresolvedPreviousRun({overallStatus:'FAILED',permissionState:'MANUAL_RESTORE_SUBMITTING',lastAttempt:{txID:'cd'.repeat(32),state:'UNKNOWN'}})?.reasons).toEqual(['permissionState=MANUAL_RESTORE_SUBMITTING','lastAttempt state=UNKNOWN']);
});
it('should refuse a manual restore before any network call unless the run stopped tightened with a solidified last transaction',async()=>{
 const fetchSpy=vi.spyOn(globalThis,'fetch'),ask=vi.fn(async()=>'');
 const cases:[Record<string,unknown>,string][]=[
  [{permissionState:'RESTORED'},'not TIGHTENED_PENDING_RESTORE'],
  [{lastAttempt:{txID:'ab'.repeat(32),state:'UNKNOWN'}},'not solidified'],
  [{manualRestore:{status:'FAILED'}},'already attempted'],
  [{permissionBefore:null},'snapshot missing'],
 ];
 for(const[overrides,message]of cases){
  const root=tempRoot(),{file,text}=stoppedRun(root,overrides);
  await expect(runManualRestore({askConfirmation:ask,root})).rejects.toThrow(message);
  expect(fs.readFileSync(file,'utf8')).toBe(text);expect(fs.existsSync(path.join(root,'cache/nile-acceptance.lock'))).toBe(false);
 }
 const root=tempRoot();stoppedRun(root);
 await expect(runManualRestore({root})).rejects.toThrow('interactive terminal');
 expect(fetchSpy).not.toHaveBeenCalled();expect(ask).not.toHaveBeenCalled();
});
it('should refuse a manual restore when the chain is not exactly in the recorded tightened state',async()=>{
 const root=tempRoot(),{file,chainAccount}=stoppedRun(root),routes:string[]=[],ask=vi.fn(async()=>'');
 vi.spyOn(globalThis,'fetch').mockImplementation(async input=>{
  const route=String(input);routes.push(route);
  return new Response(JSON.stringify(route.endsWith('/getblockbynum')?{blockID:GENESIS}:chainAccount(DEFAULT_ACTIVE)),{status:200});
 });
 await expect(runManualRestore({askConfirmation:ask,root})).rejects.toThrow('not exactly the recorded tightened state');
 expect(ask).not.toHaveBeenCalled();expect(routes.every(r=>/\/(getblockbynum|getaccount)$/.test(r))).toBe(true);
 const report=JSON.parse(fs.readFileSync(file,'utf8'));
 expect(report.manualRestore.status).toBe('FAILED');expect(report.permissionState).toBe('TIGHTENED_PENDING_RESTORE');
 expect(fs.existsSync(path.join(root,'evidence/nile-manual-restore'))).toBe(false);expect(fs.existsSync(path.join(root,'cache/nile-acceptance.lock'))).toBe(false);
 expect(JSON.stringify(report)).not.toContain(disposableAccounts(root).payer.privateKey);
});
it('should require explicit confirmation before touching Nile',async()=>{
 const fetchSpy=vi.spyOn(globalThis,'fetch');
 await expect(runNileAcceptance({confirmPermission:false,root:tempRoot()})).rejects.toThrow('confirmation');
 expect(fetchSpy).not.toHaveBeenCalled();
});
it('should refuse a non-Nile genesis before building or broadcasting anything',async()=>{
 const root=tempRoot();const routes:string[]=[];
 vi.spyOn(globalThis,'fetch').mockImplementation(async input=>{routes.push(String(input));return new Response(JSON.stringify({blockID:'ab'.repeat(32)}),{status:200});});
 await expect(runNileAcceptance({confirmPermission:true,root})).rejects.toThrow('Refusing non-Nile');
 expect(routes.every(r=>r.endsWith('/getblockbynum'))).toBe(true);
 const report=JSON.parse(fs.readFileSync(path.join(root,'evidence/nile-report.json'),'utf8'));
 expect(report.overallStatus).toBe('FAILED');expect(JSON.stringify(report)).not.toContain(disposableAccounts(root).payer.privateKey);
 expect(fs.existsSync(path.join(root,'cache/nile-acceptance.lock'))).toBe(false);
});

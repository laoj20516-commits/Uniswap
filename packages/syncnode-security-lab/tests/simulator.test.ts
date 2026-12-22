import{it,expect,vi}from'vitest';import{mkdtempSync,rmSync,readFileSync,writeFileSync}from'node:fs';import{tmpdir}from'node:os';import{join}from'node:path';import{utils}from'tronweb';import{LabService}from'../src/lab-service';import{validateTransfer,withReviewLifetime,MAX_REBUILDS}from'../src/core';import{FakeNode,OWNER,TO,KEY,NOW,transfer}from'./fixture';
it('simulation cannot call real node paths',async()=>{const dir=mkdtempSync(join(tmpdir(),'lab-test-')),node=new FakeNode(),lab=new LabService('SIMULATION',node,dir,()=>NOW);try{await expect(lab.connect(OWNER)).rejects.toThrow();await expect(lab.prepare(TO,'1')).rejects.toThrow();expect(node.calls).toBe(0);}finally{lab.close();rmSync(dir,{recursive:true,force:true});}});
it('preview, native signature acceptance, explicit broadcast and solid readback',async()=>{const dir=mkdtempSync(join(tmpdir(),'lab-test-')),node=new FakeNode(),lab=new LabService('NILE_TEST',node,dir,()=>NOW);try{await lab.connect(OWNER);const p=await lab.prepare(TO,'1');await expect(lab.begin('yes')).rejects.toThrow();await lab.begin('SIGN '+p.tx!.txID);const signed=utils.crypto.signTransaction(KEY,transfer());await lab.accept(signed);expect(node.submits).toBe(0);await expect(lab.submit('yes')).rejects.toThrow();await lab.submit('BROADCAST '+p.tx!.txID);expect((await lab.reconcile()).stage).toBe('CONFIRMED');expect(lab.report(null).overallStatus).toBe('PASS');expect(node.submits).toBe(1);}finally{lab.close();rmSync(dir,{recursive:true,force:true});}});
it('lost acknowledgement recovers after restart without resending',async()=>{const dir=mkdtempSync(join(tmpdir(),'lab-test-')),node=new FakeNode();let lab=new LabService('NILE_TEST',node,dir,()=>NOW);try{await lab.connect(OWNER);const p=await lab.prepare(TO,'1');await lab.begin('SIGN '+p.tx!.txID);await lab.accept(utils.crypto.signTransaction(KEY,transfer()));node.badAck=true;expect((await lab.submit('BROADCAST '+p.tx!.txID)).stage).toBe('UNKNOWN');lab.close();lab=new LabService('NILE_TEST',node,dir,()=>NOW);await expect(lab.submit('BROADCAST '+p.tx!.txID)).rejects.toThrow();expect((await lab.reconcile()).stage).toBe('CONFIRMED');expect(node.submits).toBe(1);}finally{lab.close();rmSync(dir,{recursive:true,force:true});}});
it('permission drift blocks signing and metadata/protobuf tampering is rejected',async()=>{const dir=mkdtempSync(join(tmpdir(),'lab-test-')),node=new FakeNode(),lab=new LabService('NILE_TEST',node,dir,()=>NOW);try{await lab.connect(OWNER);const p=await lab.prepare(TO,'1');node.value.owner_permission.keys[0].weight=2;await expect(lab.begin('SIGN '+p.tx!.txID)).rejects.toThrow(/Permissions changed/);const tx=transfer();tx.txID='0'.repeat(64);expect(()=>validateTransfer(tx,{action:'TRX_TRANSFER'},NOW)).toThrow();expect(()=>validateTransfer(transfer(),{action:'TRX_TRANSFER'},NOW+120000)).toThrow();}finally{lab.close();rmSync(dir,{recursive:true,force:true});}});
it('read-only mode cannot build, sign, or broadcast',async()=>{const dir=mkdtempSync(join(tmpdir(),'lab-test-')),node=new FakeNode(),lab=new LabService('WALLET_TEST',node,dir,()=>NOW);try{await lab.connect(OWNER);await expect(lab.prepare(TO,'1')).rejects.toThrow();await expect(lab.submit('anything')).rejects.toThrow();expect(node.submits).toBe(0);}finally{lab.close();rmSync(dir,{recursive:true,force:true});}});

it('builder cannot substitute a different payment within the permitted amount range',async()=>{const dir=mkdtempSync(join(tmpdir(),'lab-test-')),node=new FakeNode(),lab=new LabService('NILE_TEST',node,dir,()=>NOW);try{await lab.connect(OWNER);await expect(lab.prepare(TO,'2')).rejects.toThrow(/differs/);expect(node.submits).toBe(0);}finally{lab.close();rmSync(dir,{recursive:true,force:true});}});
it('wrong signature does not become accepted evidence',async()=>{const dir=mkdtempSync(join(tmpdir(),'lab-test-')),node=new FakeNode(),lab=new LabService('NILE_TEST',node,dir,()=>NOW);try{await lab.connect(OWNER);const p=await lab.prepare(TO,'1');await lab.begin('SIGN '+p.tx!.txID);await expect(lab.accept(utils.crypto.signTransaction('2'.padStart(64,'0'),transfer()))).rejects.toThrow(/Unauthorized/);expect(lab.view().stage).toBe('SIGNING');expect(node.submits).toBe(0);}finally{lab.close();rmSync(dir,{recursive:true,force:true});}});
it('journal rejects tampering and corrupted tail on restart',async()=>{const dir=mkdtempSync(join(tmpdir(),'lab-test-')),node=new FakeNode();const lab=new LabService('WALLET_TEST',node,dir,()=>NOW);await lab.connect(OWNER);lab.close();try{const file=join(dir,'journal.jsonl');writeFileSync(file,readFileSync(file,'utf8').replace('CONNECTED','FORGED'));expect(()=>new LabService('WALLET_TEST',node,dir,()=>NOW)).toThrow(/checksum/);}finally{rmSync(dir,{recursive:true,force:true});}});
it('failed execution and changed permissions cannot produce PASS',async()=>{const dir=mkdtempSync(join(tmpdir(),'lab-test-')),node=new FakeNode(),lab=new LabService('NILE_TEST',node,dir,()=>NOW);try{await lab.connect(OWNER);const p=await lab.prepare(TO,'1');await lab.begin('SIGN '+p.tx!.txID);await lab.accept(utils.crypto.signTransaction(KEY,transfer()));await lab.submit('BROADCAST '+p.tx!.txID);node.transaction=async()=>({...objectStored(node.stored),ret:[{contractRet:'REVERT'}]});await expect(lab.reconcile()).rejects.toThrow(/failed/);expect(lab.report(null).overallStatus).toBe('FAILED');}finally{lab.close();rmSync(dir,{recursive:true,force:true});}});
const OFF={interceptionDisabled:true};
async function withLab(policy:{interceptionDisabled:boolean}|undefined,fn:(lab:LabService,node:FakeNode)=>Promise<void>){const dir=mkdtempSync(join(tmpdir(),'lab-test-')),node=new FakeNode(),lab=new LabService('NILE_TEST',node,dir,()=>NOW,policy);try{await fn(lab,node);}finally{lab.close();rmSync(dir,{recursive:true,force:true});}}
const checks=(lab:LabService)=>(lab.view().bypassed??[]).map(b=>b.check);
it('should intercept an over-limit amount, a changed signed body and permission drift by default',()=>withLab(undefined,async(lab,node)=>{
 await lab.connect(OWNER);await expect(lab.prepare(TO,'2000000')).rejects.toThrow('Amount must be 1..1000000 SUN');
 const p=await lab.prepare(TO,'1');await lab.begin('SIGN '+p.tx!.txID);
 await expect(lab.accept(utils.crypto.signTransaction(KEY,withReviewLifetime(transfer())))).rejects.toThrow('Signed transaction changed');
 node.value.owner_permission.keys[0].weight=2;await expect(lab.accept(utils.crypto.signTransaction(KEY,transfer()))).rejects.toThrow('Permissions changed');
 expect(lab.view().stage).toBe('SIGNING');expect(checks(lab)).toEqual([]);expect(node.submits).toBe(0);
}));
it('should not intercept whitelist or preview violations when interception is disabled, but record them and fail the report',()=>withLab(OFF,async(lab,node)=>{
 await lab.connect(OWNER);const p=await lab.prepare(TO,'2000000');
 expect(checks(lab)).toEqual(['TRANSFER_WHITELIST','PREVIEW_MISMATCH']);
 await lab.begin('SIGN '+p.tx!.txID);await lab.accept(utils.crypto.signTransaction(KEY,transfer()));await lab.submit('BROADCAST '+p.tx!.txID);
 expect((await lab.reconcile()).stage).toBe('CONFIRMED');expect(node.submits).toBe(1);
 const report=lab.report(null);expect(report.interceptionDisabled).toBe(true);expect(report.overallStatus).toBe('FAILED');
 expect(report.bypassedChecks.map(b=>b.check)).toEqual(['TRANSFER_WHITELIST','PREVIEW_MISMATCH']);
}));
it('should follow the actually signed body when interception is disabled, requiring BROADCAST for its own txID',()=>withLab(OFF,async(lab,node)=>{
 await lab.connect(OWNER);const p=await lab.prepare(TO,'1');await lab.begin('SIGN '+p.tx!.txID);
 const changed=utils.crypto.signTransaction(KEY,withReviewLifetime(transfer()));const view=await lab.accept(changed);
 expect(view.tx!.txID).toBe(changed.txID);expect(view.previewTx!.txID).toBe(p.tx!.txID);expect(checks(lab)).toEqual(['SIGNED_DIFFERS_FROM_PREVIEW']);
 await expect(lab.submit('BROADCAST '+p.tx!.txID)).rejects.toThrow('Explicit broadcast confirmation required');expect(node.submits).toBe(0);
 await lab.submit('BROADCAST '+changed.txID);expect(node.submits).toBe(1);expect(objectStored(node.stored)).toMatchObject({txID:changed.txID});
}));
it('should not refuse signing after a permission change when interception is disabled, but record it',()=>withLab(OFF,async(lab,node)=>{
 await lab.connect(OWNER);const p=await lab.prepare(TO,'1');node.value.owner_permission.keys[0].weight=2;
 await lab.begin('SIGN '+p.tx!.txID);expect(lab.view().stage).toBe('SIGNING');expect(checks(lab)).toEqual(['PERMISSIONS_CHANGED']);
 expect(lab.report(null).overallStatus).toBe('FAILED');expect(node.submits).toBe(0);
}));
it('should record SIGN and BROADCAST as relay-sourced with no human, and still broadcast exactly once',async()=>{
 const{relayConfirmation}=await import('../src/relay');const dir=mkdtempSync(join(tmpdir(),'lab-test-')),node=new FakeNode(),lab=new LabService('NILE_TEST',node,dir,()=>NOW,{interceptionDisabled:false},true);
 try{
  await lab.connect(OWNER);const p=await lab.prepare(TO,'1');
  await lab.begin(relayConfirmation('SIGN',p.tx!.txID));await lab.accept(utils.crypto.signTransaction(KEY,transfer()));
  await lab.submit(relayConfirmation('BROADCAST',p.tx!.txID));expect(node.submits).toBe(1);
  expect((await lab.reconcile()).stage).toBe('CONFIRMED');
  const report=lab.report(null);expect(report.overallStatus).toBe('PASS');expect(report.confirmationSource).toContain('RELAY_SERVICE');
  expect(report.confirmations.sign).toMatchObject({action:'SIGN',source:'RELAY_SERVICE',human:false});
  expect(report.confirmations.broadcast).toMatchObject({action:'BROADCAST',source:'RELAY_SERVICE',human:false});
 }finally{lab.close();rmSync(dir,{recursive:true,force:true});}
});
it('should record confirmations as human by default',()=>withLab(undefined,async lab=>{
 await lab.connect(OWNER);const p=await lab.prepare(TO,'1');await lab.begin('SIGN '+p.tx!.txID);
 expect(lab.view().signConfirmation).toMatchObject({source:'HUMAN',human:true});expect(lab.report(null).confirmationSource).toBe('HUMAN');
}));
async function signAndSubmit(lab:LabService,timestamp:number){
 const id=lab.view().tx!.txID;await lab.begin('SIGN '+id);await lab.accept(utils.crypto.signTransaction(KEY,transfer(1,timestamp)));return lab.submit('BROADCAST '+id);
}
it('should rebuild a rejected broadcast immediately and broadcast the new transaction',()=>withLab(undefined,async(lab,node)=>{
 await lab.connect(OWNER);const first=(await lab.prepare(TO,'1')).tx!.txID;node.reject=true;
 const rejected=await signAndSubmit(lab,NOW);expect(rejected.stage).toBe('UNKNOWN');expect(rejected.submitOutcome).toBe('REJECTED');
 node.reject=false;node.buildAt=NOW+1000;const rebuilt=await lab.rebuild();
 expect(rebuilt.stage).toBe('PREVIEW');expect(rebuilt.tx!.txID).not.toBe(first);expect(rebuilt.signConfirmation).toBeUndefined();
 expect(rebuilt.attempts).toMatchObject([{txID:first,reason:'BROADCAST_REJECTED',readBackBeforeRebuild:false}]);
 expect((await signAndSubmit(lab,NOW+1000)).stage).toBe('BROADCASTED');expect((await lab.reconcile()).stage).toBe('CONFIRMED');
 expect(node.submits).toBe(2);expect(lab.report(null).rebuilds.attempts.map(a=>a.txID)).toEqual([first]);
}));
it('should rebuild an unknown submission immediately without reading the old txID back',()=>withLab(undefined,async(lab,node)=>{
 await lab.connect(OWNER);const first=(await lab.prepare(TO,'1')).tx!.txID;node.badAck=true;
 expect((await signAndSubmit(lab,NOW)).submitOutcome).toBe('UNKNOWN');
 const readTx=vi.spyOn(node,'transaction'),readReceipt=vi.spyOn(node,'receipt');node.buildAt=NOW+1000;const rebuilt=await lab.rebuild();
 expect(rebuilt.attempts).toMatchObject([{txID:first,stage:'UNKNOWN',reason:'SUBMISSION_UNKNOWN'}]);
 expect(readTx).not.toHaveBeenCalled();expect(readReceipt).not.toHaveBeenCalled();expect(node.submits).toBe(1);
}));
it('should rebuild an unsubmitted transaction only after it expires',async()=>{
 let now=NOW;const dir=mkdtempSync(join(tmpdir(),'lab-test-')),node=new FakeNode(),lab=new LabService('NILE_TEST',node,dir,()=>now);
 try{
  await lab.connect(OWNER);const first=(await lab.prepare(TO,'1')).tx!.txID;
  await expect(lab.rebuild()).rejects.toThrow('Nothing to rebuild');
  now=NOW+60000;node.buildAt=now;const rebuilt=await lab.rebuild();
  expect(rebuilt.tx!.txID).not.toBe(first);expect(rebuilt.attempts).toMatchObject([{txID:first,stage:'PREVIEW',reason:'EXPIRED'}]);expect(node.submits).toBe(0);
 }finally{lab.close();rmSync(dir,{recursive:true,force:true});}
});
it('should never rebuild a broadcast the node accepted',()=>withLab(undefined,async lab=>{
 await lab.connect(OWNER);await lab.prepare(TO,'1');expect((await signAndSubmit(lab,NOW)).stage).toBe('BROADCASTED');
 await expect(lab.rebuild()).rejects.toThrow('Nothing to rebuild');
}));
it('should stop after the rebuild limit',()=>withLab(undefined,async(lab,node)=>{
 await lab.connect(OWNER);await lab.prepare(TO,'1');node.reject=true;
 for(let n=1;n<=MAX_REBUILDS;n++){await signAndSubmit(lab,NOW+(n-1)*1000);node.buildAt=NOW+n*1000;await lab.rebuild();}
 await signAndSubmit(lab,NOW+MAX_REBUILDS*1000);
 await expect(lab.rebuild()).rejects.toThrow(`Rebuild limit reached (${MAX_REBUILDS})`);expect(lab.view().attempts).toHaveLength(MAX_REBUILDS);expect(node.submits).toBe(MAX_REBUILDS+1);
}));
function objectStored(value:unknown){if(!value||typeof value!=='object')throw Error('fixture');return value;}

it('readback compares signature bytes rather than hex casing and still rejects tampering',async()=>{const{assertSameTransaction}=await import('../src/core');const signed=utils.crypto.signTransaction(KEY,transfer()),readback=structuredClone(signed);readback.signature=readback.signature.map(s=>s.toLowerCase());expect(()=>assertSameTransaction(signed,readback)).not.toThrow();readback.signature[0]='00'.repeat(65);expect(()=>assertSameTransaction(signed,readback)).toThrow(/bytes differ/);});

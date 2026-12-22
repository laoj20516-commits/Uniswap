import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createWalletCliAdapter,resolveWalletCliBin} from '../src/wallet-cli-adapter.mjs';

const address='TCbZ6avoQM3isTbw1AbyU5598aze5aibwd';
test('resolveWalletCliBin prefers syncnode-v2.4 tools or package node_modules/.bin',()=>{
 const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..');
 const bin=resolveWalletCliBin({packageRoot:root,env:{}});
 const win=process.platform==='win32';
 const name=win?'wallet-cli.cmd':'wallet-cli';
 const tools=path.join(root,'tools','node_modules','.bin',name);
 const pkg=path.join(root,'node_modules','.bin',name);
 if(fs.existsSync(tools))assert.equal(bin,tools);
 else if(fs.existsSync(pkg))assert.equal(bin,pkg);
 else assert.equal(bin,'wallet-cli');
});

test('wallet-cli adapter parses JSON frame and refuses secrets on argv',async()=>{
 const calls=[];
 const adapter=createWalletCliAdapter({
  network:'nile',
  async run(args,{stdin}={}){
   calls.push({args,stdin});
   return {code:0,stdout:JSON.stringify({success:true,schema:'wallet-cli.result.v1',data:{actives:[{id:3,threshold:1,keys:[{address:'TSigner',weight:1}],operations:['TriggerSmartContract']}]}})+'\n',stderr:''};
  },
 });
 const shown=await adapter.permissionShow(address);
 assert.equal(shown.success,true);
 assert.ok(calls[0].args.includes('-o')&&calls[0].args.includes('json'));
 assert.ok(calls[0].args.includes('nile'));
 const check=adapter.assertActiveIncludesSigner(shown,{permissionId:3,signerAddress:'TSigner'});
 assert.equal(check.ok,true);
 await assert.rejects(
  ()=>adapter.permissionUpdate({structure:{owner:{}},mode:'wait'}),
  (e)=>e&&e.code==='PASSWORD_STDIN_REQUIRED',
 );
});

test('readonly queries reject non-address inputs before invoking the CLI', async()=>{
 const adapter=createWalletCliAdapter({run:()=>assert.fail('invalid input reached subprocess')});
 for(const value of [null,'',{},'sample-label',address+' ',address.slice(0,-1)+'A']){
  await assert.rejects(adapter.accountInfo(value),{code:value==null||value===''?'ADDRESS_REQUIRED':'INVALID_ADDRESS'});
  await assert.rejects(adapter.permissionShow(value),{code:value==null||value===''?'ADDRESS_REQUIRED':'INVALID_ADDRESS'});
 }
});

test('local Node entry gets fixed query arguments and child failures are redacted', async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'wallet-cli-test-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const bin=path.join(dir,'fake wallet cli.cjs');
 fs.writeFileSync(bin,`console.log(JSON.stringify({args:process.argv.slice(2)}))`);
 const adapter=createWalletCliAdapter({bin,account:'unused-local-label'});
 assert.deepEqual((await adapter.accountInfo(address)).args,['--network','nile','-o','json','account','info','--account',address]);
 assert.deepEqual((await adapter.permissionShow(address)).args,['--network','nile','-o','json','permission','show','--account',address]);
 fs.writeFileSync(bin,`console.error('private fixture details'); process.exitCode=2`);
 await assert.rejects(adapter.accountInfo(address),{code:'WALLET_CLI_FAILED',message:'wallet-cli did not complete the request'});
 fs.writeFileSync(bin,`setInterval(()=>{},1000)`);
 await assert.rejects(createWalletCliAdapter({bin,timeoutMs:100}).accountInfo(address),{code:'WALLET_CLI_TIMEOUT'});
 await assert.rejects(createWalletCliAdapter({bin:path.join(dir,'untrusted.cmd')}).accountInfo(address),{code:'WALLET_CLI_MISSING'});
});

test('probe reports the resolved local Node entry and installed version', async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'wallet-cli-probe-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const bin=path.join(dir,'fake-wallet-cli.cjs');
 fs.writeFileSync(bin,`console.log('4.16.0')`);
 assert.deepEqual(await createWalletCliAdapter({bin}).probe(),{installed:true,version:'4.16.0',network:'nile',bin});
 fs.writeFileSync(bin,`process.exitCode=1`);
 await assert.rejects(createWalletCliAdapter({bin}).probe(),{code:'WALLET_CLI_MISSING'});
});

test('assertActiveIncludesSigner rejects missing signer',()=>{
 const adapter=createWalletCliAdapter({run:async()=>({code:0,stdout:'{}',stderr:''})});
 assert.throws(
  ()=>adapter.assertActiveIncludesSigner({data:{actives:[{id:3,threshold:1,keys:[{address:'TOther',weight:1}]}]}},{permissionId:3,signerAddress:'TSigner'}),
  (e)=>e&&e.code==='SIGNER_NOT_IN_ACTIVE',
 );
});

test('dry-run permission update never requests password',async()=>{
 let sawStdin='unset';
 const adapter=createWalletCliAdapter({
  async run(_args,{stdin}={}){sawStdin=stdin??null;return {code:0,stdout:JSON.stringify({success:true,data:{dryRun:true}}),stderr:''};},
 });
 const out=await adapter.permissionUpdate({structure:{owner:{threshold:1,keys:[]},actives:[]},mode:'dry-run'});
 assert.equal(out.success,true);
 assert.equal(sawStdin,null);
});

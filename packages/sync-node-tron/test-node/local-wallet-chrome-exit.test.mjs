import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareChromeForImport } from '../scripts/local-wallet-chrome-exit.mjs';
const base = { interactive: true, log: () => {}, sleep: async () => {} };
test('closed Chrome continues without prompting or closing', async () => {
 await prepareChromeForImport({...base,count:()=>0,ask:()=>{throw Error('prompt');},close:()=>{throw Error('close');}});
});
test('consent requests graceful close and waits until all processes exit', async () => {
 const counts=[3,2,1,0];let closed=0;
 await prepareChromeForImport({...base,count:()=>counts.shift(),ask:async()=>'y',close:()=>closed++});assert.equal(closed,1);
});
test('declining never closes Chrome',async()=>{
 await assert.rejects(prepareChromeForImport({...base,count:()=>2,ask:async()=>'n',close:()=>assert.fail()}),{code:'CANCELLED'});
});
test('noninteractive invocation does not close Chrome',async()=>{
 await assert.rejects(prepareChromeForImport({...base,interactive:false,count:()=>2,close:()=>assert.fail()}),{code:'CHROME_RUNNING'});
});
test('background processes time out without forcing termination',async()=>{
 let closed=0;await assert.rejects(prepareChromeForImport({...base,count:()=>1,ask:async()=>'y',close:()=>closed++,timeoutMs:2,intervalMs:1}),{code:'CHROME_RUNNING'});assert.equal(closed,1);
});
test('invalid process result fails closed',async()=>{
 await assert.rejects(prepareChromeForImport({...base,count:()=>NaN}),{code:'PROCESS_CHECK_FAILED'});
});
test('close failure stops workflow',async()=>{
 await assert.rejects(prepareChromeForImport({...base,count:()=>1,ask:async()=>'y',close:()=>{throw Error('close failed');}}),/close failed/);
});

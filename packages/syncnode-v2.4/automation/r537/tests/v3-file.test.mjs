import test from 'node:test';
import assert from 'node:assert/strict';
import {readChosenV3} from '../../../web/pwa/v3-file.js';

test('explicitly selected file is read without modifying bytes',async()=>{
 const text='{"version":3}';
 assert.equal(await readChosenV3({size:text.length,text:async()=>text}),text);
});
test('missing, empty or oversized files are rejected before reading',async()=>{
 for(const size of [0,-1,65537,NaN]){
  await assert.rejects(readChosenV3({size,text(){throw Error('must not read');}}),/SIZE_INVALID/);
 }
 await assert.rejects(readChosenV3(null),/SIZE_INVALID/);
});
test('actual UTF8 size is bounded independently of reported size',async()=>{
 await assert.rejects(readChosenV3({size:1,text:async()=>'中'.repeat(30000)}),/SIZE_INVALID/);
});

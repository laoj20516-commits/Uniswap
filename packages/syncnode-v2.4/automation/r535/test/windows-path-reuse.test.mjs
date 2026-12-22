import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluateWindowsPathReusable,R537_WINDOWS_MODULES_PRESENT} from '../src/windows-path-reuse.mjs';

test('Windows path reusable when R5.36 READY marker + modules present',()=>{
 const e=evaluateWindowsPathReusable({
  readyMarker:{OWNER_KEYVAULT_READY:true,authMode:'PASSWORD_V1'},
  modules:R537_WINDOWS_MODULES_PRESENT,
 });
 assert.equal(e.WINDOWS_PATH_REUSABLE,true);
 assert.deepEqual(e.gaps,[]);
});

test('Windows path not reusable without READY evidence',()=>{
 const e=evaluateWindowsPathReusable({
  readyMarker:{OWNER_KEYVAULT_READY:false},
  modules:R537_WINDOWS_MODULES_PRESENT,
 });
 assert.equal(e.WINDOWS_PATH_REUSABLE,false);
 assert.ok(e.gaps.includes('r536ReadyEvidence'));
});

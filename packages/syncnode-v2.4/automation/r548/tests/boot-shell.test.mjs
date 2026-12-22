import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

test('classic shell paints READY and diagnostic button works without controller module',()=>{
 const elements=new Map();
 for(const id of ['wallet-a','health','status','out','r548-run-diagnostics','r548-diagnostics-output']){
  elements.set(id,{textContent:'',hidden:true,addEventListener(type,fn){this[type]=fn;}});
 }
 const scripts=[];
 const window={document:{getElementById:id=>elements.get(id),createElement:()=>({dataset:{}}),head:{appendChild:s=>scripts.push(s)}},setTimeout(){}};
 vm.runInNewContext(fs.readFileSync(new URL('../../../web/pwa/r548-executor-boot.js',import.meta.url),'utf8'),{window});
 assert.match(elements.get('status').textContent,/READY/);
 elements.get('r548-run-diagnostics').click();
 const output=elements.get('r548-diagnostics-output');
 assert.equal(output.hidden,false);
 assert.equal(JSON.parse(output.textContent).error,'MODULE_NOT_READY');
 scripts[0].onerror();
 assert.match(elements.get('status').textContent,/模块加载失败/);
 window.__r548ModuleReady=true;
 output.textContent='module diagnostic';
 elements.get('r548-run-diagnostics').click();
 assert.equal(output.textContent,'module diagnostic');
});

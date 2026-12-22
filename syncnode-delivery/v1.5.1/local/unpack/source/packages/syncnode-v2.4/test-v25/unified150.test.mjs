import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {JSDOM} from 'jsdom';
import {createExperiment} from '../server/lab/unified150.mjs';
import {approvalJournal,pendingValid,sameRelease} from '../web/pwa/interaction.js';
import {formatVaultStatusZh} from '../web/pwa/device-binding-ui.js';
import {mountPwaStatic} from '../server/pwa-static.mjs';
import express from 'express';
const adapter = new URL('../automation/tron-wallet-adapter/',import.meta.url);
const local = createRequire(new URL('package.json',adapter));

test('LAB outcomes, isolated ledger and nonconsecutive replay',()=>{
  const run=createExperiment();
  const original=global.fetch;
  global.fetch=()=>assert.fail('network forbidden');
  try {
    const first=run('approve','LAB-REQ-1');
    assert.equal(first.ledger.broadcast,false);
    assert.equal(first.ledger.kind,'VIRTUAL');
    assert.equal(first.permission,'ACTIVE3');
    for(const [i,choice] of ['reject','timeout'].entries()){
      const result=run(choice,'LAB-REQ-'+(i+2));
      assert.equal(result.ledger,null);
      assert.equal(result.permission,'NONE');
      assert.throws(()=>run('approve','LAB-REQ-'+(i+2)),/REPLAY/);
    }
    assert.throws(()=>run('approve','LAB-REQ-1'),/REPLAY/);
    assert.equal(createExperiment()('approve','LAB-REQ-1').ledger.before,first.ledger.before);
  } finally {global.fetch=original}
});
test('vault requires configuration, ownership and integrity independently',()=>{
  for(let mask=0;mask<8;mask++){
    const result=formatVaultStatusZh({vaultConfigured:!!(mask&1),vaultOwnerMatchesSession:!!(mask&2),vaultIntegrityVerified:!!(mask&4)});
    assert.equal(result.vaultOk,mask===7);
  }
});
test('deduplicate lifecycle, redact unknown, expire at deadline',()=>{
  const journal=approvalJournal(()=>{});
  journal.note('HOLDER_APPROVAL_WAIT');
  journal.note('HOLDER_APPROVAL_WAIT');
  journal.note('private-value');
  assert.deepEqual(journal.snapshot().map(x=>x.code),['HOLDER_APPROVAL_WAIT','UNKNOWN']);
  assert.equal(pendingValid({expiresAt:2},1),true);
  assert.equal(pendingValid({expiresAt:2},2),false);
});
test('server serves current shell and module even with dist present',async t=>{
  const app=express();
  mountPwaStatic(app);
  const server=app.listen(0,'127.0.0.1');
  t.after(()=>server.close());
  await new Promise(resolve=>server.once('listening',resolve));
  const get=file=>fetch('http://127.0.0.1:'+server.address().port+'/pwa/'+file);
  const {revision}=await (await get('release.json')).json();
  for(const file of ['tronlink-migration-ready.html','service-worker.js','r548-executor-boot.js','r548-executor-page.js']){
    const res=await get(file);
    assert.equal(res.headers.get('cache-control'),'no-store');
    assert.ok((await res.text()).includes(revision));
  }
});
test('Account handles missing adapter and boundary recovers after render throw',async t=>{
  const dom=new JSDOM('<div id="root"></div>');
  global.window=dom.window;
  global.document=dom.window.document;
  t.after(()=>{dom.window.close();delete global.window;delete global.document});
  const React=local('react');
  const {createRoot}=local('react-dom/client');
  const {flushSync}=local('react-dom');
  const text=fs.readFileSync(new URL('src/main.jsx',adapter),'utf8');
  const fragment=text.slice(text.indexOf('class WalletBoundary'),text.indexOf('function App'));
  const js=local('esbuild').transformSync(fragment,{loader:'jsx'}).code;
  const {WalletBoundary,Account}=Function('React','useWallet','WalletActionButton',
    'const {useState,useEffect}=React;'+js+';return {WalletBoundary,Account}')(React,()=>({connected:true}),()=>null);
  const root=createRoot(document.querySelector('#root'));
  const h=React.createElement;
  let crash=true;
  function Probe(){if(crash)throw Error('synthetic');return h(Account)}
  const saved=console.error;
  try {
    console.error=()=>{};
    flushSync(()=>root.render(h(WalletBoundary,null,h(Probe))));
  } finally {console.error=saved}
  assert.ok(document.querySelector('[role=alert]'));
  crash=false;
  flushSync(()=>document.querySelector('button').click());
  assert.ok(document.querySelector('.account'));
  root.unmount();
});

test('version conflicts and absent values fail closed',()=>{
  assert.equal(sameRelease('v','v','v','v'),true);
  for (let i=0;i<3;i++) {
    const parts=['v','v','v'];
    parts[i]='old';
    assert.equal(sameRelease('v',...parts),false);
  }
  assert.equal(sameRelease('v',undefined,'v','v'),false);
});
test('worker only deletes obsolete SyncNode caches and ignores API and release requests',async()=>{
  const listeners={},deleted=[];
  const page = fs.readFileSync(new URL('../web/pwa/service-worker.js',import.meta.url),'utf8');
  const self={location:{origin:'https://example.invalid'},clients:{claim(){}},addEventListener:(name,cb)=>listeners[name]=cb};
  const caches={keys:async()=>['other','syncnode-device-pwa-old'],delete:key=>deleted.push(key)};
  Function('self','caches',page)(self,caches);
  let pending;
  listeners.activate({waitUntil:job=>pending=job});
  await pending;
  assert.deepEqual(deleted,['syncnode-device-pwa-old']);
  for(const path of ['/pwa/release.json','/api/status','/pwa/r548-executor-page.js?rev=old']){
    listeners.fetch({request:{method:'GET',url:self.location.origin+path},respondWith:()=>assert.fail('unexpected cache')});
  }
});

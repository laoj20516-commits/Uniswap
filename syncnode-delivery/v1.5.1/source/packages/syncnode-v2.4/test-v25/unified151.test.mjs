import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {chromium} from 'playwright';
import {mountPwaStatic} from '../server/pwa-static.mjs';
import {approvalJournal,withPageLock} from '../web/pwa/interaction.js';

test('unsupported lock manager preserves local flow and does not infer approval',async()=>{
  const journal=approvalJournal(()=>{});
  await withPageLock(undefined,async()=>journal.note('DEVICE_APPROVAL_REVOKED'),()=>assert.fail());
  journal.note('RESTORED');
  assert.deepEqual(journal.snapshot().map(x=>x.code),['DEVICE_APPROVAL_REVOKED','RESTORED']);
});

test('Windows Chromium: worker upgrade, concurrent tabs, reload and real shell without provider', {timeout:60000}, async t=>{
  const app=express();
  app.get('/pwa/test',(_,res)=>res.send('<title>Offline test</title>'));
  app.use('/api',(_,res)=>res.status(503).json({code:'LAB_OFFLINE'}));
  mountPwaStatic(app);
  const server=app.listen(0,'127.0.0.1');
  t.after(()=>server.close());
  await new Promise(resolve=>server.once('listening',resolve));
  const base='http://127.0.0.1:'+server.address().port;
  const browser=await chromium.launch({headless:true});
  t.after(()=>browser.close());
  const context=await browser.newContext();
  await context.route('**/*',route=>new URL(route.request().url()).origin===base ? route.continue() : route.abort());
  const a=await context.newPage(),b=await context.newPage();
  await Promise.all([a,b].map(p=>p.goto(base+'/pwa/test')));
  await a.evaluate(async()=>{
    await caches.open('syncnode-device-pwa-v59-r548-v1.5.0');
    await caches.open('unrelated');
    await navigator.serviceWorker.register('/pwa/service-worker.js');
    await navigator.serviceWorker.ready;
  });
  await a.waitForFunction(async()=>!(await caches.has('syncnode-device-pwa-v59-r548-v1.5.0')));
  assert.deepEqual((await a.evaluate(()=>caches.keys())).sort(),['syncnode-device-pwa-v59-r548-v1.5.1','unrelated']);
  await a.evaluate(async()=>{
    const {withPageLock}=await import('/pwa/interaction.js');
    window.done=withPageLock(navigator.locks,()=>new Promise(resolve=>window.finish=resolve),()=>{throw Error('busy')});
  });
  await a.waitForFunction(()=>!!window.finish);
  const attempt=()=>b.evaluate(async()=>{
    const {withPageLock}=await import('/pwa/interaction.js');
    let value='';
    await withPageLock(navigator.locks,async()=>{value='entered'},()=>{value='blocked'});
    return value;
  });
  assert.equal(await attempt(),'blocked');
  await a.evaluate(()=>{window.finish();return window.done});
  assert.equal(await attempt(),'entered');
  const errors=[];
  b.on('pageerror',e=>errors.push(e.name));
  await b.evaluate(()=>sessionStorage.setItem('syncnode.r548.interrupted','1'));
  await b.goto(base+'/pwa/tronlink-migration-ready.html?autorun=0');
  await b.reload();
  await b.waitForFunction(()=>window.__r548ModuleReady===true);
  await b.waitForFunction(()=>document.querySelector('#approval-live')?.textContent.includes('历史页面'));
  assert.equal(await b.locator('#btn-run').count(),1);
  assert.equal(await b.locator('#g3-commit-bind').isDisabled(),true);
  assert.deepEqual(errors,[]);
});

import {summarizeDeviceBindingStatus} from '../web/pwa/device-binding-ui.js';
test('revocation overrides previous ready flags and positive device counts',()=>{
  const row=summarizeDeviceBindingStatus({DEVICE_TRUST_STATUS:'REVOKED',boundDeviceCount:1,
    pairedDeviceCount:1,deviceBindingStatus:'BOUND',depositReady:true,DEPOSIT_DEVICE_READY:true},
    {readyForDeviceApproval:true});
  assert.equal(row.DEVICE_TRUST_STATUS,'REVOKED');
  assert.equal(row.layers.deviceBound,false);
  assert.equal(row.readyForDeviceApproval,false);
  assert.equal(row.depositReady,false);
  assert.equal(row.DEPOSIT_DEVICE_READY,false);
});

import {createRequire} from 'node:module';
import {JSDOM} from 'jsdom';
import fs from 'node:fs';

test('React ignores old account and unmounted probes, coalesces synchronous chain events',async t=>{
  const base=new URL('../automation/tron-wallet-adapter/',import.meta.url);
  const local=createRequire(new URL('package.json',base));
  const dom=new JSDOM('<div id="root"></div>');
  global.window=dom.window;
  global.document=dom.window.document;
  t.after(()=>{dom.window.close();delete global.window;delete global.document});
  const React=local('react');
  const {flushSync}=local('react-dom');
  const root=local('react-dom/client').createRoot(document.getElementById('root'));
  const source=fs.readFileSync(new URL('src/main.jsx',base),'utf8');
  const fragment=source.slice(source.indexOf('function Account'),source.indexOf('function App'));
  const js=local('esbuild').transformSync(fragment,{loader:'jsx'}).code;
  const probes=[],events=[],listeners=new Set();
  const adapter={
    network:()=>new Promise(resolve=>probes.push(resolve)),
    on:(_,fn)=>listeners.add(fn),off:(_,fn)=>listeners.delete(fn),
  };
  const state={wallet:{adapter},connected:true,address:'LAB-A'};
  const Account=Function('React','useWallet','WalletActionButton','TronWeb','assessConnection',
    'const {useState,useEffect}=React;'+js+';return Account')(React,()=>state,()=>null,{isAddress:()=>false},()=> 'invalid-account');
  const event=label=>events.push(label);
  const render=()=>flushSync(()=>root.render(React.createElement(Account,{event,network:'LAB'})));
  render();
  state.address='LAB-B';
  render();
  assert.equal(probes.length,2);
  probes[0]();
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(events,[]);
  probes[1]();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(events.length,1);
  for(const notify of listeners){notify();notify();notify()}
  for(let i=0;i<30 && probes.length<3;i++)await new Promise(resolve=>setTimeout(resolve,10));
  assert.equal(probes.length,3);
  root.unmount();
  assert.equal(listeners.size,0);
  probes[2]();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(events.length,1);
});

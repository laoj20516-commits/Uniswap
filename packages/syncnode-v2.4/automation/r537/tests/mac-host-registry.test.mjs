import test from 'node:test';
import assert from 'node:assert/strict';
import {createMacHostRegistry,MAC_HOST_READINESS} from '../mac-host-registry.mjs';
import {createR537MigrationService} from '../r537-migration-service.mjs';

test('Mac host register → heartbeat → readiness REMOTE_XPC_READY',()=>{
 const reg=createMacHostRegistry({now:()=>1_000_000});
 const {token,host}=reg.register({udid:'UDID-WIRELESS-1',iosVersion:'26.2',tunnelRegistryPort:43000});
 assert.ok(token);
 assert.equal(host.udid,'UDID-WIRELESS-1');
 assert.equal(host.mode,'MAC_WIRELESS_APPIUM');
 assert.ok(MAC_HOST_READINESS.includes(host.readiness));
 const hb=reg.heartbeat(token,{readiness:'REMOTE_XPC_READY'});
 assert.equal(hb.host.readiness,'REMOTE_XPC_READY');
 assert.equal(reg.status().remoteXpcReady,1);
});

test('host result is idempotent by nonce and advances via migration service',()=>{
 const svc=createR537MigrationService({});
 const {token}=svc.registerMacHost({udid:'UDID-A',iosVersion:'26.2'});
 const task=svc.create({
  deviceId:'aa'.repeat(32),
  ownerBase58:'TCbZ6avoQM3istBw1AbyU5598aze5aibwd',
 });
 assert.equal(task.status,'OWNER_VERIFIED');
 const body={
  taskId:task.taskId,
  phase:'EXPORT_PAGE_READY',
  status:'EXPORT_PAGE_READY',
  nonce:task.nonce,
  line:'APPIUM_XCUITEST_ACTIVATE_APP',
 };
 const a=svc.reportMacHostResult(token,body);
 assert.equal(a.idempotent,false);
 const b=svc.reportMacHostResult(token,body);
 assert.equal(b.idempotent,true);
 // markExportPageReady still required for task state (API layer does both)
 svc.markExportPageReady(task.taskId,{source:'APPIUM_XCUITEST_ACTIVATE_APP',wireless:true});
 assert.equal(svc.get(task.taskId).status,'EXPORT_PAGE_READY');
});

test('R5.37 status phase is WIRELESS_MAC_HOST',()=>{
 const svc=createR537MigrationService({});
 const st=svc.status();
 assert.equal(st.phase,'R5.37_WIRELESS_MAC_HOST');
 assert.equal(st.architecture,'WIRELESS_MAC_APPIUM_PLUS_PWA_PLUS_WINDOWS_V25');
 assert.equal(st.lines.qrNotApplePairing,true);
 assert.equal(st.lines.appiumHost,'MAC_WIRELESS');
});

test('register without udid fails deterministically',()=>{
 const reg=createMacHostRegistry();
 assert.throws(()=>reg.register({}),(e)=>e.code==='UDID_REQUIRED');
});

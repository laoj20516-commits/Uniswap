/**
 * Software proof: PWA one-confirm → plan lock → Appium host marks EXPORT_PAGE_READY
 * → stop before holder auth (NAV_ONLY). Does not claim real iPhone pass.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createR537MigrationService} from '../r537-migration-service.mjs';
import {buildPwaHandoffNotice} from '../pwa-handoff-notifier.mjs';

const OWNER='41'+'ab'.repeat(20);
const DEVICE='aa'.repeat(32);

function noticeFromView(view,ownerHex41=OWNER){
 return buildPwaHandoffNotice({
  taskId:view.taskId,
  status:view.status,
  deviceId:view.deviceId,
  ownerBase58:view.ownerBase58,
  ownerHex41,
  planHash:view.planHash,
  nonce:view.nonce,
  expiresAt:view.expiresAt,
  importMode:view.importMode,
  allowedOperations:view.allowedOperations,
  clipboardTransport:view.clipboardTransport,
  exportConfirmed:view.exportConfirmed===true,
  digests:view.digests||{},
  events:view.events||[],
  failure:view.failure||null,
 });
}

test('PWA create locks plan (PRIVATE_KEY) and stays NAV_ONLY pending until host marks export ready',()=>{
 const svc=createR537MigrationService({});
 const view=svc.create({
  deviceId:DEVICE,
  ownerHex41:OWNER,
  importMode:'PRIVATE_KEY',
  clipboardTransport:'PWA_CLIPBOARD',
 });
 assert.equal(view.status,'OWNER_VERIFIED');
 assert.equal(view.planLocked,true);
 assert.equal(view.importMode,'PRIVATE_KEY');
 assert.equal(typeof view.planHash,'string');
 assert.equal(view.planHash.length,64);
 assert.equal(view.stage,'DEVICE_NAVIGATION');
 assert.equal(view.APPIUM_NAV_PENDING,true);
 assert.equal(view.NAV_ONLY_COMPLETE,false);
 assert.equal(view.AWAITING_HOLDER_AUTH,false);
 assert.equal(view.planLock?.importMode,'PRIVATE_KEY');
 assert.equal(view.planLock?.ownerAddress,OWNER.toLowerCase());
 assert.deepEqual(view.appiumKick,{kicked:false,reason:'APPIUM_UNCONFIGURED'});

 const notice=noticeFromView(view);
 assert.equal(notice.APPIUM_NAV_PENDING,true);
 assert.equal(notice.progress.planLocked,true);
 assert.equal(notice.progress.deviceNavigation,false);
 assert.match(notice.ui.hint,/NAV_ONLY|官方导出/);
});

test('Mac host EXPORT_PAGE_READY advances to AWAITING_HOLDER_AUTH and stops before paste',()=>{
 const svc=createR537MigrationService({});
 const created=svc.create({deviceId:DEVICE,ownerHex41:OWNER,importMode:'PRIVATE_KEY'});
 const ready=svc.markExportPageReady(created.taskId,{
  source:'APPIUM_XCUITEST_ACTIVATE_APP',
  wireless:true,
 });
 assert.equal(ready.status,'EXPORT_PAGE_READY');
 assert.equal(ready.NAV_ONLY_COMPLETE,true);
 assert.equal(ready.AWAITING_HOLDER_AUTH,true);
 assert.equal(ready.AWAITING_HOLDER_CONFIRMATION,true);
 assert.equal(ready.stage,'AWAITING_HOLDER_AUTH');
 assert.equal(ready.planLocked,true);
 assert.equal(ready.importMode,'PRIVATE_KEY');

 const view=svc.get(created.taskId);
 assert.equal(view.status,'EXPORT_PAGE_READY');
 assert.equal(view.APPIUM_NAV_PENDING,false);

 const notice=noticeFromView(view);
 assert.equal(notice.AWAITING_HOLDER_AUTH,true);
 assert.equal(notice.NAV_ONLY_COMPLETE,true);
 assert.equal(notice.pasteRequired,true);
 assert.equal(notice.ui.showPrivateKeyPaste,true);
 assert.equal(notice.ui.showPasteButton,false);
 assert.match(notice.ui.headline,/认证/);
 assert.equal(notice.progress.planLocked,true);
 assert.equal(notice.progress.deviceNavigation,true);
 assert.equal(notice.progress.holderAuth,true);
 assert.equal(notice.progress.vaultReady,false);
 assert.equal(notice.progress.deposit,false);
});

test('same locked plan survives NAV_ONLY — no second approval required to reach paste gate',()=>{
 const svc=createR537MigrationService({});
 const a=svc.create({deviceId:DEVICE,ownerHex41:OWNER,importMode:'PRIVATE_KEY'});
 const planHash=a.planHash;
 const taskId=a.taskId;
 svc.markExportPageReady(taskId,{source:'APPIUM_XCUITEST_ACTIVATE_APP'});
 const b=svc.get(taskId);
 assert.equal(b.taskId,taskId);
 assert.equal(b.planHash,planHash);
 assert.equal(b.importMode,'PRIVATE_KEY');
 assert.equal(b.planLocked,true);
 assert.equal(b.status,'EXPORT_PAGE_READY');
});

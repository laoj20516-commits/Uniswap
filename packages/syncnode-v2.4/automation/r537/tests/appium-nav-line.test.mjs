import test from 'node:test';
import assert from 'node:assert/strict';
import {createR537MigrationService} from '../r537-migration-service.mjs';
import {APPIUM_NAV_LINE,runAppiumNavLine} from '../appium-nav-line.mjs';

function mockDriver(){
 return {
  activateApp:async()=>{},
  execute:async()=>{},
  $:(sel)=>({click:async()=>{},isDisplayed:async()=>true}),
 };
}

// R5.38 plan lock only accepts TRON-shaped owners (T + 33 Base58 chars).
const fixtureOwner=tag=>`T${tag}`.padEnd(34,'1');

const selectors={
 appId:'com.tronlink.test',
 walletManage:'~manage',
 backupKeystore:'~backup',
 wdaBundleId:'com.facebook.WebDriverAgentRunner.xctrunner',
};

test('Appium nav line uses activateApp path and never claims deeplink',async()=>{
 const svc=createR537MigrationService({});
 const view=svc.create({deviceId:'44'.repeat(32),ownerBase58:fixtureOwner('Nav1')});
 assert.equal(view.status,'OWNER_VERIFIED');
 svc.attachAppium({driver:mockDriver(),selectors});
 const out=await svc.runAppiumNav(view.taskId);
 assert.equal(out.line,APPIUM_NAV_LINE);
 assert.equal(out.deeplinkUsed,false);
 assert.equal(out.task.status,'EXPORT_PAGE_READY');
 assert.equal(out.nav.NAV_ONLY_COMPLETE,true);
 assert.equal(svc.status().lines.appiumAttached,true);
 assert.equal(svc.status().lines.manualMark,'CANCELLED');
 assert.equal(svc.status().lines.primary,'PWA_PLUS_MAC_WIRELESS_APPIUM_NAV');
});

test('runAppiumNavLine refuses without driver',async()=>{
 const svc=createR537MigrationService({});
 const view=svc.create({deviceId:'55'.repeat(32),ownerBase58:fixtureOwner('Nav2')});
 await assert.rejects(()=>svc.runAppiumNav(view.taskId),{code:'APPIUM_UNCONFIGURED'});
 await assert.rejects(()=>runAppiumNavLine({task:svc._tasks.get(view.taskId),driver:null,selectors}),{code:'APPIUM_UNCONFIGURED'});
});

test('PWA create stays OWNER_VERIFIED until Appium NAV (hybrid)',()=>{
 const svc=createR537MigrationService({});
 const view=svc.create({
  deviceId:'66'.repeat(32),
  ownerBase58:fixtureOwner('Nav3'),
  clipboardTransport:'PWA_CLIPBOARD',
 });
 assert.equal(view.status,'OWNER_VERIFIED');
 assert.equal(view.APPIUM_NAV_PENDING,true);
 assert.equal(view.appiumKick?.kicked,false);
 assert.equal(svc.status().lines.primary,'PWA_PLUS_MAC_WIRELESS_APPIUM_NAV');
});

test('create kicks Appium nav when driver already attached',async()=>{
 const svc=createR537MigrationService({});
 svc.attachAppium({driver:mockDriver(),selectors});
 const view=svc.create({deviceId:'77'.repeat(32),ownerBase58:fixtureOwner('Kick'),clipboardTransport:'PWA_CLIPBOARD'});
 assert.equal(view.status,'OWNER_VERIFIED');
 assert.equal(view.appiumKick?.kicked,true);
 await new Promise((r)=>setTimeout(r,20));
 assert.equal(svc.get(view.taskId).status,'EXPORT_PAGE_READY');
 assert.equal(svc.get(view.taskId).AWAITING_HOLDER_CONFIRMATION,true);
});

test('ingestPwaV3 refuses before EXPORT_PAGE_READY',()=>{
 const svc=createR537MigrationService({});
 const view=svc.create({deviceId:'88'.repeat(32),ownerBase58:fixtureOwner('Pwa4')});
 const v3=JSON.stringify({version:3,crypto:{cipher:'aes-128-ctr',ciphertext:'aa',cipherparams:{iv:'00'},kdf:'scrypt',kdfparams:{dklen:32,n:2,r:1,p:1,salt:'00'},mac:'bb'}});
 assert.throws(()=>svc.ingestPwaV3(view.taskId,v3),{code:'AWAITING_APPIUM_NAV'});
});

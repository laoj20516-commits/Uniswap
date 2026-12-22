import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {loadTronLinkSelectors} from '../appium-session.mjs';
import {buildXcuiTestCaps} from '../appium-w3c-driver.mjs';
import {runAppiumNavLine,APPIUM_NAV_LINE} from '../appium-nav-line.mjs';
import {createHandoffTask,applyEvent} from '../handoff-state.mjs';

const evidenceSelectors=path.join(os.homedir(),'SyncNodeEvidence','R537','tronlink-export-selectors.json');

test('evidence tronlink-export-selectors.json loads with real TronLink appId',()=>{
 assert.ok(fs.existsSync(evidenceSelectors),`missing ${evidenceSelectors}`);
 const sel=loadTronLinkSelectors(evidenceSelectors);
 assert.equal(sel.appId,'com.tronlink.hdwallet');
 assert.ok(sel.backupKeystore||sel.exportEntry);
 assert.notEqual(sel._status,'TEMPLATE');
 const caps=buildXcuiTestCaps(sel,{
  R537_UDID:'TEST-UDID',
  R537_IOS_VERSION:'26.2',
  R537_USE_PREINSTALLED_WDA:'1',
  R537_PREBUILT_WDA_PATH:'C:\\wda\\WebDriverAgentRunner-Runner.app',
 });
 assert.equal(caps['appium:bundleId'],'com.tronlink.hdwallet');
 assert.equal(caps['appium:udid'],'TEST-UDID');
 assert.equal(caps['appium:platformVersion'],'26.2');
 assert.equal(caps['appium:automationName'],'XCUITest');
 assert.equal(caps['appium:usePreinstalledWDA'],true);
 assert.equal(caps['appium:prebuiltWDAPath'],'C:\\wda\\WebDriverAgentRunner-Runner.app');
 if(sel.wdaBundleId)assert.equal(caps['appium:updatedWDABundleId'],sel.wdaBundleId);

 const macCaps=buildXcuiTestCaps(sel,{
  R537_UDID:'TEST-UDID',
  R537_USE_PREINSTALLED_WDA:'0',
  R537_XCODE_ORG_ID:'TEAM',
 });
 assert.equal(macCaps['appium:xcodeOrgId'],'TEAM');
 assert.ok(!macCaps['appium:usePreinstalledWDA']);
});

test('Appium nav line with evidence selectors + mock driver reaches EXPORT_PAGE_READY',async()=>{
 const sel=loadTronLinkSelectors(evidenceSelectors);
 const clicks=[];
 const driver={
  activateApp:async(id)=>{clicks.push(['activate',id]);},
  $:(s)=>({
   click:async()=>{clicks.push(['click',s]);},
   isDisplayed:async()=>true,
  }),
 };
 const task=createHandoffTask({wdaBundleId:sel.wdaBundleId});
 applyEvent(task,'DEVICE_AUTHORIZED',{deviceId:'aa'.repeat(32)});
 applyEvent(task,'OWNER_VERIFIED',{ownerBase58:'TCbZ6avoQM3istBw1AbyU5598aze5aibwd'});
 const out=await runAppiumNavLine({task,driver,selectors:sel});
 assert.equal(out.line,APPIUM_NAV_LINE);
 assert.equal(out.deeplinkUsed,false);
 assert.equal(out.task.status,'EXPORT_PAGE_READY');
 assert.equal(clicks[0][0],'activate');
 assert.equal(clicks[0][1],'com.tronlink.hdwallet');
 assert.ok(clicks.some(c=>c[0]==='click'&&String(c[1]).includes('钱包管理')||String(c[1]).includes('Keystore')||String(c[1]).includes('我的')));
});

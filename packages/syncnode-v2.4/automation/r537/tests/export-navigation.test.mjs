import test from 'node:test';
import assert from 'node:assert/strict';
import {createHandoffTask,applyEvent} from '../handoff-state.mjs';
import {runNavOnlyExportNavigation,assertExportSelectors} from '../export-navigation.mjs';
import {buildNavOnlyEvidence,buildChannelSnapshot} from '../navigation-evidence.mjs';
import {createAppiumSession} from '../appium-session.mjs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const templatePath=path.join(path.dirname(fileURLToPath(import.meta.url)),'..','selectors','tronlink-ios.json');

test('TEMPLATE selectors refuse session load',()=>{
 assert.throws(()=>createAppiumSession({driver:{},selectorsPath:templatePath}),{code:'SELECTORS_TEMPLATE'});
});

test('NAV_ONLY runs UI-01..05 and does not claim V3',async()=>{
 const clicks=[];
 const driver={
  activateApp:async(id)=>clicks.push(['activate',id]),
  $:(sel)=>({click:async()=>clicks.push(['click',sel]),isDisplayed:async()=>true}),
 };
 const selectors={
  appId:'com.tronlink.test',
  walletManage:'~manage',
  targetWallet:'~walletA',
  backupKeystore:'~backup',
  authGateMarker:'~auth',
 };
 const task=createHandoffTask({ownerBase58:'TOwner'});
 applyEvent(task,'DEVICE_AUTHORIZED',{deviceId:'ab'.repeat(32)});
 applyEvent(task,'OWNER_VERIFIED',{ownerBase58:'TOwner'});
 const out=await runNavOnlyExportNavigation({driver,selectors,task,expectedOwnerBase58:'TOwner'});
 assert.equal(out.NAV_ONLY_COMPLETE,true);
 assert.equal(out.V3_RECEIVED,false);
 assert.equal(task.status,'EXPORT_PAGE_READY');
 assert.ok(out.steps.some(s=>s.id==='UI-05'));
 const ev=buildNavOnlyEvidence(out,task);
 assert.equal(ev.NAV_ONLY_COMPLETE,true);
 assert.equal(ev.OWNER_KEYVAULT_READY,false);
 const ch=buildChannelSnapshot({NAV_ONLY_COMPLETE:true,WINDOWS_PATH_REUSABLE:true});
 assert.equal(ch.V3_ACQUISITION_CHANNEL_READY,false);
 assert.deepEqual(assertExportSelectors(selectors).appId,'com.tronlink.test');
});

test('illegal handoff jump without events fails',()=>{
 const task=createHandoffTask();
 assert.throws(()=>applyEvent(task,'V3_RECEIVED'),{code:'HANDOFF_TRANSITION'});
});

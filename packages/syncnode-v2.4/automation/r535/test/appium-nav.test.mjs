import test from 'node:test';
import assert from 'node:assert/strict';
import {assertExportSelectors,buildNavEvidenceFields,createAppiumNavHelper} from '../src/appium-nav.mjs';

test('empty selectors refuse to run',()=>{
 assert.throws(()=>assertExportSelectors(null),{code:'SELECTORS_REQUIRED'});
 assert.throws(()=>assertExportSelectors({}),{code:'SELECTORS_REQUIRED'});
 assert.throws(()=>assertExportSelectors({appId:'com.example'}),{code:'SELECTORS_REQUIRED'});
});

test('nav helper refuses without driver or selectors',async()=>{
 const bare=createAppiumNavHelper({});
 await assert.rejects(()=>bare.openOfficialExportScreen(),{code:'APPIUM_UNCONFIGURED'});
 const noSel=createAppiumNavHelper({driver:{activateApp:async()=>{}}});
 await assert.rejects(()=>noSel.openOfficialExportScreen(),{code:'SELECTORS_REQUIRED'});
});

test('nav success does not set holder or V3_IN_PWA',async()=>{
 const clicks=[];
 const driver={
  activateApp:async(id)=>clicks.push(['activate',id]),
  $:(sel)=>({click:async()=>clicks.push(['click',sel])}),
 };
 const helper=createAppiumNavHelper({
  driver,
  selectors:{appId:'com.tronlink.test',walletManage:'~manage',backupKeystore:'~backup'},
 });
 const out=await helper.openOfficialExportScreen();
 assert.equal(out.NAV_REACHED_EXPORT_SCREEN,true);
 assert.equal(out.HOLDER_EXPORT_CONFIRMED,false);
 assert.equal(out.V3_IN_PWA,false);
 assert.equal(helper.shareExtensionPrerequisite,false);
 const fields=buildNavEvidenceFields(out);
 assert.equal(fields.NAV_REACHED_EXPORT_SCREEN,true);
 assert.equal(fields.V3_IN_PWA,false);
});
